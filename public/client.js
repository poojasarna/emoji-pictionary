const socket = io();

let myRole = null;       // 'host' or 'player'
let myName = null;
let isHost = false;
let currentPhase = null;
let timerInterval = null;

// ─── Screen navigation ───────────────────────────────────────────────────────

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
  showChatIfInGame(id);
}

// ─── Host actions ─────────────────────────────────────────────────────────────

function createGame() {
  isHost = true;
  socket.emit('create-game');
}

function startGame() {
  socket.emit('start-game');
}

function forceReveal() {
  socket.emit('force-reveal');
}

function playAgain() {
  socket.emit('restart-game');
}

// ─── Player actions ───────────────────────────────────────────────────────────

function joinGame() {
  const pin  = document.getElementById('input-pin').value.trim();
  const name = document.getElementById('input-name').value.trim();
  if (!pin || !name) {
    showError('join-error', 'Please enter both PIN and name.');
    return;
  }
  socket.emit('join-game', { pin, name });
}

function sendEmojis() {
  const emojis = document.getElementById('emoji-input').value.trim();
  if (!emojis) return;
  socket.emit('send-emojis', { emojis });
  document.getElementById('emoji-input').disabled = true;
  document.querySelector('#screen-artist .btn-primary').disabled = true;
  document.getElementById('artist-waiting').classList.remove('hidden');
  document.getElementById('artist-emojis-display').textContent = emojis;
}

function submitGuess() {
  const guess = document.getElementById('guess-input').value.trim();
  if (!guess) return;
  socket.emit('submit-guess', { guess });
  document.getElementById('guess-input').value = '';
}

// Allow Enter key for inputs
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const active = document.querySelector('.screen.active');
    if (active?.id === 'screen-join') joinGame();
    else if (active?.id === 'screen-artist') sendEmojis();
    else if (active?.id === 'screen-guesser') submitGuess();
  }
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function showError(id, msg) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 4000);
}

function renderScoreboard(listId, scores) {
  const ul = document.getElementById(listId);
  if (!ul) return;
  ul.innerHTML = '';
  scores.forEach((s, i) => {
    const li = document.createElement('li');
    const medals = ['🥇', '🥈', '🥉'];
    li.innerHTML = `<span>${medals[i] || (i + 1) + '.'} ${s.name}</span><span>${s.score} pts</span>`;
    ul.appendChild(li);
  });
}

function updateTimerBar(timeLeft, barId, labelId) {
  const bar = document.getElementById(barId);
  const label = document.getElementById(labelId);
  if (!bar || !label) return;
  const pct = (timeLeft / 60) * 100;
  bar.style.width = pct + '%';
  bar.style.background = timeLeft > 20
    ? 'linear-gradient(90deg, #667eea, #764ba2)'
    : timeLeft > 10
    ? 'linear-gradient(90deg, #f39c12, #e74c3c)'
    : '#e74c3c';
  label.textContent = timeLeft + 's';
  if (isHost) {
    const hostLabel = document.getElementById('host-timer-display');
    if (hostLabel) hostLabel.textContent = '⏱ ' + timeLeft + 's';
  }
}

// ─── Chat ─────────────────────────────────────────────────────────────────────

let chatOpen = true;
let chatUnread = 0;
const GAME_SCREENS = ['screen-artist', 'screen-guesser', 'screen-reveal', 'screen-scoreboard', 'screen-gameover', 'screen-host-lobby'];

function showChatIfInGame(screenId) {
  const panel = document.getElementById('chat-panel');
  if (GAME_SCREENS.includes(screenId)) {
    panel.classList.remove('hidden');
  } else {
    panel.classList.add('hidden');
  }
}

function toggleChat() {
  chatOpen = !chatOpen;
  document.getElementById('chat-body').classList.toggle('collapsed', !chatOpen);
  document.getElementById('chat-toggle-icon').textContent = chatOpen ? '▲' : '▼';
  if (chatOpen) {
    chatUnread = 0;
    document.getElementById('chat-unread').classList.add('hidden');
    scrollChatToBottom();
  }
}

function sendChat() {
  const input = document.getElementById('chat-input');
  const text = input.value.trim();
  if (!text) return;
  socket.emit('chat-message', { text });
  input.value = '';
}

function scrollChatToBottom() {
  const msgs = document.getElementById('chat-messages');
  msgs.scrollTop = msgs.scrollHeight;
}

function appendChatMessage({ sender, text, system }) {
  const msgs = document.getElementById('chat-messages');
  const div = document.createElement('div');
  div.className = system ? 'chat-msg system' : 'chat-msg';
  if (system) {
    div.textContent = text;
  } else {
    div.innerHTML = `<span class="chat-sender">${sender}:</span> ${text}`;
  }
  msgs.appendChild(div);
  scrollChatToBottom();

  if (!chatOpen) {
    chatUnread++;
    const badge = document.getElementById('chat-unread');
    badge.textContent = chatUnread;
    badge.classList.remove('hidden');
  }
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && document.activeElement === document.getElementById('chat-input')) {
    sendChat();
  }
});

// ─── Socket events ────────────────────────────────────────────────────────────

// Host: game created
socket.on('game-created', ({ pin }) => {
  document.getElementById('display-pin').textContent = pin;
  document.getElementById('display-url').textContent = window.location.href;
  document.getElementById('host-player-list').innerHTML = '';
  document.getElementById('player-count').textContent = '0';
  showScreen('screen-host-lobby');
});

