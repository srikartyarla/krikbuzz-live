const storage = require('../storage');
const ApiError = require('../utils/ApiError');
const { getMatchOrThrow } = require('./match.service');
const aiService = require('./ai.service');
const wsManager = require('../websockets/websocketManager');

function getMessages(matchId) {
  getMatchOrThrow(matchId);
  return storage.getChat(matchId);
}

async function postMessage(matchId, user, text) {
  getMatchOrThrow(matchId);
  const trimmed = text.trim();

  const moderation = await aiService.moderateChatAsync(trimmed);
  if (moderation.flagged) {
    throw new ApiError(422, `Moderation blocked (${moderation.source}): ${moderation.reason}`);
  }

  const chatMsg = {
    id: 'chat_' + Date.now() + Math.random().toString(36).slice(2, 7),
    userId: user.id,
    userName: user.name,
    text: trimmed,
    timestamp: new Date().toISOString()
  };

  // Persist before broadcasting
  storage.saveChat(matchId, chatMsg);
  wsManager.broadcastEvent(matchId, { type: 'chat', matchId, ...chatMsg });
  return chatMsg;
}

module.exports = {
  getMessages,
  postMessage
};
