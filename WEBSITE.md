# CADRoom3D — Project Page

Project page for **CADRoom3D: One Image, Shared Geometry, Structured Rooms**.

## Local preview

The 3D results gallery loads its scenes with `fetch`, so the page must be served over HTTP:

```bash
python3 -m http.server
```

Then open <http://localhost:8000>.

## Layout

| Path | Contents |
| --- | --- |
| `index.html` | Page markup |
| `css/style.css` | Styles (light and dark themes) |
| `js/main.js` | Theme toggle, contents menu, video embed |
| `js/gallery.js` | Interactive 3D results viewer ([three.js](https://threejs.org)) |
| `gallery.json` | Scene manifest for the viewer (generated) |
| `semantic_meshes/` | Per-scene GLB mesh, input image and metadata |
| `assets/` | Figures and video cover |
| `scripts/` | Generators for `gallery.json` and the figures |

## Regenerating content

```bash
python3 scripts/build_gallery.py        # gallery.json from semantic_meshes/*/meta.json
python3 scripts/build_figures.py        # teaser/method SVGs (needs pdftocairo, FIGURES_DIR)
python3 scripts/build_slide_figures.py  # multi-hypothesis/retrieval figures (needs VIDEO_DIR)
```

The figure scripts read sources from sibling folders of this repository by default
(`../arXiv__CADRoom3D/figures`, `../video`); override them with the environment variables above.

## Deployment

Pushing to `main` deploys the site with GitHub Actions (`.github/workflows/pages.yml`).
In the repository settings, set **Pages → Source** to **GitHub Actions**.
