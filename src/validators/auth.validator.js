function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function validateSignup(req) {
  const { email, password, name } = req.body || {};
  const errors = [];
  if (!email || !isValidEmail(email)) {
    errors.push('Valid email is required');
  }
  if (typeof password !== 'string' || password.length < 6) {
    errors.push('Password must be at least 6 characters');
  }
  const trimmedName = typeof name === 'string' ? name.trim() : '';
  if (!trimmedName || trimmedName.length > 80) {
    errors.push('Name must be between 1 and 80 characters');
  }
  return errors;
}

function validateLogin(req) {
  const { email, password } = req.body || {};
  const errors = [];
  if (!email || typeof email !== 'string' || !email.trim()) {
    errors.push('Email is required');
  }
  if (!password || typeof password !== 'string') {
    errors.push('Password is required');
  }
  return errors;
}

module.exports = {
  validateSignup,
  validateLogin
};
