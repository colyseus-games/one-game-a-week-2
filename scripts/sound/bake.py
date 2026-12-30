"""Bakes every sound of the game out of layers cut from CC0 recordings.

    uv run --with numpy --with scipy scripts/sound/bake.py [name ...]

It downloads the packs in PACKS to .sounds/ once, writes public/assets/sounds/*.mp3 and lists them in
src/client/sounds.json. Needs ffmpeg. To change a sound, change its recipe below and run it with the sound's name.
Everything is mono, because the game places it in space, and as loud as it should be next to the others.
"""
import json, subprocess, sys, urllib.request, zipfile
from pathlib import Path
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

ROOT = Path(__file__).parents[2]
CACHE = ROOT / ".sounds"
OUT = ROOT / "public/assets/sounds"
LIST = ROOT / "src/client/sounds.json"
RATE = 44100
SITE = "https://opengameart.org/sites/default/files/"
# all CC0, see CREDITS.md
PACKS = {
    "sfx": "100-CC0-SFX_0.zip", "more": "sfx_100_v2.zip", "rpg": "80-CC0-RPG-SFX_0.zip", "bang": "25-CC0-bang-sfx.zip",
    "crea": "80-CC0-creature-SFX_0.zip", "crea2": "80-CC0-creature-sfx-2.zip", "wet": "water-splash-slime-sfx.zip",
    "loops": "sfx_loops.zip", "synth": "50-CC0-retro-synth-SFX.zip", "ice": "IceShatters_0.zip", "frost": "icespells.zip",
    "ui": "kenney_interfaceSounds.zip", "jingle": "jingleSounds_Kenney.zip",
}
FILES = ["freeze.wav", "magical_1.ogg", "magical_2.ogg", "magical_3.ogg", "magical_4.ogg", "fire_sound_effect.mp3",
         "105016__julien-matthey__jm-fx-fireball-01.wav", "teleport.wav", "fire-1.ogg"]
FIREBALL = "105016__julien-matthey__jm-fx-fireball-01"


def L(source, gain=1.0, at=0.0, speed=1.0, to=None, start=0.0, dur=None, lp=None, hp=None, fade=0.03, rise=0.002, back=False):
    """One layer: `speed` glides to `to`, `start` and `dur` cut it (in seconds of the source), `back` reverses it."""
    return dict(source=source, gain=gain, at=at, speed=speed, to=to or speed, start=start, dur=dur, lp=lp, hp=hp, fade=fade, rise=rise, back=back)


