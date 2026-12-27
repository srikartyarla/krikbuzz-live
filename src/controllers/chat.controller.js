const asyncHandler = require('../utils/asyncHandler');
const chatService = require('../services/chat.service');

const getMessages = asyncHandler(async (req, res) => {
  const messages = chatService.getMessages(req.params.id);
  res.json({ messages });
});

const postMessage = asyncHandler(async (req, res) => {
  const chat = await chatService.postMessage(req.params.id, req.user, req.body.text);
  res.status(201).json({ message: 'Chat sent', chat });
});

module.exports = {
  getMessages,
  postMessage
};
