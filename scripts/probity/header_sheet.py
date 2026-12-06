"""Stack each product's header crop above its OCR result for visual checking.

Usage: python3 -I scripts/probity/header_sheet.py probity-draft/<slug>
Writes probity-draft/<slug>/check/headers-NN.png (25 products per sheet).
"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

d = sys.argv[1]
slug = os.path.basename(d.rstrip('/'))
data = json.load(open(os.path.join(os.path.dirname(d.rstrip('/')), slug + '.json')))
os.makedirs(f'{d}/check', exist_ok=True)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 18)
except OSError:
    font = ImageFont.load_default()
prods = data['products']
W = 840
for s in range(0, len(prods), 25):
    rows = []
    for p in prods[s:s + 25]:
        h = Image.open(f"{d}/{p['crop'].replace('crops', 'headers')}").convert('RGB')
        h = h.resize((W, int(h.height * W / h.width)))
        lab = Image.new('RGB', (W, 26), (255, 255, 210) if p['confidence'] == 'high' else (255, 200, 200))
        ImageDraw.Draw(lab).text((6, 3), f"p{p['page']}  NAME={p['name']}  CODE={p['code']}  {p['specs'].get('faces','?')}",
                                fill='black', font=font)
        rows += [h, lab]
    sheet = Image.new('RGB', (W, sum(r.height for r in rows)), 'white')
    y = 0
    for r in rows:
        sheet.paste(r, (0, y)); y += r.height
    sheet.save(f'{d}/check/headers-{s // 25 + 1:02d}.png')
print('sheets in', f'{d}/check')
