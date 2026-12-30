"""The wizard, the monsters and the cauldron. Run: uv run --python 3.13 --with bpy scripts/art/characters.py

Nodes are what src/client/actors.ts moves, by name: Body leans over the feet and carries the rest, Head looks around, Eyes blink,
Maw is a mouth that opens, and what's in DANGLES there swings along behind.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from common import *  # noqa: E402,F403

ink = ("ink", INK)
white = ("white", "FFFFFF")


def eyes(part, x, y, z, r, iris=ink, pupil=0.5, look=(0, 0)):
    for side in (-1, 1):
        part.ball((side * x, y, z), r, white, seg=14)
        part.ball((side * x + look[0], y - r * 0.72, z + look[1]), r * pupil, iris, seg=10)


def maw(parent, at, r):
    """A mouth the game keeps shut until it's time to bite."""
    mouth = Part("Maw", at, parent)
    mouth.ball(at, r, ink, (1.15, 0.6, 1), seg=14)
    mouth.ball((at[0], at[1] - r * 0.45, at[2] - r * 0.4), r * 0.6, ("tongue", PINK), (1, 0.5, 0.6), seg=10)
    mouth.build()


def sprout(parent, at, size, petal=None):
    """Something green that grows on it, or a flower. It bobs."""
    x, y, z = at
    stem = Part("Sprout", at, parent)
    stem.tube([at, (x + 0.02, y, z + 0.16 * size), (x + 0.08 * size, y - 0.02, z + 0.28 * size)], [0.035, 0.03, 0.025], ("sprig", "4FA653"), 8)
    if petal:
        for k in range(5):
            a = math.radians(k * 72)
            stem.ball((x + 0.08 * size + math.cos(a) * 0.1, y - 0.02 + math.sin(a) * 0.1, z + 0.32 * size), 0.075, ("petal", petal), (1, 1, 0.6), seg=8)
        stem.ball((x + 0.08 * size, y - 0.03, z + 0.35 * size), 0.065, ("pollen", GOLD), seg=8)
    else:
        for side in (-1, 1):
            stem.ball((x + 0.08 * size + side * 0.12 * size, y - 0.02, z + 0.32 * size), 0.13 * size, ("leaflet", GRASS), (1.2, 0.8, 0.45), tilt(y=side * -20), seg=10)
    stem.build()


