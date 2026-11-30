// Vercel serverless function for /api/health (see server.js for the logic).
module.exports = require('../server').route('health');
