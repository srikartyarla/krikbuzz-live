import React, { useState } from 'react';
import { simulateMatch } from '../../services/matchService';

export function AdminControls({ matchId }) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function trigger(action) {
    setBusy(true);
    setStatus('Sending...');
    try {
      const res = await simulateMatch(matchId, action);
      setStatus(res.message || 'Done');
    } catch (err) {
      setStatus(err.message || 'Failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card admin-bar" aria-label="Admin Simulator Controls">
      <div>
        <strong>Admin Simulator Controls</strong>
        {status && <span className="muted-note" style={{ marginLeft: 8 }}>{status}</span>}
      </div>
      <div className="admin-actions">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => trigger('start')}>
          Start Simulator
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => trigger('stop')}>
          Stop Simulator
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => trigger('ball')}>
          Simulate Next Ball
        </button>
      </div>
    </section>
  );
}
