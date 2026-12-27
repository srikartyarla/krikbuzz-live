const http = require('http');
const bcrypt = require('bcryptjs');
const { createApp } = require('./app');
const { setupWebSocketServer } = require('./websockets/websocketServer');
const storage = require('./storage');
const simulatorService = require('./services/simulator.service');
const { PORT, getJwtSecret } = require('./config/environment');
const { logInfo, logError } = require('./utils/logger');

async function seedConfiguredAdmin() {
  const adminEmail = process.env.ADMIN_EMAIL && process.env.ADMIN_EMAIL.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) return;

  const users = storage.getUsers();
  if (users.some((u) => u.email.toLowerCase() === adminEmail)) return;

  const hashedPassword = await bcrypt.hash(adminPassword, 10);
  users.push({
    id: 'usr_admin_' + Date.now(),
    email: adminEmail,
    password: hashedPassword,
    name: process.env.ADMIN_NAME || 'Match Admin',
    role: 'admin',
    createdAt: new Date().toISOString()
  });
  storage.saveUsers(users);
  logInfo('admin_seeded', { email: adminEmail });
}

async function start() {
  getJwtSecret();
  storage.initStorage();
  await seedConfiguredAdmin();

  const app = createApp();
  const server = http.createServer(app);
  const wss = setupWebSocketServer(server);

  server.listen(PORT, () => {
    logInfo('server_started', { port: PORT });
    console.log(`Krikbuzz Live server running on http://localhost:${PORT}`);
    console.log(`WebSocket server active at ws://localhost:${PORT}/ws?matchId=<id>&since=<seq>`);
    simulatorService.startSimulation('demo');
  });

  const shutdown = () => {
    logInfo('server_shutdown_initiated');
    simulatorService.stopAllSimulations();
    wss.clients.forEach((client) => client.terminate());
    wss.close(() => {
      server.close(() => {
        logInfo('server_shutdown_complete');
        process.exit(0);
      });
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  return server;
}

if (require.main === module) {
  start().catch((err) => {
    logError('server_boot_failed', { message: err.message });
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = { start };
