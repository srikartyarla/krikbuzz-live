export function advanceSeqCursor(currentSeq, balls = []) {
  let maxSeq = Number(currentSeq) || 0;
  for (const b of balls) {
    if (b && typeof b.seq === 'number' && b.seq > maxSeq) {
      maxSeq = b.seq;
    }
  }
  return maxSeq;
}

export function mergeBalls(existingBalls = [], incomingBalls = [], maxKeep = 200) {
  const bySeq = new Map();

  for (const b of existingBalls) {
    if (b && typeof b.seq === 'number') {
      bySeq.set(b.seq, b);
    }
  }

  for (const b of incomingBalls) {
    if (!b || typeof b.seq !== 'number') continue;
    const prev = bySeq.get(b.seq);
    if (prev && prev.commentarySource && prev.commentarySource.startsWith('llm') && b.commentarySource === 'fallback') {
      bySeq.set(b.seq, {
        ...b,
        commentary: prev.commentary,
        commentarySource: prev.commentarySource
      });
    } else {
      bySeq.set(b.seq, b);
    }
  }

  const sorted = Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq);
  return maxKeep > 0 && sorted.length > maxKeep ? sorted.slice(-maxKeep) : sorted;
}

export function mergeMatchSnapshot(currentMatch, snapshotMatch, currentSeq, snapshotBalls = []) {
  if (!snapshotMatch) return currentMatch;
  if (!currentMatch || currentMatch.id !== snapshotMatch.id) return snapshotMatch;

  const snapshotMaxSeq = advanceSeqCursor(0, snapshotBalls);
  if (currentSeq > snapshotMaxSeq) {
    return currentMatch;
  }
  return snapshotMatch;
}

export function mergeChatMessages(existingMessages = [], incomingMessages = [], maxKeep = 200) {
  const byId = new Map();

  for (const m of existingMessages) {
    if (m && m.id) byId.set(m.id, m);
  }
  for (const m of incomingMessages) {
    if (m && m.id) byId.set(m.id, m);
  }

  const sorted = Array.from(byId.values()).sort((a, b) => {
    const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
    const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
    return ta - tb;
  });

  return maxKeep > 0 && sorted.length > maxKeep ? sorted.slice(-maxKeep) : sorted;
}

export function mergeOverSummaries(existingSummaries = [], incomingSummaries = []) {
  const byKey = new Map();

  for (const s of existingSummaries) {
    if (s && typeof s.innings === 'number' && typeof s.overNumber === 'number') {
      byKey.set(`${s.innings}:${s.overNumber}`, s);
    }
  }

  for (const s of incomingSummaries) {
    if (!s || typeof s.innings !== 'number' || typeof s.overNumber !== 'number') continue;
    const key = `${s.innings}:${s.overNumber}`;
    const prev = byKey.get(key);
    if (!prev || (s.lastSeq || 0) >= (prev.lastSeq || 0)) {
      byKey.set(key, s);
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    if (a.innings !== b.innings) return a.innings - b.innings;
    return a.overNumber - b.overNumber;
  });
}
