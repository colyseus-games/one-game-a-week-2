"""Summoned friends, and scenery that falls to pieces: every part is a node, and the game throws the parts around when it breaks.

Run: uv run --python 3.13 --with bpy scripts/art/island.py [name ...]"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from common import *  # noqa: E402,F403

ink = ("ink", INK)
white = ("white", "FFFFFF")
bone = ("bone", CREAM)
stone, pale, moss = ("stone", "8A86A8"), ("pale_stone", "B3AFCB"), ("moss", GRASS)
plank, dark = ("plank", "B9804F"), ("dark_wood", "7C4D33")


def limbs(names, build):
    for side, name in names:
        build(side, name)


HANDS, FEET = ((1, "HandL"), (-1, "HandR")), ((1, "FootL"), (-1, "FootR"))


def bones():
    """1.25 m: a skeleton with a big head and a bigger grin."""
    body = Part("Body", (0, 0, 0.3))
    body.tube([(0, 0.02, 0.3), (0, 0.04, 0.5), (0, 0.02, 0.72)], [0.06, 0.05, 0.05], bone, 8)
    body.ball((0, 0, 0.32), 0.13, bone, (1.3, 0.9, 0.7), seg=12)
    for z, w in ((0.46, 0.15), (0.56, 0.18), (0.66, 0.17)):
        body.tube([(-w, 0.02, z), (-w * 0.6, -0.12, z - 0.02), (0, -0.15, z - 0.02), (w * 0.6, -0.12, z - 0.02), (w, 0.02, z)], [0.03, 0.035, 0.035, 0.035, 0.03], bone, 8)
    body.build()
    head = Part("Head", (0, 0, 0.78), body)
    head.ball((0, 0, 1.02), 0.27, bone, (1, 0.95, 0.92), seg=20)
    head.ball((0, -0.08, 0.87), 0.15, bone, (1, 0.9, 0.5), seg=14)
    for side in (-1, 1):
        head.ball((side * 0.105, -0.215, 1.02), 0.085, ink, (1, 0.6, 1.1), seg=12)
        head.ball((side * 0.105, -0.262, 1.02), 0.035, ("glow_soul", "B98CFF"), seg=8)
    head.ball((0, -0.25, 0.92), 0.035, ink, (0.8, 0.5, 1.2), seg=8)
    head.build()
    jaw = Part("Jaw", (0, 0, 0.86), head)  # it never stops rattling
    jaw.ball((0, -0.12, 0.8), 0.16, bone, (1, 0.9, 0.5), seg=14)
    jaw.tube([(-0.11, -0.22, 0.83), (0, -0.265, 0.82), (0.11, -0.22, 0.83)], [0.02, 0.028, 0.02], ink, 8)
    jaw.build()

    def hand(side, name):
        part = Part(name, (side * 0.2, 0, 0.68), body)
        part.tube([(side * 0.21, 0, 0.68), (side * 0.32, -0.04, 0.52), (side * 0.36, -0.14, 0.42)], [0.05, 0.035, 0.045], bone, 8)
        part.ball((side * 0.37, -0.2, 0.4), 0.09, bone, seg=10)
        if side < 0:  # the club is a bone too
            part.tube([(-0.37, -0.2, 0.36), (-0.38, -0.36, 0.72)], [0.045, 0.05], ("old_bone", "D9C9A0"), 8)
            for x in (-0.44, -0.32):
                part.ball((x, -0.38, 0.78), 0.08, ("old_bone", "D9C9A0"), seg=10)
        part.build()
    limbs(HANDS, hand)

    def foot(side, name):
        part = Part(name, (side * 0.1, 0, 0.28))
        part.tube([(side * 0.1, 0, 0.27), (side * 0.12, 0, 0.09)], [0.045, 0.04], bone, 8)
        part.ball((side * 0.12, -0.06, 0.05), 0.075, bone, (1, 1.6, 0.6), seg=10)
        part.build()
    limbs(FEET, foot)


def toad():
    """1.7 m: a very large toad with a napkin and a plan."""
    hide, belly = ("toad_hide", "5FA83F"), ("toad_belly", "F0E3A0")
    body = Part("Body", (0, 0, 0.2))
    body.lathe([(0, 0.12), (0.62, 0.14), (0.92, 0.42), (0.95, 0.72), (0.78, 1.05), (0.42, 1.25), (0, 1.3)], hide, scale=(1, 0.92, 1), seg=26)
    body.ball((0, -0.24, 0.5), 0.68, belly, (1, 0.98, 0.68), seg=20)
    body.tube([(-0.62, -0.62, 0.98), (-0.34, -0.8, 0.88), (0, -0.86, 0.86), (0.34, -0.8, 0.88), (0.62, -0.62, 0.98)], [0.03, 0.06, 0.07, 0.06, 0.03], ink, 8)
    for x, y, z, r in ((0.6, 0.42, 0.9, 0.13), (-0.5, 0.5, 0.98, 0.15), (0.1, 0.72, 0.85, 0.14), (-0.75, 0.2, 0.6, 0.1)):
        body.ball((x, y, z), r, ("toad_wart", "3F7F35"), seg=10)
    body.build()
    napkin = Part("Scarf", (0, -0.86, 0.8), body)
    napkin.lathe([(0.05, 0), (0.2, -0.12), (0.3, -0.42), (0, -0.46)], ("napkin", PINK), at=(0, -0.88, 0.8), scale=(1, 0.22, 1), turn=tilt(x=-8), seg=12)
    napkin.build()
    stare = Part("Eyes", (0, -0.25, 1.15), body)
    for side in (-1, 1):
        stare.ball((side * 0.42, -0.25, 1.3), 0.28, hide, seg=16)
        stare.ball((side * 0.42, -0.4, 1.36), 0.22, ("eye", GOLD), seg=16)
        stare.ball((side * 0.41, -0.58, 1.36), 0.09, ink, (1.5, 0.7, 0.7), seg=10)
    stare.build()
    mouth = Part("Maw", (0, -0.72, 0.86), body)
    mouth.ball((0, -0.72, 0.86), 0.36, ink, (1.3, 0.6, 0.9), seg=16)
    mouth.build()

    def hand(side, name):
        part = Part(name, (side * 0.72, -0.3, 0.5))
        part.tube([(side * 0.74, -0.3, 0.5), (side * 0.86, -0.55, 0.15)], [0.15, 0.14], hide)
        for k in (-1, 0, 1):
            part.ball((side * 0.88 + k * 0.13, -0.72 + abs(k) * 0.06, 0.08), 0.09, belly, seg=10)
        part.build()
    limbs(HANDS, hand)

    def foot(side, name):
        part = Part(name, (side * 0.7, 0.35, 0.4))
        part.ball((side * 0.82, 0.3, 0.38), 0.36, hide, (0.75, 1.2, 1), seg=14)
        part.ball((side * 0.9, -0.05, 0.1), 0.2, ("toad_wart", "3F7F35"), (1, 1.7, 0.5), seg=12)
        part.build()
    limbs(FEET, foot)


def chicken():
    """1.1 m: on fire, and fine with it. The feet hang and the wings are its hands."""
    red, hot, tip = ("glow_feather", FIRE), ("glow_hot", GOLD), ("comb", "E8413C")
    body = Part("Body", (0, 0, 0.55))
    body.lathe([(0, 0.22), (0.25, 0.26), (0.4, 0.45), (0.38, 0.65), (0.24, 0.84), (0, 0.9)], red, scale=(0.95, 1.15, 1), seg=22)
    body.ball((0, -0.18, 0.5), 0.29, hot, (1, 0.95, 1), seg=16)
    body.build()
    tail = Part("Tail", (0, 0.3, 0.55), body)
    for k, up in ((-1, 0.86), (0, 1.02), (1, 0.86)):  # a tail of flames
        tail.lathe([(0.12, 0), (0.15, 0.14), (0.08, 0.34), (0, 0.52)], hot if k == 0 else red, at=(k * 0.13, 0.32, 0.55), turn=tilt(x=-42, y=k * 24), seg=10)
    tail.build()
    head = Part("Head", (0, -0.2, 0.82), body)
    head.tube([(0, -0.18, 0.78), (0, -0.28, 1.0)], [0.2, 0.19], red)
    head.ball((0, -0.32, 1.06), 0.22, red, seg=16)
    head.lathe([(0.09, 0), (0.07, 0.1), (0, 0.22)], ("beak", GOLD), at=(0, -0.5, 1.03), turn=tilt(x=95), seg=10)
    head.ball((0, -0.5, 0.9), 0.06, tip, (0.8, 0.8, 1.4), seg=8)
    head.build()
    comb = Part("Sprout", (0, -0.31, 1.22), head)
    for y, r in ((-0.42, 0.075), (-0.31, 0.1), (-0.2, 0.08)):
        comb.ball((0, y, 1.29), r, tip, (0.7, 1, 1.2), seg=10)
    comb.build()
    stare = Part("Eyes", (0, -0.47, 1.12), head)
    for side in (-1, 1):
        stare.ball((side * 0.12, -0.47, 1.12), 0.08, white, seg=12)
        stare.ball((side * 0.125 + 0.015, -0.535, 1.12), 0.035, ink, seg=8)
    stare.build()

    def wing(side, name):
        part = Part(name, (side * 0.33, 0, 0.68), body)
        part.ball((side * 0.52, 0.04, 0.66), 0.27, red, (1.1, 1, 0.35), seg=14)
        for k in range(3):
            part.lathe([(0.09, 0), (0.1, 0.1), (0, 0.32)], hot, at=(side * 0.66, 0.16 - k * 0.14, 0.66), turn=tilt(y=side * 90, z=-side * (k - 1) * 14), seg=8)
        part.build()
    limbs(HANDS, wing)

    def foot(side, name):
        part = Part(name, (side * 0.13, 0, 0.28), body)
        part.tube([(side * 0.13, 0, 0.3), (side * 0.13, -0.02, 0.06)], [0.035, 0.035], ("beak", GOLD), 8)
        part.ball((side * 0.13, -0.08, 0.04), 0.07, ("beak", GOLD), (1.2, 1.5, 0.5), seg=8)
        part.build()
    limbs(FEET, foot)


def snowman():
    """1.6 m: three balls, a scarf and a throwing arm."""
    snow, coal, scarf = ("snow", "FFFFFF"), ("ink", INK), ("robe", PURPLE)
    body = Part("Body", (0, 0, 0))
    body.lathe([(0, 0), (0.4, 0.02), (0.52, 0.2), (0.5, 0.42), (0.3, 0.62)], snow, seg=22)
    body.ball((0, 0, 0.8), 0.36, snow, seg=20)
    body.lathe([(0.24, 1.0), (0.31, 1.03), (0.31, 1.12), (0.24, 1.14)], scarf, seg=18)
    for z in (0.7, 0.88):
        body.ball((0, -0.35, z), 0.045, coal, seg=8)
    body.build()
    wool = Part("Scarf", (0.2, -0.24, 1.05), body)
    wool.tube([(0.2, -0.24, 1.05), (0.26, -0.36, 0.86), (0.24, -0.38, 0.66)], [0.07, 0.07, 0.08], scarf, 8)
    wool.build()
    head = Part("Head", (0, 0, 1.1), body)
    head.ball((0, 0, 1.32), 0.28, snow, seg=20)
    for side in (-1, 1):
        head.tube([(side * 0.19, -0.23, 1.51), (side * 0.05, -0.28, 1.46)], [0.025, 0.025], coal, 8)
    head.lathe([(0.06, 0), (0.045, 0.16), (0, 0.34)], ("carrot", FIRE), at=(0, -0.25, 1.31), turn=tilt(x=88), seg=10)
    head.build()
    stare = Part("Eyes", (0, -0.255, 1.39), head)
    for side in (-1, 1):
        stare.ball((side * 0.1, -0.255, 1.39), 0.05, coal, seg=8)
    stare.build()
    # a bucket for a hat
    bucket = Part("Hat", (0.02, 0.02, 1.53), head)
    bucket.lathe([(0, 1.86), (0.17, 1.86), (0.19, 1.8), (0.25, 1.56), (0.27, 1.53), (0, 1.53)], ("bucket", "6A5694"), at=(0.02, 0.02, 0), seg=18)
    bucket.build()

    def hand(side, name):
        part = Part(name, (side * 0.32, 0, 0.88), body)
        part.tube([(side * 0.3, 0, 0.88), (side * 0.52, -0.06, 0.98), (side * 0.72, -0.12, 1.06)], [0.04, 0.035, 0.03], dark, 8)
        part.tube([(side * 0.58, -0.08, 1.0), (side * 0.66, -0.2, 0.96)], [0.028, 0.022], dark, 8)
        if side < 0:
            part.ball((-0.76, -0.16, 1.1), 0.13, snow, seg=12)
        part.build()
    limbs(HANDS, hand)


def golem():
    """2.3 m: a pet rock. It has a flower and feelings."""
    body = Part("Body", (0, 0, 0.4))
    lumpy = lambda p: Vector((p.x * (1 + 0.06 * math.sin(4 * math.atan2(p.y, p.x))), p.y * (1 + 0.06 * math.sin(5 * math.atan2(p.y, p.x) + 1)), p.z))
    body.lathe([(0, 0.42), (0.5, 0.44), (0.8, 0.75), (0.92, 1.2), (0.86, 1.65), (0.6, 1.98), (0, 2.08)], stone, seg=22, bend=lumpy)
    for x, y, z, r in ((0.45, 0.25, 1.9, 0.38), (-0.5, 0.1, 1.85, 0.32), (0.0, 0.5, 1.8, 0.4)):
        body.ball((x, y, z), r, moss, (1, 1, 0.5), seg=14)
    body.tube([(-0.26, -0.88, 1.06), (0, -0.94, 0.98), (0.26, -0.88, 1.06)], [0.035, 0.05, 0.035], ink, 8)
    body.build()
    stare = Part("Eyes", (0, -0.8, 1.42), body)
    for side in (-1, 1):
        stare.ball((side * 0.32, -0.8, 1.42), 0.2, white, seg=14)
        stare.ball((side * 0.29, -0.96, 1.42), 0.105, ink, seg=10)
        stare.ball((side * 0.26, -1.03, 1.47), 0.035, white, seg=6)
    stare.build()
    flower = Part("Sprout", (0.15, 0, 2.0), body)
    flower.tube([(0.15, 0, 2.0), (0.18, -0.02, 2.22), (0.25, -0.05, 2.38)], [0.035, 0.03, 0.03], ("stem_green", "4FA653"), 8)
    for k in range(5):
        a = math.radians(k * 72)
        flower.ball((0.27 + math.cos(a) * 0.11, -0.1, 2.42 + math.sin(a) * 0.11), 0.075, ("petal", PINK), seg=8)
    flower.ball((0.27, -0.15, 2.42), 0.07, ("pollen", GOLD), seg=8)
    flower.build()

    def hand(side, name):
        part = Part(name, (side * 0.85, 0, 1.45), body)
        part.ball((side * 0.98, 0, 1.4), 0.24, pale, seg=12)
        part.ball((side * 1.14, -0.12, 1.0), 0.26, stone, seg=12)
        part.ball((side * 1.16, -0.3, 0.62), 0.36, pale, (1, 1, 0.9), seg=14)
        part.build()
    limbs(HANDS, hand)

    def foot(side, name):
        part = Part(name, (side * 0.4, 0, 0.45))
        part.ball((side * 0.42, -0.06, 0.24), 0.33, pale, (1, 1.2, 0.75), seg=14)
        part.build()
    limbs(FEET, foot)


def barrel():
    """1.15 m, and it says boom on it, more or less."""
    red, band = ("barrel_red", "E8413C"), ("band", "4A3A6B")
    n = 6
    for k in range(n):  # staves, each a slice of the barrel
        a0, a1 = k / n * math.tau, (k + 1) / n * math.tau
        mid = (a0 + a1) / 2
        part = Part(f"Stave{k}", (math.cos(mid) * 0.4, math.sin(mid) * 0.4, 0.55))
        rings = []
        for r, z in ((0.4, 0.03), (0.5, 0.3), (0.53, 0.56), (0.5, 0.82), (0.4, 1.08)):
            arc = [a0 + (a1 - a0) * i / 5 for i in range(6)]
            rings.append([Vector((math.cos(a) * r, math.sin(a) * r, z)) for a in arc] + [Vector((math.cos(a) * r * 0.8, math.sin(a) * r * 0.8, z)) for a in reversed(arc)])
        part._skin(rings, red)
        part.build()
    top = Part("Lid", (0, 0, 1.05))
    top.lathe([(0, 1.0), (0.36, 1.0), (0.38, 1.06), (0.3, 1.09), (0, 1.09)], dark, seg=18)
    top.tube([(0, 0, 1.05), (0.03, 0, 1.25), (0.13, -0.03, 1.36)], [0.035, 0.03, 0.03], ("fuse", CREAM), 8)
    top.ball((0.15, -0.03, 1.4), 0.075, ("glow_fuse", GOLD), seg=10)
    top.build()
    for name, z in (("BandA", 0.28), ("BandB", 0.82)):
        ring = Part(name, (0, 0, z))
        ring.lathe([(0.47, z - 0.05), (0.54, z - 0.04), (0.55, z + 0.04), (0.47, z + 0.05)], band, seg=20)
        ring.build()


def pillar():
    """2.9 m: what's left of a temple to somebody who liked frogs."""
    body = Part("Base", (0, 0, 0.18))
    body.lathe([(0, 0), (0.62, 0.0), (0.66, 0.08), (0.62, 0.3), (0.5, 0.36), (0, 0.36)], pale, seg=18)
    body.build()
    for name, z0, z1, twist, r in (("DrumA", 0.36, 1.12, 0, 0.46), ("DrumB", 1.12, 1.86, 0.06, 0.44), ("DrumC", 1.86, 2.5, -0.05, 0.42)):
        part = Part(name, (twist, 0, (z0 + z1) / 2))
        fluted = lambda p: Vector((p.x * (1 + 0.05 * math.cos(9 * math.atan2(p.y, p.x))), p.y * (1 + 0.05 * math.cos(9 * math.atan2(p.y, p.x))), p.z))
        part.lathe([(0, z0), (r * 0.9, z0), (r, z0 + 0.06), (r, z1 - 0.06), (r * 0.9, z1), (0, z1)], stone, at=(twist, 0, 0), seg=36, bend=fluted)
        part.build()
    cap = Part("Cap", (0, 0, 2.7))
    cap.lathe([(0, 2.5), (0.45, 2.5), (0.62, 2.66), (0.64, 2.8), (0.55, 2.86), (0, 2.86)], pale, at=(0.05, 0, 0), seg=18, turn=tilt(y=3))
    cap.ball((0.3, 0.1, 2.86), 0.27, moss, (1.2, 1, 0.4), seg=12)
    cap.build()


