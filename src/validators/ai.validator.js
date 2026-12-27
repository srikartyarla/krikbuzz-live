const { validateMatchIdParam } = require('./match.validator');

function validateAsk(req) {
  const errors = validateMatchIdParam(req);
  const { question } = req.body || {};
  if (typeof question !== 'string' || !question.trim()) {
    errors.push('Question is required');
    return errors;
  }
  if (question.trim().length > 500) {
    errors.push('Question must be 500 characters or fewer');
  }
  return errors;
}

module.exports = { validateAsk };
