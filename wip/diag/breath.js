// High-speed breathing against intake runner length (and cam duration): torque, power and VE per speed.
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js'));
Object.assign(B.ES.K, JSON.parse(process.argv[4] || '{}'));
const spec = B.specById(process.argv[3] || 'test-v8');
function point(scale, cam, rpm) {
  const cfg = B.configFor(spec, { exhaust: { variant: 'stock' }, cam: { duration: cam } }); cfg.intake.runnerLen *= scale;
  const sim = B.ES.createSim(cfg, { sampleRate: B.FS, seed: 1 });
  sim.setControls({ engineOn: true, pedal: 1, loadMode: 'hold', holdRpm: rpm, mic: 'rear', room: 'open', dynamics: 0, volume: 1 });
  const bl = new Float32Array(B.BLOCK), br = new Float32Array(B.BLOCK); let tq = 0, ve = 0, k = 0;
  for (let i = 0; i < 2.0 * B.FS / B.BLOCK; i++) { sim.process(bl, br); if (i > 1.2 * B.FS / B.BLOCK && i % 4 === 0) { const t = sim.telemetry(); tq += t.torque_Nm; ve += t.ve; k++; } }
  return { tq: tq / k, ve: ve / k, kw: tq / k * rpm * Math.PI / 30000 };
}
const base = B.configFor(spec, {}), rpms = [3000, 4000, 5000, 5500, 6000, 6500, 7000].filter(r => r <= spec.redline - 100);
console.log(`${spec.id}: rated ${spec.rated.torque_Nm} N·m @ ${spec.rated.torque_rpm}, ${spec.rated.power_kW} kW @ ${spec.rated.power_rpm}; runner ${base.intake.runnerLen.toFixed(3)} m x ${base.intake.runnerDia.toFixed(3)}`);
for (const [scale, cam] of [[1, 0], [0.8, 0], [0.65, 0], [0.8, 30]]) {
  const row = rpms.map(r => point(scale, cam, r));
  console.log(`runner x${scale} cam +${cam}`.padEnd(20) + row.map((p, i) => `${rpms[i]}: ${p.tq.toFixed(0)} N·m ${p.kw.toFixed(0)} kW ve ${p.ve.toFixed(2)}`).join(' | '));
}