def wall():
    """1.3 m of ruined wall, about 2 m wide."""
    blocks = [(-0.62, 0.22, 0.62, 0.44, stone), (0.02, 0.22, 0.64, 0.46, pale), (0.66, 0.22, 0.62, 0.42, stone),
              (-0.34, 0.64, 0.66, 0.42, pale), (0.36, 0.64, 0.7, 0.42, stone), (-0.5, 1.03, 0.52, 0.38, stone), (0.06, 1.02, 0.5, 0.36, pale)]
    for k, (x, z, w, h, mat) in enumerate(blocks):
        part = Part(f"Block{k}", (x, 0, z))
        # a soft box: a lathe of four sides is what outlines like best
        s = math.sqrt(2) / 2
        part.lathe([(0, -h / 2), (w * s * 0.86, -h / 2), (w * s, -h / 2 + 0.06), (w * s, h / 2 - 0.06), (w * s * 0.86, h / 2), (0, h / 2)], mat, at=(x, 0, z),
                   seg=4, turn=tilt(y=(k % 3 - 1) * 2), bend=lambda p, w=w: Vector(((p.x - p.y) * s, (p.x + p.y) * s * 0.62 / w, p.z)))
        part.build()
    top = Part("Moss", (-0.5, 0, 1.25))
    top.ball((-0.5, 0, 1.22), 0.24, moss, (1.2, 1.1, 0.45), seg=12)
    top.build()