# name: (loudness in dB, room 0 to 1, [the layers of each variant])
SOUNDS = {
    # what each element sounds like when it's cast. A mix plays all of its elements
    "cast_f": (-15, .15, [[L("rpg/spell_fire_06", 1, speed=1.1, to=.8), L(FIREBALL, .9, start=.2, dur=1.1, speed=1.5, to=1.1)]]),
    "boom_f": (-12, .2, [
        [L("bang/bang_01", 1, speed=.9), L("bang/cannon_02", .8, speed=.8, lp=900), L("rpg/spell_fire_03", .55, speed=.9), L("rpg/stones_04", .15, .05)],
        [L("bang/bang_07", 1, speed=.9), L("bang/cannon_01", .7, speed=.75, lp=900), L("rpg/spell_fire_04", .55), L("rpg/stones_01", .12, .06)]]),
    "cast_w": (-14, .15, [
        [L("wet/splash_05", 1, speed=1.1), L("wet/splash_01", .6, .05, speed=.75), L("more/sfx100v2_air_02", .3, speed=1.4, to=.8, lp=5000)],
        [L("wet/splash_07", 1, speed=1.1), L("wet/splash_11", .6, .04, speed=.8), L("more/sfx100v2_air_02", .3, speed=1.3, to=.8, lp=5000)]]),
    "cast_i": (-15, .3, [
        [L("frost/ice", 1, speed=1.1), L("more/sfx100v2_air_01", .5, dur=1, speed=1.3, to=.8, fade=.4), L("more/sfx100v2_glass_06", .3, .06, speed=1.5), L("ui/glass_001", .25, .1, speed=1.5)],
        [L("frost/ice", 1, speed=.95), L("more/sfx100v2_air_01", .5, dur=1, speed=1.2, to=.7, fade=.4), L("more/sfx100v2_glass_05", .3, .05, speed=1.4)]]),
    "cast_l": (-17, .4, [[L("magical_1", 1, speed=1.25), L("ui/confirmation_002", .3, .05), L("ui/glass_001", .2, .22, speed=1.5), L("ui/glass_001", .15, .34, speed=2)]]),
    "cast_s": (-15, .35, [[L("sfx/gong_01", .8, speed=1.25), L("synth/synth_misc_15", .6), L("magical_3", .5, speed=1.5, dur=1.2, fade=.4), L("more/sfx100v2_metal_hit_01", .25, speed=1.4, hp=600)]]),
    "cast_d": (-14, .4, [[L("more/sfx100v2_air_03", .7, speed=.75), L("rpg/blade_03", .35, .03, speed=.7), L("crea/monster_03", .7, .05, speed=.75, to=.6), L("crea/ooh", .4, .05, speed=.7, to=.5)]]),
    "cast_v": (-16, .45, [[L("magical_4", 1, dur=1.4, speed=1.6, to=1, fade=.4), L("crea2/weird_06", .4, .05, speed=1.3, to=1.8), L("synth/power_up_03", .2, .1, speed=1.2)]]),
    "cast_t": (-14, .25, [
        [L("more/sfx100v2_thunder_01", 1, start=.7, dur=1, speed=1.2, fade=.6), L("synth/synth_laser_07", .4, dur=.4, speed=1.1, fade=.25), L("sfx/shot_01", .6, hp=700)],
        [L("more/sfx100v2_thunder_01", 1, start=.8, dur=1, speed=1.35, fade=.6), L("synth/synth_laser_05", .4, dur=.4, speed=1, fade=.25), L("sfx/shot_02", .6, hp=700)]]),
    "cast_e": (-13, .15, [
        [L("rpg/stones_03", 1, speed=.8), L("sfx/slam_02", .8, speed=.8), L("bang/cannon_02", .5, speed=.6, lp=500)],
        [L("rpg/stones_02", 1, speed=.8), L("sfx/slam_07", .8, speed=.7), L("bang/cannon_04", .5, speed=.6, lp=500)]]),
    "cast_o": (-14, .5, [[L("more/sfx100v2_misc_22", .8, speed=1.4, to=.6, dur=1.3, fade=.5), L("more/sfx100v2_air_03", .7, speed=.6, back=True, rise=.1), L("magical_4", .3, dur=1, speed=.7, to=.4, fade=.4)]]),
    # scenery
    "break_wood": (-13, .15, [
        [L("sfx/wooden_01", 1, speed=.7), L("more/sfx100v2_wood_hit_02", .8, .05, speed=.7), L("sfx/wooden_02", .6, .12, speed=.8), L("sfx/slam_07", .5, .05)],
        [L("sfx/wooden_03", 1, speed=.6), L("more/sfx100v2_wood_hit_01", .8, .04, speed=.7), L("sfx/wooden_01", .6, .1, speed=.9), L("sfx/slam_02", .5, .05)]]),
    "break_stone": (-12, .2, [
        [L("rpg/stones_03", 1, speed=.75), L("sfx/slam_02", .8, speed=.8), L("rpg/stones_01", .6, .12)],
        [L("rpg/stones_02", 1, speed=.75), L("sfx/slam_07", .8, speed=.8), L("rpg/stones_04", .6, .1)]]),
    # friends
    "summon": (-14, .4, [[L("magical_3", .7, speed=1.4), L("sfx/plop_02", .9, .1, speed=.8), L("sfx/plop_01", .8, .22, speed=.9), L("sfx/plop_02", .8, .34), L("sfx/gong_01", .3, speed=1.2)]]),
    "lick": (-15, .1, [[L("crea2/slime_08", 1, speed=1.3), L("sfx/plop_01", .9, .12, speed=1.3), L("crea/burp_02", .5, .35, speed=.8)]]),
    "blink": (-16, .4, [[L("teleport", 1, speed=1.6, to=2.2), L("sfx/plop_02", .4, .2, speed=1.4)]]),
    # around casting
    "charge": (-24, .1, [[L("magical_2", 1, dur=.45, speed=1.5, back=True, rise=.05), L("more/sfx100v2_air_03", .3, .08, speed=.9, back=True)]]),
    "throw": (-17, .1, [[L("rpg/spell_fire_07", 1, speed=1.3), L("more/sfx100v2_air_03", .5, speed=.9), L("rpg/spell_fire_01", .4, dur=.5, fade=.3)]]),
    "grand": (-14, .5, [[L("sfx/gong_01", .8, speed=.7), L("magical_3", .8, speed=1), L("bang/cannon_02", .5, speed=.7, lp=500), L("ui/glass_004", .1, .1), L("synth/synth_misc_03", .3, start=1.2, dur=1.3, speed=1.4, fade=.5)]]),
    "oops": (-13, .2, [[L("sfx/spring_01", .9, speed=1.1, to=1.7), L("bang/fw_01", .8), L("crea2/human_03", .5, .12, speed=1.2, to=1.7)]]),
    # chain reactions
    "popper": (-10, .2, [
        [L("bang/bang_03", 1, speed=1.1), L("synth/retro_explosion_05", .5), L("sfx/plop_01", .6, speed=.8), L("bang/fw_03", .4, .04)],
        [L("bang/bang_10", 1, speed=1.15), L("synth/retro_explosion_03", .5, speed=.9), L("sfx/plop_02", .6, speed=.8), L("bang/fw_05", .4, .04)]]),
    "fuse": (-19, .05, [[L("rpg/spell_fire_01", .8, speed=1.1, hp=1500), *[L("ui/drop_002", .5, i * .13 - i * i * .004, speed=1 + i * .12) for i in range(7)]]]),
    "goo": (-15, .1, [
        [L("crea2/slime_04", 1, speed=.85), L("wet/splash_06", .6), L("rpg/creature_slime_02", .5, .04, speed=.8)],
        [L("wet/slime_04", 1, speed=.8), L("wet/splash_09", .6, speed=.8), L("rpg/creature_slime_01", .5, .04, speed=.9)]]),
    "shards": (-14, .25, [
        [L("ice/LedasLuzta33", 1), L("more/sfx100v2_glass_03", .5, .04, speed=1.2)],
        [L("ice/LedasLuzta4", 1), L("more/sfx100v2_glass_02", .5, .03, speed=1.2)]]),
    "souls": (-16, .7, [[L("crea/howl", .8, speed=.8, to=1.3), L("crea/ooh", .8, .15, speed=1.2, to=1.7), L("crea/ooh", .5, .3, speed=1.5, to=2.1), L("magical_4", .4, dur=1, fade=.4)]]),
    "bang": (-12, .3, [[L("bang/fw_02", .8), L("bang/bang_06", 1, speed=1.2), L("synth/synth_misc_10", .15, .03), L("magical_2", .4, .05, speed=1.7)]]),
    "bonk": (-13, .1, [
        [L("sfx/wooden_02", 1, speed=.9), L("more/sfx100v2_hit_02", .8), L("sfx/pot_01", .5, speed=1.3)],
        [L("sfx/wooden_03", 1, speed=.8), L("more/sfx100v2_hit_01", .7), L("sfx/pot_01", .5, speed=1.5)]]),
    "bounce": (-14, .15, [
        [L("sfx/spring_05", 1, speed=1.1, to=1.5), L("sfx/gong_01", .3, speed=1.7, dur=.5, fade=.3)],
        [L("sfx/spring_07", 1, speed=1, to=1.4), L("sfx/gong_01", .3, speed=1.9, dur=.5, fade=.3)]]),
    # parts of the grand spells
    "fall": (-17, .1, [[L("rpg/spell_fire_04", 1, start=.1, dur=.8, speed=1.3, to=.8, rise=.5), L("synth/synth_laser_04", .12, dur=.8, speed=1.2, to=.6, rise=.4)]]),
    "meteor": (-11, .2, [
        [L("bang/cannon_02", 1, speed=.8), L("rpg/stones_03", .4, .02), L("rpg/spell_fire_06", .5), L("sfx/slam_02", .7)],
        [L("bang/bang_09", 1, speed=.75), L("rpg/stones_02", .4, .02), L("rpg/spell_fire_03", .5, dur=1, fade=.4), L("sfx/slam_02", .7, speed=.9)]]),
    "whirl": (-15, .15, [[L("more/sfx100v2_air_03", 1, speed=.8, to=1.4), L("sfx/spring_05", .6, .03, speed=1, to=1.7)]]),
    "deepfreeze": (-11, .4, [[L("freeze", .7, start=.9, speed=1.2), L("frost/coldsnap", 1, speed=1.1), L("ice/LedasLuzta5", .7, .05, speed=.8), L("sfx/gong_02", .5, speed=.8)]]),
    "crush": (-9, .5, [[L("bang/bang_10", 1, speed=.6), L("sfx/metal_08", .7, speed=.6), L("crea/monster_07", .5, .05, speed=.7), L("synth/synth_misc_10", .15, speed=.6), L("bang/cannon_02", .8, .03, speed=.5)]]),
    "drop": (-10, .3, [[L("sfx/slam_02", 1, speed=.8), L("bang/cannon_04", .7, speed=.7), L("rpg/stones_03", .3, .04), L("sfx/slam_07", .5, .06, speed=.8)]]),
    "lift": (-15, .5, [[L("teleport", 1, speed=.9, to=1.9), L("magical_4", .6, dur=1.6, speed=1, to=1.6, fade=.4), L("sfx/spring_02", .3, speed=.8, to=1.5)]]),
    "dawn": (-13, .6, [[L("magical_3", 1), L("magical_1", .7, .15, speed=1.5), *[L("ui/glass_001", .3, .1 + i * .11, speed=s) for i, s in enumerate([1, 1.26, 1.5, 2, 2.52])]]]),
    "zap": (-13, .2, [
        [L("synth/synth_laser_07", .5, dur=.5, speed=.9, fade=.3), L("more/sfx100v2_thunder_01", .9, start=.7, dur=1, speed=1.4, fade=.6), L("sfx/shot_01", .7, hp=700)],
        [L("synth/synth_laser_05", .5, dur=.5, speed=1.2, fade=.3), L("more/sfx100v2_thunder_01", .9, start=.8, dur=1, speed=1.6, fade=.6), L("sfx/shot_02", .7, hp=700)]]),
    # being hit
    "hit": (-17, .05, [
        [L("sfx/hit_03", 1), L("more/sfx100v2_hit_02", .5)], [L("sfx/hit_04", 1), L("more/sfx100v2_wood_hit_02", .4)], [L("more/sfx100v2_hit_01", 1), L("sfx/hit_01", .4)]]),
    "heal": (-22, .35, [[L("ui/confirmation_002", .8, speed=1.2), L("ui/glass_001", .4, .08, speed=1.9), L("magical_2", .4, dur=.6, speed=1.9, fade=.3)]]),
    "block": (-17, .2, [[L("more/sfx100v2_metal_hit_01", 1, speed=1.3), L("sfx/gong_01", .4, dur=.6, speed=1.6, fade=.4)], [L("sfx/metal_07", 1, speed=1.4), L("sfx/gong_01", .4, dur=.6, speed=1.7, fade=.4)]]),
    "ouch": (-15, .1, [[L("crea2/human_01", 1, speed=1.15)], [L("crea2/human_03", 1, speed=1.2)], [L("crea2/human_05", 1, speed=1.15)], [L("crea2/human_07", 1, speed=1.25)]]),
    "knocked": (-13, .25, [[L("crea2/human_03", 1, speed=1.3, to=.7), L("sfx/slam_02", .7, .3), L("sfx/spring_09", .4, .35, speed=1.2, to=.7)]]),
    "respawn": (-15, .4, [[L("teleport", .9, speed=1.3, to=1.7), L("sfx/plop_02", .5, .5), L("magical_1", .6, .15, speed=1.5)]]),
    "splash": (-13, .25, [
        [L("wet/splash_05", 1, speed=.75), L("wet/splash_12", .7, .05, speed=.7), L("wet/bubble_01", .5, .5, speed=.9)],
        [L("wet/splash_07", 1, speed=.75), L("wet/splash_04", .7, .05, speed=.7), L("wet/bubble_01", .5, .55, speed=.75)]]),
    "pot": (-12, .35, [[L("sfx/gong_02", 1, speed=.8), L("sfx/metal_04", .7, speed=.8), L("wet/bubble_01", .3, .1)], [L("sfx/gong_02", 1, speed=.72), L("sfx/metal_05", .7, speed=.8), L("wet/bubble_01", .3, .1, speed=1.2)]]),
    # monsters: about to attack, and beaten
    "say_bogling": (-19, .1, [[L("crea/cute_04", 1, speed=.9)], [L("crea/cute_05", 1, speed=.85)], [L("crea/cute_09", 1, speed=1.1)], [L("crea/cute_07", 1, speed=1.1)]]),
    "die_bogling": (-16, .2, [[L("crea/cute_10", 1, speed=1.4, to=.7), L("sfx/plop_01", .8, .28)], [L("crea/cute_01", 1, speed=1.5, to=.7), L("sfx/plop_02", .8, .15)], [L("crea/cute_03", 1, speed=1.6, to=.8), L("sfx/plop_01", .8, .25, speed=.9)]]),
    "say_shellback": (-17, .15, [[L("crea/grunt_03", 1, speed=.9)], [L("crea/troll_02", 1, speed=.8)], [L("crea2/grunt_08", 1, speed=.9)]]),
    "die_shellback": (-14, .2, [[L("crea2/die_03", 1, speed=.85, to=.65), L("rpg/stones_01", .4, .3), L("sfx/wooden_01", .6, .28, speed=.8)], [L("crea/troll_01", 1, speed=.9, to=.6), L("rpg/stones_03", .4, .35), L("sfx/wooden_01", .6, .33, speed=.7)]]),
    "say_popper": (-20, .1, [[L("crea2/bug_13", 1)], [L("crea2/bug_10", 1)]]),
    "die_popper": (-18, .1, [[L("crea2/bug_10", 1, speed=1.3, to=.8), L("sfx/plop_02", .8)]]),
    "say_spitter": (-15, .1, [[L("crea/spit_02", 1), L("wet/slime_05", .5, .1), L("crea/burble_02", .3, dur=.5, fade=.2)], [L("crea/spit_01", 1), L("wet/slime_03", .5, .1), L("crea/burble_01", .3, dur=.5, fade=.2)]]),
    "die_spitter": (-15, .2, [[L("crea/burp_02", 1, speed=1, to=.6), L("crea2/slime_08", .8, .4)], [L("crea/burp_01", 1, speed=1, to=.6), L("crea2/slime_07", .8, .4)]]),
    "say_boss": (-12, .35, [[L("crea2/roar_04", 1, speed=.75), L("crea2/grunt_06", .5, speed=.8)], [L("crea2/monster_12", 1, speed=.75), L("crea2/grunt_09", .6, speed=.8)]]),
    "die_boss": (-9, .6, [[L("crea2/monster_20", 1, speed=.75, to=.45), L("crea2/roar_05", .7, speed=.7, to=.45), L("bang/cannon_02", .8, 1.1, speed=.6), L("sfx/slam_02", .8, 1.1, speed=.6), L("rpg/stones_03", .3, 1.2)]]),
    "roar": (-10, .5, [[L("crea2/roar_05", 1, speed=.65), L("crea/roar_02", .8, speed=.7), L("crea2/roar_06", .6, .15, speed=.6)]]),
    "leap": (-13, .2, [[L("crea2/grunt_07", .8, speed=1), L("more/sfx100v2_air_02", .7, .3, speed=.7, to=1.1, lp=3000)]]),
    "slam": (-9, .35, [[L("bang/cannon_02", 1, speed=.6), L("crea2/stomp_01", .9, speed=.7), L("sfx/slam_02", .9, speed=.7), L("rpg/stones_03", .4, .06, speed=.8), L("rpg/stones_02", .25, .2, speed=.8)]]),
    "dock": (-12, .5, [[*[L("more/sfx100v2_wood_hit_01", g, at, speed=s) for g, at, s in [(1, 0, .8), (.7, .2, .9), (.7, .32, .9), (1, .45, .7)]], L("crea2/monster_12", .5, .5, speed=.7)]]),
    # for the player alone
    "pick_f": (-21, .05, [[L("rpg/spell_fire_07", .8, start=.1, dur=.35, speed=1.8, fade=.12), L("ui/pluck_001", .5, speed=.8)]]),
    "pick_w": (-21, .05, [[L("wet/bubble_02", 1, speed=1.6), L("ui/drop_002", .4)]]),
    "pick_i": (-22, .15, [[L("ui/glass_001", 1, speed=1.3), L("more/sfx100v2_glass_04", .3, speed=1.3)]]),
    "pick_l": (-22, .15, [[L("ui/confirmation_002", 1, dur=.35, fade=.2)]]),
    "pick_s": (-22, .1, [[L("sfx/metal_07", 1, dur=.35, speed=1.8, fade=.2)]]),
    "pick_d": (-21, .1, [[L("sfx/wooden_01", .8, speed=.8), L("crea/weird_03", .5, speed=.9)]]),
    "pick_v": (-22, .2, [[L("ui/question_003", 1, speed=.8, to=1.2)]]),
    "pick_t": (-22, .1, [[L("synth/synth_laser_07", .5, dur=.2, speed=1.5, fade=.1), L("sfx/shot_01", .4, dur=.2, hp=1500, fade=.1), L("ui/pluck_001", .4, speed=1.4)]]),
    "pick_e": (-21, .05, [[L("rpg/stones_01", 1, dur=.4, fade=.2), L("ui/drop_002", .4, speed=.7)]]),
    "pick_o": (-21, .3, [[L("sfx/plop_01", .7, speed=.5), L("magical_2", .5, dur=.4, speed=.8, back=True, fade=.1)]]),
    "refuse": (-22, 0, [[L("ui/error_004", 1)]]),
    "clear": (-22, 0, [[L("ui/minimize_009", 1)]]),
    "book": (-20, 0, [[L("rpg/book_03", 1)]]),
    "click": (-20, .1, [[L("ui/confirmation_002", 1), L("ui/drop_004", .8)]]),
    "ready": (-20, .4, [[L("ui/glass_001", 1, speed=1.5), L("ui/glass_001", .9, .09, speed=2), L("magical_2", .5, speed=1.7, dur=.9, fade=.3)]]),
    "tick": (-21, .1, [[L("ui/drop_003", 1), L("sfx/wooden_03", .4)]]),
    "wild": (-15, .4, [[L("magical_3", .8, speed=1.3), L("synth/power_up_01", .4, speed=1, to=1.5), *[L("ui/glass_001", .4, i * .07, speed=s) for i, s in enumerate([1, 1.26, 1.5, 2, 2.52, 3])]]]),
    "wave": (-15, .3, [[L("jingle/jingles_STEEL10", 1), L("sfx/gong_01", .5, speed=.8), L("more/sfx100v2_wood_hit_01", .7, speed=.8)]]),
    "cleared": (-15, .3, [[L("jingle/jingles_STEEL02", 1), L("magical_1", .4, speed=1.25)]]),
    "won": (-13, .4, [[L("jingle/jingles_SAX02", 1), L("jingle/jingles_STEEL02", .9, .85), L("magical_3", .3, 1), L("bang/fw_02", .3, 1), L("bang/fw_03", .3, 1.5), L("bang/fw_05", .3, 1.9)]]),
    "lost": (-13, .4, [[L("sfx/gong_02", .7, speed=.5), L("jingle/jingles_SAX07", 1, .25, speed=.85), L("wet/bubble_01", .4, 1.6, speed=.7)]]),
}

