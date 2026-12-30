"""Small modelling kit: parts made of lathes, balls and tubes, with smooth normals so ink outlines have no gaps.

Blender is Z up and exports to glTF's Y up, so models face -Y here and +Z in the game. Units are meters.
Materials are only a name and a flat color: src/client/models.ts turns them into toon materials.
"""
import math
import os

import bpy  # first: bmesh and mathutils only exist once it's loaded
import bmesh
from mathutils import Matrix, Vector

OUT = os.path.join(os.path.dirname(__file__), "../../public/assets")

INK, GRASS, DIRT, SWAMP = "1E1430", "7BC950", "9A6240", "2F6F73"
FIRE, WATER, FROST, LIFE = "FF6B2C", "2E9BFF", "B8F3FF", "5DFF8F"
PURPLE, GOLD, PINK, CREAM = "8E44EC", "FFC933", "FF5FA2", "F4F1E8"


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def material(name, color):
    found = bpy.data.materials.get(name)
    if found:
        return found
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    rgb = [linear(int(color[i:i + 2], 16) / 255) for i in (0, 2, 4)]
    shader = next(n for n in made.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Roughness"].default_value = 1
    return made


class Part:
    """One node of the model. `pivot` is the point the game moves, turns and squashes it around.

    It moves along with its `parent`, which has to be built first. Points and pivots are always in the model's own space."""

    def __init__(self, name, pivot=(0, 0, 0), parent=None):
        self.name, self.pivot, self.parent, self.bm, self.materials = name, Vector(pivot), parent, bmesh.new(), []

    def _slot(self, mat):
        if mat not in self.materials:
            self.materials.append(mat)
        return self.materials.index(mat)

    def _skin(self, rings, mat, closed_ends=True):
        """Joins rings of points. A ring of one point is a pole."""
        slot, bm = self._slot(mat), self.bm
        rows = [[bm.verts.new(p) for p in ring] for ring in rings]
        faces = []
        for a, b in zip(rows, rows[1:]):
            n = max(len(a), len(b))
            for i in range(n):
                j = (i + 1) % n
                corners = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
                corners = list(dict.fromkeys(corners))
                if len(corners) > 2:
                    faces.append(bm.faces.new(corners))
        if closed_ends:
            for row in (rows[0], rows[-1]):
                if len(row) > 2:
                    faces.append(bm.faces.new(row))
        for face in faces:
            face.material_index, face.smooth = slot, True
        bmesh.ops.recalc_face_normals(bm, faces=faces)
        return self

    def lathe(self, profile, mat, at=(0, 0, 0), turn=None, scale=(1, 1, 1), seg=20, bend=None):
        """Spins (radius, height) pairs around Z, then bends, scales, turns and moves the result."""
        turn = turn or Matrix.Identity(3)
        rings = []
        for r, z in profile:
            ring = [(0, 0, z)] if r == 0 else [
                (r * math.cos(i / seg * math.tau), r * math.sin(i / seg * math.tau), z) for i in range(seg)]
            ring = [bend(Vector(p)) if bend else Vector(p) for p in ring]
            rings.append([turn @ Vector((p.x * scale[0], p.y * scale[1], p.z * scale[2])) + Vector(at) for p in ring])
        return self._skin(rings, mat)

    def ball(self, at, radius, mat, scale=(1, 1, 1), turn=None, seg=16):
        rows = max(4, seg // 2)
        profile = [(0, -radius)] + [
            (radius * math.sin(k / rows * math.pi), -radius * math.cos(k / rows * math.pi)) for k in range(1, rows)] + [(0, radius)]
        return self.lathe(profile, mat, at, turn, scale, seg)

    def tube(self, points, radii, mat, seg=10):
        """A rounded tube along points, with one radius per point."""
        points = [Vector(p) for p in points]
        rings, side = [], None
        for i, (p, r) in enumerate(zip(points, radii)):
            along = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
            if side is None:
                side = along.orthogonal().normalized()
            side = (side - along * side.dot(along)).normalized()
            up = along.cross(side)
            ends = {0: (-0.7, 0.65), len(points) - 1: (0.7, 0.65)}
            ring = lambda q, s: [q + (side * math.cos(k / seg * math.tau) + up * math.sin(k / seg * math.tau)) * r * s for k in range(seg)]
            if i == 0:
                rings.append([p - along * r])
                rings.append(ring(p - along * r * 0.7, 0.7))
            rings.append(ring(p, 1))
            if i == len(points) - 1:
                rings.append(ring(p + along * r * 0.7, 0.7))
                rings.append([p + along * r])
        return self._skin(rings, mat)

    def build(self):
        mesh = bpy.data.meshes.new(self.name)
        bmesh.ops.translate(self.bm, verts=self.bm.verts, vec=-self.pivot)
        self.bm.to_mesh(mesh)
        for mat in self.materials:
            mesh.materials.append(material(*mat))
        node = bpy.data.objects.new(self.name, mesh)
        node.location = self.pivot - (self.parent.pivot if self.parent else Vector())
        bpy.context.collection.objects.link(node)
        if self.parent:
            node.parent = self.parent.node
        self.node = node
        return self


def tilt(x=0, y=0, z=0):
    """A turn in degrees around each axis."""
    return (Matrix.Rotation(math.radians(z), 3, "Z") @ Matrix.Rotation(math.radians(y), 3, "Y")
            @ Matrix.Rotation(math.radians(x), 3, "X"))


def export(name):
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, name + ".glb"), export_format="GLB", export_texcoords=False, export_yup=True,
        export_animations=False, export_cameras=False, export_lights=False)