def hut():
    """3.6 m: somebody lives in this mushroom, or did."""
    wood, cap, spot = ("hut_wall", CREAM), ("cap", "E8413C"), ("spot", "FFF6D8")
    n = 5
    for k in range(n):
        a0, a1 = (k / n - 0.25) * math.tau + 0.63, ((k + 1) / n - 0.25) * math.tau + 0.63
        mid = (a0 + a1) / 2
        part = Part(f"Wall{k}", (math.cos(mid) * 1.05, math.sin(mid) * 1.05, 0.8))
        rings = []
        for r, z in ((1.28, 0.0), (1.2, 0.35), (1.06, 1.0), (1.12, 1.7)):
            arc = [a0 + (a1 - a0) * i / 7 for i in range(8)]
            rings.append([Vector((math.cos(a) * r, math.sin(a) * r, z)) for a in arc] + [Vector((math.cos(a) * r * 0.8, math.sin(a) * r * 0.8, z)) for a in reversed(arc)])
        part._skin(rings, wood)
        part.build()
    door = Part("Door", (0, -1.2, 0.5))
    door.lathe([(0, -0.09), (0.42, -0.09), (0.45, 0), (0.42, 0.07), (0, 0.07)], dark, at=(0, -1.18, 0.62), turn=tilt(x=83), scale=(1, 1.45, 1), seg=20)
    door.ball((0.22, -1.32, 0.6), 0.06, ("knob", GOLD), seg=8)
    door.build()
    window = Part("Window", (0.75, -0.85, 1.15))
    window.ball((0.78, -0.76, 1.15), 0.24, ("glow_window", GOLD), (1, 1, 1), seg=14)
    window.build()
    roof = Part("Roof", (0, 0, 2.2))
    roof.lathe([(0, 1.55), (1.3, 1.5), (1.95, 1.55), (2.05, 1.72), (1.9, 2.2), (1.4, 2.85), (0.7, 3.2), (0, 3.3)], cap, seg=32)
    for a, h, r, size in ((0, 3.25, 0.05, 0.42), (50, 2.6, 1.55, 0.36), (125, 2.3, 1.8, 0.32), (190, 2.65, 1.5, 0.38), (265, 2.25, 1.83, 0.34), (320, 2.75, 1.42, 0.27)):
        roof.ball((math.sin(math.radians(a)) * r, math.cos(math.radians(a)) * r, h), size, spot, (1, 1, 0.7), seg=12)
    roof.build()
    pipe = Part("Chimney", (0.8, 0.6, 3.0))
    pipe.tube([(0.8, 0.6, 2.6), (0.85, 0.6, 3.2), (0.95, 0.6, 3.5)], [0.17, 0.17, 0.2], stone)
    pipe.build()


for make in (bones, toad, chicken, snowman, golem, barrel, pillar, wall, hut):
    if len(sys.argv) > 1 and make.__name__ not in sys.argv[1:]:
        continue
    reset()
    make()
    export(make.__name__)
