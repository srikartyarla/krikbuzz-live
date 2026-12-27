const storage = require('../storage');
const { logWarn } = require('../utils/logger');

const BANNED_WORDS = [
  'abuse', 'idiot', 'idiots', 'stupid', 'moron', 'dumbass',
  'fuck', 'fucking', 'shit', 'asshole', 'bitch', 'bastard',
  'cunt', 'dick', 'slut', 'whore', 'racist', 'kill yourself', 'kys'
];

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function generateCommentary(ballData) {
  const { runs, type, batsman, bowler, isWicket } = ballData;
  if (type === 'wicket' || isWicket) {
    return `${bowler} strikes! ${batsman} has to walk back. Massive breakthrough!`;
  }
  if (type === 'wide') {
    return `${bowler} strays down the line, called wide by the umpire.`;
  }
  if (type === 'noball') {
    return `No-ball! ${bowler} oversteps against ${batsman}.`;
  }
  if (type === 'bye') {
    return `Missed by ${batsman} and the keeper, ${runs} bye(s) taken.`;
  }
  if (type === 'legbye') {
    return `Off the pads of ${batsman}, ${runs} leg-bye(s) added.`;
  }
  if (runs === 6) {
    return `${batsman} connects cleanly off ${bowler} and sends it soaring over the rope for six!`;
  }
  if (runs === 4) {
    return `${batsman} finds the gap against ${bowler} with an elegant stroke for four runs.`;
  }
  if (runs === 0) {
    return `${bowler} keeps it tight, dot ball to ${batsman}.`;
  }
  return `${bowler} to ${batsman}, ${runs} run${runs === 1 ? '' : 's'} scored with neat placement.`;
}

function hasExternalLlmConfigured() {
  return Boolean(
    (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) ||
    (process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.trim())
  );
}

async function callLlmProvider(systemPrompt, userPrompt, timeoutMs = 6000) {
  const geminiKey = process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim();
  const openaiKey = process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.trim();

  if (geminiKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 250 }
        })
      });
      if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!text) throw new Error('Empty Gemini response');
      return { text, provider: 'gemini' };
    } finally {
      clearTimeout(timer);
    }
  }

  if (openaiKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
          temperature: 0.2,
          max_tokens: 250,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ]
        })
      });
      if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error('Empty OpenAI response');
      return { text, provider: 'openai' };
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

function buildCommentaryPromptPayload(ballObj) {
  const score = ballObj.scoreboard
    ? `${ballObj.scoreboard.runs}/${ballObj.scoreboard.wickets} (${ballObj.scoreboard.overs} ov)`
    : null;
  return {
    over: ballObj.over,
    batsman: ballObj.batsman,
    bowler: ballObj.bowler,
    runs: ballObj.runs,
    batterRuns: ballObj.batterRuns ?? (ballObj.isWide || ballObj.isBye || ballObj.isLegBye ? 0 : ballObj.runs),
    extras: ballObj.extras || 0,
    extraType: ballObj.extraType || null,
    deliveryType: ballObj.deliveryType || null,
    isLegal: typeof ballObj.isLegal === 'boolean' ? ballObj.isLegal : (!ballObj.isWide && !ballObj.isNoBall),
    isWicket: Boolean(ballObj.isWicket),
    isWide: Boolean(ballObj.isWide),
    isNoBall: Boolean(ballObj.isNoBall),
    isBye: Boolean(ballObj.isBye),
    isLegBye: Boolean(ballObj.isLegBye),
    scoreContext: score,
    description: ballObj.description
  };
}

function generateCommentaryAsync(ballObj, onEnhanced) {
  if (!hasExternalLlmConfigured()) return;

  setImmediate(async () => {
    try {
      const systemPrompt =
        'You are a concise cricket commentator. Write ONE vivid sentence (max 25 words) describing ONLY the given ball event. ' +
        'Do not describe extras (wide, noball, bye, legbye) as batter runs. Do not invent players, scores, or events not in the JSON.';
      const userPrompt = JSON.stringify(buildCommentaryPromptPayload(ballObj));
      const result = await callLlmProvider(systemPrompt, userPrompt, 5000);
      if (result && result.text) {
        onEnhanced(result.text, `llm:${result.provider}`);
      }
    } catch (err) {
      logWarn('ai_commentary_fallback', { seq: ballObj.seq, reason: err.message });
    }
  });
}

