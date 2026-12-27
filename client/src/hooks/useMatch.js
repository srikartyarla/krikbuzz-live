import { useCallback, useEffect, useRef, useState } from 'react';
import * as matchService from '../services/matchService';
import {
  advanceSeqCursor,
  mergeBalls,
  mergeMatchSnapshot,
  mergeOverSummaries
} from '../utils/mergeState';

export function useMatch() {
  const [matches, setMatches] = useState([]);
  const [matchId, setMatchId] = useState('demo');
  const [readyMatchId, setReadyMatchId] = useState(null);
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [overSummaries, setOverSummaries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const lastSeqRef = useRef(0);
  const currentRoundRef = useRef(1);
  const activeMatchIdRef = useRef(matchId);
  activeMatchIdRef.current = matchId;

  useEffect(() => {
    let active = true;
    matchService
      .getMatches()
      .then((data) => {
        if (!active) return;
        const list = data.matches || [];
        setMatches(list);
        if (list.length > 0) {
          const demo = list.find((m) => m.id === 'demo') || list[0];
          setMatchId((prev) => (list.some((m) => m.id === prev) ? prev : demo.id));
        }
      })
      .catch((err) => {
        if (active) setError(err.message || 'Unable to load matches.');
      });
    return () => {
      active = false;
    };
  }, []);

  const loadSnapshot = useCallback(async (targetId, isSwitch = false) => {
    setLoading(true);
    setError('');
    if (isSwitch) {
      setReadyMatchId(null);
      lastSeqRef.current = 0;
      currentRoundRef.current = 1;
      setBalls([]);
      setOverSummaries([]);
      setMatch(null);
    }

    try {
      const data = await matchService.getBalls(targetId, 0);
      if (activeMatchIdRef.current !== targetId) return;

      const incomingBalls = data.balls || [];
      const incomingRound = data.match?.matchRound || 1;
      const incomingSummaries = data.overSummaries || [];

      setBalls((prev) => (isSwitch ? mergeBalls([], incomingBalls) : mergeBalls(prev, incomingBalls)));
      setMatch((prev) => mergeMatchSnapshot(prev, data.match, lastSeqRef.current, incomingBalls));

      if (isSwitch || incomingRound > currentRoundRef.current) {
        currentRoundRef.current = incomingRound;
        setOverSummaries(incomingSummaries);
      } else if (incomingRound === currentRoundRef.current) {
        setOverSummaries((prev) => mergeOverSummaries(prev, incomingSummaries));
      }

      lastSeqRef.current = advanceSeqCursor(lastSeqRef.current, incomingBalls);
      setReadyMatchId(targetId);
    } catch (err) {
      if (activeMatchIdRef.current === targetId) {
        setError(err.message || 'Failed to load match balls.');
        setReadyMatchId(targetId);
      }
    } finally {
      if (activeMatchIdRef.current === targetId) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadSnapshot(matchId, true);
  }, [matchId, loadSnapshot]);

  const handleBallEvent = useCallback((ball) => {
    if (!ball || typeof ball.seq !== 'number') return;
    if (ball.matchId && ball.matchId !== activeMatchIdRef.current) return;

    const ballRound = ball.round || 1;
    const isNewRound = ballRound > currentRoundRef.current;

    if (ball.seq <= lastSeqRef.current) {
      setBalls((prev) => mergeBalls(prev, [ball]));
      if (ball.overSummary && !isNewRound) {
        setOverSummaries((prev) => mergeOverSummaries(prev, [ball.overSummary]));
      }
      return;
    }

    lastSeqRef.current = advanceSeqCursor(lastSeqRef.current, [ball]);
    setBalls((prev) => mergeBalls(prev, [ball]));

    if (isNewRound) {
      currentRoundRef.current = ballRound;
      setOverSummaries(ball.overSummary ? [ball.overSummary] : []);
    } else if (ball.overSummary) {
      setOverSummaries((prev) => mergeOverSummaries(prev, [ball.overSummary]));
    }

    if (ball.match) {
      setMatch(ball.match);
    } else if (ball.scoreboard) {
      setMatch((prev) => (prev ? { ...prev, ...ball.scoreboard } : prev));
    }
  }, []);

  const handleConnectedSummaries = useCallback((info) => {
    if (!info || info.matchId !== activeMatchIdRef.current) return;
    if (Array.isArray(info.overSummaries)) {
      const infoRound = info.round || 1;
      if (infoRound > currentRoundRef.current) {
        currentRoundRef.current = infoRound;
        setOverSummaries(info.overSummaries);
      } else if (infoRound === currentRoundRef.current) {
        setOverSummaries((prev) => mergeOverSummaries(prev, info.overSummaries));
      }
    }
  }, []);

  const handleCommentaryUpdate = useCallback(({ matchId: eventMatchId, seq, commentary, commentarySource }) => {
    if (eventMatchId && eventMatchId !== activeMatchIdRef.current) return;
    setBalls((prev) =>
      prev.map((b) => (b.seq === seq ? { ...b, commentary, commentarySource } : b))
    );
  }, []);

  return {
    matches,
    matchId,
    setMatchId,
    snapshotReady: readyMatchId === matchId,
    match,
    balls,
    overSummaries,
    loading,
    error,
    lastSeqRef,
    reloadBalls: () => loadSnapshot(matchId, false),
    handleBallEvent,
    handleConnectedSummaries,
    handleCommentaryUpdate
  };
}
