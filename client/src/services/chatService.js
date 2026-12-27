import { apiRequest } from './api';

export function getChatMessages(matchId) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/chat`);
}

export function sendChatMessage(matchId, text) {
  return apiRequest(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
    method: 'POST',
    body: JSON.stringify({ text })
  });
}
