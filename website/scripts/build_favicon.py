#!/usr/bin/env python3
"""Build the site icons from the teaser's CAD Retrieval panel.

The retrieved CAD (the table marked green in the teaser) is cut out of assets/teaser-light.svg
and drawn on a light CAD tile inside the same green selection frame.

    python3 website/scripts/build_favicon.py
"""
import base64
import io
import pathlib
import re

from PIL import Image, ImageDraw

SITE = pathlib.Path(__file__).resolve().parent.parent
TEASER = SITE / "assets" / "teaser-light.svg"
OUT = SITE / "assets"

# Embedded images of the teaser, in document order: the retrieved CAD's mask, then its colors.
CAD_MASK, CAD_RGB = 19, 20

GREEN = "#2e9e4f"  # the teaser's selection frame
TILE = "#f3f4f6"   # the figures' CAD tile
PAGE = "#fbfbfa"   # the page's light background
W = 1024


def retrieved_cad():
    svg = TEASER.read_text()
    images = [base64.b64decode(b) for b in re.findall(r'href="data:image/\w+;base64,([^"]+)"', svg)]
    cad = Image.open(io.BytesIO(images[CAD_RGB])).convert("RGBA")
    cad.putalpha(Image.open(io.BytesIO(images[CAD_MASK])).convert("L"))
    return cad.crop(cad.getchannel("A").getbbox())


def icon(cad, inset, page_bg):
    im = Image.new("RGBA", (W, W), page_bg or (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    m = round(W * inset)
    border = round(W * 0.085)
    d.rounded_rectangle((m, m, W - 1 - m, W - 1 - m), radius=round(W * 0.22), fill=GREEN)
    b = m + border
    d.rounded_rectangle((b, b, W - 1 - b, W - 1 - b), radius=round(W * 0.15), fill=TILE)
    s = (W - 2 * b) * 0.8 / max(cad.size)
    c = cad.resize((round(cad.width * s), round(cad.height * s)), Image.LANCZOS)
    im.alpha_composite(c, ((W - c.width) // 2, (W - c.height) // 2))
    return im


def save(im, name, size):
    im.resize((size, size), Image.LANCZOS).save(OUT / name, optimize=True)
    print(OUT / name, size)


if __name__ == "__main__":
    cad = retrieved_cad()
    favicon = icon(cad, inset=0, page_bg=None)
    save(favicon, "favicon-32.png", 32)
    save(favicon, "favicon-192.png", 192)
    save(icon(cad, inset=0.07, page_bg=PAGE).convert("RGB"), "apple-touch-icon.png", 180)
