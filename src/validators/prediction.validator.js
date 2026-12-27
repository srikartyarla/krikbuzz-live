const { validateMatchIdParam } = require('./match.validator');

function validatePrediction(req) {
  const errors = validateMatchIdParam(req);
  const { innings, over, bucket } = req.body || {};

  if (innings === undefined || over === undefined || !bucket) {
    errors.push('Missing required prediction fields: innings, over, bucket');
    return errors;
  }

  const parsedInnings = Number(innings);
  if (!Number.isInteger(parsedInnings) || parsedInnings < 1 || parsedInnings > 2) {
    errors.push('Innings must be 1 or 2');
  }

  const parsedOver = Number(over);
  if (!Number.isInteger(parsedOver) || parsedOver < 1 || parsedOver > 20) {
    errors.push('Over must be an integer between 1 and 20');
  }

  if (!['0-5', '6-10', '11+'].includes(bucket)) {
    errors.push('Invalid bucket. Allowed values: 0-5, 6-10, 11+');
  }

  return errors;
}

module.exports = { validatePrediction };
