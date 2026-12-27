import { buildWsUrl } from '../utils/apiUrls';

export function createMatchSocket({ matchId, getSinceSeq, onMessage, onStatusChange }) {
  let ws = null;
  let reconnectTimer = null;
  let attempt = 0;
  let closedByCaller = false;

  function connect() {
    if (closedByCaller) return;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    const url = buildWsUrl(matchId, getSinceSeq());

    onStatusChange(attempt > 0 ? 'reconnecting' : 'connecting');
    ws = new WebSocket(url);

    ws.addEventListener('open', () => {
      attempt = 0;
      onStatusChange('live');
    });

    ws.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(event.data);
        onMessage(msg);
      } catch (_) {
        // Ignore malformed frames
      }
    });

    ws.addEventListener('close', () => {
      if (closedByCaller) return;
      onStatusChange('offline');
      attempt += 1;
      const delay = Math.min(10000, 1000 * Math.pow(2, Math.min(attempt - 1, 3)));
      reconnectTimer = setTimeout(connect, delay);
    });

    ws.addEventListener('error', () => {
      // Close event handles reconnect
    });
  }

  connect();

  return {
    close() {
      closedByCaller = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    }
  };
}
