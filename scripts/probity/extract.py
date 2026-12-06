"""Extract Probity products from one catalogue PDF (resumable).

Usage: python3 -I scripts/probity/extract.py probity-source/<file>.pdf probity-draft
Writes probity-draft/<slug>/pages/pNNN.json per page (skipped if present),
main-tile crops to probity-draft/<slug>/crops/, header crops to .../headers/,
and the combined probity-draft/<slug>.json.
"""
import io, json, os, re, subprocess, sys, tempfile
import numpy as np
import pymupdf
from PIL import Image, ImageOps

# One thread per tesseract call: several PDFs run in parallel, and OpenMP threads oversubscribe the CPU.
os.environ.setdefault('OMP_THREAD_LIMIT', '1')

SERIES = {  # pdf stem -> (category slug, label from the catalogue title)
    'CARVING_': ('carving', 'Carving'),
    'GLOSSY_': ('glossy', 'Glossy'),
    'GLOSSY_ENDLESS_': ('glossy-endless', 'Glossy Endless'),
    'HIGH_GLOSSY_': ('high-glossy', 'High Glossy'),
    'Imperia_Collection': ('imperia', 'Imperia Collection'),
}
# Region windows as fractions of the page raster (x0, y0, x1, y1).
T = {
    'dark': {'name': (0.54, 0.165, 0.98, 0.225), 'spec': (0.04, 0.15, 0.52, 0.225),
             'tile': (0.044, 0.247, 0.956, 0.575)},
    'white': {'name': (0.45, 0.045, 0.72, 0.10), 'spec': (0.04, 0.15, 0.55, 0.225),
              'tile': (0.044, 0.247, 0.956, 0.575)},
    'imperia': {'name': (0.04, 0.845, 0.21, 0.885), 'faces': (0.21, 0.845, 0.32, 0.885),
                'spec': (0.33, 0.17, 0.47, 0.36), 'tile': (0.050, 0.121, 0.303, 0.836)},
}
SKIP_WORDS = [('thank you', 'closing "Thank you" page'), ('usage', 'usage possibilities / features page'),
              ('possibilities', 'usage possibilities / features page'), ('collection', 'collection / brand promo page'),
              ('hygienic', 'product features page'), ('frostproof', 'product features page'),
              ('journey', 'collection introduction text'), ('endless surfaces', 'collection introduction text')]


def big_image(doc, page):
    ims = sorted(page.get_images(full=True), key=lambda im: -im[2] * im[3])
    if not ims:
        return None
    return Image.open(io.BytesIO(doc.extract_image(ims[0][0])['image'])).convert('RGB')


def crop(im, box):
    w, h = im.size
    return im.crop((int(box[0] * w), int(box[1] * h), int(box[2] * w), int(box[3] * h)))


def ocr(img, psm=7, digits=False, scale=3.0):
    g = img.convert('L')
    if np.asarray(g).mean() < 128:
        g = ImageOps.invert(g)
    g = g.resize((int(g.width * scale), int(g.height * scale)), Image.LANCZOS)
    g = ImageOps.expand(g, border=30, fill=255)
    extra = ['-c', 'tessedit_char_whitelist=0123456789'] if digits else []
    with tempfile.NamedTemporaryFile(suffix='.png') as f:
        g.save(f.name)
        out = subprocess.run(['tesseract', f.name, '-', '--psm', str(psm)] + extra + ['tsv'],
                             capture_output=True, text=True).stdout
    words, confs = [], []
    for line in out.splitlines()[1:]:
        c = line.split('\t')
        if len(c) == 12 and c[11].strip():
            words.append(c[11].strip()); confs.append(float(c[10]))
    return ' '.join(words), (min(confs) if confs else 0.0)


def refine_tile(im, box):
    """Tighten the expected tile window to the actual tile edge; fall back to the window."""
    w, h = im.size
    x0, y0, x1, y1 = int(box[0] * w), int(box[1] * h), int(box[2] * w), int(box[3] * h)
    pad = int(0.015 * w)
    X0, Y0, X1, Y1 = max(0, x0 - pad), max(0, y0 - pad), min(w, x1 + pad), min(h, y1 + pad)
    a = np.asarray(im).astype(int)
    bg = a[min(h - 1, Y0 + 2), max(0, X0 + 1)]
    m = np.abs(a[Y0:Y1, X0:X1] - bg).sum(2) > 60
    rows = np.where(m.mean(1) > 0.5)[0]; cols = np.where(m.mean(0) > 0.5)[0]
    if len(rows) and len(cols):
        r = (X0 + cols[0], Y0 + rows[0], X0 + cols[-1] + 1, Y0 + rows[-1] + 1)
        if (r[2] - r[0]) * (r[3] - r[1]) >= 0.8 * (x1 - x0) * (y1 - y0):
            return r, False
    return (x0, y0, x1, y1), True


