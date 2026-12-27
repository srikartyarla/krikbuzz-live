function getAllowedOrigins() {
  const rawOrigin = process.env.CORS_ORIGIN;
  if (!rawOrigin || !rawOrigin.trim()) return [];
  return rawOrigin
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter((s) => s && s !== '*');
}

function isOriginAllowed(origin, reqHost) {
  // Non-browser / same-origin requests without Origin header
  if (!origin) return true;

  const isProd = process.env.NODE_ENV === 'production';
  const allowed = getAllowedOrigins();

  if (allowed.includes(origin)) {
    return true;
  }

  // Allow same-host origin (e.g. single-service Render/Docker deployment)
  if (reqHost) {
    try {
      const originUrl = new URL(origin);
      if (originUrl.host === reqHost) {
        return true;
      }
    } catch (_) {
      return false;
    }
  }

  // In non-production dev mode, allow localhost/127.0.0.1 origins if CORS_ORIGIN is not strictly set
  if (!isProd && allowed.length === 0) {
    try {
      const originUrl = new URL(origin);
      if (originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1') {
        return true;
      }
    } catch (_) {
      return false;
    }
  }

  return false;
}

function buildCorsOptions() {
  return (req, callback) => {
    const origin = req.headers.origin;
    const reqHost = req.headers.host;
    if (isOriginAllowed(origin, reqHost)) {
      return callback(null, { origin: true, credentials: true });
    }
    return callback(new Error('CORS origin not allowed'));
  };
}

module.exports = {
  buildCorsOptions,
  isOriginAllowed
};
