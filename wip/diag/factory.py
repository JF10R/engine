# Sets exhaust.factory ('quiet' | 'sport'; absent = standard) on catalogue engines. usage: python factory.py <in> <out>
# The classes are the lead's estimate of the factory line, so 'exhaust.factory' joins `estimated` unless 'exhaust' is already there.
import io, re, sys
src, dst = sys.argv[1], sys.argv[2]
QUIET = ['toyota-camry-a25a', 'vw-golf-tdi-ea288', 'ram-2500-cummins-67', 'ford-f150-35-ecoboost-gen2', 'jeep-wrangler-jl-36-pentastar']
SPORT = ['mercedes-c63-amg-edition-507', 'mercedes-amg-c63s-w205-m177', 'audi-rs3-25tfsi', 'alfa-giulia-quadrifoglio-690t',
         'porsche-911-gt3-9912', 'ford-mustang-shelby-gt350-voodoo', 'chevrolet-corvette-c6-z06-ls7', 'chevrolet-corvette-c8-z06-lt6',
         'dodge-challenger-srt-hellcat', 'chevrolet-camaro-zl1-lt4', 'ferrari-458-italia-f136fb', 'lexus-lfa-1lr-gue',
         'lamborghini-huracan-lp610', 'dodge-viper-84-v10', 'lamborghini-aventador-l539', 'lexus-lc500-2ur-gse',
         'chevrolet-corvette-c8-stingray-lt2', 'dodge-challenger-scat-pack-392', 'mclaren-720s-m840t']
s = io.open(src, encoding='utf-8', newline='').read()
done = []
for cls, ids in (('quiet', QUIET), ('sport', SPORT)):
    for i in ids:
        a = s.index("{ id: '%s'," % i)
        nxt = s.find("{ id: '", a + 10)
        b = nxt if nxt > 0 else len(s)
        e = s[a:b]
        assert e.count('exhaust: { ') == 1 and 'factory:' not in e, i
        e = e.replace('exhaust: { ', "exhaust: { factory: '%s', " % cls)
        m = re.search(r"estimated: \[([^\]]*)\]", e)
        assert m, i
        if "'exhaust'" not in m.group(1):
            e = e[:m.end(1)] + (", " if m.group(1).strip() else "") + "'exhaust.factory'" + e[m.end(1):]
        s = s[:a] + e + s[b:]
        done.append(i)
io.open(dst, 'w', encoding='utf-8', newline='').write(s)
print('classes set on', len(done), 'engines ->', dst)