function moderateChat(text) {
  if (!text || typeof text !== 'string') {
    return { flagged: true, reason: 'Invalid text', source: 'heuristic' };
  }
  const trimmed = text.trim();
  if (!trimmed) {
    return { flagged: true, reason: 'Empty message', source: 'heuristic' };
  }
  const normalized = trimmed.toLowerCase().replace(/\s+/g, ' ');

  for (const word of BANNED_WORDS) {
    const pattern = new RegExp(`\\b${escapeRegex(word)}\\b`, 'i');
    if (pattern.test(normalized)) {
      return { flagged: true, reason: 'Contains abusive or prohibited language', source: 'heuristic' };
    }
  }

  if (/https?:\/\/\S+/i.test(normalized) && normalized.length > 80) {
    return { flagged: true, reason: 'Suspected spam link', source: 'heuristic' };
  }

  return { flagged: false, source: 'heuristic' };
}

async function moderateChatAsync(text) {
  // Deterministic check runs first so obvious abuse is never approved even if LLM fails
  const heuristic = moderateChat(text);
  if (heuristic.flagged) {
    return heuristic;
  }

  if (!hasExternalLlmConfigured()) {
    return heuristic;
  }

  try {
    const systemPrompt =
      'You are a strict sports chat moderator. Reply ONLY JSON: {"flagged":true|false,"reason":"short reason"}. Flag hate speech, harassment, profanity, slurs, threats, or spam.';
    const result = await callLlmProvider(systemPrompt, text, 3000);
    if (result && result.text) {
      const cleaned = result.text.replace(/```json|```/gi, '').trim();
      const parsed = JSON.parse(cleaned);
      if (typeof parsed.flagged === 'boolean') {
        return {
          flagged: parsed.flagged,
          reason: parsed.reason || 'Policy violation',
          source: `llm:${result.provider}`
        };
      }
    }
  } catch (err) {
    logWarn('ai_moderation_fallback', { reason: err.message });
    // If text looks suspicious (excessive caps/repeated chars) during provider outage, be conservative
    if (/(.)\1{9,}/.test(text)) {
      return { flagged: true, reason: 'Repeated character spam', source: 'heuristic-fallback' };
    }
  }
  return { flagged: false, source: 'heuristic-fallback' };
}

