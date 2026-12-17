// Kernel loader. Browser: load every file of ES_PART_FILES with a script tag, then this file.
// Node: require('./src/core/index.js') returns the loaded ES (ES.ES_PARTS and ES.ES_PART_FILES are attached).
var ES_PART_FILES = ['const.js', 'dsp.js', 'orifice.js', 'net.js', 'geometry.js', 'induction.js', 'vehicle.js', 'config.js', 'engine.js', 'mix.js', 'sim.js', 'calibrate.js'];
var ES_PARTS = (typeof module !== 'undefined' && typeof require === 'function')
  ? ES_PART_FILES.map(function (f) { return require('./' + f); })
  // a page that does not load vehicle.js or induction.js yet still gets a kernel, without drive or forced induction
  : [esConst, esDsp, esOrifice, esNet, esGeometry].concat(typeof esInduction === 'function' ? [esInduction] : [], typeof esVehicle === 'function' ? [esVehicle] : [],
    [esConfig, esEngine, esMix, esSim, esCalibrate]);
// ES.features.induction is declared by const.js only: loading induction.js does not turn it on
function esLoad() { var ES = {}; for (var i = 0; i < ES_PARTS.length; i++) ES_PARTS[i](ES); if (ES.buildVehicle && ES.createVehicle) ES.features.drive = true; return ES; }
if (typeof module !== 'undefined') {
  var ES_NODE = esLoad();
  ES_NODE.ES_PARTS = ES_PARTS; ES_NODE.ES_PART_FILES = ES_PART_FILES;
  module.exports = ES_NODE;
}
