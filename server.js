const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomInt } = require('node:crypto');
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
    players: [...room.players.values()].map(p => ({ id: p.id, name: p.name })),
    level: room.level,
    lives: room.lives,
    played: room.played,
    revealed: room.revealed,
    message: room.message
  };
}
function publish(room) {
  const state = publicRoom(room);
  for (const player of room.players.values()) {
    io.to(player.id).emit('roomState', { ...state, hand: room.hands.get(player.id) || [] });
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
function leaveRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  socket.data.roomCode = null;
  socket.leave(code);
  if (!room) return;
  room.players.delete(socket.id);
  room.hands?.delete(socket.id);
  if (room.players.size === 0) { rooms.delete(code); return; }
  if (room.hostId === socket.id) room.hostId = room.players.keys().next().value;
  if (room.status === 'playing') {
    room.status = 'lobby'; room.hands = new Map(); room.played = []; room.level = 1;
    room.message = 'Uma pessoa saiu. A rodada foi reiniciada.';
  }
  publish(room);
}

io.on('connection', socket => {
  socket.on('createRoom', ({ name, game } = {}, callback) => {
    const playerName = cleanName(name);
    if (!playerName) return fail(socket, callback, 'Digite um apelido para criar a sala.');
    if (game !== 'The Mind') return fail(socket, callback, 'Nesta primeira versão, The Mind é o jogo disponível.');
    leaveRoom(socket);
    const code = newCode();
    const room = { code, game, hostId: socket.id, players: new Map([[socket.id, { id: socket.id, name: playerName }]]), status: 'lobby', level: 1, lives: 0, played: [], revealed: [], hands: new Map(), message: 'Esperando a turma entrar.' };
    rooms.set(code, room); socket.data.roomCode = code; socket.join(code); publish(room);
    if (callback) callback({ ok: true, code });
  });

  socket.on('joinRoom', ({ name, code } = {}, callback) => {
    const playerName = cleanName(name); const roomCode = String(code || '').toUpperCase().trim(); const room = rooms.get(roomCode);
    if (!playerName) return fail(socket, callback, 'Digite um apelido para entrar.');
    if (!room) return fail(socket, callback, 'Não encontrei uma sala com esse código.');
    if (room.status !== 'lobby') return fail(socket, callback, 'Essa partida já começou.');
    if (room.players.size >= 4) return fail(socket, callback, 'Essa sala já está cheia (máximo 4 pessoas).');
    leaveRoom(socket);
    room.players.set(socket.id, { id: socket.id, name: playerName }); socket.data.roomCode = roomCode; socket.join(roomCode);
    publish(room); if (callback) callback({ ok: true, code: roomCode });
  });

  socket.on('startGame', callback => {
    const room = rooms.get(socket.data.roomCode);
    if (!room) return fail(socket, callback, 'Entre em uma sala primeiro.');
    if (room.hostId !== socket.id) return fail(socket, callback, 'Só quem criou a sala pode começar.');
    if (room.players.size < 2) return fail(socket, callback, 'Precisa de pelo menos 2 pessoas para jogar.');
    room.level = 1; room.lives = room.players.size; deal(room); publish(room);
    if (callback) callback({ ok: true });
  });

  socket.on('playCard', ({ card } = {}, callback) => {
    const room = rooms.get(socket.data.roomCode); const hand = room?.hands.get(socket.id); const value = Number(card);
    if (!room || room.status !== 'playing') return fail(socket, callback, 'A rodada não está ativa.');
    if (!Number.isInteger(value) || !hand?.includes(value)) return fail(socket, callback, 'Essa carta não está na sua mão.');
    hand.splice(hand.indexOf(value), 1); room.played.push(value); room.played.sort((a, b) => a - b);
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
      room.message = `Ops! ${wrongCards.sort((a, b) => a - b).join(', ')} ainda estavam nas mãos. Perderam uma vida.`;
      if (room.lives <= 0) { room.status = 'lost'; room.message = 'As vidas acabaram. Tentem outra vez!'; }
    } else room.message = `${room.players.get(socket.id)?.name || 'Alguém'} jogou ${value}.`;
    const roundDone = [...room.hands.values()].every(cards => cards.length === 0);
    if (room.status === 'playing' && roundDone) {
      if (room.level >= 12) { room.status = 'won'; room.message = 'Mente coletiva desbloqueada! Vocês venceram!'; }
      else { room.level += 1; deal(room); room.message = `Nível ${room.level} iniciado!`; }
    }
    publish(room); if (callback) callback({ ok: true });
  });

  socket.on('leaveRoom', () => leaveRoom(socket));
  socket.on('disconnect', () => leaveRoom(socket));
});

const port = Number(process.env.PORT || process.argv[2] || 8000);
server.listen(port, '0.0.0.0', () => console.log(`Junto aberto na porta ${port}`));
