// §6 Cylinder & rotary chamber tables at 0.25 deg: volume, dV/dtheta (per radian), travel, valve/port CdA. Index N repeats index 0.
function esGeometry(ES) {
  var K = ES.K;
  ES.TAB_N = 2880;          // 720 deg / 0.25 (4-stroke piston)
  ES.ROTARY_TAB_N = 4320;   // 1080 deg / 0.25 (Wankel rotary eccentric-shaft cycle)
  ES.cylTables = function (cfg) {
    if (cfg.isRotary) return rotaryTables(cfg);
    var N = ES.TAB_N, B = cfg.bore, r = cfg.stroke / 2, l = cfg.rod, Ap = Math.PI * B * B / 4;
    var Vc = cfg.vdCyl / (cfg.cr - 1);
    var V = new Float64Array(N + 1), dV = new Float64Array(N + 1), X = new Float64Array(N + 1);
    var cI = new Float64Array(N + 1), cE = new Float64Array(N + 1);
    var cam = cfg.cam, br = cfg.breath || 1;   // spec.breath scales the valve flow at every lift (§14)
    for (var i = 0; i <= N; i++) {
      var ph = (i % N) * 0.25, a = ph * Math.PI / 180, s = Math.sin(a), c = Math.cos(a);
      var q = Math.sqrt(l * l - r * r * s * s);
      var x = r * (1 - c) + l - q;
      X[i] = x; V[i] = Vc + Ap * x;
      dV[i] = Ap * (r * s + r * r * s * c / q);
      cI[i] = br * valveCda(ph, cam.ivo, cam.ivc, cam.liftI, cam.dvi, cam.nvi, K.cdIn);
      cE[i] = br * valveCda(ph, cam.evo, cam.evc, cam.liftE, cam.dve, cam.nve, K.cdEx);
    }
    return { V: V, dV: dV, X: X, cdaI: cI, cdaE: cE, Vc: Vc, Ap: Ap, N: N, cycleDeg: 720 };
  };
  // §6b Wankel epitrochoid chamber law over 1080° eccentric-shaft cycle (Yamamoto):
  // V(θ) = V_c + (V_d / 2) * (1 - cos(2θ/3)), dV/dθ = (V_d / 3) * sin(2θ/3), V_d = 3√3 · e · R · b.
  function rotaryTables(cfg) {
    var N = ES.ROTARY_TAB_N, rot = cfg.rotary, vd = cfg.vdCyl, Vc = vd / (cfg.cr - 1);
    var Ap = Math.sqrt(3) * rot.R * rot.width;   // rotor flank area; (V - Vc)/Ap spans 0..3e
    var V = new Float64Array(N + 1), dV = new Float64Array(N + 1), X = new Float64Array(N + 1);
    var cI = new Float64Array(N + 1), cE = new Float64Array(N + 1);
    var br = cfg.breath || 1;
    for (var i = 0; i <= N; i++) {
      var ph = (i % N) * 0.25, a = ph * Math.PI / 180, u = 2 * a / 3;
      var v = Vc + 0.5 * vd * (1 - Math.cos(u));
      V[i] = v;
      dV[i] = (vd / 3) * Math.sin(u);
      X[i] = (v - Vc) / Ap;
      cI[i] = br * portCda(ph, rot.io, rot.ic, rot.rampI, rot.areaI, K.rotaryCdIn);
      cE[i] = br * portCda(ph, rot.eo, rot.ec, rot.rampE, rot.areaE, K.rotaryCdEx);
    }
    return { V: V, dV: dV, X: X, cdaI: cI, cdaE: cE, Vc: Vc, Ap: Ap, N: N, cycleDeg: 1080 };
  }
  // Raised-cosine trapezoidal port area law on the 1080° rotary cycle: fast opening, flat full-port plateau, fast closing.
  function portCda(ph, open, close, ramp, areaMax, cd) {
    var d = ph - open; d -= 1080 * Math.floor(d / 1080);
    var dur = close - open; if (d >= dur) return 0;
    var r = ramp < 0.5 * dur ? ramp : 0.5 * dur;
    var w = d < r ? 0.5 * (1 - Math.cos(Math.PI * d / r)) : d > dur - r ? 0.5 * (1 - Math.cos(Math.PI * (dur - d) / r)) : 1;
    return cd * areaMax * w;
  }
  // CdA = Cd*n*min(pi*Dv*L, 0.85*pi*Dv^2/4), L = Lmax*sin(pi*x)^1.5 over the opening event.
  function valveCda(ph, open, close, lmax, dv, n, cd) {
    var d = ph - open; d -= 720 * Math.floor(d / 720);
    var dur = close - open; if (d >= dur) return 0;
    var L = lmax * Math.pow(Math.sin(Math.PI * d / dur), K.liftExp);
    return cd * n * Math.min(Math.PI * dv * L, K.curtainMax * Math.PI * dv * dv / 4);
  }
  ES.valveCda = valveCda;
  ES.portCda = portCda;
  ES.rotaryTables = rotaryTables;
}
if (typeof module !== 'undefined') module.exports = esGeometry;
