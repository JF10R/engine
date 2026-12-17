# Applies the H2 gearbox correction to a copy of data/vehicles.js. usage: python h2box.py <in> <out>
import io, sys
src, dst = sys.argv[1], sys.argv[2]
s = io.open(src, encoding='utf-8', newline='').read()
old_box = "gearbox: { type: 'manual', ratios: [2.600, 1.842, 1.409, 1.143, 0.964, 0.846], final: 4.60, quickshift: 'up' },"
new_box = "gearbox: { type: 'manual', ratios: [3.188, 2.526, 2.045, 1.727, 1.524, 1.348], final: 3.791, quickshift: 'up' },"
old_src = ("  sources: ['https://en.wikipedia.org/wiki/Kawasaki_Ninja_H2'],\n"
           "  estimated: ['weightFront', 'cgHeight_m', 'gearbox', 'cd', 'frontalArea_m2', 'limiter_kmh', 'rated.zeroTo100_s', 'launchControl', 'gearbox.quickshift'] },")
new_src = ("  sources: ['https://en.wikipedia.org/wiki/Kawasaki_Ninja_H2', 'https://www.webike.id/news/id/kawasaki-ninja-h2-2/?amp=1', 'https://www.manualowl.com/am/Kawasaki/2015-NINJA%20H2/Manual/10141'],\n"
           "  estimated: ['weightFront', 'cgHeight_m', 'cd', 'frontalArea_m2', 'limiter_kmh', 'rated.zeroTo100_s', 'launchControl', 'gearbox.quickshift'] },")
nl = '\r\n' if '\r\n' in s else '\n'
old_src, new_src = old_src.replace('\n', nl), new_src.replace('\n', nl)
assert s.count(old_box) == 1, ('gearbox line', s.count(old_box))
assert s.count(old_src) == 1, ('sources block', s.count(old_src))
s = s.replace(old_box, new_box).replace(old_src, new_src)
io.open(dst, 'w', encoding='utf-8', newline='').write(s)
print('written', dst)
