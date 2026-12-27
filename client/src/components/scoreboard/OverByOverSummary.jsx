import React, { useEffect, useState } from 'react';

function itemClassName(item) {
  if (item.kind === 'pending') return 'ball-dot pending';
  if (item.isWicket) return 'ball-dot wicket';
  if (item.extraType === 'wide') return 'ball-dot wide';
  if (item.extraType === 'noball') return 'ball-dot noball';
  if (item.extraType === 'bye' || item.extraType === 'legbye') return 'ball-dot extra';
  if (item.runs === 4) return 'ball-dot four';
  if (item.runs === 6) return 'ball-dot six';
  return 'ball-dot';
}

function formatExtrasBreakdown(extras) {
  if (!extras || extras.total <= 0) return null;
  const parts = [];
  if (extras.wide > 0) parts.push(`WD ${extras.wide}`);
  if (extras.noball > 0) parts.push(`NB ${extras.noball}`);
  if (extras.bye > 0) parts.push(`B ${extras.bye}`);
  if (extras.legbye > 0) parts.push(`LB ${extras.legbye}`);
  return `Extras: ${extras.total}${parts.length ? ` (${parts.join(', ')})` : ''}`;
}

export function OverByOverSummary({ overSummaries = [], currentInnings = 1 }) {
  const inningsList = Array.from(new Set(overSummaries.map((o) => o.innings))).sort((a, b) => a - b);
  const [selectedInnings, setSelectedInnings] = useState(currentInnings);

  useEffect(() => {
    setSelectedInnings(currentInnings);
  }, [currentInnings]);

  const activeInnings = inningsList.includes(selectedInnings)
    ? selectedInnings
    : (inningsList[inningsList.length - 1] || currentInnings);

  const visibleOvers = overSummaries
    .filter((o) => o.innings === activeInnings)
    .slice()
    .sort((a, b) => b.overNumber - a.overNumber);

  return (
    <div className="over-summary-section" aria-label="Over-by-Over Ball Summary">
      <div className="over-summary-header">
        <span className="over-summary-title">Over-by-Over Summary</span>
        {inningsList.length > 1 && (
          <div className="innings-pills" role="group" aria-label="Filter by innings">
            {inningsList.map((inn) => (
              <button
                key={inn}
                type="button"
                className={`innings-pill ${inn === activeInnings ? 'active' : ''}`}
                aria-pressed={inn === activeInnings}
                onClick={() => setSelectedInnings(inn)}
              >
                Inn {inn}
              </button>
            ))}
          </div>
        )}
      </div>

      {visibleOvers.length === 0 ? (
        <div className="muted-note">No deliveries bowled yet in Innings {activeInnings}.</div>
      ) : (
        <div className="over-summary-list">
          {visibleOvers.map((over) => {
            const extrasText = formatExtrasBreakdown(over.extras);
            const wicketLabel = over.wickets === 1 ? '1 wicket' : `${over.wickets} wickets`;
            const runLabel = over.totalRuns === 1 ? '1 run' : `${over.totalRuns} runs`;

            return (
              <div
                key={`${over.innings}:${over.overNumber}`}
                className={`over-row ${over.isComplete ? 'complete' : 'in-progress'}`}
              >
                <div className="over-row-top">
                  <div className="over-row-heading">
                    <strong>Over {over.overNumber}</strong>
                    <span className={`over-status-tag ${over.isComplete ? 'complete' : 'live'}`}>
                      {over.isComplete ? 'Complete' : `In Progress (${over.legalBallsCount}/6)`}
                    </span>
                  </div>
                  <div className="over-row-stats">
                    <span>
                      {runLabel}, {wicketLabel}
                    </span>
                    {extrasText && <span className="over-extras-tag">{extrasText}</span>}
                  </div>
                </div>

                <div className="over-balls-strip" role="list" aria-label={`Over ${over.overNumber} deliveries`}>
                  {over.timeline.map((item, idx) => (
                    <span
                      key={item.kind === 'delivery' ? `d-${item.seq}` : `p-${over.overNumber}-${item.legalPosition}-${idx}`}
                      role="listitem"
                      className={itemClassName(item)}
                      aria-label={
                        item.kind === 'pending'
                          ? `Pending legal ball ${item.legalPosition}`
                          : `Ball ${item.legalPosition || 'extra'}: ${item.label}`
                      }
                      title={
                        item.kind === 'pending'
                          ? `Remaining legal ball ${item.legalPosition}`
                          : `${item.label} (${item.runs} run${item.runs === 1 ? '' : 's'})`
                      }
                    >
                      {item.label}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
