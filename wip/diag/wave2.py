# Applies the race-car tyre and downforce values of docs/rapports/catalogue-course.md to data/vehicles.js,
# and (with --f1-idle N) the idle speed of the two F1 engines in data/engines.js.
# usage: python wave2.py <tree root> [--f1-idle 4500]
import io, re, sys

root = sys.argv[1]
AERO = {  # id: (downforce_m2, aeroFront) ; all estimates, from the report's table
    'ferrari-f2004-tipo-053': (4.2, 0.43),
    'ferrari-f2008-tipo-056': (4.0, 0.42),
    'mecachrome-v634t-f2': (3.0, 0.42),
    'mecachrome-v634-f3': (2.4, 0.42),
    'mercedes-amg-gt3-m159': (3.4, 0.40),
    'porsche-911-gt3-r-992': (3.4, 0.40),
}

def block(s, key):
    i = s.index(key)
    j = s.index('estimated:', i)
    j = s.index('\n', j)
    return i, j

p = root + '/data/vehicles.js'
s = io.open(p, encoding='utf-8', newline='').read()
for vid, (df, af) in AERO.items():
    i, j = block(s, "'%s': {" % vid)
    b = s[i:j]
    assert b.count("grip: 'track'") == 1, vid
    b = b.replace("grip: 'track'", "grip: 'slick', downforce_m2: %s, aeroFront: %.2f" % (df, af))
    m = re.search(r"estimated: \[([^\]]*)\]", b)
    assert m, vid
    items = m.group(1)
    for f in ('grip', 'downforce_m2', 'aeroFront'):
        if "'%s'" % f not in items:
            items += ", '%s'" % f
    b = b[:m.start(1)] + items + b[m.end(1):]
    s = s[:i] + b + s[j:]
io.open(p, 'w', encoding='utf-8', newline='').write(s)
print('aero applied to', len(AERO), 'vehicles')

if '--f1-idle' in sys.argv:
    idle = int(sys.argv[sys.argv.index('--f1-idle') + 1])
    p = root + '/data/engines.js'
    s = io.open(p, encoding='utf-8', newline='').read()
    for eid in ('ferrari-f2004-tipo-053', 'ferrari-f2008-tipo-056'):
        i, j = block(s, "id: '%s'" % eid)
        b = s[i:j]
        assert b.count('idle: 2000,') == 1, eid
        s = s[:i] + b.replace('idle: 2000,', 'idle: %d,' % idle) + s[j:]
    io.open(p, 'w', encoding='utf-8', newline='').write(s)
    print('F1 idle set to', idle)
