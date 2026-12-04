# CADRoom3D — Project Page

Project page for **CADRoom3D: One Image, Shared Geometry, Structured Rooms**.

## Local preview

The 3D results gallery loads its scenes with `fetch`, so the page must be served over HTTP.
From the repository root:

```bash
python3 -m http.server
```

Then open <http://localhost:8000>.

## Layout

| Path | Contents |
| --- | --- |
| `index.html` (repo root) | Page markup; everything else lives in `website/` |
| `website/css/style.css` | Styles (light and dark themes) |
| `website/js/main.js` | Theme toggle, contents menu, video embed |
| `website/js/gallery.js` | Interactive 3D results viewer ([three.js](https://threejs.org)) |
| `website/gallery.json` | Scene manifest for the viewer (generated; paths relative to `website/`) |
| `website/semantic_meshes/` | Per-scene GLB mesh, input image and metadata |
| `website/assets/` | Figures and video cover |
| `website/scripts/` | Generators for `gallery.json`, the figures and the icons (not deployed) |

## Regenerating content

```bash
python3 website/scripts/build_gallery.py        # gallery.json from semantic_meshes/*/meta.json
python3 website/scripts/build_figures.py        # teaser/method SVGs (needs pdftocairo, FIGURES_DIR)
python3 website/scripts/build_slide_figures.py  # multi-hypothesis/retrieval figures (needs VIDEO_DIR)
python3 website/scripts/build_favicon.py        # favicons from the teaser's CAD Retrieval panel
```

The SCRREAM comparison meshes (`semantic_meshes/scrream_compare/`) are decimated copies of
`semantic_meshes_v3/scrream_compare/` (about 200k to 50k triangles per object), to keep each frame under 10 MB:

```bash
python3 website/scripts/simplify_glb.py <src scene.glb> <dst scene.glb> 50000   # needs numpy, fast_simplification
```

The figure scripts read sources from sibling folders of this repository by default
(`../arXiv__CADRoom3D/figures`, `../video`); override them with the environment variables above.

## Deployment

Pushing to `main` deploys the site with GitHub Actions (`.github/workflows/pages.yml`).
In the repository settings, set **Pages → Source** to **GitHub Actions**.
