import { useCallback, useEffect, useState } from 'react';
import * as predictionService from '../services/predictionService';

export function usePredictions(matchId) {
  const [myPredictions, setMyPredictions] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!matchId) return;
    try {
      const [predRes, lbRes] = await Promise.all([
        predictionService.getMyPredictions(matchId),
        predictionService.getLeaderboard(matchId)
      ]);
      setMyPredictions(predRes.predictions || []);
      setLeaderboard(lbRes.leaderboard || []);
    } catch (_) {
      // Errors handled on submit or empty states
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    setLoading(true);
    refresh();
  }, [refresh]);

  const submit = useCallback(
    async ({ innings, over, bucket }) => {
      const res = await predictionService.submitPrediction(matchId, { innings, over, bucket });
      await refresh();
      return res;
    },
    [matchId, refresh]
  );

  return { myPredictions, leaderboard, loading, refresh, submit };
}
