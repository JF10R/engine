# Adds the estimated engine inertia to the H2 entry of a copy of data/engines.js. usage: python h2inertia.py <in> <out>
import io, sys
src, dst = sys.argv[1], sys.argv[2]
s = io.open(src, encoding='utf-8', newline='').read()
a = s.index("{ id: 'kawasaki-ninja-h2',")
b = s.index("{ id: '", a + 10)          # start of the next entry
entry = s[a:b]
old_line = "idle: 1300, redline: 14000, position: 'mid',"
new_line = "idle: 1300, redline: 14000, position: 'mid', inertia_kgm2: 0.025,"
old_est = "estimated: ['valvesPerCyl', 'vvt', 'injection', 'idle', 'redline', 'boost_kPa', 'firingOrder', 'exhaust'] },"
new_est = "estimated: ['valvesPerCyl', 'vvt', 'injection', 'idle', 'redline', 'inertia_kgm2', 'boost_kPa', 'firingOrder', 'exhaust'] },"
assert entry.count(old_line) == 1 and entry.count(old_est) == 1, (entry.count(old_line), entry.count(old_est))
entry = entry.replace(old_line, new_line).replace(old_est, new_est)
io.open(dst, 'w', encoding='utf-8', newline='').write(s[:a] + entry + s[b:])
print('written', dst)
