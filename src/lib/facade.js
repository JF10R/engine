// Public API of the library bundle (tools/build-lib.js). Inside the bundle factory: ES_LIB_VERSION,
// ENGINE_LAYOUTS, ENGINE_CATALOG, VEHICLE_CATALOG, ENGINE_BREATH, esLoad and window.createEngineHost are in scope.
var ES_LIB = esLoad();
// calibration takes 0.2 to 0.6 s: kept per catalogue id, and per spec object for a caller's own spec
var ES_LIB_CAL = {}, ES_LIB_CAL_OBJ = typeof WeakMap === 'function' ? new WeakMap() : null;

function esLibSpec(id) {
  var s = null, k, out = {};
  for (var i = 0; i < ENGINE_CATALOG.length; i++) if (ENGINE_CATALOG[i].id === id) { s = ENGINE_CATALOG[i]; break; }
  if (!s) throw new Error('unknown engine: ' + id);
  for (k in s) out[k] = s[k];
  if (VEHICLE_CATALOG[id]) out.vehicle = VEHICLE_CATALOG[id];
  if (ENGINE_BREATH[id]) out.breath = ENGINE_BREATH[id];
  return out;
}

function esLibConfig(specOrId, tune) {
  var byId = typeof specOrId === 'string', spec = byId ? esLibSpec(specOrId) : specOrId, k;
  var cal = byId ? ES_LIB_CAL[specOrId] : ES_LIB_CAL_OBJ && ES_LIB_CAL_OBJ.get(spec);
  if (!cal) {
    cal = ES_LIB.calibrate(spec, ENGINE_LAYOUTS);
    if (byId) ES_LIB_CAL[specOrId] = cal; else if (ES_LIB_CAL_OBJ) ES_LIB_CAL_OBJ.set(spec, cal);
  }
  var cfg = ES_LIB.buildConfig(spec, tune || {}, ENGINE_LAYOUTS);
  for (k in cal) cfg[k] = cal[k];
  return cfg;
}

var ES_LIB_API = {
  version: ES_LIB_VERSION,
  kernel: ES_LIB,
  layouts: ENGINE_LAYOUTS,
  engines: ENGINE_CATALOG,
  vehicles: VEHICLE_CATALOG,
  spec: esLibSpec,
  config: esLibConfig,
  createHost: window.createEngineHost
};
