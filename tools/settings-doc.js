// Writes the settings guide (every setting the commissioner can change, with its choices and starting value) from the
// settings list itself, so the guide never falls behind the app: node tools/settings-doc.js <out.md> [edition]
const fs = require('fs'), path = require('path');
const LH = require('../tests/load')();
const S = LH.settings, U = LH.util;
const product = require('../products/' + (process.argv[3] || require('../tests/product').id) + '.js');
LH.PRODUCT = product;   // (its own logo is one of its settings)
const s = S.normalize(S.fromPreset('standard', product.defaults || {}));
const show = (f, v) => {
  if (v == null || v === '') return 'blank';
  if (f.type === 'toggle') return v ? 'on' : 'off';
  if (f.type === 'choice') { const o = f.options.filter(x => String(x[0]) === String(v))[0]; return o ? o[1] : String(v); }
  if (f.type === 'slots') return S.SLOTS.filter(x => v[x.key]).map(x => v[x.key] + ' ' + S.slotLabel(s, x.key)).join(', ');
  if (f.type === 'limits') return Object.keys(v).some(k => v[k]) ? Object.keys(v).filter(k => v[k]).map(k => k + ' ' + v[k]).join(', ') : 'no limits';
  if (f.type === 'scoring') return 'Standard (see the Scoring page in the app)';
  if (f.type === 'image') return 'the ' + (v.type === 'mark' ? product.name : v.type === 'preset' ? v.value : v.type) + ' logo';
  if (f.type === 'fees') return (v || []).length ? v.map(x => '$' + x).join(', ') : 'none';
  if (f.type === 'payouts') return [['Super Bowl', v.champion], ['total points', v.points]].filter(x => (x[1] || []).length).map(x => x[0] + ' ' + x[1].join('/') + '%').join(', ') || 'none';
  if (f.type === 'money') return '$' + v;
  if (f.type === 'datetime') return 'not set';
  return String(v);
};
const out = ['# Every Setting', '', 'The commissioner changes these in the app: **More → Commissioner**, then a section under League Settings. Every change takes effect right away. This page is made from the app itself, so it always matches.', ''];
S.SECTIONS.forEach(sec => {
  out.push('## ' + sec.title, '');
  if (sec.help) out.push(sec.help.replace(/\.$/, '') + '.', '');
  out.push('| Setting | What it Does | Starts as |', '| --- | --- | --- |');
  sec.fields.forEach(f => {
    const choices = f.type === 'choice' && f.options.length <= 7 ? ' Choices: ' + f.options.map(o => o[1] + (o[2] ? ' (' + o[2].replace(/\.$/, '') + ')' : '')).join('; ') + '.' : '';
    out.push('| ' + f.label + ' | ' + ((f.help || '') + choices).replace(/\|/g, '/').trim() + ' | ' + show(f, U.deepGet(s, f.key)).replace(/\|/g, '/') + ' |');
  });
  out.push('');
});
fs.mkdirSync(path.dirname(path.resolve(process.argv[2])), { recursive: true });
fs.writeFileSync(process.argv[2], out.join('\n'));
console.log('wrote ' + process.argv[2]);
