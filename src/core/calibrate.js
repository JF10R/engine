// §13 calibrate (v2): the catalogue engine with the `straight` exhaust, 60 % of redline, full throttle on the
// speed-held dyno, rear mic, open air, dynamics 0. 1.5 s settle (the V8 straight pipe needs it: 0.5 s read 2.4 dB low),
// then 0.5 s of the mid mix in Pa before any gain:
// refLevel = its rms, refGain = 0.18 / refLevel (-15 dBFS). The caller merges { refGain, refLevel } into cfg.
// §11 boosted engine: warm start, then up to 2 s more until the boost is within 10 % of its target.
function esCalibrate(ES) {
  ES.calibrate = function (spec, layouts) {
    var cfg = ES.buildConfig(spec, { exhaust: { variant: 'straight' } }, layouts);
    cfg.refGain = 1; cfg.refLevel = 1;
    var fs = 48000, rpm = 0.6 * cfg.redline, blk = 128;
    var sim = ES.createSim(cfg, { sampleRate: fs, seed: 12345, rpm: rpm, warm: cfg.boosted });
    sim.setControls({ pedal: 1, engineOn: true, loadMode: 'hold', holdRpm: rpm, mic: 'rear', room: 'open', dynamics: 0, volume: 1 });
    var L = new Float32Array(blk), R = new Float32Array(blk), i, nb = Math.round(0.5 * fs / blk);
    for (i = 0; i < 3 * nb; i++) sim.process(L, R);
    if (cfg.boosted) {
      var target = cfg.induction[0].boost_kPa;
      for (i = 0; i < 4 * nb && Math.abs(sim.telemetry().boost_kPa - target) > 0.1 * target; i++) sim.process(L, R);
    }
    var M = sim._mix();
    M.calOn = true; M.calSum = 0; M.calN = 0;
    for (i = 0; i < nb; i++) sim.process(L, R);
    M.calOn = false;
    var rms = Math.sqrt(M.calSum / Math.max(1, M.calN));
    if (!(rms > 0) || !isFinite(rms)) throw new Error('calibrate: no signal from the reference run');
    return { refGain: 0.18 / rms, refLevel: rms };
  };
}
if (typeof module !== 'undefined') module.exports = esCalibrate;
