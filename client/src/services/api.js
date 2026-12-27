import { buildApiUrl } from '../utils/apiUrls';

let accessToken = null;
let refreshPromise = null;
let onUnauthorizedHandler = null;

const authChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('krikbuzz_auth') : null;
if (authChannel) {
  authChannel.onmessage = (event) => {
    if (event.data?.type === 'token_refreshed' && event.data.token) {
      accessToken = event.data.token;
    } else if (event.data?.type === 'logged_out') {
      accessToken = null;
    }
  };
}

export function setAccessToken(token) {
  accessToken = token || null;
}

export function getAccessToken() {
  return accessToken;
}

export function setUnauthorizedHandler(handler) {
  onUnauthorizedHandler = handler;
}

export function notifyLogoutAcrossTabs() {
  accessToken = null;
  if (authChannel) {
    authChannel.postMessage({ type: 'logged_out' });
  }
}

async function performRefreshFetch() {
  const res = await fetch(buildApiUrl('/api/auth/refresh'), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' }
  });
  if (!res.ok) {
    accessToken = null;
    return null;
  }
  const data = await res.json().catch(() => ({}));
  if (data.token) {
    accessToken = data.token;
    if (authChannel) {
      authChannel.postMessage({ type: 'token_refreshed', token: data.token });
    }
    return data;
  }
  accessToken = null;
  return null;
}

async function refreshAccessToken() {
  if (!refreshPromise) {
    const run = async () => {
      // Serialize concurrent refresh requests across browser tabs when Web Locks are available
      if (typeof navigator !== 'undefined' && navigator.locks && navigator.locks.request) {
        return navigator.locks.request('krikbuzz_refresh_lock', async () => {
          return performRefreshFetch();
        });
      }
      return performRefreshFetch();
    };

    refreshPromise = run()
      .catch(() => null)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function apiRequest(path, options = {}, retryOn401 = true) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch(buildApiUrl(path), {
    ...options,
    credentials: 'include',
    headers
  });

  if (res.status === 401 && retryOn401 && !path.startsWith('/api/auth/')) {
    const refreshed = await refreshAccessToken();
    if (refreshed && refreshed.token) {
      return apiRequest(path, options, false);
    }
    if (onUnauthorizedHandler) {
      onUnauthorizedHandler();
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || data.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export { refreshAccessToken };
