import { useEffect, useRef, useState } from 'react';
import { createMatchSocket } from '../services/websocketService';

export function useWebSocket({
  matchId,
  enabled = true,
  getSinceSeq,
  onBall,
  onChat,
  onLeaderboardUpdate,
  onCommentaryUpdate,
  onConnected
}) {
  const [status, setStatus] = useState('connecting');

  const handlersRef = useRef({
    onBall,
    onChat,
    onLeaderboardUpdate,
    onCommentaryUpdate,
    onConnected,
    getSinceSeq
  });
  handlersRef.current = {
    onBall,
    onChat,
    onLeaderboardUpdate,
    onCommentaryUpdate,
    onConnected,
    getSinceSeq
  };

  useEffect(() => {
    if (!matchId || !enabled) {
      setStatus('connecting');
      return undefined;
    }

    const socket = createMatchSocket({
      matchId,
      getSinceSeq: () => handlersRef.current.getSinceSeq(),
      onStatusChange: setStatus,
      onMessage: (msg) => {
        if (msg.type === 'ball') {
          handlersRef.current.onBall?.(msg);
        } else if (msg.type === 'chat') {
          handlersRef.current.onChat?.(msg);
        } else if (msg.type === 'leaderboard_update') {
          handlersRef.current.onLeaderboardUpdate?.(msg);
        } else if (msg.type === 'commentary_update') {
          handlersRef.current.onCommentaryUpdate?.(msg);
        } else if (msg.type === 'connected') {
          handlersRef.current.onConnected?.(msg);
        }
      }
    });

    return () => {
      socket.close();
    };
  }, [matchId, enabled]);

  return status;
}
