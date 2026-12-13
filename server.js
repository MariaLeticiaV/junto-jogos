const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomInt, randomBytes, randomUUID } = require('node:crypto');
const { Server } = require('socket.io');

const root = __dirname;
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (pathname === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}'); return; }
  const requested = pathname === '/' ? '/index.html' : pathname;
  const file = path.resolve(root, `.${requested}`);
  if (!file.startsWith(root + path.sep) && file !== path.join(root, 'index.html')) {
    res.writeHead(403).end('Forbidden'); return;
  }
  fs.readFile(file, (error, content) => {
    if (error) { res.writeHead(404).end('Not found'); return; }
    const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(content);
  });
});
const io = new Server(server);
const rooms = new Map();

function cleanName(value) {
  return String(value || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 18);
}
function newCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do { code = Array.from({ length: 6 }, () => chars[randomInt(chars.length)]).join(''); }
  while (rooms.has(code));
  return code;
}
function publicRoom(room) {
  return {
    code: room.code,
    game: room.game,
    hostId: room.hostId,
    status: room.status,
    players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, connected: p.connected })),
    level: room.level,
    maxLevel: room.maxLevel,
    lives: room.lives,
    played: room.played,
    revealed: room.revealed,
    message: room.message,
    notice: room.notice
  };
}
function publish(room) {
  const state = publicRoom(room);
  for (const player of room.players.values()) {
    if (player.connected && player.socketId) {
      io.to(player.socketId).emit('roomState', { ...state, hand: room.hands.get(player.id) || [], myPlayerId: player.id });
    }
  }
}
function deal(room) {
  const deck = Array.from({ length: 100 }, (_, i) => i + 1);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1); [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  room.hands = new Map();
  room.played = [];
  room.revealed = [];
  for (const player of room.players.values()) {
    room.hands.set(player.id, deck.splice(0, room.level).sort((a, b) => a - b));
  }
  room.status = 'playing';
  room.message = `Nível ${room.level}: joguem em ordem crescente.`;
}
function fail(socket, callback, message) {
  if (typeof callback === 'function') callback({ ok: false, error: message });
  else socket.emit('notice', message);
}
function removePlayer(room, playerId) {
  const player = room.players.get(playerId);
  if (!player) return;
  clearTimeout(player.disconnectTimer);
  room.players.delete(playerId);
  room.hands?.delete(playerId);
  if (room.hostId === playerId) {
    for (const remaining of room.players.values()) {
      if (remaining.connected && remaining.socketId) io.to(remaining.socketId).emit('roomClosed', 'Quem criou a sala saiu. Crie uma nova sala para continuar.');
    }
    rooms.delete(room.code);
    return;
  }
  if (room.players.size === 0) { rooms.delete(room.code); return; }
  if (room.status === 'playing') {
    room.status = 'lobby'; room.hands = new Map(); room.played = []; room.level = 1;
    room.notice = `${player.name} saiu. A rodada foi reiniciada.`;
    room.clearNoticeAfterRound = true;
    room.message = 'Aguardando quem criou a sala começar.';
  } else room.message = `${player.name} saiu da sala.`;
  publish(room);
}
function leaveRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  const playerId = socket.data.playerId;
  socket.data.roomCode = null;
  socket.data.playerId = null;
  socket.leave(code);
  if (room) removePlayer(room, playerId);
}
function markDisconnected(socket) {
  const room = rooms.get(socket.data.roomCode);
  const player = room?.players.get(socket.data.playerId);
  if (!room || !player || player.socketId !== socket.id) return;
  player.connected = false;
  player.socketId = null;
  room.message = `${player.name} perdeu a conexão. Aguardando retorno…`;
  player.disconnectTimer = setTimeout(() => {
    if (room.players.get(player.id) === player && !player.connected) removePlayer(room, player.id);
  }, 5 * 60 * 1000);
  player.disconnectTimer.unref?.();
  publish(room);
}

