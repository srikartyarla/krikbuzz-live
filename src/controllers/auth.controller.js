const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/auth.service');
const { REFRESH_TOKEN_TTL_DAYS } = require('../config/environment');
const {
  REFRESH_COOKIE_NAME,
  parseCookies,
  setRefreshCookie,
  clearRefreshCookie
} = require('../utils/cookies');

const signup = asyncHandler(async (req, res) => {
  const result = await authService.signup(req.body);
  setRefreshCookie(res, result.refreshToken, REFRESH_TOKEN_TTL_DAYS);
  res.status(201).json({
    token: result.token,
    user: result.user
  });
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body);
  setRefreshCookie(res, result.refreshToken, REFRESH_TOKEN_TTL_DAYS);
  res.json({
    token: result.token,
    user: result.user
  });
});

const refresh = asyncHandler(async (req, res) => {
  const cookies = parseCookies(req);
  const rawRefreshToken = cookies[REFRESH_COOKIE_NAME];
  const result = authService.refreshSession(rawRefreshToken);
  setRefreshCookie(res, result.refreshToken, REFRESH_TOKEN_TTL_DAYS);
  res.json({
    token: result.token,
    user: result.user
  });
});

const logout = asyncHandler(async (req, res) => {
  const cookies = parseCookies(req);
  const rawRefreshToken = cookies[REFRESH_COOKIE_NAME];
  authService.logout(rawRefreshToken);
  clearRefreshCookie(res);
  res.json({ success: true, message: 'Logged out' });
});

const me = asyncHandler(async (req, res) => {
  res.json({ user: req.user });
});

module.exports = {
  signup,
  login,
  refresh,
  logout,
  me
};
