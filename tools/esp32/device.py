"""ESP32 side of the comparison; the test firmware must be on the board.
  python device.py <port> <setup> <frames> <result.json> <effect ids, comma separated> [from] [dump]
The port is always given explicitly; no other port is opened or listed."""
import calendar, json, sys, time, zlib
import serial

port, setup, frames, out, ids = sys.argv[1:6]
start, dump = (int(x) for x in (sys.argv[6:8] or (0, 0)))
matrix = 16 if setup == 'matrix16' else 0
s = serial.Serial()
s.port, s.baudrate, s.timeout, s.dtr, s.rts = port, 460800, 8, False, False
s.open()
s.rts = True; time.sleep(0.1); s.reset_input_buffer(); s.rts = False  # defined start

def line():
    raw = s.readline()
    if not raw.endswith(b'\n'): raise TimeoutError(raw[:80])
    return raw.decode('latin1').strip()

def run(fx):
    job = {'seed': 4711, 'time': calendar.timegm((2026, 12, 28, 10, 8, 30)), 'len': 256 if matrix else 300, 'matrix': matrix,
           'frames': int(frames), 'from': start, 'dump': dump,
           'state': {'on': True, 'bri': 255, 'transition': 0,
                     'seg': [{'id': 0, 'fx': fx, 'fxdef': True, 'col': ['FFA000', '000000', '0000FF']}]}}
    while line() != 'READY': pass
    s.write((json.dumps(job, separators=(',', ':')) + '\n').encode())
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
    if len(crcs) != int(frames) or f'{check:08x}' != total: raise ValueError('transfer error')
    return {'crcs': crcs, 'pixels': pixels, 'avg_us': int(avg), 'worst_us': int(worst), 'heap': int(heap), 'error': int(err)}

result, t = {}, time.time()
for fx in map(int, ids.split(',')):
    for attempt in range(3):
        try:
            result[fx] = run(fx); break
        except (TimeoutError, ValueError) as e:
            print(f'effect {fx}, attempt {attempt + 1}: {e}', flush=True)
    else: result[fx] = {'failed': True}
    json.dump(result, open(out, 'w'))
print(f'{len(result)} effects, {time.time() - t:.0f} s')
