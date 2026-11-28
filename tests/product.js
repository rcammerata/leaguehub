// Which edition the tests build: PRODUCT=<edition>, or a league's own edition if this copy has one, else League Hub
const fs = require('fs'), path = require('path');
const own = fs.readdirSync(path.join(__dirname, '..', 'products')).map(f => f.replace(/\.js$/, '')).filter(x => x !== 'leaguehub')[0];
const id = process.env.PRODUCT || own || 'leaguehub';
module.exports = { id, info: require('../products/' + id + '.js') };
