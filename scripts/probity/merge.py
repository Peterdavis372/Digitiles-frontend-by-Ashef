"""Merge per-PDF drafts into the committed fixture + WebP images, then self-check.

Usage: python3 -I scripts/probity/merge.py   (from the app root, after extract.py for every PDF)
Outputs: src/mocks/fixtures/probity/products.json, public/probity/<category>/<id>[-thumb].webp,
probity-review.html and probity-draft/report.json.
"""
import glob, html, json, multiprocessing as mp, os, re, shutil
from PIL import Image

DRAFT, PUBLIC, FIXTURE = 'probity-draft', 'public/probity', 'src/mocks/fixtures/probity/products.json'
ORDER = ['carving', 'glossy', 'glossy-endless', 'high-glossy', 'imperia']
THUMB_W, THUMB_Q, DETAIL_MAX, DETAIL_Q = 400, 70, 800, 75
FEATURED_PER_CAT = {'carving': 2, 'glossy': 2, 'glossy-endless': 2, 'high-glossy': 1, 'imperia': 1}


def slugify(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def ham(a, b):
    return bin(int(a, 16) ^ int(b, 16)).count('1')


def near(a, b):
    return ham(a['dhash'], b['dhash']) <= 4 and sum(abs(x - y) for x, y in zip(a['mean_rgb'], b['mean_rgb'])) < 24


def convert(job):
    src, out_dir, pid, thumb_q, detail_q = job
    im = Image.open(src).convert('RGB')
    w, h = im.size
    # Detail: longest side 800 (landscape tiles ~800 wide; portrait Imperia slabs 800 tall).
    s = DETAIL_MAX / max(w, h)
    det = im.resize((round(w * s), round(h * s)), Image.LANCZOS) if abs(s - 1) > 0.01 else im
    det.save(f'{out_dir}/{pid}.webp', 'WEBP', quality=detail_q, method=6)
    # Thumbnail: centred 4:5 crop of the tile, 400x500.
    tw, th = (min(w, h * 4 / 5), min(h, w * 5 / 4))
    x0, y0 = (w - tw) / 2, (h - th) / 2
    th_im = im.crop((round(x0), round(y0), round(x0 + tw), round(y0 + th))).resize((THUMB_W, 500), Image.LANCZOS)
    th_im.save(f'{out_dir}/{pid}-thumb.webp', 'WEBP', quality=thumb_q, method=6)
    return pid, det.size, (min(w, h), tw, th)


def brand_assets():
    """Logo (white, transparent; embedded on the CARVING cover) and a banner cropped from the ENDLESS cover photo."""
    import io, pymupdf
    os.makedirs(f'{PUBLIC}/brand', exist_ok=True)
    d = pymupdf.open('probity-source/CARVING_.pdf')
    xref, smask = next((im[0], im[1]) for im in d[0].get_images(full=True) if im[1])
    logo = Image.open(io.BytesIO(d.extract_image(xref)['image'])).convert('RGB')
    logo.putalpha(Image.open(io.BytesIO(d.extract_image(smask)['image'])).convert('L').resize(logo.size))
    logo.save(f'{PUBLIC}/brand/logo.webp', 'WEBP', quality=85, method=6)
    d = pymupdf.open('probity-source/GLOSSY_ENDLESS_.pdf')
    xref = max(d[0].get_images(full=True), key=lambda im: im[2] * im[3])[0]
    cover = Image.open(io.BytesIO(d.extract_image(xref)['image'])).convert('RGB')
    w, h = cover.size
    cover.crop((0, int(h * 0.36), w, int(h * 0.60))).save(f'{PUBLIC}/brand/banner.webp', 'WEBP', quality=70, method=6)


def main():
    drafts = {d['slug']: d for d in (json.load(open(f)) for f in glob.glob(f'{DRAFT}/*.json') if not f.endswith('report.json'))}
    items, merged, skipped = [], [], []
    for slug in ORDER:
        d = drafts[slug]
        skipped += [{'pdf': d['pdf'], **s} for s in d['skipped']]
        for p in d['products']:
            p = dict(p); p['draft'] = slug
            dup = next((q for q in items if q['category'] == p['category'] and
                        ((p['code'] and p['code'] == q['code']) or p['name'].lower() == q['name'].lower()) and near(p, q)), None)
            if dup:
                merged.append({'kept': f"{dup['pdf']} p{dup['page']}", 'dropped': f"{p['pdf']} p{p['page']}", 'name': p['name']})
                continue
            items.append(p)
    # Categories with < 3 products merge into "others".
    counts = {c: sum(1 for p in items if p['category'] == c) for c in ORDER}
    small = [c for c, n in counts.items() if n < 3]
    for p in items:
        if p['category'] in small:
            p['category'], p['category_label'] = 'others', 'Others'
    # ids
    seen = {}
    for p in items:
        key = slugify(p['code']) if p['code'] else (slugify(p['name']) or f"p{p['page']}")
        pid = f"probity-{p['category']}-{key}"
        if pid in seen:
            pid = f"{pid}-p{p['page']}"
        seen[pid] = 1
        p['id'] = pid
    # images (multiprocessing)
    if os.path.isdir(PUBLIC):
        shutil.rmtree(PUBLIC)
    for c in {p['category'] for p in items}:
        os.makedirs(f'{PUBLIC}/{c}', exist_ok=True)
    brand_assets()
    tq, dq = THUMB_Q, DETAIL_Q
    while True:
        jobs = [(f"{DRAFT}/{p['draft']}/{p['crop']}", f"{PUBLIC}/{p['category']}", p['id'], tq, dq) for p in items]
        with mp.Pool() as pool:
            res = {pid: (size, info) for pid, size, info in pool.map(convert, jobs)}
        total = sum(os.path.getsize(f) for f in glob.glob(f'{PUBLIC}/**/*.webp', recursive=True))
        if total <= 60 * 1024 * 1024 or dq <= 50:
            break
        tq, dq = tq - 5, dq - 5
    # featured: high-confidence, named, evenly spread inside each category
    for c, n in FEATURED_PER_CAT.items():
        pool_ = [p for p in items if p['category'] == c and p['confidence'] == 'high']
        named = [p for p in pool_ if p['code'] and p['name'] != p['code']] or pool_
        for k in range(min(n, len(named))):
            named[int((k + 0.5) * len(named) / n)]['featured'] = True
    out = []
    for p in items:
        (dw, dh), _ = res[p['id']]
        base = f"/probity/{p['category']}/{p['id']}"
        out.append({
            'id': p['id'], 'name': p['name'], 'code': p['code'],
            'category': {'slug': p['category'], 'label': p['category_label']},
            'specs': p['specs'],
            'image': {'src': base + '.webp', 'width': dw, 'height': dh,
                      'thumb': base + '-thumb.webp', 'thumbWidth': THUMB_W, 'thumbHeight': 500},
            'color': '#%02x%02x%02x' % tuple(p['mean_rgb']),
            'source': {'pdf': p['pdf'], 'page': p['page']},
            'confidence': p['confidence'], 'featured': bool(p.get('featured')),
        })
    os.makedirs(os.path.dirname(FIXTURE), exist_ok=True)
    with open(FIXTURE, 'w') as f:
        json.dump(out, f, ensure_ascii=False, indent=1); f.write('\n')
    report = checks(out, items, drafts, skipped, merged, small, total, tq, dq)
    review_html(out, report)
    json.dump(report, open(f'{DRAFT}/report.json', 'w'), indent=1, ensure_ascii=False)
    print(json.dumps({k: v for k, v in report.items() if k not in ('skipped', 'near_duplicates_detail')}, indent=1))


def checks(out, items, drafts, skipped, merged, small, total, tq, dq):
    ids = [p['id'] for p in out]
    problems = []
    if len(set(ids)) != len(ids): problems.append('duplicate ids')
    for p in out:
        if not p['name'].strip(): problems.append(f"empty name {p['id']}")
        for k in ('src', 'thumb'):
            if not os.path.exists('public' + p['image'][k]): problems.append(f"missing {p['image'][k]}")
        if len(re.findall(r'\b\d{4}\b', p['name'])) > 1: problems.append(f"name holds two codes: {p['id']} {p['name']}")
    small_src = [p['id'] for p in items if min(Image.open(f"{DRAFT}/{p['draft']}/{p['crop']}").size) < 200]
    if small_src: problems.append(f'source crops under 200px: {small_src}')
    near_pairs = []
    for i, a in enumerate(items):
        for b in items[i + 1:]:
            if near(a, b):
                near_pairs.append([a['id'], b['id'], ham(a['dhash'], b['dhash'])])
    per_pdf, per_cat = {}, {}
    for p in out:
        per_pdf[p['source']['pdf']] = per_pdf.get(p['source']['pdf'], 0) + 1
        per_cat[p['category']['slug']] = per_cat.get(p['category']['slug'], 0) + 1
    product_pages = sum(len(d['products']) for d in drafts.values())
    pages = sum(d['pages'] for d in drafts.values())
    return {
        'products': len(out), 'pages_total': pages, 'product_pages_found': product_pages,
        'coverage': f"{len(out)}/{product_pages}", 'per_pdf': per_pdf, 'per_category': per_cat,
        'low_confidence': sum(1 for p in out if p['confidence'] == 'low'),
        'featured': [p['id'] for p in out if p['featured']],
        'merged_duplicates': merged, 'categories_merged_into_others': small,
        'image_bytes': total, 'image_quality': {'thumb': tq, 'detail': dq},
        'largest_image': max(((os.path.getsize(f), f) for f in glob.glob(f'{PUBLIC}/**/*.webp', recursive=True))),
        'near_duplicates': len(near_pairs), 'near_duplicates_detail': near_pairs,
        'problems': problems, 'skipped': skipped,
    }


def review_html(out, report):
    cats = {}
    for p in out:
        cats.setdefault(p['category']['label'], []).append(p)
    parts = ['<!doctype html><meta charset="utf-8"><title>Probity review</title><style>body{font:14px system-ui;margin:20px}'
             '.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.c{border:1px solid #ddd;padding:6px}'
             '.c img{width:100%;aspect-ratio:4/5;object-fit:cover;background:#eee}.low{border-color:#e33;background:#fee}</style>',
             f"<h1>Probity review — {report['products']} products, {report['low_confidence']} low-confidence</h1>"]
    for label, ps in cats.items():
        parts.append(f'<h2>{html.escape(label)} ({len(ps)})</h2><div class="g">')
        for p in ps:
            parts.append(f'<div class="c {"low" if p["confidence"]=="low" else ""}"><img loading="lazy" src="public{p["image"]["thumb"]}" alt="">'
                         f'<b>{html.escape(p["name"])}</b><br>{html.escape(label)} · {p["confidence"]}{" · ★" if p["featured"] else ""}'
                         f'<br><small>{html.escape(p["source"]["pdf"])} p{p["source"]["page"]}</small></div>')
        parts.append('</div>')
    parts.append(f"<h2>Skipped pages ({len(report['skipped'])})</h2><ul>" +
                 ''.join(f"<li>{html.escape(s['pdf'])} p{s['page']}: {html.escape(s['reason'])}</li>" for s in report['skipped']) + '</ul>')
    open('probity-review.html', 'w').write(''.join(parts))


if __name__ == '__main__':
    main()