function buildGroundedContext(match, balls) {
  const currentRound = match.matchRound || 1;
  const roundBalls = balls.filter((b) => (b.round || 1) === currentRound);
  const inningsBalls = roundBalls.filter((b) => b.innings === match.currentInnings);

  const batsmanStats = {};
  const bowlerStats = {};
  const matchBatsmanStats = {};
  const matchBowlerStats = {};
  let fours = 0;
  let sixes = 0;
  let wides = 0;
  const wicketEvents = [];

  for (const b of roundBalls) {
    const isIllegal = b.isWide || b.isNoBall || b.extraType === 'wide' || b.extraType === 'noball';
    const isExtraOnly = isIllegal || b.extraType === 'bye' || b.extraType === 'legbye';
    const batterGain = typeof b.batterRuns === 'number' ? b.batterRuns : (isExtraOnly ? 0 : b.runs);

    if (!isIllegal && b.batsman) {
      if (!matchBatsmanStats[b.batsman]) {
        matchBatsmanStats[b.batsman] = { runs: 0, balls: 0, fours: 0, sixes: 0 };
      }
      matchBatsmanStats[b.batsman].runs += batterGain;
      matchBatsmanStats[b.batsman].balls += 1;
      if (batterGain === 4) matchBatsmanStats[b.batsman].fours += 1;
      if (batterGain === 6) matchBatsmanStats[b.batsman].sixes += 1;
    }

    if (b.bowler) {
      if (!matchBowlerStats[b.bowler]) {
        matchBowlerStats[b.bowler] = { legalBalls: 0, runs: 0, wickets: 0 };
      }
      if (!isIllegal) matchBowlerStats[b.bowler].legalBalls += 1;
      matchBowlerStats[b.bowler].runs += b.runs;
      if (b.isWicket) matchBowlerStats[b.bowler].wickets += 1;
    }
  }

  for (const b of inningsBalls) {
    const isIllegal = b.isWide || b.isNoBall || b.extraType === 'wide' || b.extraType === 'noball';
    const isExtraOnly = isIllegal || b.extraType === 'bye' || b.extraType === 'legbye';

    if (b.isWide) {
      wides += 1;
    }
    if (!isIllegal && b.batsman) {
      if (!batsmanStats[b.batsman]) {
        batsmanStats[b.batsman] = { runs: 0, balls: 0, fours: 0, sixes: 0 };
      }
      const batterGain = typeof b.batterRuns === 'number' ? b.batterRuns : (isExtraOnly ? 0 : b.runs);
      batsmanStats[b.batsman].runs += batterGain;
      batsmanStats[b.batsman].balls += 1;
      if (batterGain === 4) {
        fours += 1;
        batsmanStats[b.batsman].fours += 1;
      }
      if (batterGain === 6) {
        sixes += 1;
        batsmanStats[b.batsman].sixes += 1;
      }
    }

    if (b.bowler) {
      if (!bowlerStats[b.bowler]) {
        bowlerStats[b.bowler] = { legalBalls: 0, runs: 0, wickets: 0 };
      }
      if (!isIllegal) bowlerStats[b.bowler].legalBalls += 1;
      bowlerStats[b.bowler].runs += b.runs;
      if (b.isWicket) bowlerStats[b.bowler].wickets += 1;
    }

    if (b.isWicket) {
      wicketEvents.push({ over: b.over, batsman: b.batsman, bowler: b.bowler });
    }
  }

  const topScorers = Object.entries(batsmanStats)
    .map(([name, s]) => ({ name, ...s }))
    .sort((a, b) => b.runs - a.runs);

  const matchTopScorers = Object.entries(matchBatsmanStats)
    .map(([name, s]) => ({ name, ...s }))
    .sort((a, b) => b.runs - a.runs);

  const recentBalls = inningsBalls.slice(-6).map((b) => ({
    seq: b.seq,
    over: b.over,
    batsman: b.batsman,
    bowler: b.bowler,
    runs: b.runs,
    isWicket: b.isWicket,
    isWide: b.isWide,
    commentary: b.commentary
  }));

  return {
    match: {
      id: match.id,
      title: match.title,
      team1: match.team1,
      team2: match.team2,
      status: match.status,
      currentInnings: match.currentInnings,
      battingTeam: match.battingTeam || match.team1,
      bowlingTeam: match.bowlingTeam || match.team2,
      runs: match.runs,
      wickets: match.wickets,
      overs: match.overs,
      legalBalls: match.legalBalls,
      extras: match.extras || wides,
      runRate: match.runRate,
      target: match.target || null,
      striker: match.striker,
      nonStriker: match.nonStriker,
      bowler: match.bowler
    },
    currentInningsSummary: {
      deliveriesRecorded: inningsBalls.length,
      fours,
      sixes,
      wides,
      wicketEvents,
      topScorers,
      bowlerStats,
      recentBalls
    },
    matchPlayerStats: {
      batters: matchTopScorers,
      bowlers: matchBowlerStats
    }
  };
}

