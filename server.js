const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

// Word bank
const WORDS = [
  'pizza', 'rainbow', 'beach', 'birthday cake', 'coffee',
  'basketball', 'swimming pool', 'christmas tree', 'rocket ship', 'mountain',
  'library', 'wedding', 'roller coaster', 'safari', 'sushi',
  'superhero', 'volcano', 'haunted house', 'yoga', 'camping',
  'ice cream', 'football', 'baby shower', 'spaceship', 'waterfall',
  'pirate', 'jungle', 'bowling', 'hot dog', 'submarine',
  'sleeping', 'cooking', 'running', 'dancing', 'reading',
  'dog walking', 'gardening', 'painting', 'fishing', 'skiing',
  'the ocean', 'outer space', 'the gym', 'a party', 'a hospital',
  'a farm', 'a desert island', 'a castle', 'a forest', 'a city',
  // King-themed words
  'Candy Crush', 'Farm Heroes', 'Bubble Witch', 'Pet Rescue', 'Pyramid Solitaire',
  'AliceO', 'Stockholm', 'Barcelona', 'Berlin', 'Malta',
  'stand-up meeting', 'sprint review', 'all hands', 'hackathon', 'retrospective',
  'data pipeline', 'dashboard', 'A/B test', 'push notification', 'leaderboard',
  'game launch', 'app store', 'crash report', 'bug bash', 'level design',
  'remote work', 'video call', 'office dog', 'free lunch', 'team offsite',
  'candy machine', 'ping pong', 'on-call', 'deployment', 'roadmap'
];

// Game state
let game = {
  pin: null,
  host: null,
  players: {},       // socketId -> { name, score, turnsLeft }
  turnOrder: [],     // array of socketIds
  currentTurnIndex: 0,
  currentWord: null,
  currentEmojis: '',
  phase: 'lobby',   // lobby | artist-thinking | guessing | reveal | scoreboard | gameover
  timer: null,
  timeLeft: 60,
  round: 1,
  totalRounds: 2,
  usedWords: []
};

function generatePin() {
  return Math.floor(1000 + Math.random() * 9000).toString();
}

function getRandomWord() {
  const available = WORDS.filter(w => !game.usedWords.includes(w));
  const pool = available.length > 0 ? available : WORDS;
  const word = pool[Math.floor(Math.random() * pool.length)];
  game.usedWords.push(word);
  return word;
}

function getScoreboard() {
  return Object.values(game.players)
    .map(p => ({ name: p.name, score: p.score }))
    .sort((a, b) => b.score - a.score);
}

function broadcastGameState() {
  io.emit('game-state', {
    phase: game.phase,
    players: Object.values(game.players).map(p => ({
      name: p.name,
      score: p.score,
      turnsLeft: p.turnsLeft
    })),
    turnOrder: game.turnOrder.map(id => game.players[id]?.name),
    currentArtist: game.players[game.turnOrder[game.currentTurnIndex]]?.name,
    currentEmojis: game.currentEmojis,
    timeLeft: game.timeLeft,
    round: game.round,
    totalRounds: game.totalRounds,
    scoreboard: getScoreboard()
  });
}

function startTurn() {
  // Find next player who still has turns left
  let attempts = 0;
  while (attempts < game.turnOrder.length) {
    const playerId = game.turnOrder[game.currentTurnIndex];
    const player = game.players[playerId];
    if (player && player.turnsLeft > 0) {
      break;
    }
    game.currentTurnIndex = (game.currentTurnIndex + 1) % game.turnOrder.length;
    attempts++;
  }

  const artistId = game.turnOrder[game.currentTurnIndex];
  const artist = game.players[artistId];

  if (!artist || artist.turnsLeft <= 0) {
    endGame();
    return;
  }

  game.currentWord = getRandomWord();
  game.currentEmojis = '';
  game.phase = 'artist-thinking';
  game.timeLeft = 60;

  // Tell artist their word privately
  io.to(artistId).emit('your-word', { word: game.currentWord });

  broadcastGameState();

  // Start countdown
  clearInterval(game.timer);
  game.timer = setInterval(() => {
    game.timeLeft--;
    io.emit('timer', game.timeLeft);

    if (game.timeLeft <= 0) {
      clearInterval(game.timer);
      revealAnswer(null);
    }
  }, 1000);
}

