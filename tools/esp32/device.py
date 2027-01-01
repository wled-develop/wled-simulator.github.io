"""ESP32 side of the comparison; the test firmware must be on the board (needs pyserial).
  python device.py <port> <simulator.json> <result.json> [from] [dump]
Runs exactly the jobs of the simulator's result file. The port is always given explicitly; no other port is opened or listed."""
import json, sys, time, zlib
import serial

port, source, out = sys.argv[1:4]
start, dump = (int(x) for x in (sys.argv[4:6] + ['0', '0'])[:2])
jobs = {fx: e['job'] for fx, e in json.load(open(source))['effects'].items()}
s = serial.Serial()
s.port, s.baudrate, s.timeout, s.dtr, s.rts = port, 460800, 8, False, False
s.open()
s.rts = True; time.sleep(0.1); s.reset_input_buffer(); s.rts = False  # defined start

def line():
    raw = s.readline()
    if not raw.endswith(b'\n'): raise TimeoutError(raw[:80])
    return raw.decode('latin1').strip()

def run(job):
    if job['len'] > 1024: raise SystemExit('the test firmware handles at most 1024 pixels')
    while line() != 'READY': pass
    s.write((json.dumps({**job, 'from': start, 'dump': dump}, separators=(',', ':')) + '\n').encode())
    head = line()
    if head != f"BEGIN {job['len']}": raise ValueError(head)
    crcs, pixels = [], {}
    while True:
        l = line()
        if l.startswith('P '): pixels[len(crcs) - 1] = l[2:]
        elif l.startswith('END '): break
        else: crcs.append(l)
    _, total, avg, worst, heap, err = l.split()
    check = 0
    for c in crcs: check = zlib.crc32(int(c, 16).to_bytes(4, 'little'), check)
    if len(crcs) != job['frames'] or f'{check:08x}' != total: raise ValueError('transfer error')
    return {'job': job, 'crcs': crcs, 'pixels': pixels, 'avg_us': int(avg), 'worst_us': int(worst), 'heap': int(heap), 'error': int(err)}

result, t = {}, time.time()
for fx, job in jobs.items():
    for attempt in range(3):
        try:
            result[fx] = run(job); break
        except (TimeoutError, ValueError) as e:
            print(f'effect {fx}, attempt {attempt + 1}: {e}', flush=True)
    else: result[fx] = {'failed': True}
    json.dump({'effects': result}, open(out, 'w'))
print(f'{len(result)} effects, {time.time() - t:.0f} s')
