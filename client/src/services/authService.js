import { apiRequest, refreshAccessToken, setAccessToken } from './api';

export async function signup({ email, password, name }) {
  const data = await apiRequest('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password, name })
  }, false);
  setAccessToken(data.token);
  return data;
}

export async function login({ email, password }) {
  const data = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  }, false);
  setAccessToken(data.token);
  return data;
}

export async function restoreSession() {
  const refreshed = await refreshAccessToken();
  if (!refreshed || !refreshed.token) return null;
  if (refreshed.user) return refreshed;
  const me = await apiRequest('/api/auth/me', {}, false);
  return { token: refreshed.token, user: me.user };
}

export async function logout() {
  try {
    await apiRequest('/api/auth/logout', { method: 'POST' }, false);
  } finally {
    setAccessToken(null);
  }
}
