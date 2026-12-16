#!/usr/bin/env python3
"""PetForge icon generator. Copyright (c) A.R.J. All rights reserved.
Flat 2D artwork: glossy black frame (transparent outside, black only
inside), shiny gold paw print whose main pad is a glossy red heart,
and a small gold collar tag. No white anywhere."""
import math, os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLACK = (11, 11, 15, 255)
PANEL = (20, 20, 29, 255)
GOLD = (212, 175, 55, 255)
GOLD_L = (245, 214, 110, 255)
GOLD_D = (146, 112, 28, 255)
RED = (217, 4, 41, 255)
RED_D = (140, 2, 27, 255)
S = 1024  # supersample canvas

def heart_points(cx, cy, w, h, n=90):
    pts = []
    for i in range(n + 1):
        t = 2 * math.pi * i / n
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((cx + x / 32 * w, cy - y / 34 * h))
    return pts

def draw_icon(size, maskable=False):
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # Frame: maskable keeps everything inside the central safe circle.
    inset = S * 0.035
    box = [inset, inset, S - inset, S - inset]
    radius = (S - 2 * inset) * 0.235
    d.rounded_rectangle(box, radius=radius, fill=BLACK,
                        outline=GOLD, width=int(S * 0.026))
    inner = inset + S * 0.045
    d.rounded_rectangle([inner, inner, S - inner, S - inner],
                        radius=radius * 0.82, fill=PANEL,
                        outline=GOLD_D, width=int(S * 0.008))
    # Gloss sweep (flat translucent gold, top-left) inside frame only.
    gloss = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(gloss)
    gd.polygon([(inner, inner), (S * 0.62, inner), (S * 0.30, S * 0.52),
                (inner, S * 0.52)], fill=(245, 214, 110, 26))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [inner, inner, S - inner, S - inner], radius=radius * 0.82, fill=255)
    img.paste(Image.composite(gloss, Image.new("RGBA", (S, S), (0, 0, 0, 0)), mask),
              (0, 0), Image.composite(gloss, Image.new("RGBA", (S, S), (0, 0, 0, 0)), mask))
    d = ImageDraw.Draw(img)

    cx = S / 2
    # Collar arc behind the paw (gold band with red center stripe).
    arc_box = [cx - S * 0.335, S * 0.16, cx + S * 0.335, S * 0.83]
    d.arc(arc_box, start=18, end=162, fill=GOLD, width=int(S * 0.052))
    d.arc(arc_box, start=18, end=162, fill=RED, width=int(S * 0.020))

    # Paw toes: four bold gold ellipses, angled outward.
    toes = [  # (cx, cy, w, h, angle)
        (0.295, 0.455, 0.150, 0.205, -24),
        (0.425, 0.330, 0.158, 0.225, -8),
        (0.575, 0.330, 0.158, 0.225, 8),
        (0.705, 0.455, 0.150, 0.205, 24),
    ]
    for (tx, ty, tw, th, ang) in toes:
        wpx, hpx = int(tw * S * 1.6), int(th * S * 1.6)
        toe = Image.new("RGBA", (wpx, hpx), (0, 0, 0, 0))
        td = ImageDraw.Draw(toe)
        td.ellipse([(wpx - tw * S) / 2, (hpx - th * S) / 2,
                    (wpx + tw * S) / 2, (hpx + th * S) / 2],
                   fill=GOLD, outline=BLACK, width=int(S * 0.012))
        td.ellipse([wpx / 2 - tw * S * 0.22, hpx / 2 - th * S * 0.34,
                    wpx / 2 + tw * S * 0.05, hpx / 2 - th * S * 0.08],
                   fill=GOLD_L)
        toe = toe.rotate(ang, resample=Image.BICUBIC, expand=False)
        img.alpha_composite(toe, (int(tx * S - wpx / 2), int(ty * S - hpx / 2)))
    d = ImageDraw.Draw(img)

    # Main pad: glossy red heart with gold outline.
    pts = heart_points(cx, S * 0.615, S * 0.475, S * 0.44)
    d.polygon(pts, fill=RED, outline=GOLD_L, width=int(S * 0.016))
    # Heart gloss highlight (pale gold, never white).
    d.ellipse([cx - S * 0.145, S * 0.475, cx - S * 0.055, S * 0.555],
              fill=(245, 214, 110, 235))
    # Collar tag: gold disc with red paw dot, hanging below heart.
    tx, ty, tr = cx, S * 0.838, S * 0.050
    d.ellipse([tx - tr, ty - tr, tx + tr, ty + tr], fill=GOLD,
              outline=BLACK, width=int(S * 0.010))
    d.ellipse([tx - tr * 0.42, ty - tr * 0.42, tx + tr * 0.42, ty + tr * 0.42],
              fill=RED_D)
    if maskable:
        # Whole framed icon scaled into the maskable safe circle so no
        # part of the frame or artwork is ever cropped by a launcher.
        scaled = img.resize((int(S * 0.80), int(S * 0.80)), Image.LANCZOS)
        canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        canvas.alpha_composite(scaled, (int(S * 0.10), int(S * 0.10)))
        img = canvas
    return img.resize((size, size), Image.LANCZOS)

