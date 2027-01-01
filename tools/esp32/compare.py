"""Compare both sides: python compare.py <esp32.json> <simulator.json> [-v]"""
import json, sys
d, s = (json.load(open(p)) for p in sys.argv[1:3])
equal, late, rest = [], [], []
for k, v in d.items():
    name = f"{k} {s[k]['name']}"
    if 'crcs' not in v: rest.append(f'{name}: no result'); continue
    bad = [i for i, c in enumerate(v['crcs']) if c != s[k]['crcs'][i]]
    if not bad: equal.append(name)
    else: rest.append(f"{name}: first {bad[0]}, {len(bad)}/{len(v['crcs'])}")
print(f'{len(equal)} of {len(d)} equal in every frame')
print('\n'.join(rest))
if '-v' in sys.argv: print('EQUAL:', '; '.join(equal))
