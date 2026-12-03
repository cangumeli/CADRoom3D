#!/usr/bin/env python3
"""Build transparent light/dark SVGs of the paper figures (teaser, method) from their PDFs.

Needs poppler's `pdftocairo`. The PDF folder defaults to ../arXiv__CADRoom3D/figures
next to this repo and can be set with FIGURES_DIR.

    python3 website/scripts/build_figures.py
"""
import os
import pathlib
import re
import subprocess
import tempfile

SITE = pathlib.Path(__file__).resolve().parent.parent
FIGS = pathlib.Path(os.environ.get("FIGURES_DIR", SITE.parent.parent / "arXiv__CADRoom3D" / "figures"))
OUT = SITE / "assets"
TEXT = "12.1566"  # poppler's rendering of the text color #1f2430
LIGHT_TEXT = "#eceef2"


def rgb(h):
    h = h.lstrip("#")
    return "rgb(%.4f%%, %.4f%%, %.4f%%)" % tuple(int(h[i:i+2], 16) / 2.55 for i in (0, 2, 4))


def recolor(svg, table):
    for k, v in table.items():
        svg = re.sub(r"rgb\(%s\d*%%, [\d.]+%%, [\d.]+%%\)" % re.escape(k), rgb(v), svg)
    return svg


def to_svg(pdf):
    with tempfile.TemporaryDirectory() as d:
        raw = pathlib.Path(d, "o.svg")
        subprocess.run(["pdftocairo", "-svg", str(pdf), str(raw)], check=True)
        return raw.read_text()


def strip_background(svg):
    svg = re.sub(r'<rect x="-?[\d.]+" y="-?[\d.]+" width="[\d.]+" height="[\d.]+" fill="rgb\(100%, 100%, 100%\)" fill-opacity="1"/>\n?', "", svg, count=1)
    svg = re.sub(r'<path fill-rule="nonzero" fill="rgb\(100%, 100%, 100%\)"[^>]*d="M 0 0\.0976562 L 1024[^>]*/>\n?', "", svg, count=1)
    return re.sub(r'(width|height)="([\d.]+)pt"', r'\1="\2"', svg)


def dark_text(svg, boxes):
    """Light text everywhere, except text groups directly following a pastel box (they keep dark text)."""
    out, keep, depth = [], False, 0
    for line in svg.split("\n"):
        if depth:
            depth += line.count("<g") - line.count("</g>")
            out.append(line)
            continue
        if line.startswith("<g fill=\"rgb(%s" % TEXT):
            if not keep:
                line = line.replace("rgb(%s" % TEXT, "rgb(@L", 1)
            depth = 1
        elif line.startswith("<path") and any('fill="rgb(%s' % b in line for b in boxes) and " C " in line:
            keep = True
        elif line.startswith("<path") or line.startswith("<image") or line.startswith("<use"):
            keep = False
        out.append(line)
    return "\n".join(out)


def build(name, pdf, table, white, boxes=()):
    svg = strip_background(to_svg(FIGS / pdf))
    (OUT / f"{name}-light.svg").write_text(svg)
    d = dark_text(svg, boxes)
    d = re.sub(r"rgb\(@L[\d]*%, [\d.]+%, [\d.]+%\)", rgb(LIGHT_TEXT), d)
    d = recolor(d, table)
    d = d.replace('fill="rgb(100%, 100%, 100%)"', 'fill="%s"' % rgb(white))
    d = re.sub(r'stroke="rgb\(%s\d*%%, [\d.]+%%, [\d.]+%%\)"' % re.escape(TEXT), 'stroke="%s"' % rgb(LIGHT_TEXT), d)
    (OUT / f"{name}-dark.svg").write_text(d)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    common = {"23.9212": "#8d97ab", "18.4310": "#8d97ab"}
    build("teaser", "overview.pdf", {
        "98.4313": "#171a20", "92.5476": "#2a2f3a", "78.8223": "#3d4350",
        "80.3909": "#3d4350", "72.5479": "#555c6b", "36.4700": "#6ea4dc", **common}, white="#1d2129")
    # Method: text on pastel boxes stays dark.
    build("method", "method_diagram_v6.pdf", {"90.1947": "#2a2f3a", "23.9212": "#8d97ab"}, white="#171a20",
          boxes=("80.39", "66.27", "52.54", "79.60"))
    print("done")
