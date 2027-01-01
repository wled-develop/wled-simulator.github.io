"""Compare both sides: python compare.py <esp32.json> <simulator.json> [-v]. Exit code 1 if anything differs or is missing."""
import json, sys
d, s = (json.load(open(p))['effects'] for p in sys.argv[1:3])
if not s or set(d) != set(s): sys.exit(f'not comparable: {len(d)} effects from the ESP32, {len(s)} from the simulator')
equal, plain, rest = [], [], []
for k, v in d.items():
    name = f"{k} {s[k]['name']}"
    if 'crcs' not in v: rest.append(f'{name}: no result'); continue
    a, b = v['crcs'], s[k]['crcs']
    if v['job'] != s[k]['job'] or not a or len(a) != len(b): sys.exit(f'not comparable: {name} ran with different settings')
    bad = [i for i, c in enumerate(a) if c != b[i]]
    if bad: rest.append(f'{name}: first {bad[0]}, {len(bad)}/{len(a)}')
    else:
        equal.append(name)
        if len(set(a)) == 1: plain.append(name)
print(f'{len(equal)} of {len(s)} equal in every frame, {len(plain)} of them show a picture that never changes')
if rest: print('\n'.join(rest))
if '-v' in sys.argv: print('UNCHANGING:', '; '.join(plain))
sys.exit(1 if rest else 0)
