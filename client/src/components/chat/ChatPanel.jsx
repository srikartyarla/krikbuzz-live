import React, { useEffect, useRef, useState } from 'react';

export function ChatPanel({ messages, loading, onSend }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    setError('');
    setSending(true);
    try {
      await onSend(trimmed);
      setText('');
    } catch (err) {
      setError(err.message || 'Message could not be sent.');
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card" aria-label="Fan Chat">
      <div className="panel-title">
        <span>Live Fan Chat</span>
        <span className="muted-note" style={{ margin: 0 }}>
          Max 5 msgs / 10s
        </span>
      </div>

      {error && (
        <div className="banner error" role="alert">
          {error}
        </div>
      )}

      <div ref={listRef} className="scroll-list" style={{ maxHeight: 240, marginBottom: 10 }}>
        {loading ? (
          <div className="empty-state">Loading chat...</div>
        ) : messages.length === 0 ? (
          <div className="empty-state">No fan messages yet. Say hello!</div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="chat-msg">
              <span className="chat-author">{m.userName || 'Fan'}</span>
              <span>{m.text}</span>
              <div className="chat-time">
                {m.timestamp ? new Date(m.timestamp).toLocaleTimeString() : ''}
              </div>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSubmit} className="form-row" style={{ marginBottom: 0 }}>
        <div className="form-group">
          <label htmlFor="chatInput" className="sr-only">
            Chat message
          </label>
          <input
            id="chatInput"
            type="text"
            placeholder="Cheer for your team..."
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            required
          />
        </div>
        <button type="submit" className="btn btn-primary" disabled={sending}>
          {sending ? 'Sending...' : 'Send'}
        </button>
      </form>
    </section>
  );
}
