import { useCallback, useEffect, useRef, useState } from 'react';
import * as chatService from '../services/chatService';
import { mergeChatMessages } from '../utils/mergeState';

export function useChat(matchId) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const activeMatchRef = useRef(matchId);
  activeMatchRef.current = matchId;

  const appendMessage = useCallback((msg) => {
    if (!msg || !msg.id) return;
    if (msg.matchId && msg.matchId !== activeMatchRef.current) return;
    setMessages((prev) => mergeChatMessages(prev, [msg]));
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setMessages([]);

    chatService
      .getChatMessages(matchId)
      .then((data) => {
        if (!active || activeMatchRef.current !== matchId) return;
        setMessages((prev) => mergeChatMessages(prev, data.messages || []));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [matchId]);

  const sendMessage = useCallback(
    async (text) => {
      const data = await chatService.sendChatMessage(matchId, text);
      if (data.chat) appendMessage(data.chat);
      return data.chat;
    },
    [matchId, appendMessage]
  );

  return { messages, loading, appendMessage, sendMessage };
}
