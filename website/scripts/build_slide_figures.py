#!/usr/bin/env python3
"""Build light/dark figures of the video's multi-hypothesis and retrieval slides.

Runs the slides' compose scripts (video/scripts/compose_{multihyp,retrieval}.py) and keeps
their last frame, with the page background and, in dark mode, vector colors mapped through
DARK. The video folder defaults to ../video next to this repo and can be set with VIDEO_DIR.

    SLIDE_SCALE=2 ../video/.venv/bin/python website/scripts/build_slide_figures.py [multihyp] [retrieval]
"""
import importlib
import os
import pathlib
import sys
import tempfile
import types

import numpy as np
from PIL import Image, ImageDraw

SITE = pathlib.Path(__file__).resolve().parent.parent
VIDEO = pathlib.Path(os.environ.get("VIDEO_DIR", SITE.parent.parent / "video"))
OUT = SITE / "assets"
sys.path.insert(0, str(VIDEO / "scripts"))

BG = {"light": "#fbfbfa", "dark": "#0f1115"}  # the page's --bg
DARK = {  # slide color -> dark-mode color
    "#1f2430": "#eceef2", "#5a6170": "#9aa1ae", "#7a8090": "#8d97ab", "#9aa3b2": "#4a5160",
    "#2a2f3a": "#8d97ab", "#f3f4f6": "#262a33", "#f4f5f7": "#262a33", "#8a909c": "#6b7280",
    "#d5d8de": "#3d4350",
}
DARK_PANEL = "#171a20"  # white boxes in dark mode
SLIDES = {
    "multihyp": ("compose_multihyp", VIDEO / "slide004_multihyp" / "assets", []),
    "retrieval": ("compose_retrieval", VIDEO / "slide005_retrieval" / "assets", ["--only", "obj1", "--input-w", "190"]),
}

_Draw = ImageDraw.Draw


class ThemedDraw:
    """ImageDraw proxy that maps fill / outline colors through the dark table."""

    def __init__(self, im, mode=None):
        self._d = _Draw(im, mode)

    def __getattr__(self, name):
        fn = getattr(self._d, name)
        if not callable(fn):
            return fn

        def call(*a, **kw):
            for k in ("fill", "outline"):
                c = kw.get(k)
                if isinstance(c, str):
                    c = c.lower()
                    if c in DARK:
                        kw[k] = DARK[c]
                    elif c in ("#ffffff", "white") and name in ("rounded_rectangle", "rectangle"):
                        kw[k] = DARK_PANEL
            return fn(*a, **kw)
        return call


def hex01(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


def render(name, theme, scratch):
    mod_name, assets, extra = SLIDES[name]
    ImageDraw.Draw = ThemedDraw if theme == "dark" else _Draw
    for m in [m for m in sys.modules if m.startswith("compose_")]:
        del sys.modules[m]  # re-import so the patched ImageDraw is picked up
    mod = importlib.import_module(mod_name)
    bg = hex01(BG[theme])

    def ones(shape, *a, **kw):
        arr = np.ones(shape, *a, **kw)
        if len(shape) == 3 and shape[2] == 3:
            arr[:] = bg
        return arr
    mod.np = types.SimpleNamespace(**{k: getattr(np, k) for k in dir(np) if not k.startswith("__")})
    mod.np.ones = ones
    out = scratch / f"{name}_{theme}"
    sys.argv = [mod_name, "--assets", str(assets), "--out", str(out), "--title", "", "--fps", "1", *extra]
    mod.main()
    ImageDraw.Draw = _Draw
    return Image.open(out.with_suffix(".png")).convert("RGB")


def crop_box(im, bg, pad):
    a = np.abs(np.asarray(im, np.float32) / 255 - hex01(bg)).max(-1) > 0.02
    ys, xs = np.nonzero(a)
    return (max(xs.min() - pad, 0), max(ys.min() - pad, 0), min(xs.max() + pad, im.width), min(ys.max() + pad, im.height))


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as d:
        for name in sys.argv[1:] or list(SLIDES):
            ims = {t: render(name, t, pathlib.Path(d)) for t in BG}
            box = crop_box(ims["light"], BG["light"], pad=ims["light"].width // 160)
            for t, im in ims.items():
                im = im.crop(box)
                if im.width > 2400:
                    im = im.resize((2400, round(im.height * 2400 / im.width)), Image.LANCZOS)
                im.save(OUT / f"{name}-{t}.webp", quality=88, method=6)
                print(OUT / f"{name}-{t}.webp", im.size)