def save(img, name):
    img.save(os.path.join(ROOT, name))
    print(name, img.size)

if __name__ == "__main__":
    save(draw_icon(1024), "icon-1024.png")
    save(draw_icon(512), "icon-512.png")
    save(draw_icon(192), "icon-192.png")
    save(draw_icon(180), "apple-touch-icon.png")
    save(draw_icon(512, maskable=True), "icon-maskable-512.png")
    ico = draw_icon(256)
    ico.save(os.path.join(ROOT, "favicon.ico"),
             sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print("favicon.ico")

    # ---- framing proof: masks + small sizes on dark/checker backgrounds ----
    base = draw_icon(512)
    maskable = draw_icon(512, maskable=True)
    cell, pad, label_h = 300, 24, 44
    cols, rows = 4, 3
    W = cols * cell + (cols + 1) * pad
    H = rows * (cell + label_h) + (rows + 1) * pad
    sheet = Image.new("RGBA", (W, H), (24, 22, 30, 255))
    sd = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 27)
    except Exception:
        font = ImageFont.load_default()

    def checker(size):
        c = Image.new("RGBA", (size, size), (52, 48, 62, 255))
        cd = ImageDraw.Draw(c)
        step = size // 10
        for y in range(10):
            for x in range(10):
                if (x + y) % 2:
                    cd.rectangle([x * step, y * step, (x + 1) * step, (y + 1) * step],
                                 fill=(34, 31, 42, 255))
        return c

    def masked(icon, shape, size):
        ic = icon.resize((size, size), Image.LANCZOS)
        m = Image.new("L", (size, size), 0)
        md = ImageDraw.Draw(m)
        if shape == "circle":
            md.ellipse([0, 0, size, size], fill=255)
        elif shape == "squircle":
            md.rounded_rectangle([0, 0, size, size], radius=int(size * 0.38), fill=255)
        else:
            md.rounded_rectangle([0, 0, size, size], radius=int(size * 0.22), fill=255)
        bg = checker(size)
        bg.paste(ic, (0, 0), ic)
        out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        out.paste(bg, (0, 0), m)
        return out

    items = [
        ("Full icon", None), ("Circle mask", "circle"),
        ("Squircle mask", "squircle"), ("Rounded mask", "rounded"),
        ("Maskable circle", "maskable-circle"),
        ("Maskable squircle", "maskable-squircle"),
        ("96 px", 96), ("64 px", 64),
        ("48 px", 48), ("32 px", 32),
        ("On dark", "dark"), ("On gold", "gold"),
    ]
    for i, (label, kind) in enumerate(items):
        r, c = divmod(i, cols)
        x = pad + c * (cell + pad)
        y = pad + r * (cell + label_h + pad)
        if kind is None:
            bg = checker(cell); bg.paste(base.resize((cell, cell), Image.LANCZOS), (0, 0),
                                         base.resize((cell, cell), Image.LANCZOS))
            sheet.paste(bg, (x, y))
        elif kind in ("circle", "squircle", "rounded"):
            sheet.paste(masked(base, kind, cell), (x, y),
                        masked(base, kind, cell))
        elif kind == "maskable-circle":
            m = masked(maskable, "circle", cell); sheet.paste(m, (x, y), m)
        elif kind == "maskable-squircle":
            m = masked(maskable, "squircle", cell); sheet.paste(m, (x, y), m)
        elif isinstance(kind, int):
            bg = checker(cell)
            small = base.resize((kind, kind), Image.LANCZOS)
            # show actual pixels enlarged with NEAREST in a corner box too
            bg.paste(small, ((cell - kind) // 2, (cell - kind) // 2), small)
            sheet.paste(bg, (x, y))
        elif kind == "dark":
            bg = Image.new("RGBA", (cell, cell), (11, 11, 15, 255))
            ic = base.resize((cell, cell), Image.LANCZOS)
            bg.paste(ic, (0, 0), ic); sheet.paste(bg, (x, y))
        elif kind == "gold":
            bg = Image.new("RGBA", (cell, cell), (146, 112, 28, 255))
            ic = base.resize((cell, cell), Image.LANCZOS)
            bg.paste(ic, (0, 0), ic); sheet.paste(bg, (x, y))
        sd.text((x + cell // 2, y + cell + 8), label, fill=GOLD_L,
                font=font, anchor="ma")
    sheet.convert("RGB").save(os.path.join(ROOT, "docs", "icon-framing.png"))
    print("docs/icon-framing.png", sheet.size)
