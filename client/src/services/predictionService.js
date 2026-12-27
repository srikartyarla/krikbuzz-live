import { apiRequest } from './api';

export function getMyPredictions(matchId) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/predictions`);
}

export function submitPrediction(matchId, { innings, over, bucket }) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
    method: 'POST',
    body: JSON.stringify({ innings, over, bucket })
  });
}

export function getLeaderboard(matchId) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`);
}