def wizard():
    """1.8 m, a third of it hat, with big hands and tiny feet. The game recolors robe and trim for each player."""
    reset()
    robe, trim = ("robe", PURPLE), ("trim", GOLD)
    skin, beard = ("skin", "F2B48C"), ("beard", "D9D3E6")

    body = Part("Body", (0, 0, 0.1))
    body.lathe([(0, 0.4), (0.18, 0.42), (0.24, 0.55), (0.275, 0.74), (0.2, 0.92), (0, 0.96)], robe)
    body.build()
    skirt = Part("Skirt", (0, 0, 0.62), body)
    skirt.lathe([(0, 0.2), (0.36, 0.19), (0.44, 0.22), (0.44, 0.29), (0.41, 0.33)], trim)
    skirt.lathe([(0.41, 0.28), (0.41, 0.33), (0.345, 0.5), (0.31, 0.64), (0, 0.66)], robe)
    skirt.build()
    head = Part("Head", (0, 0, 0.92), body)
    head.ball((0, 0, 1.06), 0.27, skin, (1, 0.95, 0.92), seg=20)
    head.ball((0, -0.29, 1.05), 0.095, ("nose", "E8896B"), seg=12)
    for side in (-1, 1):
        head.tube([(side * 0.05, -0.29, 0.965), (side * 0.15, -0.28, 0.94), (side * 0.24, -0.22, 0.99)], [0.06, 0.055, 0.025], beard, 8)
        head.ball((side * 0.27, 0, 1.07), 0.075, skin, (0.6, 0.9, 1.1), seg=10)
    head.build()
    eye = Part("Eyes", (0, -0.24, 1.13), head)
    for side in (-1, 1):
        eye.ball((side * 0.115, -0.225, 1.13), 0.07, white, seg=12)
        eye.ball((side * 0.11, -0.285, 1.13), 0.037, ink, seg=8)
    eye.build()
    chin = Part("Beard", (0, -0.14, 0.98), head)
    chin.lathe([(0, 0.38), (0.06, 0.45), (0.17, 0.66), (0.235, 0.86), (0.23, 0.98), (0.15, 1.02), (0, 1.02)], beard,
               at=(0, -0.13, 0), scale=(1, 0.75, 1), bend=lambda p: Vector((p.x, p.y - max(0, 0.75 - p.z) * 0.25, p.z)))
    chin.build()

    hat = Part("Hat", (0, 0, 1.2), head)
    lean = lambda p: Vector((p.x + max(0, p.z - 0.2) ** 2 * 0.55, p.y + max(0, p.z - 0.1) * 0.12, p.z))
    hat.lathe([(0, 0), (0.44, -0.03), (0.5, 0), (0.44, 0.045), (0.27, 0.07)], robe, at=(0, 0, 1.2), seg=24, bend=lean)
    hat.lathe([(0.27, 0.04), (0.262, 0.13), (0.21, 0.27), (0.19, 0.33), (0.1, 0.37), (0, 0.38)], robe, at=(0, 0, 1.2), bend=lean)
    hat.lathe([(0.27, 0.05), (0.29, 0.065), (0.283, 0.13), (0.25, 0.145)], trim, at=(0, 0, 1.2), bend=lean)
    hat.build()
    # the point is in two joints, so it whips around
    tip = Part("HatTip", (0.01, 0.025, 1.51), hat)
    tip.lathe([(0, 0.27), (0.12, 0.28), (0.165, 0.33), (0.145, 0.39), (0.1, 0.49), (0.05, 0.52), (0, 0.53)], robe, at=(0, 0, 1.2), bend=lean)
    tip.build()
    end = Part("HatEnd", (0.05, 0.045, 1.67), tip)
    end.lathe([(0, 0.42), (0.07, 0.44), (0.095, 0.48), (0.06, 0.6), (0.03, 0.68), (0, 0.69)], robe, at=(0, 0, 1.2), bend=lean)
    end.ball(lean(Vector((0, 0, 0.7))) + Vector((0, 0, 1.2)), 0.07, trim, seg=12)
    end.build()

    for side, name in ((1, "HandL"), (-1, "HandR")):
        hand = Part(name, (side * 0.3, 0, 0.8), body)
        hand.tube([(side * 0.27, 0, 0.8), (side * 0.38, -0.04, 0.68), (side * 0.46, -0.1, 0.6)], [0.07, 0.1, 0.14], robe)
        hand.ball((side * 0.5, -0.17, 0.54), 0.155, skin, seg=14)
        hand.ball((side * 0.4, -0.27, 0.6), 0.06, skin, seg=10)
        if side < 0:
            hand.tube([(-0.52, -0.08, 0.36), (-0.5, -0.24, 0.66), (-0.5, -0.36, 0.95)], [0.035, 0.035, 0.03], ("wood", DIRT), 8)
            hand.tube([(-0.5, -0.36, 0.95), (-0.41, -0.4, 1.02), (-0.44, -0.45, 1.12)], [0.03, 0.028, 0.02], ("wood", DIRT), 8)
            hand.tube([(-0.5, -0.36, 0.95), (-0.59, -0.36, 1.02), (-0.56, -0.38, 1.13)], [0.03, 0.028, 0.02], ("wood", DIRT), 8)
        hand.build()
        if side < 0:
            tip = Part("Tip", (-0.5, -0.41, 1.09), hand)
            tip.ball((-0.5, -0.41, 1.09), 0.085, ("glow_tip", CREAM), seg=12)
            tip.build()

    for side, name in ((1, "FootL"), (-1, "FootR")):
        foot = Part(name, (side * 0.15, 0, 0.12))
        foot.tube([(side * 0.15, 0, 0.3), (side * 0.15, -0.01, 0.1)], [0.075, 0.085], ("boot", "5B3A4A"), 8)
        foot.ball((side * 0.16, -0.1, 0.09), 0.125, ("boot", "5B3A4A"), (0.95, 1.5, 0.75), seg=12)
        foot.ball((side * 0.17, -0.28, 0.14), 0.055, ("boot", "5B3A4A"), (0.9, 1.1, 1.1), seg=8)
        foot.build()
    export("wizard")


