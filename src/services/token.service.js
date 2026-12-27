const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const storage = require('../storage');
const { ACCESS_TOKEN_TTL, REFRESH_TOKEN_TTL_DAYS, getJwtSecret } = require('../config/environment');
const ApiError = require('../utils/ApiError');
const { logWarn } = require('../utils/logger');

function hashRefreshToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function generateAccessToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name },
    getJwtSecret(),
    { expiresIn: ACCESS_TOKEN_TTL }
  );
}

function issueRefreshToken(userId, existingFamilyId = null) {
  const rawToken = crypto.randomBytes(48).toString('hex');
  const tokenHash = hashRefreshToken(rawToken);
  const familyId = existingFamilyId || `fam_${crypto.randomBytes(12).toString('hex')}`;
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const tokens = storage.getRefreshTokens().filter((t) => new Date(t.expiresAt).getTime() > Date.now());
  tokens.push({
    tokenHash,
    userId,
    familyId,
    expiresAt,
    revoked: false,
    replacedByHash: null,
    createdAt: new Date().toISOString()
  });

  // Cap stored refresh records to prevent unbounded growth
  const trimmed = tokens.length > 1000 ? tokens.slice(-1000) : tokens;
  storage.saveRefreshTokens(trimmed);

  return { rawToken, tokenHash, familyId, expiresAt };
}

function rotateRefreshToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') {
    throw new ApiError(401, 'Missing refresh token');
  }

  const incomingHash = hashRefreshToken(rawToken);
  const tokens = storage.getRefreshTokens();
  const record = tokens.find((t) => t.tokenHash === incomingHash);

  if (!record) {
    throw new ApiError(401, 'Invalid refresh token');
  }

  // Reuse detection: if an already-revoked token is replayed, revoke the whole token family
  if (record.revoked) {
    logWarn('refresh_token_reuse_detected', { userId: record.userId, familyId: record.familyId });
    const revokedAll = tokens.map((t) =>
      t.familyId === record.familyId ? { ...t, revoked: true } : t
    );
    storage.saveRefreshTokens(revokedAll);
    throw new ApiError(401, 'Refresh token revoked due to reuse detection');
  }

  if (new Date(record.expiresAt).getTime() <= Date.now()) {
    record.revoked = true;
    storage.saveRefreshTokens(tokens);
    throw new ApiError(401, 'Refresh token expired');
  }

  const user = storage.findUserById(record.userId);
  if (!user) {
    throw new ApiError(401, 'User no longer exists');
  }

  const replacement = issueRefreshToken(user.id, record.familyId);
  const latestTokens = storage.getRefreshTokens().map((t) =>
    t.tokenHash === incomingHash
      ? { ...t, revoked: true, replacedByHash: replacement.tokenHash }
      : t
  );
  storage.saveRefreshTokens(latestTokens);

  const accessToken = generateAccessToken(user);
  return { accessToken, refreshToken: replacement.rawToken, user };
}

function revokeRefreshToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return;
  const incomingHash = hashRefreshToken(rawToken);
  const tokens = storage.getRefreshTokens();
  let changed = false;
  const updated = tokens.map((t) => {
    if (t.tokenHash === incomingHash && !t.revoked) {
      changed = true;
      return { ...t, revoked: true };
    }
    return t;
  });
  if (changed) {
    storage.saveRefreshTokens(updated);
  }
}

module.exports = {
  hashRefreshToken,
  generateAccessToken,
  issueRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken
};
