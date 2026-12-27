import React, { useEffect, useState } from 'react';

const BUCKETS = [
  { value: '0-5', label: '0–5 Runs' },
  { value: '6-10', label: '6–10 Runs' },
  { value: '11+', label: '11+ Runs' }
];

export function PredictionPanel({ match, myPredictions, onSubmit }) {
  const completedOvers = Math.floor((match?.legalBalls || 0) / 6);
  const currentInnings = match?.currentInnings || 1;
  const eligibleOver = match?.nextEligibleOver ?? Math.min(20, completedOvers + 1);

  const [over, setOver] = useState(eligibleOver || 1);
  const [bucket, setBucket] = useState('0-5');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (eligibleOver) {
      setOver(eligibleOver);
    }
  }, [eligibleOver]);

  async function handleSubmit(e) {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      await onSubmit({ innings: currentInnings, over: Number(over), bucket });
      setFeedback({ type: 'success', text: `Prediction saved for Over ${over} (${bucket}).` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not submit prediction.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="panel-title">
        <span>Over Runs Prediction</span>
      </div>
      <p className="muted-note" style={{ marginTop: 0 }}>
        Predict runs in the next eligible over (Over {eligibleOver || '-'}). Exact = <strong>10 pts</strong>, Adjacent = <strong>3 pts</strong>. Locks when over begins.
      </p>

      {feedback && (
        <div className={`banner ${feedback.type}`} role="alert">
          {feedback.text}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="predOverInput">Next Eligible Over</label>
            <input
              id="predOverInput"
              type="number"
              min={1}
              max={20}
              value={over}
              onChange={(e) => setOver(Number(e.target.value))}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="predInnings">Innings</label>
            <input id="predInnings" type="text" value={currentInnings} readOnly />
          </div>
        </div>

        <div className="bucket-group" role="group" aria-label="Run Bucket Selection">
          {BUCKETS.map((b) => (
            <button
              key={b.value}
              type="button"
              className="bucket-btn"
              aria-pressed={bucket === b.value}
              onClick={() => setBucket(b.value)}
            >
              {b.label}
            </button>
          ))}
        </div>

        <button
          type="submit"
          className="btn btn-primary"
          style={{ width: '100%' }}
          disabled={submitting || !eligibleOver}
        >
          {submitting ? 'Submitting...' : eligibleOver ? `Submit Prediction for Over ${over}` : 'Innings Closed'}
        </button>
      </form>

      <h3 style={{ fontSize: '0.92rem', margin: '16px 0 8px' }}>My Predictions</h3>
      <div className="scroll-list" style={{ maxHeight: 150 }}>
        {myPredictions.length === 0 ? (
          <div className="empty-state">No predictions submitted yet.</div>
        ) : (
          myPredictions
            .slice()
            .reverse()
            .map((p) => (
              <div key={p.id} className="chat-msg">
                Inn {p.innings} Over {p.over}: [{p.bucket}] —{' '}
                {p.scored
                  ? `Scored: ${p.points} pts (Actual: ${p.actualRuns} runs, ${p.actualBucket})`
                  : 'Pending over completion'}
              </div>
            ))
        )}
      </div>
    </div>
  );
}
