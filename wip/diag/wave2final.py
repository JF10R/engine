# Final edit of the race-car wave in <tree>/data: the two F1 entries move to a parked file (not loaded by the page),
# the F3 idles at 2500, the Veyron's two modelled turbos work in parallel as the car's four do.
# usage: python wave2final.py <tree root> <parked file out>
import io, sys

root, parked = sys.argv[1], sys.argv[2]
F1 = ('ferrari-f2004-tipo-053', 'ferrari-f2008-tipo-056')

def cut(s, start_key):
    i = s.index(start_key)
    i = s.rfind('\n', 0, i) + 1            # start of that line
    j = s.index('estimated:', i)
    j = s.index('\n', j) + 1               # end of the estimated line
    return s[:i] + s[j:], s[i:j]

p = root + '/data/engines.js'
s = io.open(p, encoding='utf-8', newline='').read()
eng = []
for eid in F1:
    s, b = cut(s, "{ id: '%s'" % eid)
    eng.append(b)
i = s.index("{ id: 'mecachrome-v634-f3'"); j = s.index('estimated:', i)
b = s[i:j]; assert b.count('idle: 2000,') == 1
s = s[:i] + b.replace('idle: 2000,', 'idle: 2500,') + s[j:]
i = s.index("{ id: 'bugatti-veyron-w16'"); j = s.index('estimated:', i)
b = s[i:j]; assert b.count("arrangement: 'sequential'") == 1
s = s[:i] + b.replace("arrangement: 'sequential'", "arrangement: 'parallel'") + s[j:]
io.open(p, 'w', encoding='utf-8', newline='').write(s)

p = root + '/data/vehicles.js'
s = io.open(p, encoding='utf-8', newline='').read()
veh = []
for eid in F1:
    s, b = cut(s, "'%s': {" % eid)
    veh.append(b)
io.open(p, 'w', encoding='utf-8', newline='').write(s)

nl = '\r\n' if '\r\n' in eng[0] else '\n'
head = ('// Parked, not loaded by the page: two Formula 1 entries waiting for the kernel. Blockers measured 2026-12-16: idle is' + nl +
        '// bounded at 2000 rpm (config.js) and 3000 (vehicle.js) for a real 4500; at the fit bound they make 429 of 645 kW and 354 of 577.' + nl)
out = head + 'var PARKED_ENGINES = [' + nl + ''.join(eng).rstrip().rstrip(',') + nl + '];' + nl + 'var PARKED_VEHICLES = {' + nl + ''.join(veh).rstrip().rstrip(',') + nl + '};' + nl
io.open(parked, 'w', encoding='utf-8', newline='').write(out)
print('parked', len(eng), 'engines and', len(veh), 'vehicles; F3 idle 2500; Veyron parallel')
