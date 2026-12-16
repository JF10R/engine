// §2 Orifice: exact implicit solution of the compressible flow between two ports (a, Z, T).
// ES.orificeB(b): inputs b[0..6] = a1, Z1, T1, a2, Z2, T2, CdA; writes the signed mass flow (kg/s, + from 1 to 2) to b[7].
// The array form lets hot loops call it without boxing doubles; ES.orifice is the plain-argument wrapper.
function esOrifice(ES) {
  var K = ES.K, KOR = K.orK, B = K.orB, IB = 1 / (1 - K.orB), R = K.R, CMIN = K.cdaMin;
  ES.orificeB = function (b) {
    var a1 = b[0], Z1 = b[1], T1 = b[2], a2 = b[3], Z2 = b[4], T2 = b[5], cda = b[6];
    b[7] = 0;
    if (cda < CMIN) return;
    var s = 1, t;
    if (a1 < a2) { t = a1; a1 = a2; a2 = t; t = Z1; Z1 = Z2; Z2 = t; t = T1; T1 = T2; T2 = t; s = -1; }
    if (a1 <= 0 || a1 === a2) return;
    var k = KOR * cda / Math.sqrt(R * T1);
    var u0 = (a2 - B * a1) * IB, u1 = (Z2 + B * Z1) * IB;
    // Choked candidate first: if the downstream pressure it implies is below b*P1, the throat is sonic.
    // Same unique root as the doc's ordering, but NaN-free when a2 < 0.056*a1 (C > 0).
    var mch = k * a1 / (1 + k * Z1);
    if (u0 + u1 * mch <= 0) { b[7] = s * mch; return; }
    var A = 1 / (k * k) - Z1 * Z1 + u1 * u1;   // > 0 always, since u1 >= 1.12*Z1
    var Bq = 2 * (a1 * Z1 + u0 * u1), C = u0 * u0 - a1 * a1;
    var disc = Bq * Bq - 4 * A * C; if (disc < 0) disc = 0;
    var sq = Math.sqrt(disc);
    b[7] = s * (Bq >= 0 ? -2 * C / (Bq + sq) : (sq - Bq) / (2 * A));
  };
  var buf = new Float64Array(8);
  ES.orifice = function (a1, Z1, T1, a2, Z2, T2, cda) {
    buf[0] = a1; buf[1] = Z1; buf[2] = T1; buf[3] = a2; buf[4] = Z2; buf[5] = T2; buf[6] = cda;
    ES.orificeB(buf);
    return buf[7];
  };
}
if (typeof module !== 'undefined') module.exports = esOrifice;