def bogling():
    """1 m: a round swamp frog with too much mouth."""
    reset()
    hide, belly, eye = ("hide", "3E9AA0"), ("belly", "C9E8A8"), ("eye", GOLD)
    body = Part("Body", (0, 0, 0.12))
    body.lathe([(0, 0.1), (0.26, 0.12), (0.41, 0.26), (0.43, 0.42), (0.36, 0.6), (0.2, 0.72), (0, 0.75)], hide, scale=(1, 0.92, 1))
    body.ball((0, -0.13, 0.32), 0.3, belly, (1, 0.98, 0.72))
    body.tube([(-0.27, -0.33, 0.52), (-0.14, -0.41, 0.46), (0, -0.43, 0.445), (0.14, -0.41, 0.46), (0.27, -0.33, 0.52)],
              [0.02, 0.045, 0.05, 0.045, 0.02], ink, 8)
    for x, up in ((-0.17, 1), (0.02, 1), (0.18, 1)):
        body.lathe([(0.045, 0), (0.03, 0.05), (0, 0.11)], white, at=(x, -0.44 + abs(x) * 0.25, 0.44), seg=8)
    for x, y, z, r in ((0.3, 0.2, 0.5, 0.07), (-0.24, 0.26, 0.58, 0.06), (0.05, 0.33, 0.52, 0.08)):
        body.ball((x, y, z), r, ("wart", SWAMP), seg=8)
    body.build()
    maw(body, (0, -0.33, 0.4), 0.21)
    stare = Part("Eyes", (0, -0.08, 0.68), body)
    for side in (-1, 1):
        stare.ball((side * 0.19, -0.08, 0.77), 0.16, hide, seg=14)
        stare.ball((side * 0.19, -0.16, 0.82), 0.135, eye, seg=14)
        stare.ball((side * 0.185, -0.27, 0.82), 0.05, ink, (0.7, 0.7, 1.4), seg=8)
    stare.build()
    sprout(body, (0, 0.12, 0.68), 0.75)
    for side, name in ((1, "HandL"), (-1, "HandR")):
        hand = Part(name, (side * 0.38, -0.05, 0.42), body)
        hand.tube([(side * 0.36, -0.05, 0.42), (side * 0.5, -0.12, 0.3)], [0.07, 0.07], hide, 8)
        hand.ball((side * 0.53, -0.17, 0.25), 0.12, hide, seg=12)
        hand.build()
    for side, name in ((1, "FootL"), (-1, "FootR")):
        foot = Part(name, (side * 0.2, 0, 0.14))
        foot.ball((side * 0.2, -0.12, 0.06), 0.13, hide, (1, 1.45, 0.45), seg=12)
        foot.build()
    export("bogling")


