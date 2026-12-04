#!/usr/bin/env python3
"""Write gallery.json, compare.json and planes.json, the manifests read by the 3D viewers.

For each scene in SCENES (page order), reads semantic_meshes/<scene>/meta.json
and keeps the camera (K, cam_to_world, image size) and the legend categories.
compare.json and planes.json do the same for each method of the CAD and plane
comparison frames; the methods of a frame share one world frame and one input image.

    python3 website/scripts/build_gallery.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MESHES = ROOT / "semantic_meshes"
SCENES = [
    "scannet/scene0599_01__000400",
    "scannet/scene0645_02__000100",
    "scannet/scene0665_00__000100",
    "scannet/teaser_scene0549_00__000100",
    "scannet/scene0356_02__000800",
    "phone/kitchen5__kitchen",
    "phone/lab3__office_bankchairs",
    "phone/office3__office",
    "phone/bedroom2__bedroom_hotel",
    "phone/toilet1__bathroom",
]
OURS = ("ours", "CADRoom3D (Ours)", None)
# manifest: (frames as folders under semantic_meshes, methods as (folder, name, citation))
COMPARISONS = {
    "compare.json": ([
        "scannet_compare/scene0474_01__000900",
        "scannet_compare/scene0221_00__000600",
        "scannet_compare/scene0693_00__000600",
        "scannet_compare/scene0025_01__000500",
        "scrream_compare/scene09_full_00__000120",
        "scrream_compare/scene02_full_00__000270",
    ], [
        OURS,
        ("sufleca", "SUFLECA", ("Ejaz et al., 2026", "https://arxiv.org/abs/2607.15058")),
        ("diffcad", "DiffCAD", ("Gao et al., 2024", "https://arxiv.org/abs/2311.18610")),
    ]),
    "planes.json": ([
        "planes_compare/scene0488_00__000500",
        "planes_compare/scene0645_00__001200",
        "planes_compare/scene0086_01__000100",
    ], [
        OURS,
        ("planercnn", "PlaneRCNN", ("Liu et al., 2019", "https://arxiv.org/abs/1812.04072")),
        ("planerectr", "PlaneRecTR++", ("Shi et al., 2025", "https://arxiv.org/abs/2307.13756")),
    ]),
}



def categories(m):
    cats, seen = [], set()
    for it in m["items"]:
        name = it.get("category") or it.get("cls")
        if name not in seen:
            seen.add(name)
            cats.append({"name": name, "colour": it["colour"], "kind": it["kind"]})
    return cats


def scene_entry(rel):
    d = MESHES / rel
    m = json.loads((d / "meta.json").read_text())
    cats = categories(m)
    return {
        "id": d.name,
        "glb": f"semantic_meshes/{rel}/scene.glb",
        "image": f"semantic_meshes/{rel}/image.jpg",
        "width": m["width"], "height": m["height"],
        "K": m["K"], "cam_to_world": m["cam_to_world_opencv"],
        "categories": cats,
    }


def compare_entry(rel, methods):
    metas = {k: json.loads((MESHES / rel / k / "meta.json").read_text()) for k, _, _ in methods}
    m = metas["ours"]
    return {
        "id": Path(rel).name,
        "image": f"semantic_meshes/{rel}/image.jpg",
        "width": m["width"], "height": m["height"],
        "K": m["K"], "cam_to_world": m["cam_to_world_opencv"],
        "methods": [{"key": k, "name": name, "glb": f"semantic_meshes/{rel}/{k}/scene.glb",
                     **({"cite": {"text": cite[0], "url": cite[1]}} if cite else {}),
                     "categories": categories(metas[k])} for k, name, cite in methods],
    }


if __name__ == "__main__":
    out = [scene_entry(rel) for rel in SCENES]
    (ROOT / "gallery.json").write_text(json.dumps(out, indent=1) + "\n")
    print(len(out), "scenes")
    for name, (frames, methods) in COMPARISONS.items():
        out = [compare_entry(rel, methods) for rel in frames]
        (ROOT / name).write_text(json.dumps(out, indent=1) + "\n")
        print(name, len(out), "frames")