def dhash(img):
    g = img.convert('L').resize((9, 8), Image.LANCZOS)
    a = np.asarray(g).astype(int)
    bits = (a[:, 1:] > a[:, :-1]).flatten()
    return '%016x' % int(''.join('1' if b else '0' for b in bits), 2)


def parse_specs(spec_text, faces_text, template, finish_default):
    s = spec_text.upper()
    specs = {}
    m = re.search(r'(\d{3,4})\s*[X×]\s*(\d{3,4})\s*MM', s)
    if m:
        specs['size'] = f'{m.group(1)} x {m.group(2)} mm'
    if template == 'imperia':
        m = re.search(r'(\d+)\s*-?\s*RANDOM', faces_text.upper())
        if m:
            specs['faces'] = f'{int(m.group(1))} face random'
        m = re.search(r'(\d+)\s*MM\s*THICK', s)
        if m:
            specs['thickness'] = f'{m.group(1)} mm'
        if 'VITRIFIED' in s:
            specs['type'] = 'Polished Glazed Vitrified Tiles'
        specs['finish'] = 'Polished'
    else:
        m = re.search(r'(\d+)\s*FACE', s)
        if m:
            specs['faces'] = f'Random {m.group(1)} face' if 'RANDOM' in s else f'{m.group(1)} face'
        for fin in ['HIGH GLOSSY', 'GLOSSY ENDLESS', 'CARVING', 'GLOSSY']:
            if all(w in s for w in fin.split()):
                specs['finish'] = fin.title(); break
        if 'finish' not in specs:
            specs['finish'] = finish_default
    return specs


def parse_name(text, template):
    t = re.sub(r'[|‘’"“”]', ' ', text).strip()
    t = re.sub(r'\s+', ' ', t)
    if template == 'imperia':
        m = re.search(r'P\s*[sS5]\s*[_\-]?\s*(\d{4})', t)
        return (f'Ps_{m.group(1)}', f'Ps_{m.group(1)}', 'code') if m else (None, t, 'none')
    m = re.match(r'^(\d{4})\s*[-_ ]?\s*(.*)$', t)
    if m:
        code, rest = m.group(1), m.group(2).strip(' -_')
        rest = re.sub(r'[^A-Za-z0-9 \-]', '', rest).strip()
        return code, (f'{code} {rest}' if rest else code), ('code+name' if rest else 'code')
    clean = re.sub(r'[^A-Za-z0-9 \-]', '', t).strip()
    return None, clean, ('name' if clean else 'none')


def classify_template(im, stem):
    if stem == 'Imperia_Collection':
        return 'imperia'
    a = np.asarray(im.resize((50, 70)))
    return 'white' if a[2:8, 2:10].mean() > 200 else 'dark'


def page_skip_reason(doc, i, n):
    pg = doc[i]
    pix = pg.get_pixmap(dpi=100)
    im = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
    text, _ = ocr(im, psm=3)
    low = text.lower()
    if i == 0:
        return 'cover page', text
    if i == n - 1:
        return 'back cover / closing "Thank you" page', text
    for k, why in SKIP_WORDS:
        if k in low:
            return why, text
    return 'promotional / ambience image without product code', text


def fallback(doc, i, template, stem):
    """Render at 110 dpi and OCR the whole page sparsely for a product code."""
    pix = doc[i].get_pixmap(dpi=110)
    im = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
    text, conf = ocr(im, psm=11)
    pat = r'\bP\s*s\s*_?\s*\d{4}\b' if template == 'imperia' else r'\b[5-9]\d{3}\b|\b1[67]\d{2}\b'
    m = re.search(pat, text)
    return (m.group(0), text, im) if m else (None, text, im)


