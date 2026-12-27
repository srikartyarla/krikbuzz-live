function formatDeliveryLabel(ball) {
  const runs = Number(ball.runs || 0);
  const extraType = ball.extraType || (ball.isWide ? 'wide' : (ball.isNoBall ? 'noball' : null));
  const isWicket = Boolean(ball.isWicket);

  if (extraType === 'wide') {
    const base = runs > 1 ? `WD+${runs - 1}` : 'WD';
    return isWicket ? `${base}+W` : base;
  }
  if (extraType === 'noball') {
    const batRuns = Math.max(0, runs - 1);
    const base = batRuns > 0 ? `NB+${batRuns}` : 'NB';
    return isWicket ? `${base}+W` : base;
  }
  if (extraType === 'bye') {
    const base = `${runs}B`;
    return isWicket ? `${base}+W` : base;
  }
  if (extraType === 'legbye') {
    const base = `${runs}LB`;
    return isWicket ? `${base}+W` : base;
  }
  if (isWicket) {
    return runs > 0 ? `W+${runs}` : 'W';
  }
  return String(runs);
}

function isLegalDelivery(ball) {
  if (typeof ball.isLegal === 'boolean') return ball.isLegal;
  return !ball.isWide && !ball.isNoBall && ball.extraType !== 'wide' && ball.extraType !== 'noball';
}

function buildOverSummaries(balls = [], targetRound = null) {
  const filtered = (balls || [])
    .filter((b) => (targetRound === null ? true : (b.round || 1) === targetRound))
    .slice()
    .sort((a, b) => a.seq - b.seq);

  // Group chronologically by (innings, overNumber) without mixing innings
  const groups = new Map();

  for (const ball of filtered) {
    const innings = ball.innings || 1;
    const overNumber = ball.overNumber || 1;
    const key = `${innings}:${overNumber}`;

    if (!groups.has(key)) {
      groups.set(key, {
        innings,
        overNumber,
        legalBallsCount: 0,
        isComplete: false,
        totalRuns: 0,
        wickets: 0,
        extras: {
          total: 0,
          wide: 0,
          noball: 0,
          bye: 0,
          legbye: 0
        },
        lastSeq: 0,
        timeline: []
      });
    }

    const group = groups.get(key);
    const legal = isLegalDelivery(ball);
    if (legal) {
      group.legalBallsCount += 1;
    }

    const ballRuns = Number(ball.runs || 0);
    const ballExtras = Number(ball.extras || 0);
    const extraType = ball.extraType || (ball.isWide ? 'wide' : (ball.isNoBall ? 'noball' : null));

    group.totalRuns += ballRuns;
    if (ball.isWicket) group.wickets += 1;
    if (ballExtras > 0) {
      group.extras.total += ballExtras;
      if (extraType && Object.prototype.hasOwnProperty.call(group.extras, extraType)) {
        group.extras[extraType] += ballExtras;
      }
    }
    if (ball.seq > group.lastSeq) {
      group.lastSeq = ball.seq;
    }

    group.timeline.push({
      kind: 'delivery',
      seq: ball.seq,
      isLegal: legal,
      legalPosition: legal ? group.legalBallsCount : null,
      runs: ballRuns,
      extras: ballExtras,
      extraType,
      isWicket: Boolean(ball.isWicket),
      label: formatDeliveryLabel(ball)
    });
  }

  const summaries = [];
  for (const group of groups.values()) {
    group.isComplete = group.legalBallsCount >= 6;
    if (!group.isComplete) {
      for (let pos = group.legalBallsCount + 1; pos <= 6; pos++) {
        group.timeline.push({
          kind: 'pending',
          isLegal: true,
          legalPosition: pos,
          label: '·'
        });
      }
    }
    summaries.push(group);
  }

  return summaries.sort((a, b) => {
    if (a.innings !== b.innings) return a.innings - b.innings;
    return a.overNumber - b.overNumber;
  });
}

function getSingleOverSummary(balls, targetRound, innings, overNumber) {
  const overBalls = (balls || []).filter(
    (b) => (b.round || 1) === targetRound && b.innings === innings && b.overNumber === overNumber
  );
  const summaries = buildOverSummaries(overBalls, targetRound);
  return summaries[0] || null;
}

module.exports = {
  formatDeliveryLabel,
  isLegalDelivery,
  buildOverSummaries,
  getSingleOverSummary
};
