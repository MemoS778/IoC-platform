import json, sys, wave
V, OUT = sys.argv[1], sys.argv[2]
sc = json.load(open(f'{V}/scenes.json')); X, LEAD = 0.5, 0.5
def ts(x): return f'{int(x//3600):02d}:{int(x%3600//60):02d}:{x%60:06.3f}'
t = 0.0; lines = ['WEBVTT', '']
for i, s in enumerate(sc):
    w = wave.open(f"{V}/aud/{s['id']}.wav"); n = w.getnframes() / w.getframerate()
    dur = {'intro': n + 1.6, 'outro': n + 2.6, 'live': 12.4}.get(s['id'], n + 1.3)
    lines += [str(i + 1), f'{ts(t + LEAD)} --> {ts(t + LEAD + n)}', s['caption'], '']
    t += dur - X
open(OUT, 'w').write('\n'.join(lines))
