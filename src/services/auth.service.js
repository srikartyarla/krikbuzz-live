const bcrypt = require('bcryptjs');
const storage = require('../storage');
const ApiError = require('../utils/ApiError');
const tokenService = require('./token.service');
const { logWarn } = require('../utils/logger');

function sanitizeUser(user) {
  const { password: _, ...safeUser } = user;
  return safeUser;
}

async function signup({ email, password, name }) {
  const normalizedEmail = email.trim().toLowerCase();
  const trimmedName = name.trim();
  const users = storage.getUsers();

  if (users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    throw new ApiError(409, 'Email already registered');
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  // Security rule: public signup always creates a fan; admin role cannot be self-assigned.
  const newUser = {
    id: 'usr_' + Date.now() + Math.random().toString(36).slice(2, 7),
    email: normalizedEmail,
    password: hashedPassword,
    name: trimmedName,
    role: 'fan',
    createdAt: new Date().toISOString()
  };

  users.push(newUser);
  storage.saveUsers(users);

  const accessToken = tokenService.generateAccessToken(newUser);
  const refresh = tokenService.issueRefreshToken(newUser.id);
  return {
    token: accessToken,
    refreshToken: refresh.rawToken,
    user: sanitizeUser(newUser)
  };
}

async function login({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  const users = storage.getUsers();
  const user = users.find((u) => u.email.toLowerCase() === normalizedEmail);

  if (!user) {
    logWarn('auth_login_failed', { reason: 'unknown_email' });
    throw new ApiError(401, 'Invalid email or password');
  }

  const isValid = await bcrypt.compare(password, user.password);
  if (!isValid) {
    logWarn('auth_login_failed', { userId: user.id, reason: 'invalid_password' });
    throw new ApiError(401, 'Invalid email or password');
  }

  const accessToken = tokenService.generateAccessToken(user);
  const refresh = tokenService.issueRefreshToken(user.id);
  return {
    token: accessToken,
    refreshToken: refresh.rawToken,
    user: sanitizeUser(user)
  };
}

function refreshSession(rawRefreshToken) {
  const rotated = tokenService.rotateRefreshToken(rawRefreshToken);
  return {
    token: rotated.accessToken,
    refreshToken: rotated.refreshToken,
    user: sanitizeUser(rotated.user)
  };
}

function logout(rawRefreshToken) {
  tokenService.revokeRefreshToken(rawRefreshToken);
}

module.exports = {
  sanitizeUser,
  signup,
  login,
  refreshSession,
  logout
};
