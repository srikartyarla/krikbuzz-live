import React from 'react';

export function LeaderboardPanel({ leaderboard, loading, onRefresh }) {
  return (
    <div style={{ marginTop: 16 }}>
      <div className="panel-title">
        <span>Leaderboard</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRefresh}>
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="empty-state">Loading leaderboard...</div>
      ) : leaderboard.length === 0 ? (
        <div className="empty-state">No predictions on leaderboard yet.</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Fan</th>
              <th>Pts</th>
              <th>Picks</th>
            </tr>
          </thead>
          <tbody>
            {leaderboard.map((row, idx) => (
              <tr key={row.userId || idx}>
                <td>{idx + 1}</td>
                <td>{row.userName || 'Fan'}</td>
                <td>{row.points || 0}</td>
                <td>{row.predictionsCount || 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
