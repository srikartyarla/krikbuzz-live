import React from 'react';
import { formatOvers, formatScore } from '../../utils/formatters';
import { OverByOverSummary } from './OverByOverSummary';

export function Scoreboard({ match, overSummaries = [], error }) {
  return (
    <section className="card" aria-label="Live Scoreboard" aria-live="polite">
      {error && (
        <div className="banner error" role="alert">
          {error}
        </div>
      )}

      <div className="scoreboard-header">
        <div>
          <h2 className="match-title">{match?.title || 'Loading match...'}</h2>
          <div className="muted-note">
            {match
              ? `Innings ${match.currentInnings || 1} — ${match.battingTeam || match.team1} batting vs ${match.bowlingTeam || match.team2}`
              : 'Fetching latest match state...'}
          </div>
        </div>
        <span className="status-chip">{(match?.status || 'live').toUpperCase()}</span>
      </div>

      <div className="score-main">
        <span className="score-runs">
          {match ? formatScore(match.runs ?? 0, match.wickets ?? 0) : '--/--'}
        </span>
        <span className="score-overs">
          ({match ? formatOvers(match.overs, match.legalBalls) : '--.- ov'})
        </span>
      </div>

      <div className="score-meta">
        <span>
          Run Rate: <strong>{match?.runRate || '0.00'}</strong>
        </span>
        <span>
          Extras: <strong>{match?.extras ?? 0}</strong>
        </span>
        {match?.target && (
          <span>
            Target: <strong>{match.target}</strong>
          </span>
        )}
      </div>

      <div className="players-row">
        <span>
          Striker: <strong>{match?.striker || '-'}</strong>
        </span>
        <span>
          Non-striker: <strong>{match?.nonStriker || '-'}</strong>
        </span>
        <span>
          Bowler: <strong>{match?.bowler || '-'}</strong>
        </span>
      </div>

      <OverByOverSummary
        overSummaries={overSummaries}
        currentInnings={match?.currentInnings || 1}
      />
    </section>
  );
}
