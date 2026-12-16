// §6 Cylinder tables at 0.25 deg: volume, dV/dtheta (per radian), piston travel, valve CdA. Index 2880 repeats index 0.
function esGeometry(ES) {
  var K = ES.K;
  ES.TAB_N = 2880;   // 720 deg / 0.25
  ES.cylTables = function (cfg) {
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
    return { V: V, dV: dV, X: X, cdaI: cI, cdaE: cE, Vc: Vc, Ap: Ap };
  };
  // CdA = Cd*n*min(pi*Dv*L, 0.85*pi*Dv^2/4), L = Lmax*sin(pi*x)^1.5 over the opening event.
  function valveCda(ph, open, close, lmax, dv, n, cd) {
    var d = ph - open; d -= 720 * Math.floor(d / 720);
    var dur = close - open; if (d >= dur) return 0;
    var L = lmax * Math.pow(Math.sin(Math.PI * d / dur), K.liftExp);
    return cd * n * Math.min(Math.PI * dv * L, K.curtainMax * Math.PI * dv * dv / 4);
  }
  ES.valveCda = valveCda;
}
if (typeof module !== 'undefined') module.exports = esGeometry;
