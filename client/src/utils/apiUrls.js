const PRODUCTION_DEFAULT_API_BASE = 'https://krikbuzz-live-hkkb.onrender.com';

function getMetaEnv() {
  return typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
}

export function resolveApiBaseUrl(envBase, isProd) {
  const meta = getMetaEnv();
  const rawEnv = envBase !== undefined ? envBase : meta.VITE_API_BASE_URL;
  const prodFlag = isProd !== undefined ? isProd : Boolean(meta.PROD);
  const configured = typeof rawEnv === 'string' ? rawEnv.trim() : '';
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  return prodFlag ? PRODUCTION_DEFAULT_API_BASE : '';
}

export function buildApiUrl(path, envBase, isProd) {
  const base = resolveApiBaseUrl(envBase, isProd);
  if (!base) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

export function buildWsUrl(
  matchId,
  sinceSeq = 0,
  envBase,
  isProd,
  locationObj = typeof window !== 'undefined' ? window.location : { protocol: 'http:', host: 'localhost:5173' }
) {
  const since = Math.max(0, Number(sinceSeq) || 0);
  const query = `matchId=${encodeURIComponent(matchId)}&since=${since}`;
  const base = resolveApiBaseUrl(envBase, isProd);

  if (base) {
    const parsed = new URL(base);
    const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProtocol}//${parsed.host}/ws?${query}`;
  }

  const wsProtocol = locationObj.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProtocol}//${locationObj.host}/ws?${query}`;
}
