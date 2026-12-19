// One Vercel function for every /api/benefits/<action> route, to stay within the Hobby plan's function limit.
const { route } = require('../../server');
const { ACTIONS } = require('../../benefits/api');

module.exports = (req, res) => {
  const action = (req.query && req.query.action) || String(req.url || '').split('?')[0].split('/').pop();
  return route('benefits:' + (ACTIONS.includes(action) ? action : 'unknown'))(req, res);
};
