// Loads the engine into Node the same way the app and Apps Script do (the files joined, one global LH)
const fs = require('fs'), path = require('path');
const ORDER = ['base', 'scoring', 'brand', 'settings', 'lineup', 'live', 'season', 'moves', 'draft', 'week', 'money', 'rulestext'];
module.exports = function load(extra) {
  const g = { console, Math, Date, JSON, Object, Array, String, Number, Boolean, RegExp, Error, isFinite, parseInt, parseFloat, encodeURIComponent, decodeURIComponent };
  g.globalThis = g;
  const code = ORDER.map(f => fs.readFileSync(path.join(__dirname, '..', 'core', f + '.js'), 'utf8')).concat(extra || []).join('\n;\n');
  new Function('globalThis', code)(g);
  return g.LH;
};
module.exports.ORDER = ORDER;
