import { apiRequest } from './api';

export function getMatches() {
  return apiRequest('/api/matches');
}

export function getBalls(matchId, since = 0) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`);
}

export function askMatch(matchId, question) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
    method: 'POST',
    body: JSON.stringify({ question })
  });
}

export function simulateMatch(matchId, action) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
    method: 'POST',
    body: JSON.stringify({ action })
  });
}