function askMatchQuestionFallback(context, question) {
  const { match, currentInningsSummary, matchPlayerStats } = context;
  const q = question.toLowerCase();
  const allBatters = (matchPlayerStats && matchPlayerStats.batters) || currentInningsSummary.topScorers;
  const allBowlers = (matchPlayerStats && matchPlayerStats.bowlers) || currentInningsSummary.bowlerStats;

  if (
    q.includes('who will win') ||
    q.includes('predict') ||
    q.includes('next over') ||
    q.includes('career') ||
    q.includes('world cup') ||
    q.includes('ipl') ||
    q.includes('weather') ||
    q.includes('stadium') ||
    q.includes('umpire') ||
    q.includes('captain') ||
    q.includes('age') ||
    q.includes('born')
  ) {
    return 'That information is unavailable in the stored match data. I can only answer questions using recorded match state and ball-by-ball deliveries.';
  }

  if (q.includes('top scorer') || q.includes('highest scorer') || q.includes('most runs')) {
    if (currentInningsSummary.topScorers.length === 0) {
      return 'No batting deliveries have been recorded in this innings yet.';
    }
    const top = currentInningsSummary.topScorers[0];
    return `Top scorer in innings ${match.currentInnings} is ${top.name} with ${top.runs} runs off ${top.balls} balls (${top.fours} fours, ${top.sixes} sixes).`;
  }

  if (q.includes('wicket') || q.includes('out') || q.includes('fall')) {
    const events = currentInningsSummary.wicketEvents;
    if (events.length === 0) {
      return `No wickets have fallen yet in innings ${match.currentInnings} (${match.battingTeam}: ${match.runs}/${match.wickets} in ${match.overs} overs).`;
    }
    const details = events.map((w) => `Over ${w.over}: ${w.batsman} b ${w.bowler}`).join('; ');
    return `Wickets fallen in innings ${match.currentInnings}: ${match.wickets}. Details: ${details}.`;
  }

  if (q.includes('four') || q.includes('six') || q.includes('boundar')) {
    return `In innings ${match.currentInnings}, there have been ${currentInningsSummary.fours} four(s) and ${currentInningsSummary.sixes} six(es) across ${currentInningsSummary.deliveriesRecorded} recorded deliveries.`;
  }

  if (q.includes('extra') || q.includes('wide')) {
    return `Extras in innings ${match.currentInnings}: ${match.extras} (including ${currentInningsSummary.wides} wide(s)).`;
  }

  if (q.includes('batsman') || q.includes('batter') || q.includes('striker') || q.includes('crease') || q.includes('batting')) {
    return `${match.battingTeam} are batting: striker is ${match.striker}, non-striker is ${match.nonStriker}, facing bowler ${match.bowler}.`;
  }

  if (q.includes('bowler') || q.includes('bowling')) {
    const stats = currentInningsSummary.bowlerStats[match.bowler];
    const statLine = stats
      ? ` (${Math.floor(stats.legalBalls / 6)}.${stats.legalBalls % 6} overs, ${stats.runs} runs, ${stats.wickets} wickets)`
      : '';
    return `Current bowler is ${match.bowler}${statLine}.`;
  }

  if (q.includes('last ball') || q.includes('recent') || q.includes('latest')) {
    const recent = currentInningsSummary.recentBalls;
    if (recent.length === 0) {
      return 'No deliveries have been bowled yet in the current innings.';
    }
    const last = recent[recent.length - 1];
    return `Latest ball (Over ${last.over}, seq #${last.seq}): ${last.commentary}`;
  }

  if (q.includes('target') || q.includes('chase') || q.includes('need')) {
    if (!match.target) {
      return `This is innings 1 (${match.battingTeam} batting first), so no chase target has been set yet.`;
    }
    const needed = Math.max(0, match.target - match.runs);
    return `Target is ${match.target}. ${match.battingTeam} are ${match.runs}/${match.wickets} in ${match.overs} overs and need ${needed} more run(s).`;
  }

  if (q.includes('run rate') || q.includes('rate')) {
    return `Current run rate is ${match.runRate} runs per over (${match.runs}/${match.wickets} in ${match.overs} overs).`;
  }

  if (q.includes('over') || q.includes('overs')) {
    return `Current progress: ${match.overs} overs completed in innings ${match.currentInnings} (${match.runs}/${match.wickets}, RR ${match.runRate}).`;
  }

  if (q.includes('score') || q.includes('runs') || q.includes('total') || q.includes('summary') || q.includes('status') || q.includes('match')) {
    // Check if the question asks about a specific batter or bowler before returning overall match score
    const matchedBatter = allBatters.find((b) => q.includes(b.name.toLowerCase()));
    if (matchedBatter) {
      return `${matchedBatter.name} has scored ${matchedBatter.runs} run(s) off ${matchedBatter.balls} ball(s) (${matchedBatter.fours} fours, ${matchedBatter.sixes} sixes) in this match.`;
    }

    const matchedBowlerEntry = Object.entries(allBowlers).find(([name]) =>
      q.includes(name.toLowerCase())
    );
    if (matchedBowlerEntry) {
      const [bName, stats] = matchedBowlerEntry;
      const bOvers = `${Math.floor(stats.legalBalls / 6)}.${stats.legalBalls % 6}`;
      return `${bName} bowling figures in this match: ${bOvers} overs, ${stats.runs} run(s) conceded, ${stats.wickets} wicket(s).`;
    }

    const targetText = match.target ? ` Target: ${match.target}.` : '';
    return `${match.title} (${match.status.toUpperCase()}): ${match.battingTeam} ${match.runs}/${match.wickets} in ${match.overs} overs (RR: ${match.runRate}, Extras: ${match.extras}).${targetText}`;
  }

  // Fallback player lookup even if user asks without keywords like "score"/"runs"
  const anyBatter = allBatters.find((b) => q.includes(b.name.toLowerCase()));
  if (anyBatter) {
    return `${anyBatter.name} has scored ${anyBatter.runs} run(s) off ${anyBatter.balls} ball(s) (${anyBatter.fours} fours, ${anyBatter.sixes} sixes) in this match.`;
  }
  const anyBowler = Object.entries(allBowlers).find(([name]) =>
    q.includes(name.toLowerCase())
  );
  if (anyBowler) {
    const [bName, stats] = anyBowler;
    const bOvers = `${Math.floor(stats.legalBalls / 6)}.${stats.legalBalls % 6}`;
    return `${bName} bowling figures in this match: ${bOvers} overs, ${stats.runs} run(s) conceded, ${stats.wickets} wicket(s).`;
  }

  return 'That information is unavailable in the stored match data. Try asking about the score, overs, run rate, wickets, extras, boundaries, batters, bowler, top scorer, or recent deliveries.';
}

