// Picks the document provider. Default: the sample records. Set DOC_PROVIDER=digilocker once that provider is built.
const PROVIDERS = { sample: () => require('./sample'), digilocker: () => require('./digilocker') };

function provider() {
  const name = (process.env.DOC_PROVIDER || 'sample').toLowerCase();
  return (PROVIDERS[name] || PROVIDERS.sample)();
}

module.exports = { provider };