function revealAnswer(winnerId) {
  clearInterval(game.timer);
  game.phase = 'reveal';

  const artistId = game.turnOrder[game.currentTurnIndex];
  const artist = game.players[artistId];
  if (artist) artist.turnsLeft--;

  let winnerName = null;
  if (winnerId && game.players[winnerId]) {
    game.players[winnerId].score += 3;
    winnerName = game.players[winnerId].name;
    if (artist) artist.score += 2;
  }

  io.emit('reveal', {
    word: game.currentWord,
    winnerName,
    artistName: artist?.name,
    scoreboard: getScoreboard()
  });

  broadcastGameState();

  // Check if game is over
  const anyTurnsLeft = Object.values(game.players).some(p => p.turnsLeft > 0);
  if (!anyTurnsLeft) {
    setTimeout(() => endGame(), 4000);
  } else {
    setTimeout(() => {
      game.currentTurnIndex = (game.currentTurnIndex + 1) % game.turnOrder.length;

      // Skip players with no turns left
      let skips = 0;
      while (skips < game.turnOrder.length) {
        const nextId = game.turnOrder[game.currentTurnIndex];
        if (game.players[nextId]?.turnsLeft > 0) break;
        game.currentTurnIndex = (game.currentTurnIndex + 1) % game.turnOrder.length;
        skips++;
      }

      game.phase = 'scoreboard';
      broadcastGameState();

      setTimeout(() => startTurn(), 4000);
    }, 4000);
  }
}

function endGame() {
  clearInterval(game.timer);
  game.phase = 'gameover';
  broadcastGameState();
}

function resetGame() {
  clearInterval(game.timer);
  game.pin = generatePin();
  game.players = {};
  game.turnOrder = [];
  game.currentTurnIndex = 0;
  game.currentWord = null;
  game.currentEmojis = '';
  game.phase = 'lobby';
  game.timer = null;
  game.timeLeft = 60;
  game.round = 1;
  game.usedWords = [];
}

// Socket events
io.on('connection', (socket) => {

  // Host creates game
  socket.on('create-game', () => {
    resetGame();
    game.host = socket.id;
    socket.join('game');
    socket.emit('game-created', { pin: game.pin });
  });

  // Player joins
  socket.on('join-game', ({ pin, name }) => {
    if (pin !== game.pin) {
      socket.emit('error', { message: 'Wrong PIN. Try again!' });
      return;
    }
    if (game.phase !== 'lobby') {
      socket.emit('error', { message: 'Game already started!' });
      return;
    }
    if (Object.values(game.players).some(p => p.name.toLowerCase() === name.toLowerCase())) {
      socket.emit('error', { message: 'That name is taken!' });
      return;
    }

    game.players[socket.id] = {
      name: name.trim(),
      score: 0,
      turnsLeft: game.totalRounds
    };
    game.turnOrder.push(socket.id);
    socket.join('game');

    socket.emit('joined', { name: name.trim() });
    io.emit('player-joined', {
      name: name.trim(),
      players: Object.values(game.players).map(p => p.name)
    });
  });

  // Host starts game
  socket.on('start-game', () => {
    if (socket.id !== game.host) return;
    if (game.turnOrder.length < 2) {
      socket.emit('error', { message: 'Need at least 2 players to start!' });
      return;
    }
    game.phase = 'playing';
    // Shuffle turn order
    game.turnOrder.sort(() => Math.random() - 0.5);
    startTurn();
  });

  // Chat message
  socket.on('chat-message', ({ text }) => {
    const sender = game.players[socket.id]?.name || (socket.id === game.host ? 'Host' : 'Unknown');
    if (!text || !text.trim()) return;
    io.emit('chat-message', { sender, text: text.trim().slice(0, 200) });
  });

  // Artist sends emojis
  socket.on('send-emojis', ({ emojis }) => {
    if (socket.id !== game.turnOrder[game.currentTurnIndex]) return;
    game.currentEmojis = emojis;
    game.phase = 'guessing';
    io.emit('emojis-updated', { emojis: game.currentEmojis });
    broadcastGameState();
  });

  // Player submits guess
  socket.on('submit-guess', ({ guess }) => {
    const artistId = game.turnOrder[game.currentTurnIndex];
    if (socket.id === artistId) return; // Artist can't guess
    if (game.phase !== 'guessing') return;

    const correct = guess.trim().toLowerCase() === game.currentWord.toLowerCase();

    socket.emit('guess-result', {
      guess: guess.trim(),
      correct
    });

    if (correct) {
      io.emit('correct-guess', {
        playerName: game.players[socket.id]?.name,
        word: game.currentWord
      });
      revealAnswer(socket.id);
    }
  });

  // Host force-reveals
  socket.on('force-reveal', () => {
    if (socket.id !== game.host) return;
    revealAnswer(null);
  });

  // Host restarts
  socket.on('restart-game', () => {
    if (socket.id !== game.host) return;
    resetGame();
    game.host = socket.id;
    socket.emit('game-created', { pin: game.pin });
    io.emit('game-restarted');
  });

  // Disconnect
  socket.on('disconnect', () => {
    if (socket.id === game.host) {
      io.emit('host-left');
      resetGame();
    } else if (game.players[socket.id]) {
      const name = game.players[socket.id].name;
      delete game.players[socket.id];
      game.turnOrder = game.turnOrder.filter(id => id !== socket.id);
      io.emit('player-left', { name });
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Emoji Pictionary running on port ${PORT}`);
});