# name: (loudness in dB, seconds before it starts over, layers that cover it)
LOOPS = {
    "loop_cauldron": (-25, 6, [L("wet/loop_bubbles_02", 1, speed=.9), L("loops/water_boiling", .6), L("fire-1", .4, hp=300)]),
    "loop_fly": (-20, 1.5, [L("fire_sound_effect", 1, start=.6, speed=1.3, hp=150), L("loops/rolling", .3)]),
    "loop_flames": (-21, 3, [L("fire-1", 1, hp=200), L("fire_sound_effect", .7, start=1.5, hp=200)]),
    "loop_garden": (-26, 2.2, [L("magical_4", 1, speed=.8, dur=1.6), L("magical_1", .6, speed=1.5), L("wet/loop_bubbles_02", .3, speed=1.6)]),
    "loop_steam": (-22, 3, [L("wet/loop_rain", 1, hp=2200, speed=1.2), L("loops/water_flowing", .5)]),
    "loop_star": (-23, 1.6, [L("magical_2", .6, speed=1.4), *[L("ui/glass_001", .5, i * .2, speed=s) for i, s in enumerate([1.5, 2, 2.52, 3, 2.52, 2, 1.68, 2.25])]]),
    "loop_hail": (-20, 3, [L("fire_sound_effect", 1, start=1, speed=.8, hp=80), L("loops/rolling", .5, speed=.7)]),
    "loop_twister": (-16, 3, [L("more/sfx100v2_loop_ambient_01", 1, lp=2200, speed=.7), L("loops/noise_02", .3, speed=.35), L("wet/loop_water_02", .5)]),
    "loop_blizzard": (-17, 4, [L("more/sfx100v2_loop_ambient_01", 1, lp=5000), L("loops/noise_02", .25, speed=.5), L("loops/noise_01", .15, speed=.8)]),
    "loop_cloud": (-20, 4, [L("wet/loop_rain", 1), L("more/sfx100v2_thunder_01", .7, start=1.2, speed=.9, lp=600)]),
    "loop_abyss": (-14, 2.5, [L("more/sfx100v2_misc_22", 1, speed=.7, dur=2.2), L("loops/ambient_03", .8, speed=.6), L("more/sfx100v2_loop_ambient_03", .5, speed=.5)]),
    "loop_beam": (-16, 1.5, [L("loops/weird_03", .7, speed=.9), L("magical_3", .6, speed=.75, dur=1.3), L("fire_sound_effect", .6, start=1, hp=300)]),
}


