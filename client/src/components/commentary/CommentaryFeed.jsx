import React from 'react';
import { badgeForBall } from '../../utils/formatters';

export function CommentaryFeed({ balls, loading, error, onRefresh }) {
  const newestFirst = balls.slice().reverse();

  return (
    <section className="card" aria-label="Ball-by-Ball Commentary">
      <div className="panel-title">
        <span>Ball-by-Ball Commentary</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRefresh}>
          Sync
        </button>
      </div>

      {error && (
        <div className="banner error" role="alert">
          {error}
        </div>
      )}

      <div className="scroll-list">
        {loading ? (
          <div className="empty-state">Loading deliveries...</div>
        ) : newestFirst.length === 0 ? (
          <div className="empty-state">Waiting for first delivery...</div>
        ) : (
          newestFirst.map((b) => {
            const badge = badgeForBall(b);
            const isLlm = b.commentarySource && b.commentarySource.startsWith('llm');
            return (
              <article key={b.seq} className="ball-item">
                <div className="ball-over">{b.over || '0.0'}</div>
                <span className={`ball-dot ${badge.cls}`}>{badge.text}</span>
                <div className="ball-body">
                  <div>{b.commentary || b.description || ''}</div>
                  <div className="ball-meta">
                    Seq #{b.seq} · {b.batsman} vs {b.bowler}
                    <span className="ai-tag">{isLlm ? 'AI' : 'Auto'}</span>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
