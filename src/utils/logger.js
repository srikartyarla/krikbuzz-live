const REDACTED_KEYS = new Set([
  'password',
  'token',
  'accesstoken',
  'refreshtoken',
  'authorization',
  'apikey',
  'secret'
]);

function sanitizeMeta(meta) {
  if (!meta || typeof meta !== 'object') return meta;
  const clean = {};
  for (const [k, v] of Object.entries(meta)) {
    if (REDACTED_KEYS.has(k.toLowerCase())) {
      clean[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      clean[k] = sanitizeMeta(v);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

function writeLog(level, event, meta = {}) {
  if (process.env.NODE_ENV === 'test' && level === 'info') return;
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...sanitizeMeta(meta)
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

module.exports = {
  logInfo: (event, meta) => writeLog('info', event, meta),
  logWarn: (event, meta) => writeLog('warn', event, meta),
  logError: (event, meta) => writeLog('error', event, meta)
};