def path_of(source):
    pack, _, name = source.rpartition("/")
    if not pack:
        path = next(CACHE / each for each in FILES if each.startswith(source))
        fetch(path.name)
        return path
    folder = CACHE / pack
    if not folder.exists():
        fetch(PACKS[pack])
        zipfile.ZipFile(CACHE / PACKS[pack]).extractall(folder)
    return next(each for each in sorted(folder.rglob(name + ".*")) if each.suffix in (".ogg", ".wav") and "__MACOSX" not in str(each))


def fetch(name):
    if not (CACHE / name).exists():
        CACHE.mkdir(exist_ok=True)
        urllib.request.urlretrieve(SITE + name, CACHE / name)


loaded = {}


def load(source):
    if source not in loaded:
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path_of(source), "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True, check=True).stdout
        a = np.frombuffer(raw, dtype=np.float32).astype(float)
        loud = np.nonzero(np.abs(a) > np.abs(a).max() * .02)[0]
        loaded[source] = a[max(0, loud[0] - 50):loud[-1] + 1]
    return loaded[source]


def cut(l):
    a = load(l["source"])[int(l["start"] * RATE):]
    if l["dur"]: a = a[:int(l["dur"] * RATE)]
    if l["back"]: a = a[::-1]
    # playing faster or slower, like tape: the speed changes evenly over the layer
    steps = int(len(a) / ((l["speed"] + l["to"]) / 2))
    a = np.interp(np.cumsum(np.linspace(l["speed"], l["to"], steps)), np.arange(len(a)), a)
    if l["lp"]: a = sosfilt(butter(2, l["lp"], "low", fs=RATE, output="sos"), a)
    a = sosfilt(butter(2, l["hp"] or 35, "high", fs=RATE, output="sos"), a)
    a /= np.abs(a).max()
    return a * l["gain"]