def shellback():
    """1.6 m: slow, grumpy and mostly shell."""
    reset()
    shell, ridge, hide = ("shell", DIRT), ("ridge", "E0A458"), ("tortoise", "B5C46A")
    body = Part("Body", (0, 0, 0.2))
    body.lathe([(0, 0.28), (0.62, 0.3), (0.78, 0.4), (0.76, 0.5), (0.6, 0.52)], ridge, at=(0, 0.1, 0), seg=24)
    body.lathe([(0.73, 0.46), (0.75, 0.62), (0.67, 0.95), (0.48, 1.22), (0.22, 1.36), (0, 1.39)], shell, at=(0, 0.1, 0), seg=24)
    for a, h, r, size in ([(0, 1.36, 0.0, 0.2)] + [(k * 60 + 30, 1.02, 0.58, 0.17) for k in range(6)]):
        out = Vector((math.sin(math.radians(a)) * r, math.cos(math.radians(a)) * r + 0.1, h))
        body.lathe([(size, -0.05), (size * 0.85, 0.05), (size * 0.35, 0.19), (0, 0.25)], ridge, at=out,
                   turn=tilt(x=-50 if r else 0) if a == 0 else tilt(z=-a) @ tilt(x=-55), seg=10)
    # it hasn't moved in so long that things grow there
    for x, y, z, r in ((0.36, 0.42, 1.13, 0.2), (-0.44, -0.08, 1.12, 0.17)):
        body.ball((x, y, z), r, ("moss", GRASS), (1, 1, 0.5), seg=12)
    body.build()
    sprout(body, (0.36, 0.42, 1.16), 1.0, PINK)
    tail = Part("Tail", (0, 0.78, 0.42), body)
    tail.tube([(0, 0.72, 0.45), (0, 0.98, 0.36), (0, 1.16, 0.44)], [0.15, 0.1, 0.04], hide)
    tail.build()
    head = Part("Head", (0, -0.5, 0.58), body)
    head.tube([(0, -0.45, 0.55), (0, -0.7, 0.68)], [0.2, 0.22], hide)
    head.ball((0, -0.88, 0.74), 0.3, hide, (1, 1, 0.9), seg=18)
    head.tube([(-0.16, -1.12, 0.61), (0, -1.17, 0.64), (0.16, -1.12, 0.61)], [0.025, 0.035, 0.025], ink, 8)
    for side in (-1, 1):
        head.tube([(side * 0.25, -1.08, 0.98), (side * 0.06, -1.17, 0.9)], [0.045, 0.045], ink, 8)
    head.build()
    maw(head, (0, -1.1, 0.62), 0.15)
    stare = Part("Eyes", (0, -1.08, 0.84), head)
    eyes(stare, 0.13, -1.08, 0.84, 0.095, pupil=0.5)
    stare.build()
    for side, name in ((1, "HandL"), (-1, "HandR")):
        hand = Part(name, (side * 0.5, -0.35, 0.4))
        hand.tube([(side * 0.5, -0.35, 0.42), (side * 0.66, -0.52, 0.2)], [0.16, 0.18], hide)
        hand.build()
    for side, name in ((1, "FootL"), (-1, "FootR")):
        foot = Part(name, (side * 0.42, 0.4, 0.35))
        foot.tube([(side * 0.42, 0.4, 0.4), (side * 0.48, 0.42, 0.15)], [0.18, 0.19], hide)
        foot.build()
    export("shellback")


def popper():
    """0.95 m: a puffball that runs on tiny legs and is about to have a bad day."""
    reset()
    cap, spot, stem = ("cap", "E8413C"), ("glow_spot", GOLD), ("stem", CREAM)
    body = Part("Body", (0, 0, 0.12))
    body.lathe([(0, 0.1), (0.22, 0.12), (0.29, 0.24), (0.27, 0.42), (0.2, 0.5)], stem)
    for side in (-1, 1):
        body.tube([(side * 0.2, -0.27, 0.41), (side * 0.04, -0.32, 0.35)], [0.025, 0.03], ink, 8)
    body.tube([(-0.09, -0.28, 0.17), (0, -0.3, 0.19), (0.09, -0.28, 0.17)], [0.02, 0.03, 0.02], ink, 8)
    body.build()
    stare = Part("Eyes", (0, -0.25, 0.3), body)
    eyes(stare, 0.11, -0.25, 0.3, 0.085, pupil=0.5)
    stare.build()
    lid = Part("Cap", (0, 0, 0.42), body)
    lid.lathe([(0, 0.36), (0.36, 0.36), (0.47, 0.44), (0.46, 0.58), (0.34, 0.76), (0.16, 0.86), (0, 0.88)], cap, seg=24)
    for a, h, r, size in ((0, 0.86, 0.02, 0.11), (40, 0.68, 0.36, 0.1), (130, 0.66, 0.38, 0.11), (215, 0.7, 0.34, 0.09), (300, 0.62, 0.41, 0.11)):
        lid.ball((math.sin(math.radians(a)) * r, math.cos(math.radians(a)) * r, h), size, spot, (1, 1, 0.8), seg=10)
    lid.build()
    fuse = Part("Fuse", (0, 0, 0.9), lid)
    fuse.tube([(0, 0, 0.86), (0.04, 0, 1.0), (0.15, 0, 1.1)], [0.035, 0.03, 0.025], ("wood", DIRT), 8)
    fuse.build()
    spark = Part("Tip", (0.18, 0, 1.14), fuse)
    spark.ball((0.18, 0, 1.14), 0.08, ("glow_fuse", FIRE), seg=10)
    spark.build()
    for side, name in ((1, "FootL"), (-1, "FootR")):
        foot = Part(name, (side * 0.15, 0, 0.14))
        foot.ball((side * 0.15, -0.07, 0.07), 0.11, ("boot", "5B3A4A"), (1, 1.5, 0.65), seg=12)
        foot.build()
    export("popper")


