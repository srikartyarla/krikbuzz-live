export function formatOvers(overs, legalBalls = 0) {
  if (overs) return `${overs} ov`;
  const completed = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${completed}.${rem} ov`;
}

export function formatScore(runs = 0, wickets = 0) {
  return `${runs}/${wickets}`;
}

export function badgeForBall(ball) {
  const runs = Number(ball.runs || 0);
  const extraType = ball.extraType || (ball.isWide ? 'wide' : (ball.isNoBall ? 'noball' : null));
  const isWicket = Boolean(ball.isWicket);

  if (extraType === 'wide') {
    const base = runs > 1 ? `WD+${runs - 1}` : 'WD';
    return { text: isWicket ? `${base}+W` : base, cls: isWicket ? 'wicket' : 'wide' };
  }
  if (extraType === 'noball') {
    const batRuns = Math.max(0, runs - 1);
    const base = batRuns > 0 ? `NB+${batRuns}` : 'NB';
    return { text: isWicket ? `${base}+W` : base, cls: isWicket ? 'wicket' : 'noball' };
  }
  if (extraType === 'bye') {
    const base = `${runs}B`;
    return { text: isWicket ? `${base}+W` : base, cls: isWicket ? 'wicket' : 'extra' };
  }
  if (extraType === 'legbye') {
    const base = `${runs}LB`;
    return { text: isWicket ? `${base}+W` : base, cls: isWicket ? 'wicket' : 'extra' };
  }
  if (isWicket) {
    return { text: runs > 0 ? `W+${runs}` : 'W', cls: 'wicket' };
  }
  if (runs === 4) return { text: '4', cls: 'four' };
  if (runs === 6) return { text: '6', cls: 'six' };
  return { text: String(runs), cls: '' };
}
