import React, { useState } from 'react';
import { askMatch } from '../../services/matchService';

const QUICK_QUESTIONS = [
  { label: 'Score?', question: 'What is the score?' },
  { label: 'Who is batting?', question: 'Who is batting?' },
  { label: 'Top scorer?', question: 'Who is the top scorer?' },
  { label: 'Wickets?', question: 'How many wickets have fallen?' }
];

export function AskMatchPanel({ matchId }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  async function runQuestion(q) {
    const trimmed = q.trim();
    if (!trimmed) return;
    setError('');
    setLoading(true);
    try {
      const data = await askMatch(matchId, trimmed);
      setResult(data);
    } catch (err) {
      setError(err.message || 'Failed to get answer.');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    runQuestion(question);
  }

  return (
    <section className="card" aria-label="Ask Match AI">
      <div className="panel-title">
        <span>Ask Match (Grounded AI)</span>
      </div>
      <p className="muted-note" style={{ marginTop: 0 }}>
        Answers strictly from stored match score and ball data.
      </p>

      <div className="chips" aria-label="Suggested questions">
        {QUICK_QUESTIONS.map((item) => (
          <button
            key={item.label}
            type="button"
            className="chip-btn"
            onClick={() => {
              setQuestion(item.question);
              runQuestion(item.question);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="form-row">
        <div className="form-group">
          <label htmlFor="askInput" className="sr-only">
            Ask a match question
          </label>
          <input
            id="askInput"
            type="text"
            placeholder="Ask about score, batters, wickets, overs..."
            maxLength={500}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            required
          />
        </div>
        <button type="submit" className="btn btn-primary" disabled={loading}>
          {loading ? 'Asking...' : 'Ask'}
        </button>
      </form>

      {error && (
        <div className="banner error" role="alert">
          {error}
        </div>
      )}

      {loading && <div className="ask-answer">Checking stored match data...</div>}

      {!loading && result && (
        <div className="ask-answer">
          <div>{result.answer}</div>
          <div className="muted-note">
            {result.source === 'llm'
              ? `Source: AI (${result.provider})`
              : `Source: Grounded fallback${result.note ? ` — ${result.note}` : ''}`}
          </div>
        </div>
      )}
    </section>
  );
}
