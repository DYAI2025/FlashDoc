#!/usr/bin/env python3
"""Original 45 s ambient / lo-fi cue in D major, 80 BPM. Synthesised from scratch, numpy only."""
import os, re, subprocess, wave
import numpy as np

OUT = os.path.dirname(os.path.abspath(__file__))
FF = 'ffmpeg'
SR = 48000
DUR = 45.0
N = int(SR * DUR)
TAIL = SR * 2                       # work buffer is longer, then cut
L = N + TAIL
BEAT = 0.75
BAR = 3.0
rng = np.random.default_rng(20270101)
T = np.arange(L) / SR


# ---------------------------------------------------------------- helpers
def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)

def db(x):
    return 10 ** (x / 20)

def curve(points, n=L, sr=SR):
    """smooth automation: cosine interpolation between (sec, value)"""
    t = np.arange(n) / sr
    p = np.array(points, float)
    i = np.clip(np.searchsorted(p[:, 0], t, 'right') - 1, 0, len(p) - 2)
    u = np.clip((t - p[i, 0]) / (p[i + 1, 0] - p[i, 0]), 0, 1)
    u = .5 - .5 * np.cos(np.pi * u)
    return p[i, 1] * (1 - u) + p[i + 1, 1] * u

def fftfilt(x, resp):
    """zero-phase filter, resp(f) -> gain. x is (..., n); padded against wrap."""
    n = x.shape[-1]
    m = 1 << int(np.ceil(np.log2(n + SR // 4)))
    X = np.fft.rfft(x, m)
    return np.fft.irfft(X * resp(np.fft.rfftfreq(m, 1 / SR)), m)[..., :n]

def lp(fc, o=2):
    return lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * o))

def hp(fc, o=2):
    return lambda f: (f / fc) ** o / np.sqrt(1 + (f / fc) ** (2 * o))

def bp(a, b, o=2):
    return lambda f: hp(a, o)(f) * lp(b, o)(f)

def add(buf, t0, sig):
    i = int(round(t0 * SR))
    if i < 0:
        sig = sig[..., -i:]; i = 0
    n = min(sig.shape[-1], buf.shape[-1] - i)
    if n > 0:
        buf[..., i:i + n] += sig[..., :n]

def pan(x, p):
    a = (np.clip(p, -1, 1) + 1) * np.pi / 4
    return np.stack([np.cos(a) * x, np.sin(a) * x])

def wav(name, x):
    d = rng.random(x.shape) - rng.random(x.shape)          # TPDF dither, 24 bit
    i = np.clip(np.round(x * 8388607 + d), -8388608, 8388607).astype('<i4')
    b = i.T.reshape(-1, 1).view(np.uint8).reshape(-1, 4)[:, :3].tobytes()
    with wave.open(os.path.join(OUT, name), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(3); w.setframerate(SR); w.writeframes(b)


# ---------------------------------------------------------------- harmony
# One chord per bar, voices move by step or stay. Bass is separate.
PAD = [
    [50, 57, 62, 64, 66],       # 1  Dadd9
    [50, 55, 59, 66, 69],       # 2  Gmaj9
    [52, 59, 62, 66],           # 3  Em9           (thin)
    [52, 57, 62, 67],           # 4  A7sus4        (unresolved)
    [50, 57, 61, 66, 69],       # 5  Dmaj7         (arrival)
    [50, 57, 61, 66, 69],       # 6  Bm9
    [50, 59, 62, 66, 71],       # 7  Gmaj7
    [52, 57, 61, 64, 71],       # 8  Aadd9
    [52, 57, 61, 66, 69],       # 9  F#m7
    [50, 59, 62, 66, 69],       # 10 Gmaj9
    [52, 57, 61, 64, 71],       # 11 Aadd9
    [50, 57, 61, 66],           # 12 Bm9           (calmer)
    [50, 55, 59, 66],           # 13 Gmaj7
    [50, 57, 62, 64, 66],       # 14 Dadd9         (home)
    [50, 57, 62, 64, 66],       # 15 Dadd9, held
]
BASS = [38, 31, 28, 33, 38, 35, 31, 33, 30, 31, 33, 35, 31, 38, 38]


# ---------------------------------------------------------------- pad
def pad_note(m, dur, seed):
    """Seven detuned voices, additive, brightness moves with a slow per-note lowpass."""
    r = np.random.default_rng(seed)
    att, rel = 1.5, 2.6
    n = int((dur + rel) * SR)
    t = np.arange(n) / SR
    f0 = hz(m)
    out = np.zeros((2, n))
    env = np.minimum(1, t / att)
    env = .5 - .5 * np.cos(np.pi * env)
    end = np.clip((t - dur) / rel, 0, 1)
    env *= (.5 + .5 * np.cos(np.pi * end)) ** 1.3
    lfo = np.sin(2 * np.pi * (.07 + .05 * r.random()) * t + 6.28 * r.random())
    fc = f0 * 1.25 + 800 * (1 + .45 * lfo) * (.45 + .55 * env)
    H = int(min(14, 3200 // f0))
    gains = [(1 / k ** 1.15) / np.sqrt(1 + (k * f0 / fc) ** 4) for k in range(1, H + 1)]
    cents = np.array([-9, -5.5, -2.5, 0, 2.8, 5.2, 8.6])
    for v, c in enumerate(cents):
        drift = 1.6 * np.sin(2 * np.pi * (.11 + .17 * r.random()) * t + 6.28 * r.random())
        f = f0 * 2 ** ((c + drift) / 1200)
        z = np.exp(1j * (2 * np.pi * np.cumsum(f) / SR))
        zk = np.ones(n, complex)
        s = np.zeros(n)
        for g in gains:
            zk = zk * z
            s += g * (zk * np.exp(6.283j * r.random())).real
        out += pan(s * (1 - .05 * abs(c)), (v - 3) / 3 * .85 * (1 if seed % 2 else -1))
    return out * env / 4.2

def render_pad():
    buf = np.zeros((2, L))
    # tie common tones instead of striking them again
    used, k = set(), 0
    for b, ch in enumerate(PAD):
        for m in ch:
            if (b, m) in used:
                continue
            e = b
            while e < 15 and m in PAD[e]:
                used.add((e, m)); e += 1
            # arrival at 12 s and home at 39 s get fresh attacks
            start = b * BAR - .55 if b else 0.0
            k += 1
            w = 1.0 if m < 58 else .82 if m < 65 else .66
            add(buf, start, w * pad_note(m, (e - b) * BAR - (0 if b else .55) + (.35 if e < 15 else 0), 100 + k))
    return buf


# ---------------------------------------------------------------- felt piano / tine
def felt(m, vel, length=None, tine=.12):
    """Inharmonic partials with their own decay, two strings beating, soft hammer."""
    f0 = hz(m)
    length = length or 4.5
    n = int(length * SR)
    t = np.arange(n) / SR
    B = 2.2e-4 * 2 ** ((m - 48) / 14)
    t60 = 6.5 * 2 ** (-(m - 48) / 17)
    s = np.zeros((2, n))
    wow = .0018 * np.sin(2 * np.pi * .55 * t + 6.28 * rng.random())      # tape-like, radians per f0/440
    hit = .13 + .02 * rng.normal()
    for k in range(1, 11):
        fk = k * f0 * np.sqrt(1 + B * k * k)
        if fk > 5200:
            break
        a = np.exp(-(k - 1) * (1.12 - .55 * vel)) * (.35 + .65 * abs(np.sin(np.pi * k * hit)) / np.sin(np.pi * hit) if k > 1 else 1)
        a *= rng.uniform(.85, 1.1) / (1 + (fk / 2600) ** 2)
        d = 6.9 / (t60 / (1 + .42 * (k - 1)))
        for j, cent in enumerate((-.7, .6)):
            ph = rng.random() * 6.28
            g = a * (.6 if j == 0 else .4)
            e = np.exp(-d * (1.0 if j == 0 else .55) * t)
            sig = g * e * np.sin(2 * np.pi * fk * 2 ** (cent / 1200) * t + ph + wow * fk / 2)
            s[0] += sig * (1.0 if j == 0 else .72)
            s[1] += sig * (.72 if j == 0 else 1.0)
    # Rhodes-like tine: gentle FM that dies quickly
    idx = (.5 + .6 * vel) * np.exp(-t * 7)
    s += tine * np.exp(-t * 2.6) * np.sin(2 * np.pi * f0 * t + idx * np.sin(2 * np.pi * f0 * t * 2.001))
    # felt thump
    th = fftfilt(rng.normal(size=n) * np.exp(-t * 55), bp(90, 420))
    s += th * .35 * vel
    a_s = int((.011 - .005 * vel) * SR)
    env = np.ones(n)
    env[:a_s] = .5 - .5 * np.cos(np.pi * np.arange(a_s) / a_s)
    r_s = int(.5 * SR)
    env[-r_s:] *= .5 + .5 * np.cos(np.pi * np.arange(r_s) / r_s)
    return s * env * vel ** 1.25

# (bar, beat, midi, velocity) - bars count from 1
MEL = [
    (1, 1.0, 69, .42), (1, 2.5, 76, .46), (2, 1.0, 74, .44), (2, 2.5, 71, .36),
    # the problem: fewer notes, ends on the hanging fourth
    (3, 1.0, 71, .36), (3, 2.5, 66, .30), (4, 1.0, 74, .38), (4, 2.5, 67, .28),
    # the solution: theme A
    (5, 0.0, 78, .60), (5, 1.5, 76, .46), (5, 2.0, 73, .44), (5, 3.0, 69, .42),
    (6, 0.5, 74, .52), (6, 2.0, 73, .44), (6, 3.0, 69, .40),
    (7, 0.0, 71, .48), (7, 1.5, 74, .50), (7, 2.5, 78, .54), (7, 3.5, 76, .42),
    (8, 0.0, 76, .58), (8, 1.5, 73, .44), (8, 2.5, 71, .42),
    (9, 0.0, 73, .50), (9, 1.5, 76, .48), (9, 2.5, 81, .54), (9, 3.5, 78, .42),
    # theme lifted
    (10, 0.0, 78, .60), (10, 1.5, 74, .46), (10, 2.0, 76, .46), (10, 3.0, 78, .48),
    (11, 0.0, 76, .58), (11, 1.5, 73, .44), (11, 2.5, 69, .42), (11, 3.5, 71, .36),
    # calmer
    (12, 0.0, 74, .46), (12, 2.0, 73, .36), (13, 0.0, 71, .42), (13, 2.0, 74, .38), (13, 3.0, 76, .32),
    # home
    (14, 0.0, 74, .54), (14, 1.5, 69, .36), (14, 3.0, 66, .32), (15, 0.5, 74, .24),
]
COMP = {  # broken left-hand chords, 8th positions
    1: [(0, 50, .36), (.5, 57, .28)], 2: [(0, 55, .32), (.5, 62, .26)],
    3: [(0, 52, .24)], 4: [(0, 57, .24), (.5, 62, .20)],
    14: [(0, 50, .44), (.5, 57, .34), (1, 64, .30), (2, 62, .24)], 15: [(0, 50, .28), (1.5, 57, .20)],
}
ARP = {5: [50, 57, 61, 66], 6: [47, 54, 61, 66], 7: [43, 50, 59, 62], 8: [45, 52, 61, 64], 9: [42, 52, 57, 61],
       10: [43, 50, 59, 66], 11: [45, 52, 61, 64], 12: [47, 54, 57, 66], 13: [43, 50, 59, 62]}

def human(bar, beat, spread=.011):
    swing = .028 if abs(beat % 1 - .5) < .01 else 0
    return max(0.0, (bar - 1) * BAR + beat * BEAT + swing + rng.normal(0, spread) + .006)

def render_keys():
    buf = np.zeros((2, L))
    def play(bar, beat, m, v, g=1.0, **k):
        v = float(np.clip(v * rng.uniform(.92, 1.08), .1, .9))
        x = felt(m, v, **k)
        p = np.clip((m - 64) / 34, -.5, .5)
        x = x * np.sqrt(np.array([[1 - p], [1 + p]]))
        add(buf, human(bar, beat), g * x)
    for b, bt, m, v in MEL:
        play(b, bt, m, v, 1.0)
    for b, ns in COMP.items():
        for bt, m, v in ns:
            play(b, bt, m, v, .8)
    for b, (a, c, d, e) in ARP.items():
        soft = .72 if b >= 12 else 1.0
        for bt, m, v in [(0, a, .44), (.5, c, .32), (1, d, .34), (2, e, .32), (2.5, d, .28)] + ([(3.5, c, .22)] if b < 12 else []):
            play(b, bt, m, v * soft, .78, tine=.2)
    return buf


# ---------------------------------------------------------------- bass, drums, air
def render_bass():
    buf = np.zeros(L)
    def note(t0, dur, m, v):
        n = int((dur + .5) * SR); t = np.arange(n) / SR
        e = np.minimum(1, t / .09); e = .5 - .5 * np.cos(np.pi * e)
        x = np.clip((t - dur) / .5, 0, 1); e = e * (.5 + .5 * np.cos(np.pi * x)) * (.72 + .28 * np.exp(-t * 1.1))
        w = 2 * np.pi * hz(m) * t
        add(buf, t0, v * e * (np.sin(w) + .30 * np.sin(2 * w + .4) + .13 * np.sin(3 * w + 1) + .04 * np.sin(4 * w)))
    for b, m in enumerate(BASS):
        v = [.50, .50, .32, .36, .9, .85, .88, .88, .85, .92, .9, .62, .6, .72, 0][b]
        if b == 13:
            note(b * BAR, 4.0, m, v)
        elif 4 <= b <= 10:
            note(b * BAR, 1.95 - .1, m, v)
            note(b * BAR + 2.5 * BEAT + .02, 1.02, m, v * .72)
        elif v:
            note(b * BAR, 2.75, m, v)
    return np.stack([buf, buf])

def render_drums():
    kick = np.zeros(L); hat = np.zeros((2, L))
    n = int(.5 * SR); t = np.arange(n) / SR
    ph = 2 * np.pi * np.cumsum(47 + 46 * np.exp(-t * 34)) / SR
    k0 = np.sin(ph) * np.exp(-t * 9.5) * (1 - np.exp(-t * 500)) * np.clip((.5 - t) / .1, 0, 1)
    def brush(dur, lo, hi, att, dec):
        m = int(dur * SR); u = np.arange(m) / SR
        x = fftfilt(rng.normal(size=(2, m)), bp(lo, hi))
        x = np.stack([x[0] + .45 * x[1], x[1] + .45 * x[0]])
        e = (1 - np.exp(-u / att)) * np.exp(-u / dec) * np.clip((dur - u) / (.2 * dur), 0, 1)
        return x * e
    for b in range(5, 13):
        calm = b == 12
        full = b >= 8
        for bt, v in ([(0, .6)] if calm else [(0, .9), (2.5, .62)] + ([(1.5, .28)] if full and b % 2 else [])):
            add(kick, human(b, bt, .004), v * k0)
        for i in range(8):
            if calm and i % 2 == 0: continue
            v = (.30 if i % 2 == 0 else .55) * rng.uniform(.72, 1.1) * (.55 if calm else .75 if not full else 1)
            p = .25 * np.array([[1.], [-1.]])
            add(hat, human(b, i / 2, .006), v * (1 - p) * brush(.17, 2600, 5600, .005, .034))
        if not calm:
            for bt in (1, 3):                      # brush sweep where a snare would sit
                add(hat, human(b, bt, .008) - .012, .42 * (1 if full else .75) * brush(.36, 700, 3400, .022, .085))
    return np.stack([kick, kick]), hat

def render_shimmer():
    """sparse high sines with slow bloom; only heard through the reverb"""
    buf = np.zeros((2, L))
    ev = [(0.9, 86, .7), (3.9, 90, .6), (7.4, 83, .28), (12.1, 90, 1), (13.7, 93, .7), (16.4, 88, .7), (19.0, 86, .8),
          (21.2, 88, .9), (23.0, 85, .6), (25.1, 93, .7), (27.1, 90, 1), (28.9, 86, .8), (30.8, 88, .8), (34.4, 85, .5), (37.0, 86, .5),
          (39.1, 90, .9), (40.3, 81, .6), (41.2, 86, .5)]
    for t0, m, v in ev:
        n = int(3.6 * SR); t = np.arange(n) / SR
        e = (1 - np.exp(-t / .35)) * np.exp(-t / .9) * np.clip((3.6 - t) / .6, 0, 1)
        f = hz(m)
        x = sum(g * np.sin(2 * np.pi * f * r * t * 2 ** (c / 1200) + rng.random() * 6.28) for g, r, c in
                ((.5, 1, -1.6), (.5, 1, 1.6), (.16, 2.0, 1), (.3, .5, 2)))
        add(buf, t0, pan(x * e * v, rng.uniform(-.7, .7)))
    return buf

def render_air():
    """breath of filtered noise, plus soft swells into 12 s, 27 s and 39 s"""
    x = fftfilt(rng.normal(size=(2, L)), bp(350, 1700, 1.5))
    x = np.stack([x[0] + .3 * x[1], x[1] + .3 * x[0]])
    g = curve([(0, .10), (3, .3), (6, .14), (9.6, .14), (11.95, .9), (12.8, .22), (20, .25), (21, .36), (22, .2), (25.5, .2),
               (26.95, .6), (27.8, .22), (33, .2), (37.5, .16), (38.95, .42), (40, .14), (43, .03), (45, 0), (47, 0)])
    return x * g * (1 + .25 * np.sin(2 * np.pi * .13 * T))


# ---------------------------------------------------------------- reverb
def make_ir(seconds=5.0, rt=(3.6, 3.0, 1.9, .9), seed=7):
    """decorrelated noise, four bands with their own RT60, sparse early reflections"""
    r = np.random.default_rng(seed)
    n = int(seconds * SR); t = np.arange(n) / SR
    edges = [(90, 350), (350, 1400), (1400, 3800), (3800, 7500)]
    lev = [.55, 1, .62, .22]
    ir = np.zeros((2, n))
    for (a, b), g, R in zip(edges, lev, rt):
        ir += g * fftfilt(r.normal(size=(2, n)), bp(a, b, 1.5)) * np.exp(-6.91 * t / R)
    ir *= (1 - np.exp(-t / .035))                              # diffuse build-up
    ir *= np.clip((seconds - t) / 1.0, 0, 1)
    pre = int(.022 * SR)
    ir = np.concatenate([np.zeros((2, pre)), ir], 1)[:, :n]
    ir /= np.sqrt((ir ** 2).sum(1, keepdims=True))
    for c in range(2):
        for _ in range(9):
            d = r.uniform(.011, .075)
            i = int(d * SR); w = np.hanning(49); w /= w.sum()
            ir[c, i:i + 49] += .16 * np.exp(-d * 22) * r.choice([-1, 1]) * w * 2
    return ir

def reverb(x, ir):
    m = 1 << int(np.ceil(np.log2(x.shape[-1] + ir.shape[-1])))
    return np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m)[..., :x.shape[-1]]


def drift_taps(x):
    """three slowly moving taps: keeps single notes from ringing on one side of the room"""
    i = np.arange(x.shape[1]); out = np.zeros_like(x)
    for c in range(2):
        for j, (f, d) in enumerate(((.31, 3.0), (.43, 7.5), (.57, 12.5))):
            ms = d + 1.0 * np.sin(2 * np.pi * f * i / SR + 2.1 * j + 1.3 * c)
            out[c] += np.interp(i - ms * SR / 1000, i, x[c], left=0) / np.sqrt(3)
    return out


# ---------------------------------------------------------------- master
def measure(path):
    e = subprocess.run([FF, '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                       capture_output=True, text=True).stderr
    s = e[e.rindex('Summary:'):]
    return (float(re.search(r'I:\s+(-?[\d.]+) LUFS', s)[1]), float(re.search(r'Peak:\s+(-?[\d.]+) dBFS', s)[1]),
            float(re.search(r'LRA:\s+(-?[\d.]+) LU', s)[1]))

def glue(x, thr=-19.0, ratio=1.7):
    """slow stereo-linked compressor (RMS, Gaussian window so it never clicks)"""
    hop = 480
    p = (x ** 2).mean(0)
    q = p[:len(p) // hop * hop].reshape(-1, hop).mean(1)
    w = np.exp(-.5 * (np.arange(-40, 41) / 14) ** 2); w /= w.sum()
    lev = 10 * np.log10(np.convolve(np.pad(q, 40, 'edge'), w, 'valid') + 1e-12)
    over = lev - thr
    soft = np.where(over < -4, 0, np.where(over > 4, over, (over + 4) ** 2 / 16))
    g = -(1 - 1 / ratio) * soft
    return x * db(np.interp(np.arange(x.shape[1]), (np.arange(len(g)) + .5) * hop, g))

def limit(x, ceil):
    """look-ahead limiter on 4x oversampled peaks, smoothed gain"""
    n = x.shape[1]
    X = np.fft.rfft(x, n)
    up = np.fft.irfft(X, n * 4) * 4
    pk = np.abs(up).max(0).reshape(n, 4).max(1)
    g = np.minimum(1, ceil / np.maximum(pk, 1e-9))
    w = 240                                                    # 5 ms each way
    pad = np.pad(g, w, constant_values=1)
    s, span = pad, 1                                           # running minimum by doubling
    while span < 2 * w + 1:
        step = min(span, 2 * w + 1 - span)
        s = np.minimum(s[:-step], s[step:]); span += step
    k = np.hanning(2 * w + 1); k /= k.sum()
    m = 1 << int(np.ceil(np.log2(n + 4 * w)))
    sp = np.pad(s, w, mode='edge')
    sm = np.fft.irfft(np.fft.rfft(sp, m) * np.fft.rfft(k, m), m)[2 * w:2 * w + n]
    return x * np.minimum(sm, 1), 20 * np.log10(sm.min())


GAIN = dict(pad=-17.0, keys=-4.5, bass=-18.0, kick=-11.5, hat=-15.5, shim=-25.5, air=-27.0)
SEND = dict(pad=.30, keys=.27, hat=.14, shim=.8, air=.4, kick=.02)

def track():
    st = dict(pad=render_pad(), keys=render_keys(), bass=render_bass(), shim=render_shimmer(), air=render_air())
    st['kick'], st['hat'] = render_drums()
    st['keys'] = fftfilt(st['keys'], lambda f: lp(4800, 1)(f) * hp(70, 1)(f))
    st['pad'] = fftfilt(st['pad'], hp(130, 1))
    auto = curve([(0, .0), (.9, .75), (5, .85), (6.6, .60), (11, .66), (12.3, 1.0), (21, 1.0), (22, 1.08), (27, 1.08), (28, 1.16),
                  (32.5, 1.14), (34, .84), (38.5, .80), (39.8, .98), (42, .8), (45, .55), (47, .5)])
    st['pad'] *= auto
    # gentle pump under the kick
    duck = fftfilt(np.abs(st['kick'][0]), lp(3, 1)); duck = np.clip(duck / (duck.max() + 1e-9), 0, 1)
    st['pad'] *= 1 - .13 * duck
    st['bass'] *= 1 - .16 * duck
    for k in st:
        st[k] = st[k] * db(GAIN[k])
    wet = reverb(drift_taps(sum(st[k] * s for k, s in SEND.items())), make_ir())
    st['shim'] *= .25
    mix = sum(st.values()) + wet * .8
    levels = {k: round(float(20 * np.log10(np.sqrt((v[:, 12 * SR:33 * SR] ** 2).mean()))), 1) for k, v in {**st, 'wet': wet * .8}.items()}
    print('stem RMS 12-33 s', levels)
    pk = {k: round(float(20 * np.log10(np.abs(v[:, :N]).max())), 1) for k, v in st.items()}
    print('stem peaks', pk)
    mix = mix[:, :N]
    mix = fftfilt(mix, lambda f: hp(27, 2)(f) * lp(8500, 1.5)(f) * (1 - .14 * np.exp(-(np.log2(np.maximum(f, 1) / 280)) ** 2 / .5)))
    mix = glue(mix * db(-18 - 20 * np.log10(np.sqrt((mix ** 2).mean()))))
    # fades: 15 ms in, long natural curve out, true zero at the end
    fade = np.ones(N)
    i = int(.015 * SR); fade[:i] = .5 - .5 * np.cos(np.pi * np.arange(i) / i)
    a, b = int(41.8 * SR), N - int(.02 * SR)
    u = np.clip((np.arange(a, N) - a) / (b - a), 0, 1)
    fade[a:] = (.5 + .5 * np.cos(np.pi * u)) ** 1.35
    mix -= mix.mean(1, keepdims=True)
    mix *= fade
    mix -= (mix.sum(1) / fade.sum())[:, None] * fade             # no DC, and still exact zero at the end
    g = 0.0
    p = os.path.join(OUT, 'track.wav')
    for _ in range(4):
        y, red = limit(mix * db(g), db(-2.2))
        wav('track.wav', y)
        I, tp, lra = measure(p)
        print(f'gain {g:+.2f} dB  I {I}  TP {tp}  LRA {lra}  max limiting {red:.1f} dB')
        if abs(I + 16) <= .1: break
        g += -16 - I


# ---------------------------------------------------------------- effects
def finish(name, x, peak, fin=.0005, fout=.05):
    n = x.shape[1]
    x = fftfilt(x, hp(40, 1))
    a, b = max(1, int(fin * SR)), int(fout * SR)
    e = np.ones(n)
    e[:a] = .5 - .5 * np.cos(np.pi * np.arange(a) / a)
    e[-b:] *= .5 + .5 * np.cos(np.pi * np.arange(1, b + 1) / b)
    x = x * e
    x -= (x.sum(1) / e.sum())[:, None] * e
    wav(name, x * db(peak) / np.abs(x).max())

def effects():
    small = make_ir(1.2, (.5, .45, .3, .15), 11)
    # click: press and lighter release, each a damped body resonance and a tiny noise tick
    n = int(.25 * SR); x = np.zeros((2, n))
    def tick(v, f):
        m = int(.06 * SR); t = np.arange(m) / SR
        s = .8 * np.sin(2 * np.pi * f * t) * np.exp(-t * 260) + .5 * np.sin(2 * np.pi * f * .43 * t) * np.exp(-t * 130)
        s += .9 * fftfilt(rng.normal(size=m), bp(900, 3600)) * np.exp(-t * 420)
        return v * s * (1 - np.exp(-t * 2500)) * np.clip((.06 - t) / .02, 0, 1)
    add(x, .004, pan(tick(1, 1250), -.05)); add(x, .082, pan(tick(.5, 1550), .05))
    finish('click.wav', x + .10 * reverb(x, small), -14)
    # whoosh: noise through a moving band, built from overlapping fixed bands
    n = int(.8 * SR); t = np.arange(n) / SR; x = np.zeros((2, n))
    centre = np.log2(320) + 2.1 * np.sin(np.pi * np.clip(t / .8, 0, 1) ** .9) ** 1.2
    for c in np.arange(7.6, 11.9, .3):
        nb = fftfilt(rng.normal(size=(2, n)), lambda f: np.exp(-.5 * ((np.log2(np.maximum(f, 1)) - c) / .28) ** 2))
        nb /= np.sqrt((nb ** 2).mean())
        x += nb * np.exp(-.5 * ((centre - c) / .5) ** 2) * 2 ** (-(c - 8) * .22)
    x = np.stack([x[0] + .4 * x[1], x[1] + .4 * x[0]])
    e = np.sin(np.pi * np.clip(t / .8, 0, 1) ** .8) ** 2.2
    mv = .35 * (2 * t / .8 - 1)
    finish('whoosh.wav', x * e * np.sqrt(np.stack([1 - mv, 1 + mv])), -15, .01, .06)
    # chime: A4 -> D5, fifth to tonic, with a soft octave halo
    n = int(1.5 * SR); x = np.zeros((2, n))
    def bell(m, v):
        k = int(1.5 * SR); t = np.arange(k) / SR; f = hz(m)
        s = sum(a * np.exp(-t * d) * np.sin(2 * np.pi * f * r * t) for a, r, d in
                ((1, 1, 3.2), (.34, 2.003, 4.6), (.10, 3.01, 8), (.045, 4.2, 14)))
        return v * s * (1 - np.exp(-t * 330))
    add(x, .006, pan(bell(69, .8), -.18)); add(x, .165, pan(bell(74, 1.0), .18)); add(x, .175, pan(bell(81, .10), .35))
    finish('chime.wav', x + .30 * reverb(x, make_ir(1.5, (1.4, 1.2, .8, .4), 12)), -13, .002, .45)


if __name__ == '__main__':
    track()
    effects()
