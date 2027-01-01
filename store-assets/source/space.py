"""Original space art for FlashDoc, computed from noise. No stock images."""
import sys, zlib, struct
import numpy as np
out = sys.argv[1]
def png(name, a):
    a = np.clip(a * 255 + np.random.default_rng(1).uniform(-.5, .5, a.shape), 0, 255).round().astype(np.uint8)
    h, w, c = a.shape
    raw = np.concatenate([np.zeros((h, 1), np.uint8), a.reshape(h, -1)], 1).tobytes()
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    open(f'{out}/{name}.png', 'wb').write(b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, {3: 2, 4: 6}[c], 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw, 6)) + ch(b'IEND', b''))
def noise(h, w, beta, seed, stretch=1):
    r = np.random.default_rng(seed)
    fy = np.fft.fftfreq(h)[:, None] * h * stretch; fx = np.fft.rfftfreq(w)[None] * w * h / w
    f = np.sqrt(fx**2 + fy**2); f[0, 0] = 1
    s = (r.normal(size=f.shape) + 1j * r.normal(size=f.shape)) / f**(beta / 2); s[0, 0] = 0
    n = np.fft.irfft2(s, (h, w)); n -= n.min(); return n / n.max()
smooth = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
col = lambda s: (np.array([int(s[i:i + 2], 16) for i in (0, 2, 4)]) / 255) ** 2.2
def blur(img, s):
    h, w = img.shape[:2]; fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.rfftfreq(w)[None]
    g = np.exp(-2 * (np.pi * s)**2 * (fx**2 + fy**2))
    return np.stack([np.fft.irfft2(np.fft.rfft2(img[..., i]) * g, (h, w)) for i in range(img.shape[2])], -1)
H, W = 1600, 2560
# --- nebula
a, b, c = noise(H, W, 4.0, 11), noise(H, W, 3.9, 23), noise(H, W, 3.6, 5)
yy, xx = np.mgrid[0:H, 0:W]; u, v = xx / W, yy / H
def warp(n, k, sx, sy):
    y, x = (yy + (sy - .5) * k) % H, (xx + (sx - .5) * k) % W
    y0, x0 = y.astype(int), x.astype(int); fy, fx = y - y0, x - x0; y0 %= H; x0 %= W; y1, x1 = (y0 + 1) % H, (x0 + 1) % W
    return (n[y0, x0] * (1 - fy) + n[y1, x0] * fy) * (1 - fx) + (n[y0, x1] * (1 - fy) + n[y1, x1] * fy) * fx
n1 = warp(a, 900, b, c); n2 = warp(b, 700, a, c)
band = np.exp(-((v - .62 + .5 * (u - .5) + .25 * (n2 - .5)) / .30)**2)
img = np.ones((H, W, 3)) * col('04090c')
img += smooth(n1, .38, .85)[..., None] * band[..., None] * col('0c6a52') * .34
img += (smooth(n2, .48, .9) * band)[..., None]**1.5 * col('19b18e') * .26
img += (smooth(n1 * n2, .30, .62) * band)[..., None]**2 * col('ffb93e') * .16
img += smooth(1 - v + .3 * (n2 - .5), .6, 1.2)[..., None] * col('0b2a40') * .3
dust = smooth(warp(c, 300, a, b), .45, .75) * band
img *= (1 - .55 * dust)[..., None]
def stars(n, seed, lo, hi, tint=True):
    r = np.random.default_rng(seed); s = np.zeros((H, W, 3))
    y, x = r.integers(4, H - 4, n), r.integers(4, W - 4, n); m = lo + (hi - lo) * r.power(.35, n)**2
    t = np.where(r.random(n)[:, None] < .22, col('ffe2a0'), np.where(r.random(n)[:, None] < .3, col('a9fff0'), 1.)) if tint else 1
    np.add.at(s, (y, x), m[:, None] * t); return s