def spitter():
    """1.35 m: a tall toad with a throat full of goo and very good aim."""
    reset()
    hide, dark, sac = ("spit_hide", "C46BD6"), ("spit_dark", "7A3A96"), ("glow_sac", "B6F03C")
    body = Part("Body", (0, 0, 0.15))
    body.lathe([(0, 0.12), (0.3, 0.14), (0.4, 0.3), (0.36, 0.55), (0.28, 0.8), (0.2, 0.88), (0, 0.9)], hide, scale=(1, 0.9, 1))
    for x, y, z, r in ((0.22, 0.24, 0.6, 0.08), (-0.2, 0.28, 0.42, 0.09)):
        body.ball((x, y, z), r, dark, seg=8)
    body.build()
    throat = Part("Sac", (0, -0.12, 0.5), body)
    throat.ball((0, -0.24, 0.5), 0.27, sac, seg=18)
    throat.build()
    head = Part("Head", (0, 0, 0.76), body)
    head.lathe([(0, 0.7), (0.2, 0.72), (0.285, 0.8), (0.3, 0.98), (0.24, 1.12), (0, 1.16)], hide, scale=(1, 0.9, 1))
    head.ball((0, 0.27, 0.9), 0.08, dark, seg=8)
    # lips like a trumpet
    head.lathe([(0.1, 0), (0.12, 0.12), (0.19, 0.24), (0.21, 0.28), (0.15, 0.29), (0.1, 0.2)], dark, at=(0, -0.22, 0.88), turn=tilt(x=72), seg=16)
    head.ball((0, -0.42, 0.945), 0.12, ink, (1, 0.6, 1), seg=12)
    head.build()
    stare = Part("Eyes", (0, -0.05, 1.1), head)
    for side in (-1, 1):
        stare.ball((side * 0.2, -0.05, 1.17), 0.14, hide, seg=14)
        stare.ball((side * 0.2, -0.12, 1.21), 0.12, white, seg=14)
        stare.ball((side * 0.19, -0.215, 1.21), 0.05, ink, seg=8)
    stare.build()
    for side, name in ((1, "HandL"), (-1, "HandR")):
        hand = Part(name, (side * 0.32, -0.03, 0.62), body)
        hand.tube([(side * 0.31, -0.03, 0.62), (side * 0.45, -0.1, 0.42)], [0.06, 0.07], hide, 8)
        hand.ball((side * 0.47, -0.14, 0.36), 0.1, dark, seg=12)
        hand.build()
    for side, name in ((1, "FootL"), (-1, "FootR")):
        foot = Part(name, (side * 0.22, 0, 0.16))
        foot.ball((side * 0.24, -0.1, 0.07), 0.15, dark, (1, 1.5, 0.45), seg=12)
        foot.build()
    export("spitter")