def shape(a, l):
    rise, fade = (min(len(a) // 2, int(l[k] * RATE)) for k in ("rise", "fade"))
    a[:rise] *= np.linspace(0, 1, rise)
    a[len(a) - fade:] *= np.linspace(1, 0, fade) ** 2
    return a


def loudest(a):
    """The loudest 80 ms in dB, without the rumble that small speakers leave out."""
    b = sosfilt(butter(1, 250, "high", fs=RATE, output="sos"), a)
    size = min(len(b), int(.08 * RATE))
    return 10 * np.log10(np.convolve(b ** 2, np.ones(size) / size, "valid").max() + 1e-12)


def level(a, db):
    a = a * 10 ** ((db - loudest(a)) / 20)
    # peaks bend instead of clipping
    return np.where(np.abs(a) > .6, np.sign(a) * (.6 + .35 * np.tanh((np.abs(a) - .6) / .35)), a)


noise = np.random.default_rng(7)
room = noise.standard_normal(int(.7 * RATE)) * np.exp(-np.arange(int(.7 * RATE)) / RATE * 8)
room = sosfilt(butter(1, 3500, "low", fs=RATE, output="sos"), room)
room[:int(.012 * RATE)] = 0
room /= np.sqrt((room ** 2).sum())


def mix(layers):
    made = [(int(l["at"] * RATE), shape(cut(l), l)) for l in layers]
    a = np.zeros(max(at + len(b) for at, b in made))
    for at, b in made: a[at:at + len(b)] += b
    return a


def bake(db, wet, layers):
    a = mix(layers)
    a = np.concatenate([a, np.zeros(int(.6 * RATE * wet))])
    if wet: a = a + fftconvolve(a, room)[:len(a)] * wet
    loud = np.nonzero(np.abs(a) > np.abs(a).max() * .004)[0]
    a = a[:loud[-1] + 1]
    end = min(len(a) // 3, int(.12 * RATE))
    a[-end:] *= np.linspace(1, 0, end) ** 2
    return level(a, db)


def bake_loop(db, seconds, layers):
    """Goes around: what sticks out at the end is laid over the start, and longer layers fade into themselves."""
    size, seam = int(seconds * RATE), int(.35 * RATE)
    a = np.zeros(size)
    for l in layers:
        b = cut(l)
        if len(b) > size + seam: b = shape(b[:size + seam], {"rise": .35, "fade": 0}); b[size:] *= np.linspace(1, 0, seam)
        elif l["source"].startswith(("ui/", "magical")): b = shape(b, l)
        else:
            # too short: repeated over itself
            over = min(len(b) // 3, seam)
            count = max(1, round(size / (len(b) - over)))
            step = size // count
            over = max(1, len(b) - step)
            b = shape(b, {"rise": over / RATE, "fade": 0}); b[-over:] *= np.linspace(1, 0, over)
            for i in range(count): np.add.at(a, (np.arange(len(b)) + i * step) % size, b)
            continue
        np.add.at(a, (np.arange(len(b)) + int(l["at"] * RATE)) % size, b)
    a = level(np.tile(a, 3), db)[size:2 * size]
    # mp3 adds a bit of silence at both ends, so the client loops from 0.1 s to 0.1 s later in the next round
    return np.concatenate([a, a[:int(.25 * RATE)]])


def save(name, a):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-b:a", "80k", OUT / f"{name}.mp3"],
                   input=a.astype(np.float32).tobytes(), check=True)


OUT.mkdir(parents=True, exist_ok=True)
only = sys.argv[1:]
for name, (db, wet, variants) in SOUNDS.items():
    if only and name not in only: continue
    for i, layers in enumerate(variants): save(f"{name}_{i}", bake(db, wet, layers))
for name, (db, seconds, layers) in LOOPS.items():
    if only and name not in only: continue
    save(name, bake_loop(db, seconds, layers))
LIST.write_text(json.dumps({"variants": {name: len(v[2]) for name, v in SOUNDS.items()}, "loops": {name: v[1] for name, v in LOOPS.items()}}, indent=2) + "\n")
