# Project
what are we building?
A mobile-first cricket platform where fans can follow a live match, receive ball-by-ball updates, make predictions, compete on leaderboards, chat with other fans and ask AI questions about the match.
who uses it?
Fans and Admin
what problem does it solve?
fans need a reliable,interactive live match experience along with extra features like commentry,ball to ball delivery,predictions,chat with other fans 
what makes it different from existing platforms?
Live delivery,prediction,comentry,chat,ball-to-ball sequence,AI features,every fan receive the same live match updates,even after disconnecting

# Requirements

Authentication
- Fan can sign up.
- Fan can log in.
- Server verifies JWT.
- Admin-only operations are protected.
Live match
- Fans can see the current scoreboard.
- Every delivery is stored.
- Scoreboard updates after each delivery.
- Fans can retrieve missed deliveries after reconnecting.
Predictions
- Fans predict the next over's run bucket.
- Predictions lock when the over starts.
- Only one prediction per fan per over.
- Points are awarded after the over.
Chat
- Fans can send messages.
- Messages appear in real time.
- Rate limiting and AI moderation are enforced.
AI
- Generate commentary for every ball.
- Answer questions using actual match data.
- Refuse questions the stored data cannot answer.
Product quality
- Mobile-first UI.
- Loading, empty and error states.
- Accessible controls.