def grumblestump():
    """5 m: an old stump that got out of bed on the wrong side."""
    reset()
    bark, wood, moss = ("bark", "6E4335"), ("heartwood", "E0A458"), ("moss", GRASS)
    glow = ("glow_eye", FIRE)
    body = Part("Body", (0, 0, 0.8))
    knobbly = lambda p: Vector((p.x * (1 + 0.07 * math.sin(5 * math.atan2(p.y, p.x))), p.y * (1 + 0.07 * math.sin(5 * math.atan2(p.y, p.x) + 1)), p.z))
    body.lathe([(0, 0.7), (1.2, 0.72), (1.5, 1.0), (1.42, 1.7), (1.3, 2.5), (1.36, 3.3), (1.5, 3.8), (1.44, 3.98), (1.2, 4.0)],
               bark, seg=30, bend=knobbly)
    body.lathe([(1.26, 3.9), (1.22, 4.06), (0.9, 4.1), (0, 4.1)], wood, seg=30, bend=knobbly)
    body.lathe([(0.75, 4.02), (0.72, 4.13), (0.55, 4.14), (0.5, 4.05)], bark, seg=24)
    # a mouth that never says anything nice, and a brow to match
    body.tube([(-0.85, -1.12, 1.75), (-0.45, -1.33, 2.0), (0, -1.4, 2.05), (0.45, -1.33, 2.0), (0.85, -1.12, 1.75)],
              [0.1, 0.2, 0.24, 0.2, 0.1], ink)
    for x in (-0.45, 0.0, 0.42):
        body.lathe([(0.13, 0), (0.1, 0.16), (0, 0.32)], wood, at=(x, -1.55 + abs(x) * 0.2, 1.86), seg=8)
    for side in (-1, 1):
        body.ball((side * 0.5, -1.12, 2.82), 0.36, ink, seg=16)
    body.lathe([(0.2, 0), (0.17, 0.3), (0.12, 0.62), (0, 0.68)], ("nose", "8E5A45"), at=(0, -1.25, 2.4), turn=tilt(x=78), seg=12)
    for x, y, z, r in ((1.0, 0.5, 3.98, 0.5), (0.5, 1.0, 4.0, 0.45), (-1.1, 0.3, 3.95, 0.42), (-0.6, -0.95, 4.0, 0.36), (1.25, -0.4, 3.75, 0.3)):
        body.ball((x, y, z), r, moss, (1, 1, 0.55), seg=14)
    for x, y, z, r in ((1.3, 0.55, 3.0, 0.26), (1.42, 0.3, 2.6, 0.18), (-1.2, 0.75, 2.4, 0.24)):  # mushrooms, and they glow
        body.lathe([(0, 0), (r, 0), (r * 0.9, r * 0.5), (r * 0.4, r * 0.8), (0, r * 0.85)], ("glow_shroom", FROST), at=(x, y, z), turn=tilt(y=x * 30), seg=12)
    body.build()
    maw(body, (0, -1.32, 1.95), 0.6)
    stare = Part("Eyes", (0, -1.33, 2.8), body)
    for side in (-1, 1):
        stare.ball((side * 0.5, -1.33, 2.8), 0.23, glow, seg=14)
        stare.ball((side * 0.47, -1.52, 2.8), 0.08, ("glow_pupil", "FFF0A0"), seg=8)
    stare.build()
    brow = Part("Brow", (0, -1.35, 3.15), body)
    for side in (-1, 1):
        brow.tube([(side * 1.05, -1.1, 3.45), (side * 0.55, -1.42, 3.2), (side * 0.12, -1.42, 2.95)], [0.14, 0.2, 0.15], bark)
    brow.build()
    # one brave twig, and it's doing well
    twig = Part("Sprout", (-0.2, 0.3, 4.0), body)
    twig.tube([(-0.2, 0.3, 4.0), (-0.3, 0.3, 4.6), (-0.15, 0.25, 5.1)], [0.14, 0.1, 0.06], bark, 8)
    twig.tube([(-0.28, 0.3, 4.5), (-0.6, 0.25, 4.85)], [0.07, 0.05], bark, 8)
    for x, y, z, r in ((0.1, 0.2, 5.15, 0.3), (-0.3, 0.3, 5.25, 0.26), (-0.72, 0.22, 4.95, 0.22)):
        twig.ball((x, y, z), r, moss, (1.2, 0.9, 0.7), seg=10)
    twig.build()
    for side, name in ((1, "HandL"), (-1, "HandR")):
        hand = Part(name, (side * 1.4, -0.1, 3.0), body)
        hand.tube([(side * 1.3, -0.1, 3.05), (side * 1.9, -0.3, 2.6), (side * 2.1, -0.6, 1.8)], [0.3, 0.32, 0.38], bark)
        hand.ball((side * 2.12, -0.8, 1.35), 0.6, bark, (1, 1, 0.9), seg=16)
        for k in (-1, 0, 1):
            hand.tube([(side * 2.12 + k * 0.32, -1.2, 1.3), (side * 2.1 + k * 0.34, -1.42, 1.0)], [0.17, 0.14], bark, 8)
        hand.ball((side * 2.0, -0.25, 2.55), 0.36, moss, (1, 1, 0.6), seg=12)
        hand.build()
    for side, name in ((1, "FootL"), (-1, "FootR")):
        foot = Part(name, (side * 0.75, 0, 0.9))
        foot.tube([(side * 0.72, 0, 1.0), (side * 0.85, -0.1, 0.42)], [0.5, 0.52], bark)
        for turn in (-0.5, 0, 0.5):
            foot.tube([(side * 0.85 + turn * 0.7, -0.35, 0.3), (side * 0.88 + turn * 1.3, -0.85, 0.16)], [0.24, 0.16], bark, 8)
        foot.build()
    export("grumblestump")


