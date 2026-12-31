import json, sys, glob, wave, subprocess, math
import numpy as np
from PIL import Image

V = sys.argv[1]; BR = sys.argv[2]; OUT = sys.argv[3]
FPS, W, H, X = 30, 1920, 1080, 0.5   # X: geçiş süresi
sc = json.load(open(f'{V}/scenes.json'))

def wav(path):
    w = wave.open(path); a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    sr = w.getframerate()
    if sr != 44100:
        a = np.interp(np.arange(int(len(a) * 44100 / sr)) * sr / 44100, np.arange(len(a)), a)
    return a

LEAD = 0.5
for s in sc:
    s['voice'] = wav(f"{V}/aud/{s['id']}.wav"); n = len(s['voice']) / 44100
    s['dur'] = {'intro': n + 1.6, 'outro': n + 2.6, 'live': 12.4}.get(s['id'], n + 1.3)
t = 0.0
for s in sc:
    s['t0'] = t; t += s['dur'] - X
TOTAL = sc[-1]['t0'] + sc[-1]['dur']
print('toplam süre', round(TOTAL, 1))

# ---------- Görüntü ----------
cache = {}
def img(path, mode='RGB'):
    if path not in cache: cache[path] = Image.open(path).convert(mode)
    return cache[path]
live = sorted(glob.glob(f'{V}/cap/live-*.jpg'))
live_t = [int(open(f[:-4] + '.t').read()) / 1000 for f in live]
def ease(x): x = min(max(x, 0), 1); return x * x * (3 - 2 * x)
def view(src, rect):
    # rect: css piksel (x, y, genişlik) → kaynak 1.5x
    sx, sy, sw = [v * 1.5 for v in rect]; k = sw / W
    return src.transform((W, H), Image.AFFINE, (k, 0, sx, 0, k, sy), resample=Image.BILINEAR)
def live_time(lt):
    if lt < 6.9: return 0
    if lt < 8.7: return lt - 6.9
    return 1.8 + (lt - 8.7) * 2.2
def frame(s, lt):
    d = s['dur']; p = ease(lt / d)
    if s['id'] in ('intro', 'outro'):
        base = img(f"{BR}/{'banner' if s['id']=='intro' else 'outro'}.png")
        z = 1.06 - 0.06 * p if s['id'] == 'intro' else 1.0 + 0.04 * p
        w, h = W / z, H / z
        im = base.transform((W, H), Image.AFFINE, (1 / z, 0, (W - w) / 2, 0, 1 / z, (H - h) / 2), resample=Image.BILINEAR)
    else:
        if s['id'] == 'live':
            ct = live_time(lt); i = max(j for j, v in enumerate(live_t) if v <= max(ct, live_t[0])) if ct > live_t[0] else 0
            src = img(live[i])
        else:
            src = img(f"{V}/cap/{s['img']}.png")
        a, b = s['from'], s['to']
        rect = [a[k] + (b[k] - a[k]) * p for k in range(3)]
        im = view(src, rect)
        cap = img(f"{V}/cap2/{s['id']}.png", 'RGBA')
        al = ease((lt - 0.35) / 0.5)
        if al > 0:
            off = int(24 * (1 - al))
            layer = Image.new('RGBA', (W, H)); layer.paste(cap, (0, off))
            if al < 1:
                arr = np.array(layer); arr[..., 3] = (arr[..., 3] * al).astype(np.uint8); layer = Image.fromarray(arr)
            im = im.convert('RGBA'); im.alpha_composite(layer); im = im.convert('RGB')
    return im

# ---------- Ses ----------
SR = 44100; N = int(TOTAL * SR) + SR
voice = np.zeros(N, np.float32)
for s in sc:
    st = int((s['t0'] + LEAD) * SR); v = s['voice']; voice[st:st + len(v)] += v * 0.95
sfx = np.zeros(N, np.float32)
def ping(at, f0, f1, length, level):
    n = int(length * SR); tt = np.arange(n) / SR
    f = f0 * (f1 / f0) ** (tt / length); ph = 2 * np.pi * np.cumsum(f) / SR
    env = np.minimum(1, tt / 0.015) * np.exp(-tt / (length / 4))
    st = int(at * SR); sfx[st:st + n] += np.sin(ph) * env * level
