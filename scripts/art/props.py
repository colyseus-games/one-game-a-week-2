"""Recolors trees, rocks and props from Kenney's Nature Kit 2.1 (CC0) and smooths them so outlines have no gaps.

Run: uv run --python 3.13 --with bpy scripts/art/props.py "<folder with the kit's .glb files>"
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from common import *  # noqa: E402,F403

# our name: (file, height in meters)
PROPS = {
    "treeA": ("tree_fat", 4.2), "treeB": ("tree_oak", 4.6),
    "rockA": ("rock_largeA", 0.8), "rockB": ("rock_largeC", 0.8),
    "stump": ("stump_roundDetailed", 0.75), "mushroom": ("mushroom_redTall", 1.5),
    "bush": ("plant_bushLarge", 0.7), "grass": ("grass_large", 0.45), "lily": ("lily_large", 0.18), "log": ("log", 0.6),
}
# by what the kit calls its materials
COLORS = [("inner", "E0A458"), ("leaf", "4FA653"), ("grass", "5FB548"), ("wood", DIRT), ("dirt", "8A86A8"),  # what rocks are made of
          ("red", PINK), ("white", CREAM), ("_def", CREAM)]

for name, (file, height) in PROPS.items():
    reset()
    bpy.ops.import_scene.gltf(filepath=os.path.join(sys.argv[-1], file + ".glb"))
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    whole = bmesh.new()
    materials = []
    for node in meshes:
        bm = bmesh.new()
        bm.from_mesh(node.data)
        bm.transform(node.matrix_world)
        for face in bm.faces:
            old = node.data.materials[face.material_index].name.lower()
            color = next((c for key, c in COLORS if key in old), None)
            print(name, "material", old, "->", color)
            if color is None:
                color = CREAM
            if (old, color) not in materials:
                materials.append((old, color))
            face.material_index = materials.index((old, color))
        temp = bpy.data.meshes.new("temp")
        bm.to_mesh(temp)
        whole.from_mesh(temp)
    bmesh.ops.remove_doubles(whole, verts=whole.verts, dist=0.0005)
    zs = [v.co.z for v in whole.verts]
    xs = [v.co.x for v in whole.verts]
    ys = [v.co.y for v in whole.verts]
    size = height / (max(zs) - min(zs))
    for v in whole.verts:
        v.co = ((v.co.x - (min(xs) + max(xs)) / 2) * size, (v.co.y - (min(ys) + max(ys)) / 2) * size, (v.co.z - min(zs)) * size)
    for face in whole.faces:
        face.smooth = True
    reset()
    mesh = bpy.data.meshes.new(name)
    whole.to_mesh(mesh)
    for old, color in materials:
        mesh.materials.append(material(old, color))
    bpy.context.collection.objects.link(bpy.data.objects.new("Body", mesh))
    export(name)
