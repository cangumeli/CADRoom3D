#!/usr/bin/env python3
"""Write gallery.json, the manifest read by the 3D results gallery.

For each scene in SCENES (page order), reads semantic_meshes/<scene>/meta.json
and keeps the camera (K, cam_to_world, image size) and the legend categories.

    python3 website/scripts/build_gallery.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MESHES = ROOT / "semantic_meshes"
SCENES = [
    "scannet/teaser_scene0549_00__000100",
    "scannet/scene0356_02__000800",
    "scannet/scene0599_01__000400",
    "scannet/scene0645_02__000100",
    "scannet/scene0665_00__000100",
    "phone/kitchen5__kitchen",
    "phone/lab3__office_bankchairs",
    "phone/office3__office",
    "phone/bedroom2__bedroom_hotel",
    "phone/toilet1__bathroom",
]



def scene_entry(rel):
    d = MESHES / rel
    m = json.loads((d / "meta.json").read_text())
    cats, seen = [], set()
    for it in m["items"]:
        name = it.get("category") or it.get("cls")
        if name not in seen:
            seen.add(name)
            cats.append({"name": name, "colour": it["colour"], "kind": it["kind"]})
    return {
        "id": d.name,
        "glb": f"semantic_meshes/{rel}/scene.glb",
        "image": f"semantic_meshes/{rel}/image.jpg",
        "width": m["width"], "height": m["height"],
        "K": m["K"], "cam_to_world": m["cam_to_world_opencv"],
        "categories": cats,
    }


if __name__ == "__main__":
    out = [scene_entry(rel) for rel in SCENES]
    (ROOT / "gallery.json").write_text(json.dumps(out, indent=1) + "\n")
    print(len(out), "scenes")
