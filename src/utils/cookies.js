const REFRESH_COOKIE_NAME = 'krikbuzz_rt';

function parseCookies(req) {
  const header = req.headers && req.headers.cookie;
  const out = {};
  if (!header) return out;

  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch (_) {
        out[key] = val;
      }
    }
  }
  return out;
}

function setRefreshCookie(res, token, ttlDays = 7) {
  const isProd = process.env.NODE_ENV === 'production';
  const maxAgeSec = ttlDays * 24 * 60 * 60;
  // Cross-site HTTPS cookies (e.g. Vercel frontend -> Render backend) require SameSite=None; Secure
  const sameSite = isProd ? 'SameSite=None' : 'SameSite=Lax';
  const parts = [
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/api/auth',
    sameSite,
    `Max-Age=${maxAgeSec}`
  ];
  if (isProd) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearRefreshCookie(res) {
  const isProd = process.env.NODE_ENV === 'production';
  const sameSite = isProd ? 'SameSite=None' : 'SameSite=Lax';
  const parts = [
    `${REFRESH_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/api/auth',
    sameSite,
    'Max-Age=0'
  ];
  if (isProd) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

module.exports = {
  REFRESH_COOKIE_NAME,
  parseCookies,
  setRefreshCookie,
  clearRefreshCookie
};
