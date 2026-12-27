const { validateMatchIdParam } = require('./match.validator');

function validateChat(req) {
  const errors = validateMatchIdParam(req);
  const { text } = req.body || {};
  if (typeof text !== 'string') {
    errors.push('Chat text must be a string');
    return errors;
  }
  const trimmed = text.trim();
  if (!trimmed) {
    errors.push('Chat message cannot be empty');
  } else if (trimmed.length > 500) {
    errors.push('Chat message must be 500 characters or fewer');
  }
  return errors;
}

module.exports = { validateChat };
