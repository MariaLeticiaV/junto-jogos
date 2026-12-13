const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomInt, randomBytes, randomUUID } = require('node:crypto');
const { Server } = require('socket.io');
const nemQuestions = require('./nem-a-pato');
const noPodeCards = require('./nao-pode');

const root = __dirname;
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (pathname === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}'); return; }
  const requested = pathname === '/' ? '/index.html' : pathname;
  if (!['/index.html', '/styles.css', '/app.js'].includes(requested)) {
    res.writeHead(404).end('Not found'); return;
  }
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
function publicRoom(room, viewerId) {
  return {
    code: room.code,
    game: room.game,
    hostId: room.hostId,
    status: room.status,
    players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, connected: p.connected, cards: room.nem?.scores.get(p.id)?.cards || 0 })),
    level: room.level,
    maxLevel: room.maxLevel,
    lives: room.lives,
    played: room.played,
    revealed: room.revealed,
    message: room.message,
    notice: room.notice,
    nem: room.nem ? {
      round: room.nem.round,
      totalRounds: 10,
      currentPlayerId: room.nem.currentPlayerId,
      currentBid: room.nem.currentBid,
      bidderId: room.nem.bidderId,
      question: { category: room.nem.question.category, text: room.nem.question.question },
      outcome: room.nem.outcome,
      losers: room.nem.losers
    } : null,
    noPode: room.noPode ? publicNoPode(room, viewerId) : null
  };
}
function publish(room) {
  const serverNow = Date.now();
  for (const player of room.players.values()) {
    if (player.connected && player.socketId) {
      const state = publicRoom(room, player.id);
      io.to(player.socketId).emit('roomState', { ...state, serverNow, hand: room.hands.get(player.id) || [], myPlayerId: player.id });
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
function shuffle(values) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
function publicNoPode(room, viewerId) {
  const game = room.noPode;
  const active = room.status === 'playing' ? game.order[game.turnIndex] : null;
  const activePlayer = room.players.get(active);
  const activeTeam = game.teams ? game.teamByPlayer.get(active) : null;
  const viewerTeam = game.teams ? game.teamByPlayer.get(viewerId) : null;
  const isActive = viewerId === active;
  const isOpponent = game.mode === 'teams' && viewerTeam !== activeTeam;
  const seesCard = room.status === 'playing' && (isActive || isOpponent);
  return {
    mode: game.mode,
    turn: Math.min(game.turnIndex + 1, game.totalTurns),
    totalTurns: game.totalTurns,
    deadlineAt: game.deadlineAt,
    activePlayerId: active,
    activePlayerName: activePlayer?.name || 'Jogador',
    activeTeam,
    viewerTeam,
    isActive,
    isOpponent,
    canCorrect: game.mode === 'teams' ? isActive : !isActive,
    canFlag: game.mode === 'teams' ? isOpponent : !isActive,
    word: seesCard ? game.card.word : '',
    forbidden: seesCard ? game.card.forbidden : [],
    message: game.message,
    scores: game.mode === 'teams'
      ? [...game.teams.entries()].map(([id, team]) => ({ id, name: team.name, score: game.teamScores.get(id), members: team.playerIds.map(pid => room.players.get(pid)?.name || 'Jogador') }))
      : [...game.scores.entries()].map(([id, score]) => ({ id, name: room.players.get(id)?.name || 'Jogador', score }))
  };
}
function drawNoPodeCard(game) {
  if (!game.deck.length) game.deck = shuffle(noPodeCards.map((_, index) => index));
  game.card = noPodeCards[game.deck.pop()];
}
function startNoPodeTurn(room) {
  const game = room.noPode;
  if (!game || game.turnIndex >= game.totalTurns) {
    if (game) { clearTimeout(game.timer); game.deadlineAt = null; room.status = 'finished'; game.message = 'Todas as pessoas tiveram sua vez. Fim de partida!'; room.message = game.message; }
    return;
  }
  drawNoPodeCard(game);
  game.message = `${room.players.get(game.order[game.turnIndex])?.name || 'Jogador'} está descrevendo.`;
  game.deadlineAt = Date.now() + 60000;
  clearTimeout(game.timer);
  game.timer = setTimeout(() => {
    if (rooms.get(room.code) !== room || room.status !== 'playing' || !room.noPode) return;
    game.message = `O tempo de ${room.players.get(game.order[game.turnIndex])?.name || 'jogador'} acabou.`;
    game.turnIndex += 1;
    startNoPodeTurn(room);
    publish(room);
  }, Math.max(0, game.deadlineAt - Date.now()));
  game.timer.unref?.();
}
function resolveNoPodeCard(room, actorId, kind) {
  const game = room.noPode;
  const active = game.order[game.turnIndex];
  const teamId = game.teamByPlayer?.get(active);
  if (kind === 'correct') {
    if (game.mode === 'teams') game.teamScores.set(teamId, game.teamScores.get(teamId) + 1);
    else game.scores.set(actorId, game.scores.get(actorId) + 1);
    game.message = game.mode === 'teams'
      ? `Ponto para ${game.teams.get(teamId).name}! Próxima palavra.`
      : `${room.players.get(actorId).name} acertou! Próxima palavra.`;
  } else game.message = 'A palavra proibida foi dita! A carta passou sem ponto.';
  drawNoPodeCard(game);
}
function startNoPodeGame(room) {
  const firstPass = shuffle([...room.players.keys()]);
  let secondPass;
  do { secondPass = shuffle([...room.players.keys()]); }
  while (secondPass[0] === firstPass[firstPass.length - 1]);
  const order = [...firstPass, ...secondPass];
  const teams = room.players.size >= 4 ? new Map([
    ['A', { name: 'Time A', playerIds: firstPass.filter((_, index) => index % 2 === 0) }],
    ['B', { name: 'Time B', playerIds: firstPass.filter((_, index) => index % 2 === 1) }]
  ]) : null;
  const teamByPlayer = new Map();
  if (teams) for (const [id, team] of teams) for (const playerId of team.playerIds) teamByPlayer.set(playerId, id);
  room.noPode = {
    mode: teams ? 'teams' : 'free', order, turnIndex: 0, totalTurns: order.length,
    teams, teamByPlayer, teamScores: new Map([['A', 0], ['B', 0]]),
    scores: new Map(firstPass.map(id => [id, 0])), deck: shuffle(noPodeCards.map((_, index) => index)),
    card: null, deadlineAt: null, timer: null, message: ''
  };
  room.status = 'playing';
  room.message = teams ? 'Cada pessoa terá duas vezes para descrever, em turnos separados.' : 'Modo todos contra o passador: cada pessoa descreve duas vezes, sem turnos consecutivos.';
  startNoPodeTurn(room);
}
function createNemDeck() {
  const categories = new Map();
  nemQuestions.forEach((question, index) => {
    if (!categories.has(question.category)) categories.set(question.category, []);
    categories.get(question.category).push(index);
  });

  const categoryQuestions = [...categories.values()].map(indices => indices[randomInt(indices.length)]);
  const selected = new Set(categoryQuestions);
  const remaining = nemQuestions.map((_, index) => index).filter(index => !selected.has(index));
  const deck = [...categoryQuestions, ...shuffle(remaining).slice(0, 10 - categoryQuestions.length)];
  return shuffle(deck);
}
function drawNemQuestion(room) {
  if (!room.nem.deck.length) room.nem.deck = createNemDeck();
  return nemQuestions[room.nem.deck.pop()];
}
function startNemGame(room) {
  const deck = createNemDeck();
  room.nem = {
    round: 1,
    deck,
    question: nemQuestions[deck.pop()],
    currentPlayerId: room.hostId,
    bidderId: null,
    currentBid: null,
    outcome: '',
    losers: []
  };
  room.nem.scores = new Map([...room.players.keys()].map(id => [id, { cards: 0 }]));
  room.status = 'playing';
  room.message = 'Façam seus palpites em sentido horário.';
}
function nextNemPlayer(room, currentId) {
  const ids = [...room.players.keys()];
  const index = ids.indexOf(currentId);
  return ids[(index + 1 + ids.length) % ids.length];
}
function finishNemRound(room, challengerId) {
  const nem = room.nem;
  const previousBid = nem.currentBid;
  const previousBidder = room.players.get(nem.bidderId);
  const challenger = room.players.get(challengerId);
  const bidderWasTooHigh = previousBid > nem.question.answer;
  const cardOwnerId = bidderWasTooHigh ? nem.bidderId : challengerId;
  const score = nem.scores.get(cardOwnerId);
  score.cards += 1;
  nem.outcome = bidderWasTooHigh
    ? `${previousBidder.name} exagerou: a resposta era ${nem.question.answer}. A carta fica com ${previousBidder.name}.`
    : `${previousBid} estava dentro da resposta ${nem.question.answer}. A carta fica com ${challenger.name}.`;
  nem.round += 1;
  if (nem.round > 10) {
    const scoreRows = [...room.players.entries()].map(([id, player]) => ({ id, name: player.name, ...nem.scores.get(id) }));
    const maxCards = Math.max(...scoreRows.map(row => row.cards));
    const losers = scoreRows.filter(row => row.cards === maxCards);
    nem.losers = losers.map(row => row.id);
    room.status = 'finished';
    room.message = `${losers.map(row => row.name).join(', ')} ${losers.length === 1 ? 'ficou' : 'ficaram'} com o pato!`;
    return;
  }
  nem.currentPlayerId = challengerId;
  nem.currentBid = null;
  nem.bidderId = null;
  nem.question = drawNemQuestion(room);
  room.message = `Rodada ${nem.round} de 10. ${challenger.name} começa.`;
}
function fail(socket, callback, message) {
  if (typeof callback === 'function') callback({ ok: false, error: message });
  else socket.emit('notice', message);
}
function removePlayer(room, playerId) {
  const player = room.players.get(playerId);
  if (!player) return;
  clearTimeout(player.disconnectTimer);
  if (room.noPode) clearTimeout(room.noPode.timer);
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
    room.noPode = null;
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
    if (!['The Mind', 'Nem a Pato', 'Não Pode'].includes(game)) return fail(socket, callback, 'Esse jogo ainda não está disponível para jogar.');
    leaveRoom(socket);
    const code = newCode();
    const playerId = randomUUID();
    const playerToken = randomBytes(32).toString('base64url');
    const player = { id: playerId, token: playerToken, name: playerName, socketId: socket.id, connected: true };
    const room = { code, game, hostId: playerId, players: new Map([[playerId, player]]), status: 'lobby', level: 1, maxLevel: 12, lives: 0, played: [], revealed: [], hands: new Map(), nem: null, noPode: null, message: 'Esperando a turma entrar.', notice: '', clearNoticeAfterRound: false };
    rooms.set(code, room); socket.data.roomCode = code; socket.data.playerId = playerId; socket.join(code); publish(room);
    if (callback) callback({ ok: true, code, playerToken });
  });

  socket.on('joinRoom', ({ name, code } = {}, callback) => {
    const playerName = cleanName(name); const roomCode = String(code || '').toUpperCase().trim(); const room = rooms.get(roomCode);
    if (!playerName) return fail(socket, callback, 'Digite um apelido para entrar.');
    if (!room) return fail(socket, callback, 'Não encontrei uma sala com esse código.');
    if (room.status !== 'lobby') return fail(socket, callback, 'Essa partida já começou.');
    const maxPlayers = room.game === 'Nem a Pato' ? 10 : room.game === 'Não Pode' ? 8 : 6;
    if (room.players.size >= maxPlayers) return fail(socket, callback, `Essa sala já está cheia (máximo ${maxPlayers} pessoas).`);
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
    const minPlayers = room.game === 'Não Pode' ? 3 : 2;
    if (room.players.size < minPlayers) return fail(socket, callback, `Precisa de pelo menos ${minPlayers} pessoas para jogar.`);
    if (room.game === 'Nem a Pato') {
      startNemGame(room);
      publish(room);
      if (callback) callback({ ok: true });
      return;
    }
    if (room.game === 'Não Pode') {
      startNoPodeGame(room);
      publish(room);
      if (callback) callback({ ok: true });
      return;
    }
    room.level = 1;
    room.maxLevel = ({ 2: 12, 3: 10, 4: 8, 5: 6, 6: 5 })[room.players.size];
    room.lives = Math.min(room.players.size, 5);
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

  socket.on('nemGuess', ({ guess } = {}, callback) => {
    const room = rooms.get(socket.data.roomCode);
    const nem = room?.nem;
    const value = Number(guess);
    if (!room || room.game !== 'Nem a Pato' || room.status !== 'playing' || !nem) return fail(socket, callback, 'A partida não está ativa.');
    if (socket.data.playerId !== nem.currentPlayerId) return fail(socket, callback, 'Aguarde sua vez.');
    if (!Number.isSafeInteger(value) || value < 1) return fail(socket, callback, 'Digite um número inteiro positivo.');
    if (nem.currentBid !== null && value <= nem.currentBid) return fail(socket, callback, 'Seu palpite precisa ser maior que o anterior.');
    nem.currentBid = value;
    nem.bidderId = socket.data.playerId;
    nem.currentPlayerId = nextNemPlayer(room, socket.data.playerId);
    nem.outcome = '';
    room.message = `${room.players.get(socket.data.playerId).name} deu um palpite. Próxima pessoa, escolha um número maior ou desafie.`;
    publish(room);
    if (callback) callback({ ok: true });
  });

  socket.on('nemChallenge', (callback) => {
    const room = rooms.get(socket.data.roomCode);
    const nem = room?.nem;
    if (!room || room.game !== 'Nem a Pato' || room.status !== 'playing' || !nem || nem.currentBid === null) return fail(socket, callback, 'Ainda não há palpite para contestar.');
    if (socket.data.playerId !== nem.currentPlayerId) return fail(socket, callback, 'Aguarde sua vez.');
    finishNemRound(room, socket.data.playerId);
    publish(room);
    if (callback) callback({ ok: true });
  });

  socket.on('noPodeCorrect', callback => {
    const room = rooms.get(socket.data.roomCode);
    const game = room?.noPode;
    const viewerId = socket.data.playerId;
    if (!room || room.game !== 'Não Pode' || room.status !== 'playing' || !game) return fail(socket, callback, 'A partida não está ativa.');
    const activeId = game.order[game.turnIndex];
    const allowed = game.mode === 'teams' ? viewerId === activeId : viewerId !== activeId;
    if (!allowed) return fail(socket, callback, 'Você não pode marcar o acerto nesta vez.');
    resolveNoPodeCard(room, viewerId, 'correct');
    publish(room);
    if (callback) callback({ ok: true });
  });

  socket.on('noPodeFlag', callback => {
    const room = rooms.get(socket.data.roomCode);
    const game = room?.noPode;
    const viewerId = socket.data.playerId;
    if (!room || room.game !== 'Não Pode' || room.status !== 'playing' || !game) return fail(socket, callback, 'A partida não está ativa.');
    const activeId = game.order[game.turnIndex];
    const allowed = game.mode === 'teams' ? game.teamByPlayer.get(viewerId) !== game.teamByPlayer.get(activeId) : viewerId !== activeId;
    if (!allowed) return fail(socket, callback, 'Só a turma que está ouvindo pode sinalizar isso.');
    resolveNoPodeCard(room, viewerId, 'flag');
    publish(room);
    if (callback) callback({ ok: true });
  });

  socket.on('leaveRoom', () => leaveRoom(socket));
  socket.on('disconnect', () => markDisconnected(socket));
});

const port = Number(process.env.PORT || process.argv[2] || 8000);
server.listen(port, '0.0.0.0', () => console.log(`Junto aberto na porta ${port}`));
