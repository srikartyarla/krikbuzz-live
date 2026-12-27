const WebSocket = require('ws');
const wsManager = require('./websocketManager');
const { isOriginAllowed } = require('../config/cors');
const { logWarn } = require('../utils/logger');

function setupWebSocketServer(server) {
  const wss = new WebSocket.Server({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const parsedUrl = new URL(request.url, 'http://localhost');
    if (parsedUrl.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    const origin = request.headers.origin;
    const reqHost = request.headers.host;
    if (!isOriginAllowed(origin, reqHost)) {
      logWarn('ws_origin_rejected', { origin, host: reqHost });
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws, req) => {
    const parsedUrl = new URL(req.url, 'http://localhost');
    const matchId = parsedUrl.searchParams.get('matchId') || 'demo';
    const rawSince = parseInt(parsedUrl.searchParams.get('since') || '0', 10);
    const sinceSeq = Number.isNaN(rawSince) || rawSince < 0 ? 0 : rawSince;

    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    const clientState = wsManager.registerClient(ws, matchId, sinceSeq);
    if (!clientState) return;

    ws.on('close', () => {
      wsManager.unregisterClient(clientState);
    });

    ws.on('error', (err) => {
      logWarn('ws_socket_error', { matchId, message: err.message });
    });
  });

  const heartbeat = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (ws.isAlive === false) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  return wss;
}

module.exports = { setupWebSocketServer };
