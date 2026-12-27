const ApiError = require('../utils/ApiError');

function validate(validatorFn) {
  return (req, res, next) => {
    const errors = validatorFn(req);
    if (Array.isArray(errors) && errors.length > 0) {
      return next(new ApiError(400, errors[0], errors));
    }
    return next();
  };
}

module.exports = { validate };
