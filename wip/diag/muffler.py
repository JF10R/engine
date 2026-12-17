# Plane-wave transfer-matrix check: insertion loss of a stock exhaust chain against a straight pipe of the same length.
import numpy as np
c, rho, d, Ltot = 480.0, 0.55, 0.050, 3.4
A = lambda dia: np.pi * dia * dia / 4
def pipe(L, dia, f, gain=1.0):
    k = 2 * np.pi * f / c * (1 - 0.005j) - 1j * (-np.log(gain) / L if gain < 1 else 0)
    Z = rho * c / A(dia)
    return np.array([[np.cos(k * L), 1j * Z * np.sin(k * L)], [1j * np.sin(k * L) / Z, np.cos(k * L)]])
def res(R):  # series resistance
    return np.array([[1, R], [0, 1]], dtype=complex)
def chain(f, kind, ratio=3.2, la=0.42, lb=0.27, gain=0.9):
    Z0 = rho * c / A(d)
    if kind == 'straight': els = [pipe(Ltot, d, f)]
    else:
        els = [pipe(0.12 * Ltot, d, f), res(0.5 * Z0), pipe(0.28 * Ltot, d, f), pipe(0.35, 2.2 * d, f), pipe(0.30 * Ltot, d, f)]
        if kind == 'lumped':   # two volumes of 3*Vd each (Vd = 2 L), three orifices as resistances
            for _ in range(2):
                els += [res(0.8 * Z0), np.array([[1, 0], [1j * 2 * np.pi * f * 0.006 / (rho * c * c), 1]], dtype=complex)]
            els += [res(0.8 * Z0)]
        else:
            els += [pipe(la, ratio * d, f, gain), pipe(0.10, d, f), res(0.4 * Z0), pipe(lb, ratio * d, f, gain)]
        els += [pipe(0.12 * Ltot, 0.9 * d, f)]
    M = np.eye(2, dtype=complex)
    for e in els: M = M @ e
    return M
def tip_velocity(f, kind, **kw):
    M = chain(f, kind, **kw)
    ka = 2 * np.pi * f / c * d / 2
    Zr = rho * c / A(d) * (0.25 * ka * ka + 0.61j * ka)      # unflanged open end
    return 1 / (M[1, 0] * Zr + M[1, 1])                       # U_tip per unit source volume velocity
fs = np.arange(20, 3000, 2.0)
def il(kind, **kw):
    return np.array([20 * np.log10(abs(tip_velocity(f, 'straight')) / abs(tip_velocity(f, kind, **kw))) for f in fs])
bands = [(20, 50), (50, 100), (100, 200), (200, 400), (400, 800), (800, 1600), (1600, 3000)]
def show(name, x):
    print(name.ljust(34), ' '.join('%6.1f' % (10 * np.log10(np.mean(10 ** (x[(fs >= a) & (fs < b)] / 10)))) for a, b in bands), '  min %5.1f' % x[(fs > 60)].min())
print('insertion loss, dB (energy mean per band)'.ljust(34), ' '.join(('%d-%d' % b).rjust(6) for b in bands))
show('lumped 2 x 3Vd + 3 orifices', il('lumped'))
show('chambers 3.2d 0.42+0.27 g0.9', il('wave'))
show('chambers 3.6d 0.45+0.28 g0.85', il('wave', ratio=3.6, la=0.45, lb=0.28, gain=0.85))
show('chambers 2.6d 0.40+0.25 g0.9', il('wave', ratio=2.6, la=0.40, lb=0.25, gain=0.9))
# Level of the firing harmonics (1/k weighting, radiated pressure ~ f * U) per engine speed, stock minus straight.
for kind, kw in [('lumped', {}), ('wave', {}), ('wave', dict(ratio=3.6, la=0.45, lb=0.28, gain=0.85))]:
    out = []
    for rpm in [800, 2000, 3000, 4200, 6000, 7000]:
        f0 = rpm / 30.0; hs = [f0 * k for k in range(1, 13)]
        e = lambda kd, **k2: sum((abs(tip_velocity(h, kd, **k2)) * h / (i + 1)) ** 2 for i, h in enumerate(hs))
        out.append('%5d:%6.1f' % (rpm, 10 * np.log10(e(kind, **kw) / e('straight'))))
    print((kind + ' ' + str(kw.get('ratio', ''))).ljust(14), 'stock - straight per rpm, dB ', ' '.join(out))
