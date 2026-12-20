#!/usr/bin/env python3
"""Regenerate the PNG app icons from the same design as icon.svg.

Install prompts need raster icons (192px + 512px, plus a maskable variant
with safe-zone padding, plus an opaque Apple touch icon); an SVG alone is
not enough on every platform. Requires Pillow:  pip install Pillow
Usage:  python3 scripts/generate-icons.py
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
S = 4  # supersample factor; design space is 512x512 like icon.svg


def scaled(points):
    return [(x * S, y * S) for x, y in points]


def draw_design(size=512):
    """The icon.svg design (calendar + shield) on a transparent canvas."""
    img = Image.new("RGBA", (size * S, size * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, 512 * S - 1, 512 * S - 1], radius=96 * S, fill="#14532d")
    # calendar body + header
    d.rounded_rectangle([96 * S, 120 * S, 416 * S, 420 * S], radius=28 * S, fill="#ffffff")
    d.rounded_rectangle([96 * S, 120 * S, 416 * S, 204 * S], radius=28 * S, fill="#16a34a")
    d.rectangle([96 * S, 176 * S, 416 * S, 204 * S], fill="#16a34a")
    # binder rings
    for x in (152, 332):
        d.rounded_rectangle([x * S, 88 * S, (x + 28) * S, 160 * S], radius=14 * S, fill="#bbf7d0")
    # day dots + one red "expiring" dot
    for cx, cy in [(160, 262), (226, 262), (292, 262), (160, 328), (226, 328)]:
        d.ellipse([(cx - 17) * S, (cy - 17) * S, (cx + 17) * S, (cy + 17) * S], fill="#cbd5c0")
    d.ellipse([(358 - 19) * S, (262 - 19) * S, (358 + 19) * S, (262 + 19) * S], fill="#dc2626")
    # shield (white outline, then green fill inset)
    shield = [(330, 300), (394, 276), (458, 300), (458, 352)]
    shield += [(394 + 64 * (1 - ((y - 352) / 96) ** 2) ** 0.5, y) for y in range(360, 449, 8)]
    shield += [(394, 448)]
    shield += [(394 - 64 * (1 - ((y - 352) / 96) ** 2) ** 0.5, y) for y in range(440, 351, -8)]
    d.polygon(scaled(shield), fill="#ffffff")
    inner = [(394 + (x - 394) * 0.86, 362 + (y - 362) * 0.86) for x, y in shield]
    d.polygon(scaled(inner), fill="#14532d")
    # check mark
    d.line(scaled([(362, 356), (384, 378), (426, 332)]), fill="#ffffff", width=16 * S, joint="curve")
    for cx, cy in [(362, 356), (384, 378), (426, 332)]:
        d.ellipse([(cx - 8) * S, (cy - 8) * S, (cx + 8) * S, (cy + 8) * S], fill="#ffffff")
    return img


def save(img, name, size):
    img.resize((size, size), Image.LANCZOS).save(ROOT / name)
    print("wrote", name, f"{size}x{size}")


def main():
    design = draw_design()
    save(design, "icon-192.png", 192)
    save(design, "icon-512.png", 512)
    # Maskable: full-bleed background, artwork inside the ~80% safe zone.
    maskable = Image.new("RGBA", (512 * S, 512 * S), "#14532d")
    inset = int(512 * S * 0.78)
    art = design.resize((inset, inset), Image.LANCZOS)
    off = (512 * S - inset) // 2
    maskable.alpha_composite(art, (off, off))
    save(maskable, "icon-maskable-512.png", 512)
    # Apple touch icon: opaque square (iOS applies its own corner rounding).
    apple = Image.new("RGBA", (512 * S, 512 * S), "#14532d")
    apple.alpha_composite(design, (0, 0))
    save(apple.convert("RGB"), "apple-touch-icon.png", 180)


if __name__ == "__main__":
    main()
