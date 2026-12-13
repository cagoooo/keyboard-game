# -*- coding: utf-8 -*-
"""產生 favicon 全套與 LINE/FB 分享圖（1200x630）。需要 playwright(chromium)、Pillow、numpy、scipy。
用法：python scripts/make-brand.py <校徽.png>      （校徽用來放進分享圖；不是網站本體的檔案）
輸出：favicon.svg / favicon.ico / apple-touch-icon.png / icons/icon-*.png / og-image.jpg
"""
import sys, io, os, numpy as np
from PIL import Image
from scipy import ndimage
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOGO = sys.argv[1] if len(sys.argv) > 1 else None
PAL = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#8e24aa']

def icon_svg(maskable=False, rounded=True):
    # 64x64：深藍底＋四根彩色琴鍵（第二根被按下去，短一點）
    s = 0.62 if maskable else 1.0
    t = (1 - s) * 32
    rx = 0 if (maskable or not rounded) else 14
    keys = ''
    cols = ['#e53935', '#fdd835', '#43a047', '#1e88e5']
    for i, c in enumerate(cols):
        x = 7.5 + i * 13
        h = 33 if i == 1 else 38
        y = 12 + (3 if i == 1 else 0)
        keys += (f'<rect x="{x}" y="{y}" width="10" height="{h}" rx="3.2" fill="{c}"/>'
                 f'<rect x="{x+1.6}" y="{y+2}" width="2.2" height="{h-9}" rx="1.1" fill="#fff" opacity=".38"/>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
            f'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b4075"/><stop offset="1" stop-color="#22254a"/></linearGradient></defs>'
            f'<rect width="64" height="64" rx="{rx}" fill="url(#g)"/>'
            f'<g transform="translate({t} {t}) scale({s})">{keys}</g></svg>')

def clean_logo(path):
    im = Image.open(path).convert('RGBA')
    a = np.array(im)
    near_white = (a[..., :3] > 235).all(axis=2)
    lab, n = ndimage.label(near_white)
    corner_labels = {lab[0, 0], lab[0, -1], lab[-1, 0], lab[-1, -1]} - {0}
    bg = np.isin(lab, list(corner_labels))
    bg = ndimage.binary_dilation(bg, iterations=1)
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    alpha = ndimage.gaussian_filter(alpha.astype(float), 1.0).astype(np.uint8)
    a[..., 3] = alpha
    out = Image.fromarray(a)
    bbox = out.getbbox()
    return out.crop(bbox)

