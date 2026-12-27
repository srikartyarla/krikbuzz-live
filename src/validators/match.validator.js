function validateMatchIdParam(req) {
  const { id } = req.params || {};
  if (!id || typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    return ['Invalid match ID'];
  }
  return [];
}

function validateBallsQuery(req) {
  const errors = validateMatchIdParam(req);
  if (req.query.since !== undefined) {
    const since = Number(req.query.since);
    if (!Number.isInteger(since) || since < 0) {
      errors.push('Query parameter since must be a non-negative integer');
    }
  }
  return errors;
}

function validateSimulate(req) {
  const errors = validateMatchIdParam(req);
  const { action } = req.body || {};
  if (action !== undefined && !['start', 'stop', 'ball'].includes(action)) {
    errors.push('Invalid simulator action. Allowed: start, stop, ball');
  }
  return errors;
}

module.exports = {
  validateMatchIdParam,
  validateBallsQuery,
  validateSimulate
};
