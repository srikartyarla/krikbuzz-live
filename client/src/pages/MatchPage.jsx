import React, { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useMatch } from '../hooks/useMatch';
import { usePredictions } from '../hooks/usePredictions';
import { useChat } from '../hooks/useChat';
import { useWebSocket } from '../hooks/useWebSocket';
import { Navbar } from '../components/layout/Navbar';
import { AdminControls } from '../components/match/AdminControls';
import { Scoreboard } from '../components/scoreboard/Scoreboard';
import { CommentaryFeed } from '../components/commentary/CommentaryFeed';
import { PredictionPanel } from '../components/predictions/PredictionPanel';
import { LeaderboardPanel } from '../components/leaderboard/LeaderboardPanel';
import { ChatPanel } from '../components/chat/ChatPanel';
import { AskMatchPanel } from '../components/ask-match/AskMatchPanel';

const TABS = [
  { id: 'commentary', label: 'Commentary' },
  { id: 'predictions', label: 'Predict & Rank' },
  { id: 'chat', label: 'Fan Chat' },
  { id: 'ask', label: 'Ask Match' }
];

export function MatchPage() {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('commentary');
  const [historyWarning, setHistoryWarning] = useState('');

  const {
    matches,
    matchId,
    setMatchId,
    snapshotReady,
    match,
    balls,
    overSummaries,
    loading: ballsLoading,
    error: matchError,
    lastSeqRef,
    reloadBalls,
    handleBallEvent,
    handleConnectedSummaries,
    handleCommentaryUpdate
  } = useMatch();

  const {
    myPredictions,
    leaderboard,
    loading: predLoading,
    refresh: refreshPredictions,
    submit: submitPrediction
  } = usePredictions(matchId);

  const {
    messages: chatMessages,
    loading: chatLoading,
    appendMessage,
    sendMessage
  } = useChat(matchId);

  const wsStatus = useWebSocket({
    matchId,
    enabled: snapshotReady,
    getSinceSeq: () => lastSeqRef.current,
    onBall: handleBallEvent,
    onChat: appendMessage,
    onLeaderboardUpdate: refreshPredictions,
    onCommentaryUpdate: handleCommentaryUpdate,
    onConnected: (info) => {
      handleConnectedSummaries(info);
      if (info && info.historyComplete === false) {
        setHistoryWarning(
          `Partial replay: earliest stored delivery is #${info.earliestSeq}. Syncing latest match snapshot...`
        );
        reloadBalls();
      } else {
        setHistoryWarning('');
      }
    }
  });

  return (
    <>
      <Navbar
        wsStatus={wsStatus}
        matches={matches}
        matchId={matchId}
        onSelectMatch={setMatchId}
        user={user}
        onLogout={logout}
      />

      <main className="container">
        {user?.role === 'admin' && <AdminControls matchId={matchId} />}

        {historyWarning && (
          <div className="banner info" role="status">
            {historyWarning}
          </div>
        )}

        <Scoreboard match={match} overSummaries={overSummaries} error={matchError} />

        <nav className="mobile-tabs" role="tablist" aria-label="Match Centre Sections">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className="tab-btn"
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div className="grid">
          <div className="col-stack">
            <div className={activeTab === 'commentary' ? '' : 'panel-hidden-mobile'}>
              <CommentaryFeed
                balls={balls}
                loading={ballsLoading}
                error={matchError}
                onRefresh={reloadBalls}
              />
            </div>

            <div className={activeTab === 'ask' ? '' : 'panel-hidden-mobile'}>
              <AskMatchPanel matchId={matchId} />
            </div>
          </div>

          <div className="col-stack">
            <section
              className={`card ${activeTab === 'predictions' ? '' : 'panel-hidden-mobile'}`}
              aria-label="Predictions and Leaderboard"
            >
              <PredictionPanel
                match={match}
                myPredictions={myPredictions}
                onSubmit={submitPrediction}
              />
              <LeaderboardPanel
                leaderboard={leaderboard}
                loading={predLoading}
                onRefresh={refreshPredictions}
              />
            </section>

            <div className={activeTab === 'chat' ? '' : 'panel-hidden-mobile'}>
              <ChatPanel
                messages={chatMessages}
                loading={chatLoading}
                onSend={sendMessage}
              />
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