async function askMatchQuestion(matchId, question) {
  const match = storage.getMatch(matchId);
  if (!match) return null;

  const balls = storage.getBalls(matchId);
  const context = buildGroundedContext(match, balls);

  if (hasExternalLlmConfigured()) {
    const systemPrompt =
      'You are Krikbuzz Ask Match, a strictly grounded cricket assistant. Answer using ONLY the JSON match data provided. ' +
      'NEVER invent runs, wickets, players, dates, weather, or external stats. ' +
      'If the JSON data does not contain enough information to answer, clearly state: "That information is unavailable in the stored match data."';
    const userPrompt = `Match Data:\n${JSON.stringify(context)}\n\nFan Question: ${question}`;
    try {
      const result = await callLlmProvider(systemPrompt, userPrompt, 7000);
      if (result && result.text) {
        return {
          answer: result.text,
          source: 'llm',
          provider: result.provider
        };
      }
    } catch (err) {
      logWarn('ai_ask_fallback', { matchId, reason: err.message });
      return {
        answer: askMatchQuestionFallback(context, question),
        source: 'fallback',
        note: 'External LLM provider unavailable; answered by grounded local match analyzer.'
      };
    }
  }

  return {
    answer: askMatchQuestionFallback(context, question),
    source: 'fallback',
    note: 'No external LLM API key configured; answered by grounded local match analyzer.'
  };
}

module.exports = {
  generateCommentary,
  generateCommentaryAsync,
  buildCommentaryPromptPayload,
  moderateChat,
  moderateChatAsync,
  askMatchQuestion,
  askMatchQuestionFallback,
  buildGroundedContext
};