lv = next(s for s in sc if s['id'] == 'live')
hit = lv['t0'] + 6.9 + 0.95
ping(hit, 1320, 1180, 0.18, 0.35); ping(hit + 0.2, 1320, 1180, 0.18, 0.35); ping(hit + 0.42, 660, 440, 0.45, 0.3)
sv = wav(f'{V}/aud/signal-voice.wav'); st = int((hit + 0.85) * SR); sfx[st:st + len(sv)] += sv * 0.95
# Müzik: yavaş bir pad (Am–F–C–G) ve yumuşak arpej; tamamen sentez.
tt = np.arange(N) / SR
music = np.zeros(N, np.float32)
chords = [[220.0, 261.63, 329.63], [174.61, 220.0, 261.63], [196.0, 261.63, 329.63], [196.0, 246.94, 293.66]]
BAR = 4.8
for i in range(int(TOTAL / BAR) + 2):
    c = chords[i % 4]; st = int(i * BAR * SR); n = int((BAR + 1.6) * SR)
    if st >= N: break
    seg = np.arange(n) / SR; env = np.minimum(1, seg / 1.2) * np.minimum(1, np.maximum(0, (BAR + 1.6 - seg) / 1.6))
    tone = sum(np.sin(2 * np.pi * f * seg) + 0.5 * np.sin(2 * np.pi * f * 1.003 * seg) + 0.25 * np.sin(2 * np.pi * f / 2 * seg) for f in c)
    e = min(N, st + n); music[st:e] += (tone * env)[:e - st] * 0.03
    for k in range(8):   # arpej
        f = c[k % 3] * 2; a0 = st + int(k * BAR / 8 * SR); m = int(0.9 * SR); s2 = np.arange(m) / SR
        note = np.sin(2 * np.pi * f * s2) * np.exp(-s2 / 0.22) * 0.035
        if a0 >= N: continue
        e = min(N, a0 + m); music[a0:e] += note[:e - a0]
# Düşük geçiren basit filtre ve sözlü bölümlerde müziği kıs.
kern = np.ones(9) / 9; music = np.convolve(music, kern, mode='same')
speak = np.convolve((np.abs(voice) > 0.01).astype(np.float32), np.ones(int(0.4 * SR)) / int(0.4 * SR), mode='same')
duck = 1 - 0.55 * np.clip(speak * 3, 0, 1)
fade = np.minimum(1, tt / 2.0) * np.clip((TOTAL - tt) / 3.0, 0, 1)
mix = voice + sfx + music * duck * fade
mix = mix / max(1e-6, np.abs(mix).max()) * 0.89
pcm = (np.stack([mix, mix], 1) * 32767).astype(np.int16)
w = wave.open(f'{V}/mix.wav', 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes()); w.close()

# ---------- Kodlama ----------
ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                       '-i', f'{V}/mix.wav', '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p', '-tune', 'stillimage',
                       '-c:a', 'aac', '-b:a', '128k', '-af', 'loudnorm=I=-16:TP=-1.5', '-movflags', '+faststart', '-shortest', OUT], stdin=subprocess.PIPE)
frames = int(TOTAL * FPS)
for f in range(frames):
    t = f / FPS
    act = [s for s in sc if s['t0'] <= t < s['t0'] + s['dur']]
    if len(act) == 1: im = frame(act[0], t - act[0]['t0'])
    else:
        a, b = act[0], act[1]; m = ease((t - b['t0']) / X)
        im = Image.blend(frame(a, t - a['t0']), frame(b, t - b['t0']), m)
    if t < 0.8: im = Image.blend(Image.new('RGB', (W, H)), im, ease(t / 0.8))
    if t > TOTAL - 1.2: im = Image.blend(im, Image.new('RGB', (W, H)), ease((t - (TOTAL - 1.2)) / 1.2))
    ff.stdin.write(im.tobytes())
    if f % 300 == 0: print('kare', f, '/', frames, flush=True)
ff.stdin.close(); ff.wait()
print('bitti', OUT)
