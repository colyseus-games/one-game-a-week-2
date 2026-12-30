"""What lives and grows on the island for no reason at all. src/client/wildlife.ts moves it.

Run: uv run --python 3.13 --with bpy scripts/art/wildlife.py [name ...]"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from common import *  # noqa: E402,F403

ink, white = ("ink", INK), ("white", "FFFFFF")
green = ("stem_green", "4FA653")


def flower():
    """0.5 m. The petals get another color for every few flowers."""
    stem = Part("Body")
    stem.tube([(0, 0, 0), (0.03, 0, 0.18), (0, -0.02, 0.36)], [0.035, 0.03, 0.03], green, 6)
    stem.ball((0.1, 0, 0.12), 0.09, green, (1.3, 0.7, 0.4), seg=8)
    for k in range(5):
        a = math.radians(k * 72)
        stem.ball((math.cos(a) * 0.11, -0.03 + math.sin(a) * 0.11, 0.4), 0.085, ("trim", PINK), (1, 1, 0.6), seg=8)
    stem.ball((0, -0.03, 0.44), 0.075, ("pollen", GOLD), seg=8)
    stem.build()
    export("flower")


def glowcap():
    """0.45 m: three small mushrooms that light up."""
    body = Part("Body")
    for x, y, h, r in ((0, 0, 0.34, 0.17), (0.2, -0.08, 0.2, 0.12), (-0.14, -0.14, 0.16, 0.1)):
        body.tube([(x, y, 0), (x, y, h)], [r * 0.38, r * 0.3], ("stem", CREAM), 8)
        body.lathe([(0, h - 0.02), (r, h - 0.02), (r * 0.95, h + r * 0.35), (r * 0.5, h + r * 0.75), (0, h + r * 0.85)], ("glow_cap", "7FE8FF"), at=(x, y, 0), seg=12)
    body.build()
    export("glowcap")


def reed():
    """1.7 m: cattails, standing in the swamp."""
    body = Part("Body")
    for x, y, h, lean in ((0, 0, 1.6, 0.1), (0.22, 0.1, 1.25, 0.2), (-0.18, 0.12, 1.4, -0.16)):
        body.tube([(x, y, 0), (x + lean * 0.4, y, h * 0.6), (x + lean, y, h)], [0.035, 0.03, 0.025], green, 6)
        body.tube([(x + lean * 0.72, y, h * 0.76), (x + lean, y, h)], [0.075, 0.07], ("cattail", "7C4D33"), 8)
    body.build()
    export("reed")


def butterfly():
    """0.45 m from wing to wing, or nobody would see it."""
    body = Part("Body")
    body.tube([(0, 0.13, 0), (0, -0.13, 0)], [0.03, 0.04], ink, 8)
    body.build()
    for side, name in ((1, "HandL"), (-1, "HandR")):
        wing = Part(name, (0, 0, 0), body)
        wing.ball((side * 0.17, -0.07, 0), 0.17, ("trim", GOLD), (1, 0.85, 0.16), seg=10)
        wing.ball((side * 0.13, 0.13, 0), 0.12, ("trim", GOLD), (1, 0.9, 0.18), seg=10)
        wing.build()
    export("butterfly")


def froglet():
    """0.4 m: minds its own business until somebody comes too close."""
    hide = ("froglet", "A8D84E")
    body = Part("Body", (0, 0, 0.03))
    body.lathe([(0, 0.03), (0.15, 0.04), (0.2, 0.12), (0.15, 0.22), (0, 0.25)], hide, scale=(1, 1.15, 1), seg=12)
    body.ball((0, -0.09, 0.1), 0.14, ("froglet_belly", "F0F5C0"), (1, 0.95, 0.65), seg=10)
    body.build()
    eyes = Part("Eyes", (0, -0.08, 0.22), body)
    for side in (-1, 1):
        eyes.ball((side * 0.1, -0.09, 0.27), 0.075, white, seg=10)
        eyes.ball((side * 0.1, -0.15, 0.28), 0.038, ink, seg=6)
    eyes.build()
    for side, name in ((1, "FootL"), (-1, "FootR")):
        foot = Part(name, (side * 0.15, 0.08, 0.08))
        foot.ball((side * 0.19, 0.06, 0.07), 0.1, hide, (0.7, 1.3, 0.75), seg=10)
        foot.build()
    export("froglet")


def fish():
    """0.7 m: jumps, looks around, regrets it."""
    skin, fin = ("fish", "FF8A4C"), ("fin", GOLD)
    body = Part("Body")
    body.ball((0, 0, 0), 0.22, skin, (0.7, 1.5, 0.95), seg=14)
    body.ball((0, 0.02, 0.2), 0.12, fin, (0.3, 1.2, 0.8), seg=8)
    for side in (-1, 1):
        body.ball((side * 0.13, -0.2, 0.06), 0.07, white, seg=8)
        body.ball((side * 0.17, -0.23, 0.06), 0.035, ink, seg=6)
    body.build()
    tail = Part("Tail", (0, 0.28, 0), body)
    for up in (-1, 1):
        tail.ball((0, 0.42, up * 0.1), 0.13, fin, (0.35, 1.1, 0.8), tilt(x=up * -35), seg=8)
    tail.build()
    export("fish")


def gaze():
    """A pair of eyes for whatever has been asleep for too long: rocks, stumps, trees. Shut, they're two lines."""
    eyes = Part("Eyes")
    for side in (-1, 1):
        eyes.ball((side * 0.19, 0, 0), 0.17, white, (1, 0.6, 1.1), seg=12)
    eyes.build()
    pupils = Part("Pupils", (0, -0.08, 0), eyes)
    for side in (-1, 1):
        pupils.ball((side * 0.18, -0.08, 0), 0.085, ink, (1, 0.6, 1.1), seg=8)
    pupils.build()
    export("gaze")


for make in (flower, glowcap, reed, butterfly, froglet, fish, gaze):
    if len(sys.argv) > 1 and make.__name__ not in sys.argv[1:]:
        continue
    reset()
    make()