def og_html(logo_uri):
    keys = ''
    for i, c in enumerate(PAL + ['#e53935']):
        keys += f'<div class="k" style="background:linear-gradient(#fff 55%,{c}33 100%);border-bottom:14px solid {c}"><b style="background:{c}">{[1,2,3,4,5,6,7,1][i]}</b></div>'
    notes = ''.join(
        f'<i style="left:{x}px;top:{y}px;background:{PAL[j%7]}"></i>' for j, (x, y) in enumerate([(52, 22), (176, 88), (300, 8), (424, 120), (548, 52), (672, 14)]))
    pills = ''.join(f'<span style="background:{c}">{t}</span>' for t, c in [('亮燈跟彈', '#e53935'), ('落下音符', '#fb8c00'), ('接力闖關', '#43a047'), ('自己作曲', '#1e88e5')])
    logo = f'<img class="logo" src="{logo_uri}">' if logo_uri else ''
    return f'''<!doctype html><meta charset="utf-8"><style>
*{{box-sizing:border-box;margin:0}}
body{{width:1200px;height:630px;overflow:hidden;font-family:"Microsoft JhengHei","Noto Sans TC",sans-serif;background:linear-gradient(135deg,#fff7e6,#ffe9c7);position:relative}}
.bar{{position:absolute;left:0;top:0;right:0;height:14px;background:linear-gradient(90deg,{','.join(PAL)})}}
.l{{position:absolute;left:64px;top:48px;width:620px}}
.school{{display:flex;align-items:center;gap:16px;font-size:26px;font-weight:700;color:#5c5648}}
.logo{{width:64px;height:64px;object-fit:contain}}
h1{{font-size:132px;line-height:1.05;margin-top:26px;color:#2b2d42;letter-spacing:4px;font-weight:900}}
.sub{{font-size:40px;font-weight:700;color:#e5483f;margin-top:10px}}
.pills{{display:flex;gap:10px;margin-top:30px;flex-wrap:nowrap}}
.pills span{{color:#fff;font-size:24px;font-weight:700;padding:8px 18px;border-radius:999px;white-space:nowrap}}
.desc{{font-size:25px;color:#5c5648;margin-top:24px;font-weight:700}}
.r{{position:absolute;left:720px;top:86px;width:560px;height:480px;transform:rotate(-7deg);transform-origin:0 0}}
.kbd{{position:absolute;left:0;top:200px;display:flex;gap:9px;width:700px}}
.k{{width:70px;height:300px;border-radius:0 0 16px 16px;box-shadow:0 10px 0 #0002;position:relative}}
.k b{{position:absolute;left:50%;bottom:26px;transform:translateX(-50%);width:52px;height:52px;border-radius:50%;color:#fff;font-size:30px;line-height:52px;text-align:center}}
.notes i{{position:absolute;width:44px;height:44px;border-radius:50%;box-shadow:0 6px 0 #0002}}
.notes{{position:absolute;left:0;top:0;width:700px;height:200px}}
.url{{position:absolute;left:64px;bottom:26px;font-size:24px;color:#8a7f66;font-weight:700}}
</style><div class="bar"></div>
<div class="l"><div class="school">{logo}<span>桃園市龍潭區石門國民小學</span></div>
<h1>鍵盤闖關</h1><div class="sub">音樂課互動小遊戲</div>
<div class="pills">{pills}</div><div class="desc">大螢幕就是琴鍵・不怕按錯・全班一起上台</div></div>
<div class="r"><div class="notes">{notes}</div><div class="kbd">{keys}</div></div>
<div class="url">cagoooo.github.io/keyboard-game</div>'''

def main():
    with sync_playwright() as p:
        br = p.chromium.launch()
        def render_svg(svg, size, out_path=None):
            pg = br.new_page(viewport={'width': size, 'height': size}, device_scale_factor=1)
            sized = svg.replace('<svg ', '<svg width="%d" height="%d" ' % (size, size))
            pg.set_content('<body style="margin:0;background:transparent">' + sized + '</body>')
            png = pg.screenshot(omit_background=True, clip={'x': 0, 'y': 0, 'width': size, 'height': size})
            pg.close()
            if out_path:
                open(out_path, 'wb').write(png)
            return png
        open(os.path.join(ROOT, 'favicon.svg'), 'w', encoding='utf-8').write(icon_svg())
        imgs = []
        for s in (16, 32, 48):
            png = render_svg(icon_svg(), s)
            imgs.append(Image.open(io.BytesIO(png)).convert('RGBA'))
        imgs[2].save(os.path.join(ROOT, 'favicon.ico'), format='ICO', sizes=[(16, 16), (32, 32), (48, 48)], append_images=imgs[:2])
        render_svg(icon_svg(rounded=False), 180, os.path.join(ROOT, 'apple-touch-icon.png'))
        for s in (192, 512):
            render_svg(icon_svg(), s, os.path.join(ROOT, 'icons', f'icon-{s}.png'))
            render_svg(icon_svg(maskable=True), s, os.path.join(ROOT, 'icons', f'icon-{s}-maskable.png'))
        # OG
        logo_uri = ''
        if LOGO and os.path.exists(LOGO):
            lg = clean_logo(LOGO).resize((256, 256))
            buf = io.BytesIO(); lg.save(buf, 'PNG')
            import base64
            logo_uri = 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()
        pg = br.new_page(viewport={'width': 1200, 'height': 630}, device_scale_factor=1)
        pg.set_content(og_html(logo_uri)); pg.wait_for_timeout(400)
        png = pg.screenshot(type='png'); pg.close(); br.close()
    Image.open(io.BytesIO(png)).convert('RGB').save(os.path.join(ROOT, 'og-image.jpg'), 'JPEG', quality=88, optimize=True)
    print('done')
main()
