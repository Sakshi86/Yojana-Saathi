// Kept so server.js and test.js can still require('./match'). The code lives in public/match.js
// so the browser can use it too (offline matching).
module.exports = require('./public/match');