def cauldron():
    """2.5 m wide, on a fire of logs. The brew is its own node, so it can bubble."""
    reset()
    iron, rim = ("iron", "4A3A6B"), ("rim", "6A5694")
    pot = Part("Body")
    pot.lathe([(0, 0.32), (0.5, 0.36), (0.92, 0.6), (1.14, 1.0), (1.12, 1.35), (0.98, 1.6), (0.9, 1.68)], iron, seg=32)
    pot.lathe([(0.88, 1.6), (1.08, 1.62), (1.18, 1.72), (1.16, 1.83), (1.03, 1.87), (0.93, 1.82), (0.9, 1.6)], rim, seg=32)
    for k in range(3):
        a = math.radians(90 + k * 120)
        pot.tube([(math.cos(a) * 0.72, math.sin(a) * 0.72, 0.55), (math.cos(a) * 0.95, math.sin(a) * 0.95, 0.12)], [0.17, 0.13], iron)
    for side in (-1, 1):
        pot.tube([(side * 1.1, -0.22, 1.42), (side * 1.27, -0.17, 1.3), (side * 1.3, 0, 1.22), (side * 1.27, 0.17, 1.3), (side * 1.1, 0.22, 1.42)],
                 [0.06] * 5, ("trim", GOLD), 8)
    # a skull would be too grim; a worried face is about right
    pot.build()
    stare = Part("Eyes", (0, -1.05, 1.18), pot)
    for side in (-1, 1):
        stare.ball((side * 0.3, -1.05, 1.18), 0.18, ("glow_face", GOLD), (1, 0.6, 1.15), seg=12)
    stare.build()
    look = Part("Pupils", (0, -1.14, 1.17), stare)
    for side in (-1, 1):
        look.ball((side * 0.3, -1.14, 1.17), 0.08, ink, (1, 0.6, 1.2), seg=8)
    look.build()
    mouth = Part("Mouth", (0, -1.05, 0.84), pot)
    mouth.tube([(-0.2, -1.05, 0.8), (-0.07, -1.1, 0.87), (0.07, -1.1, 0.83), (0.2, -1.05, 0.88)], [0.03, 0.04, 0.04, 0.03], ("glow_face", GOLD), 8)
    mouth.build()
    brew = Part("Brew", (0, 0, 1.6), pot)
    brew.lathe([(0.93, 1.66), (0.9, 1.72), (0.6, 1.76), (0, 1.78)], ("glow_brew", LIFE), seg=28)
    brew.build()
    for k, (x, y, r) in enumerate(((0.35, -0.3, 0.2), (-0.4, 0.05, 0.25), (0.1, 0.42, 0.17), (-0.15, -0.5, 0.15), (0.55, 0.2, 0.14), (0, 0, 0.18))):
        bubble = Part(f"Bubble{k}", (x, y, 1.74), brew)
        bubble.ball((x, y, 1.77), r, ("glow_bubble", "C4FFD6"), seg=12)
        bubble.build()
    for k in range(5):
        a = math.radians(k * 72 + 20)
        x, y = math.cos(a) * 0.85, math.sin(a) * 0.85
        flame = Part(f"Flame{k}", (x, y, 0.05))
        flame.lathe([(0.2, 0.05), (0.24, 0.2), (0.13, 0.45), (0, 0.75)], ("glow_fire", FIRE), at=(x, y, 0), seg=10)
        flame.lathe([(0.1, 0.05), (0.15, 0.16), (0.08, 0.3), (0, 0.45)], ("glow_hot", GOLD), at=(x * 1.17, y * 1.17, 0), seg=10)
        flame.build()
    logs = Part("Logs")
    for k in range(5):
        a = math.radians(k * 72 + 56)
        d = Vector((math.cos(a), math.sin(a), 0))
        logs.tube([d * 0.5 + Vector((0, 0, 0.16)), d * 1.22 + Vector((0, 0, 0.1))], [0.12, 0.12], ("wood", DIRT), 8)
    logs.build()
    export("cauldron")


for make in (wizard, bogling, shellback, popper, spitter, grumblestump, cauldron):
    if len(sys.argv) < 2 or make.__name__ in sys.argv[1:]:
        make()