io.on('connection', socket => {
  socket.on('createRoom', ({ name, game } = {}, callback) => {
    const playerName = cleanName(name);
    if (!playerName) return fail(socket, callback, 'Digite um apelido para criar a sala.');
    if (game !== 'The Mind') return fail(socket, callback, 'Nesta primeira versão, The Mind é o jogo disponível.');
    leaveRoom(socket);
    const code = newCode();
    const playerId = randomUUID();
    const playerToken = randomBytes(32).toString('base64url');
    const player = { id: playerId, token: playerToken, name: playerName, socketId: socket.id, connected: true };
    const room = { code, game, hostId: playerId, players: new Map([[playerId, player]]), status: 'lobby', level: 1, maxLevel: 12, lives: 0, played: [], revealed: [], hands: new Map(), message: 'Esperando a turma entrar.', notice: '', clearNoticeAfterRound: false };
    rooms.set(code, room); socket.data.roomCode = code; socket.data.playerId = playerId; socket.join(code); publish(room);
    if (callback) callback({ ok: true, code, playerToken });
  });

  socket.on('joinRoom', ({ name, code } = {}, callback) => {
    const playerName = cleanName(name); const roomCode = String(code || '').toUpperCase().trim(); const room = rooms.get(roomCode);
    if (!playerName) return fail(socket, callback, 'Digite um apelido para entrar.');
    if (!room) return fail(socket, callback, 'Não encontrei uma sala com esse código.');
    if (room.status !== 'lobby') return fail(socket, callback, 'Essa partida já começou.');
    if (room.players.size >= 4) return fail(socket, callback, 'Essa sala já está cheia (máximo 4 pessoas).');
    if (socket.data.roomCode === roomCode) return fail(socket, callback, 'Você já está nessa sala.');
    leaveRoom(socket);
    const playerId = randomUUID();
    const playerToken = randomBytes(32).toString('base64url');
    room.players.set(playerId, { id: playerId, token: playerToken, name: playerName, socketId: socket.id, connected: true });
    socket.data.roomCode = roomCode; socket.data.playerId = playerId; socket.join(roomCode);
    publish(room); if (callback) callback({ ok: true, code: roomCode, playerToken });
  });

  socket.on('resumeRoom', ({ code, playerToken } = {}, callback) => {
    const roomCode = String(code || '').toUpperCase().trim();
    const room = rooms.get(roomCode);
    const token = String(playerToken || '');
    const player = room && [...room.players.values()].find(candidate => candidate.token === token);
    if (!room || !player) return fail(socket, callback, 'Essa sala não está mais disponível. Crie ou entre em uma sala novamente.');
    clearTimeout(player.disconnectTimer);
    const previousSocketId = player.socketId;
    player.socketId = socket.id; player.connected = true;
    socket.data.roomCode = roomCode; socket.data.playerId = player.id; socket.join(roomCode);
    if (previousSocketId && previousSocketId !== socket.id) io.sockets.sockets.get(previousSocketId)?.disconnect(true);
    room.message = `${player.name} voltou para a sala.`;
    publish(room);
    if (callback) callback({ ok: true, code: roomCode });
  });

  socket.on('startGame', callback => {
    const room = rooms.get(socket.data.roomCode);
    if (!room) return fail(socket, callback, 'Entre em uma sala primeiro.');
    if (room.hostId !== socket.data.playerId) return fail(socket, callback, 'Só quem criou a sala pode começar.');
    if (room.players.size < 2) return fail(socket, callback, 'Precisa de pelo menos 2 pessoas para jogar.');
    room.level = 1;
    room.maxLevel = room.players.size === 2 ? 12 : room.players.size === 3 ? 10 : 8;
    room.lives = room.players.size;
    room.notice = '';
    room.clearNoticeAfterRound = false;
    deal(room); publish(room);
    if (callback) callback({ ok: true });
  });

  socket.on('playCard', ({ card } = {}, callback) => {
    const playerId = socket.data.playerId;
    const room = rooms.get(socket.data.roomCode); const hand = room?.hands.get(playerId); const value = Number(card);
    if (!room || room.status !== 'playing') return fail(socket, callback, 'A rodada não está ativa.');
    if (!Number.isInteger(value) || !hand?.includes(value)) return fail(socket, callback, 'Essa carta não está na sua mão.');
    hand.splice(hand.indexOf(value), 1); room.played.push(value);
    const wrongCards = [];
    for (const [playerId, otherHand] of room.hands) {
      const lower = otherHand.filter(n => n < value);
      if (lower.length) {
        wrongCards.push(...lower);
        room.hands.set(playerId, otherHand.filter(n => n >= value));
      }
    }
    if (wrongCards.length) {
      room.lives -= 1; room.revealed.push(...wrongCards); room.revealed.sort((a, b) => a - b);
      const discarded = wrongCards.sort((a, b) => a - b).join(', ');
      room.message = `A carta ${value} saiu antes das cartas ${discarded}, que ainda estavam nas mãos. Perderam uma vida.`;
      if (room.lives <= 0) { room.status = 'lost'; room.message = `As vidas acabaram: a carta ${value} foi jogada antes das cartas ${discarded}. Tentem outra vez!`; }
    } else room.message = `${room.players.get(playerId)?.name || 'Alguém'} jogou ${value}.`;
    const roundDone = [...room.hands.values()].every(cards => cards.length === 0);
    if (room.status === 'playing' && roundDone) {
      const completedLevel = room.level;
      const earnedLife = [3, 6, 9].includes(completedLevel) && room.lives < 5;
      if (earnedLife) room.lives += 1;
      if (room.clearNoticeAfterRound) { room.notice = ''; room.clearNoticeAfterRound = false; }
      if (completedLevel >= room.maxLevel) { room.status = 'won'; room.message = 'Mente coletiva desbloqueada! Vocês venceram!'; }
      else {
        room.level += 1;
        deal(room);
        const reward = earnedLife ? ' Vida extra!' : '';
        room.message = `Nível ${room.level} iniciado!${reward}`;
      }
    }
    publish(room); if (callback) callback({ ok: true });
  });

  socket.on('leaveRoom', () => leaveRoom(socket));
  socket.on('disconnect', () => markDisconnected(socket));
});

const port = Number(process.env.PORT || process.argv[2] || 8000);
server.listen(port, '0.0.0.0', () => console.log(`Junto aberto na porta ${port}`));