f = stars(5200, 3, .02, 1.2); f = blur(f, .75) * 3.0
img += np.clip(f, 0, 1) * .8
png('bg', np.clip(img, 0, 1)**(1 / 2.2))
g = stars(230, 9, 1, 9); near = np.clip(blur(g, 1.15) * 5 + blur(g, 7) * 9, 0, 1)
al = near.max(-1, keepdims=True); png('stars', np.concatenate([np.where(al > 0, near / np.maximum(al, 1e-4), 0)**(1 / 2.2), al**(1 / 1.6)], -1))
# --- planets
def planet(name, N, seed, kind, light, pal, atmos, glow):
    m = .78; y, x = np.mgrid[0:N, 0:N]; X = (x - N / 2 + .5) / (N / 2) / m; Y = (y - N / 2 + .5) / (N / 2) / m
    r = np.sqrt(X**2 + Y**2); inside = np.clip((1 - r) * N / 2 * m + .5, 0, 1); Z = np.sqrt(np.clip(1 - r**2, 0, 1))
    th = np.radians(-17); Xr, Yr = X * np.cos(th) - Y * np.sin(th), X * np.sin(th) + Y * np.cos(th)
    lat = np.arcsin(np.clip(Yr, -1, 1)); lon = np.arctan2(Xr, Z + 1e-6)
    K = 1024; iy = ((lat / np.pi + .5) * (K - 1)).astype(int); ix = ((lon / (2 * np.pi) + .5) * (2 * K - 1)).astype(int)
    if kind == 'gas':
        w1 = noise(K, 2 * K, 3.0, seed, 3.4)[iy, ix]; w2 = noise(K, 2 * K, 2.7, seed + 1, 6)[iy, ix]
        q = lat + .10 * (w1 - .5) + .035 * (w2 - .5)
        t = .5 + .26 * np.sin(q * 15 + 1) + .15 * np.sin(q * 33 + 2) + .10 * np.sin(q * 61) + .25 * (w2 - .5)
        d = ((lat - .33) / .105)**2 + ((lon + .32) / .23)**2; spot = np.exp(-d * 1.4)
        t = t * (1 - spot) + (.98 - .25 * np.sin(np.sqrt(d) * 9)) * spot
    else:
        w1 = noise(K, 2 * K, 2.6, seed)[iy, ix]; w2 = noise(K, 2 * K, 1.9, seed + 1)[iy, ix]; t = .55 * w1 + .5 * w2
        rr = np.random.default_rng(seed + 2)
        for _ in range(26):
            cla, clo, cr = rr.uniform(-1.1, 1.1), rr.uniform(-1.3, 1.3), rr.uniform(.03, .13)
            dd = np.sqrt((lat - cla)**2 + ((lon - clo) * np.cos(cla))**2) / cr; t += .16 * np.exp(-((dd - 1) / .16)**2) - .12 * (dd < 1)
    t = np.clip(t, 0, 1); pos = np.linspace(0, 1, len(pal)); pc = np.array([col(p) for p in pal])
    base = np.stack([np.interp(t, pos, pc[:, i]) for i in range(3)], -1)
    L = np.array(light, float); L /= np.linalg.norm(L); d = X * L[0] + Y * L[1] + Z * L[2]
    lit = smooth(d, -.08, 1.0)**1.6
    rim = (1 - Z)**3.2 * smooth(d, -.35, .55)
    rgb = base * (lit * 1.25 + .004)[..., None] + rim[..., None] * col(atmos) * 1.5
    out_d = np.clip(r - 1, 0, None); ang = (X * L[0] + Y * L[1]) / np.maximum(r, 1e-6)
    halo = (np.exp(-out_d / .030) * .75 + np.exp(-out_d / .11) * .26) * smooth(ang, -.55, .9) * glow * np.clip((1 / m - r) / .12, 0, 1)
    A = np.clip(inside + (1 - inside) * halo, 0, 1)
    C = (rgb * inside[..., None] + col(atmos) * (halo * (1 - inside))[..., None]) / np.maximum(A, 1e-4)[..., None]
    png(name, np.concatenate([np.clip(C, 0, 1)**(1 / 2.2), A[..., None]], -1))
planet('planet', 2000, 41, 'gas', (-.75, -.62, .42), ['082a24', '0e4a3e', '18735d', '3f9f82', 'a9c9a0', 'e0b45c', 'f6dfa0'], '45ffcd', 1)
for i, (n, p, at) in enumerate([('io', ['6b4a12', 'd99a26', 'ffd75e', 'fff2b8'], 'ffd76a'), ('europa', ['5b6b6a', 'b9cfc9', 'e9f6f1', 'ffffff'], 'bffff0'), ('ganymede', ['2c3d3a', '5c7a70', '9dbcae', 'd7eadf'], '8fffe0'), ('callisto', ['201f1d', '4f4a40', '8b8068', 'd6c8a2'], 'ffe2a0')]):
    planet(n, 420, 60 + 7 * i, 'rock', (-.75, -.62, .5), p, at, .55)