// Player joined (broadcast to all)
socket.on('player-joined', ({ name, players }) => {
  if (isHost) {
    const ul = document.getElementById('host-player-list');
    ul.innerHTML = '';
    players.forEach(n => {
      const li = document.createElement('li');
      li.textContent = n;
      ul.appendChild(li);
    });
    document.getElementById('player-count').textContent = players.length;
  } else {
    // Update player lobby list
    const ul = document.getElementById('player-lobby-list');
    if (ul) {
      ul.innerHTML = '';
      players.forEach(n => {
        const li = document.createElement('li');
        li.textContent = n;
        ul.appendChild(li);
      });
    }
  }
});

// Player: successfully joined
socket.on('joined', ({ name }) => {
  myName = name;
  myRole = 'player';
  document.getElementById('display-player-name').textContent = name;
  showScreen('screen-player-lobby');
});

// Error
socket.on('error', ({ message }) => {
  if (document.querySelector('#screen-join.active')) {
    showError('join-error', message);
  } else {
    alert(message);
  }
});

// Artist: your word
socket.on('your-word', ({ word }) => {
  document.getElementById('artist-word').textContent = word;
  document.getElementById('emoji-input').value = '';
  document.getElementById('emoji-input').disabled = false;
  const btn = document.querySelector('#screen-artist .btn-primary');
  if (btn) btn.disabled = false;
  document.getElementById('artist-waiting').classList.add('hidden');
  showScreen('screen-artist');
  if (isHost) document.getElementById('host-panel').classList.remove('hidden');
});

// Timer tick
socket.on('timer', (timeLeft) => {
  updateTimerBar(timeLeft, 'timer-bar', 'timer-label');
  updateTimerBar(timeLeft, 'timer-bar-guesser', 'timer-label-guesser');
});

// Emojis updated (sent to guessers)
socket.on('emojis-updated', ({ emojis }) => {
  const el = document.getElementById('guesser-emojis');
  if (el) el.textContent = emojis;
  const artistEl = document.getElementById('artist-emojis-display');
  if (artistEl) artistEl.textContent = emojis;
});

// Game state update
socket.on('game-state', (state) => {
  currentPhase = state.phase;

  if (state.phase === 'artist-thinking' || state.phase === 'guessing') {
    updateTimerBar(state.timeLeft, 'timer-bar', 'timer-label');
    updateTimerBar(state.timeLeft, 'timer-bar-guesser', 'timer-label-guesser');

    // Show guesser screen if not the artist and not host
    const artistName = state.currentArtist;
    if (!isHost && myName !== artistName) {
      document.getElementById('current-artist-name').textContent = artistName;
      const emojiEl = document.getElementById('guesser-emojis');
      if (state.currentEmojis) {
        emojiEl.textContent = state.currentEmojis;
      } else {
        emojiEl.innerHTML = '<span class="waiting-text">Waiting for emojis... 👀</span>';
      }
      document.getElementById('guess-feedback').classList.add('hidden');
      showScreen('screen-guesser');
    }

    if (isHost) {
      document.getElementById('host-panel').classList.remove('hidden');
    }
  }

  if (state.phase === 'scoreboard') {
    renderScoreboard('mid-scoreboard', state.scoreboard);
    showScreen('screen-scoreboard');
  }
});

// Correct guess (broadcast)
socket.on('correct-guess', ({ playerName, word }) => {
  if (!isHost && myName !== playerName) {
    const fb = document.getElementById('guess-feedback');
    fb.textContent = `🎉 ${playerName} got it!`;
    fb.className = 'feedback-correct';
    fb.classList.remove('hidden');
  }
});

// Guess result (private to guesser)
socket.on('guess-result', ({ guess, correct }) => {
  const fb = document.getElementById('guess-feedback');
  fb.classList.remove('hidden');
  if (correct) {
    fb.textContent = '🎉 Correct! Well done!';
    fb.className = 'feedback-correct';
  } else {
    fb.textContent = `❌ "${guess}" — not quite, keep trying!`;
    fb.className = 'feedback-wrong';
    setTimeout(() => fb.classList.add('hidden'), 2500);
  }
});

// Reveal
socket.on('reveal', ({ word, winnerName, artistName, scoreboard }) => {
  document.getElementById('host-panel').classList.add('hidden');

  const result = document.getElementById('reveal-result');
  if (winnerName) {
    result.innerHTML = `🎉 <strong>${winnerName}</strong> guessed it!<br><small>${artistName} gets 2pts · ${winnerName} gets 3pts</small>`;
  } else {
    result.innerHTML = `⏰ Time's up! No one guessed it.`;
  }

  document.getElementById('reveal-word').textContent = word;
  document.getElementById('reveal-emojis').textContent =
    document.getElementById('guesser-emojis')?.textContent ||
    document.getElementById('artist-emojis-display')?.textContent || '';

  renderScoreboard('reveal-scoreboard', scoreboard);
  showScreen('screen-reveal');
});

// Game over
socket.on('game-state', (state) => {
  if (state.phase === 'gameover') {
    renderScoreboard('final-scoreboard', state.scoreboard);
    const winner = state.scoreboard[0];
    document.getElementById('winner-display').innerHTML =
      winner ? `🏆 Winner: <strong>${winner.name}</strong> with ${winner.score} points!` : '';
    if (isHost) {
      document.getElementById('play-again-btn').style.display = 'block';
    }
    showScreen('screen-gameover');
  }
});

// Host left
socket.on('host-left', () => {
  alert('The host left the game. Please refresh to start a new game.');
  showScreen('screen-landing');
});

// Game restarted
socket.on('game-restarted', () => {
  if (!isHost) {
    showScreen('screen-landing');
  }
});

// Player left notification
socket.on('player-left', ({ name }) => {
  console.log(`${name} left the game`);
});

// Chat
socket.on('chat-message', ({ sender, text }) => {
  appendChatMessage({ sender, text });
});