def process_page(doc, i, stem, out):
    n = len(doc)
    pg = doc[i]
    slug, label = SERIES[stem]
    im = big_image(doc, pg)
    rec = {'pdf': stem + '.pdf', 'page': i + 1, 'text_len': len(pg.get_text().strip()),
           'images': [{'w': x[2], 'h': x[3]} for x in pg.get_images(full=True)]}
    rec['qualifying_images'] = sum(1 for x in rec['images'] if x['w'] >= 200 and x['h'] >= 200)
    if im is None:
        rec.update(type='skipped', reason='no raster content'); return rec
    tpl = classify_template(im, stem)
    win = T[tpl]
    name_txt, name_conf = ocr(crop(im, win['name']))
    spec_txt, _ = ocr(crop(im, win['spec']), psm=6)
    faces_txt = ocr(crop(im, win['faces']))[0] if 'faces' in win else ''
    is_product = bool(re.search(r'1200|FACE|RANDOM|THICK', (spec_txt + ' ' + faces_txt).upper()))
    code, name, how = parse_name(name_txt, tpl) if is_product else (None, '', 'none')
    if is_product and tpl != 'imperia' and code is None:
        # Retry: digits only (thin "1"s are often dropped), keep the name text if any.
        m = None
        for sc in (1.5, 2.0, 1.0, 2.5):
            dtxt, dconf = ocr(crop(im, win['name']), psm=7, digits=True, scale=sc)
            m = re.search(r'\d{4}', dtxt)
            if m:
                break
        if m and (how == 'none' or len(name) <= 4 or tpl == 'white'):
            code, name, how, name_conf = m.group(0), m.group(0), 'code (digit retry)', dconf
    used_fallback = False
    if not is_product:
        fcode, ftext, _ = fallback(doc, i, tpl, stem)
        if fcode:
            used_fallback = True; is_product = True
            code, name, how = parse_name(fcode, tpl)
            spec_txt = ftext
    if not is_product:
        reason, text = page_skip_reason(doc, i, n)
        rec.update(type='skipped', reason=reason, ocr_excerpt=text[:200]); return rec
    tile_box, crop_fallback = refine_tile(im, win['tile'])
    tile = im.crop(tile_box)
    os.makedirs(f'{out}/crops', exist_ok=True); os.makedirs(f'{out}/headers', exist_ok=True)
    tile.save(f'{out}/crops/p{i+1:03d}.png')
    hdr = crop(im, (0.0, win['name'][1] - 0.01, 1.0, win['name'][3] + 0.01)) if tpl != 'imperia' \
        else crop(im, (0.0, 0.84, 0.5, 0.89))
    hdr.save(f'{out}/headers/p{i+1:03d}.png')
    specs = parse_specs(spec_txt, faces_txt, tpl, label)
    if not name:
        name = f'Product {i+1}-1'
    low = []
    if how in ('none', 'name'): low.append(f'no product code read ({how})')
    if name_conf < 80: low.append(f'OCR confidence {name_conf:.0f}')
    if used_fallback: low.append('found by fallback OCR')
    if crop_fallback: low.append('tile crop used template window')
    if 'size' not in specs: low.append('size not read')
    rec.update(type='product', template=tpl, ocr_name=name_txt, ocr_spec=spec_txt.replace('\n', ' '),
               code=code, name=name, category=slug, category_label=label, specs=specs,
               crop=f'crops/p{i+1:03d}.png', crop_box=[int(v) for v in tile_box],
               crop_size=list(tile.size), dhash=dhash(tile),
               mean_rgb=[int(v) for v in np.asarray(tile).reshape(-1, 3).mean(0)],
               confidence='low' if low else 'high', low_reasons=low)
    return rec


def main(pdf, draft):
    stem = os.path.splitext(os.path.basename(pdf))[0]
    slug = SERIES[stem][0]
    out = os.path.join(draft, slug)
    os.makedirs(f'{out}/pages', exist_ok=True)
    doc = pymupdf.open(pdf)
    for i in range(len(doc)):
        pj = f'{out}/pages/p{i+1:03d}.json'
        if os.path.exists(pj):
            continue
        rec = process_page(doc, i, stem, out)
        with open(pj, 'w') as f:
            json.dump(rec, f, ensure_ascii=False, indent=1)
    pages = [json.load(open(f'{out}/pages/p{i+1:03d}.json')) for i in range(len(doc))]
    overrides_path = f'{out}/overrides.json'
    overrides = json.load(open(overrides_path)) if os.path.exists(overrides_path) else {}
    for p in pages:
        o = overrides.get(str(p['page']))
        if o and p['type'] == 'product':
            p.update(o); p['override'] = True
    summary = {'pdf': stem + '.pdf', 'slug': slug, 'pages': len(doc),
               'products': [p for p in pages if p['type'] == 'product'],
               'skipped': [{'page': p['page'], 'reason': p['reason']} for p in pages if p['type'] == 'skipped']}
    with open(os.path.join(draft, slug + '.json'), 'w') as f:
        json.dump(summary, f, ensure_ascii=False, indent=1)
    print(f"{stem}: {len(summary['products'])} products, {len(summary['skipped'])} skipped, "
          f"{sum(1 for p in summary['products'] if p['confidence']=='low')} low-confidence")


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
