"""Builds the gun sounds in src/assets/guns/ from real recordings.

The recordings are the Free Firearm Sound Library (CC0, see CREDITS.md). They are 3 GB, so they are
not in this repo. Fetch only what is needed, then run this with numpy and ffmpeg installed:

    git clone --depth 1 --filter=blob:none --no-checkout https://github.com/buddingmonkey/FreeFirearmsSFXLibrary lib
    git -C lib sparse-checkout set --no-cone '/Prepared SFX/' '/Master Tracks/AR-15/' '/Master Tracks/Walther PPQ/' '/Master Tracks/Tikka/' '/Master Tracks/Nova/'
    git -C lib checkout
    python art/gunshots.py lib

A shot recorded up close is a bare crack, about 50 ms long, which is small and dry on its own. So each
shot here is four layers: the close crack, the same gun from mid distance (the blast rolling away),
the low end of a full-power rifle, and a short thump for the punch in the chest.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np

RATE = 48000
OUT = Path(__file__).resolve().parent.parent / 'src/assets/guns'
LIB = Path(sys.argv[1])
NEAR_3006 = ('Prepared SFX/1917/B_24P.wav', 1.30)

# Each take is a close recording and a mid-distance one, with the second each shot starts at.
# In the mid-distance files the bullet's crack arrives first. The times here are the blast after it.
# body, low and thump are layer levels against the crack. bright tilts the top end of
# the crack, and presence lifts the finished shot above 1800 Hz. tail is the
# seconds until the shot has faded by 60 dB. drive is how hard the mix is pushed into saturation.
AR, AK, TIKKA, M12, PPQ, COLT = ('Prepared SFX/' + p for p in ('AR-15/D_', 'AK-47/C_', 'Tikka/W_', 'Model 12/K_', 'Walther PPQ/X_', '1911/A_'))
AR_TAKES = [((AR + '32P.wav', .70), (AR + '24P.wav', .67)), ((AR + '32P.wav', 5.64), (AR + '24P.wav', 4.03)), ((AR + '32P.wav', .70), (AR + '24P.wav', 4.03))]
SHOTS = {
    'rifle': dict(takes=AR_TAKES, speed=.96, body=.85, low=.5, thump=.55, pitch=(125, 48), presence=1, bright=1, tail=.75, drive=2.4),
    'carbine': dict(takes=AR_TAKES, speed=1.06, body=.75, low=.35, thump=.45, pitch=(145, 56), presence=1.2, bright=1.25, tail=.6, drive=2.2),
    'lmg': dict(takes=[((AK + '28P.wav', t), (AK + '31P.wav', m)) for t, m in ((.61, .44), (3.25, 4.50), (6.02, .44))], speed=.88, body=1, low=.7, thump=.75, pitch=(105, 42), presence=1, bright=.8, tail=.65, drive=3),
    'scoped': dict(takes=[((TIKKA + '29P.wav', .57), (TIKKA + '24P.wav', .86)), ((TIKKA + '29P.wav', 5.66), (TIKKA + '24P.wav', 5.49))], speed=.9, body=1.1, low=.9, thump=.9, pitch=(95, 34), presence=1, bright=1, tail=1.7, drive=3),
    'shotgun': dict(takes=[((M12 + '22P.wav', .84), (M12 + '17P.wav', 1.01)), ((M12 + '22P.wav', 7.45), (M12 + '17P.wav', 7.17))], speed=.86, body=1.1, low=.9, thump=1, pitch=(90, 36), presence=1.1, bright=.75, tail=1.2, drive=3.2),
    'sidearm': dict(takes=[((PPQ + '39P.wav', 1.41), (COLT + '34P.wav', 1.62)), ((PPQ + '39P.wav', 6.44), (COLT + '34P.wav', 6.75))], speed=1, body=.6, low=.25, thump=.4, pitch=(160, 65), presence=0.7, bright=1.1, tail=.5, drive=2),
}

# Handling: the file, then the seconds to cut from and to.
M = 'Master Tracks/'
HANDLING = {
    'rifle-out': (M + 'AR-15/D_5.wav', 1.15, 1.75), 'rifle-in': (M + 'AR-15/D_4.wav', .9, 1.5), 'rifle-rack': (M + 'AR-15/D_13.wav', .28, .6), 'rifle-dry': (M + 'AR-15/D_16.wav', .3, .55),
    'sidearm-out': (M + 'Walther PPQ/X_5.wav', 1.3, 1.65), 'sidearm-in': (M + 'Walther PPQ/X_4.wav', .8, 1.15), 'sidearm-rack': (M + 'Walther PPQ/X_17.wav', 1.1, 1.4), 'sidearm-dry': (M + 'Walther PPQ/X_18.wav', .5, .75),
    'scoped-out': (M + 'Tikka/W_5.wav', 1, 1.35), 'scoped-in': (M + 'Tikka/W_4.wav', .95, 1.45), 'scoped-rack': (M + 'Tikka/W_16.wav', .33, 1.3),
    'shotgun-shell': (M + 'Nova/O_3.wav', 1.28, 2), 'shotgun-rack': (M + 'Nova/O_6.wav', .98, 1.6),
}


def load(name):
    """The left channel only. Left and right are far enough apart that mixing them cancels."""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', LIB / name, '-af', f'pan=mono|c0=c0,aresample={RATE}', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def band(x, low=0, high=RATE, slope=2):
    f = np.fft.rfftfreq(len(x) * 2, 1 / RATE) + 1e-9
    return np.fft.irfft(np.fft.rfft(x, len(x) * 2) / np.sqrt((1 + (low / f) ** (2 * slope)) * (1 + (f / high) ** (2 * slope))))[:len(x)]


def faster(x, by):
    return np.interp(np.arange(0, len(x) - 1, by), np.arange(len(x)), x)


def cut(take, seconds, speed):
    """Starts exactly where the shot does, so the layers land together."""
    x, at = load(take[0]), int((take[1] - .01) * RATE)
    near = np.abs(x[at:at + int(.03 * RATE)])
    at += max(0, int(np.argmax(near > near.max() * .3)) - 24)
    x = faster(x[at:at + int(seconds * speed * RATE) + 2], speed)
    x = np.pad(x, (0, max(0, int(seconds * RATE) - len(x))))[:int(seconds * RATE)]
    x[:24] *= np.linspace(0, 1, 24)
    return x / np.abs(x).max()


def save(name, x, peak):
    x = x * peak / np.abs(x).max()
    OUT.mkdir(parents=True, exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-c:a', 'libopus', '-b:a', '96k', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-map_metadata', '-1', OUT / f'{name}.ogg'],
                   input=x.astype(np.float32).tobytes(), check=True)


def shot(near, mid, s):
    long = s['tail']
    t = np.arange(int(long * RATE)) / RATE
    crack = cut(near, long, s['speed'])
    crack += (s['bright'] - 1) * band(crack, low=2500)
    body = cut(mid, long, s['speed'])
    low = band(cut(NEAR_3006, long, .8), high=170)
    start, end = s['pitch']
    sweep = end + (start - end) * np.exp(-t / .03)
    thump = np.sin(2 * np.pi * np.cumsum(sweep) / RATE) * np.exp(-t / .055) * np.minimum(1, t / .002)
    x = crack + s['body'] * body + s['low'] * low / np.abs(low).max() + s['thump'] * thump
    x = np.tanh(s['drive'] * band(x, low=32) / np.abs(x).max())
    # Small speakers play little below 200 Hz, so lift the part of the crack they can play.
    x += s['presence'] * band(x, low=1800)
    # Saturation lifts the background as well, so fade it out again.
    return band(x, low=28, high=17000) * 10 ** (-3 * np.maximum(0, t - .06) / (long - .06))


def main():
    for name, s in SHOTS.items():
        for i, (near, mid) in enumerate(s['takes']):
            save(f'{name}-{i + 1}', shot(near, mid, s), .9)
    for name, (file, start, end) in HANDLING.items():
        x = load(file)[int(start * RATE):int(end * RATE)]
        fade = int(.01 * RATE)
        x[:fade] *= np.linspace(0, 1, fade)
        x[-fade * 3:] *= np.linspace(1, 0, fade * 3)
        save(name, band(x, low=90), .9)


main()
