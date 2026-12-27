import React from 'react';

export function Navbar({ wsStatus, matches, matchId, onSelectMatch, user, onLogout }) {
  const statusMap = {
    live: { label: 'Live', cls: 'ws-pill live' },
    reconnecting: { label: 'Reconnecting...', cls: 'ws-pill' },
    connecting: { label: 'Connecting...', cls: 'ws-pill' },
    offline: { label: 'Disconnected · Reconnecting', cls: 'ws-pill offline' }
  };
  const pill = statusMap[wsStatus] || statusMap.connecting;

  return (
    <header className="topbar">
      <div className="topbar-left">
        <h1 className="brand-title">Krikbuzz Live</h1>
        <span className={pill.cls} aria-live="polite">
          {pill.label}
        </span>
      </div>
      <div className="topbar-right">
        <select
          aria-label="Select match"
          value={matchId}
          onChange={(e) => onSelectMatch(e.target.value)}
          style={{ width: 'auto', padding: '6px 10px', fontSize: '0.85rem' }}
        >
          {matches.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title || m.id}
            </option>
          ))}
        </select>
        {user && (
          <span className="user-badge">
            {user.name} ({user.role})
          </span>
        )}
        <button type="button" className="btn btn-light" onClick={onLogout}>
          Logout
        </button>
      </div>
    </header>
  );
}
