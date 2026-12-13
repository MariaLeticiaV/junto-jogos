const socket = io();
const gameCards = [...document.querySelectorAll('.game-card')];
const nickname = document.querySelector('#nickname');
const codeInput = document.querySelector('#room-code');
const notice = document.querySelector('#notice');
const dialog = document.querySelector('#room-dialog');
const dialogMessage = document.querySelector('#dialog-message');
let selectedGame = 'Não Pode';
let roomState = null;
let serverClockOffsetMs = 0;
const roomSessionKey = 'junto-room-session';

function secondsUntilServerDeadline(deadlineAt) {
  return Math.max(0, Math.ceil((deadlineAt - (Date.now() + serverClockOffsetMs)) / 1000));
}

function saveRoomSession({ code, playerToken }, name) {
  try { localStorage.setItem(roomSessionKey, JSON.stringify({ code, playerToken, name })); }
  catch { /* The active connection still works if browser storage is unavailable. */ }
}
function readRoomSession() {
  try { return JSON.parse(localStorage.getItem(roomSessionKey) || 'null'); }
  catch { return null; }
}
function clearRoomSession() {
  try { localStorage.removeItem(roomSessionKey); }
  catch { /* Ignore unavailable browser storage. */ }
}

function selectGame(card) {
  gameCards.forEach(item => { item.classList.remove('selected'); item.setAttribute('aria-pressed', 'false'); });
  card.classList.add('selected'); card.setAttribute('aria-pressed', 'true');
  selectedGame = card.dataset.game;
  notice.textContent = '';
}
gameCards.forEach(card => {
  card.addEventListener('click', event => {
    if (event.target.closest('a')) return;
    selectGame(card);
  });
  card.addEventListener('keydown', event => {
    if (event.target.closest('a')) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      selectGame(card);
    }
  });
});

function getName() {
  const name = nickname.value.trim();
  if (!name) { nickname.focus(); notice.textContent = 'Coloca seu apelido para continuar 🙂'; return ''; }
  return name;
}
function showRoomError(message) { notice.textContent = message; dialogMessage.textContent = message; }
function setRoomCode(code) {
  const button = document.querySelector('#copy-code');
  button.dataset.code = code;
  button.replaceChildren(document.createTextNode(code));
  const icon = document.createElement('span'); icon.textContent = '⧉';
  button.append(' ', icon);
}
function openRoom(code) {
  setRoomCode(code);
  if (!dialog.open) dialog.showModal();
  notice.textContent = '';
}

function renderNem(state) {
  const nem = state.nem;
  if (!nem) return;
  const finished = state.status === 'finished';
  document.querySelector('#nem-play-view').hidden = finished;
  document.querySelector('#nem-result').hidden = !finished;
  if (finished) {
    const losers = state.players.filter(player => nem.losers?.includes(player.id));
    const names = losers.map(player => player.name);
    const who = names.length < 2 ? names[0] || 'A turma' : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;
    document.querySelector('#nem-result-title').textContent = names.length === 1
      ? `${who} é o Pato da Mesa!`
      : `${who} são os Patos da Mesa!`;
  }
  document.querySelector('#nem-round').textContent = `${Math.min(nem.round, nem.totalRounds)}/${nem.totalRounds}`;
  document.querySelector('#nem-category').textContent = nem.question.category;
  document.querySelector('#nem-question-text').textContent = nem.question.text;
  document.querySelector('#nem-message').textContent = state.message;
  document.querySelector('#nem-outcome').hidden = !nem.outcome;
  document.querySelector('#nem-outcome-text').textContent = nem.outcome || '';
  const bidder = state.players.find(player => player.id === nem.bidderId);
  document.querySelector('#nem-current-bid').textContent = nem.currentBid === null
    ? 'Ainda não há palpites nesta rodada.'
    : `Palpite atual: ${nem.currentBid} · ${bidder?.name || 'jogador'}`;
  const currentPlayer = state.players.find(player => player.id === nem.currentPlayerId);
  const isMyTurn = state.myPlayerId === nem.currentPlayerId && state.status === 'playing';
  document.querySelector('#nem-turn').textContent = state.status === 'finished'
    ? 'Partida encerrada.'
    : isMyTurn ? 'Sua vez: dê um palpite maior ou conteste o anterior.' : `Vez de ${currentPlayer?.name || 'outro jogador'}.`;
  const guess = document.querySelector('#nem-guess');
  const hasBid = nem.currentBid !== null;
  guess.min = hasBid ? String(nem.currentBid + 1) : '1';
  guess.placeholder = hasBid ? `Maior que ${nem.currentBid}` : 'Digite um número';
  guess.disabled = !isMyTurn;
  document.querySelector('#nem-guess-label').textContent = hasBid ? 'Dê um palpite maior' : 'Seu palpite inicial';
  document.querySelector('#nem-bid-button').disabled = !isMyTurn;
  const challenge = document.querySelector('#nem-challenge');
  challenge.hidden = !hasBid;
  challenge.disabled = !isMyTurn;
  document.querySelector('#nem-scores').replaceChildren(...state.players.map(player => {
    const row = document.createElement('div'); row.className = `nem-score${nem.losers?.includes(player.id) ? ' is-nem-loser' : ''}`;
    const name = document.createElement('strong'); name.textContent = player.name;
    const score = document.createElement('span'); score.textContent = `${player.cards} ${player.cards === 1 ? 'pato' : 'patos'}`;
    row.append(name, score);
    if (nem.losers?.includes(player.id)) { const badge = document.createElement('b'); badge.textContent = 'PATO DA MESA'; row.append(badge); }
    return row;
  }));
  document.querySelector('#played-cards').replaceChildren();
  document.querySelector('#discarded-label').hidden = true;
  document.querySelector('#discarded-cards').replaceChildren();
}

function renderNoPode(state) {
  const game = state.noPode;
  if (!game) return;
  const finished = state.status === 'finished';
  document.querySelector('#np-mode-label').textContent = game.mode === 'teams' ? 'DOIS TIMES' : 'TODOS CONTRA O PASSADOR';
  document.querySelector('#np-turn').textContent = `${game.turn}/${game.totalTurns}`;
  document.querySelector('#np-message').textContent = game.message || state.message;
  const role = document.querySelector('#np-role');
  if (game.mode === 'teams') role.textContent = game.isActive
    ? `Sua vez de descrever para o Time ${game.activeTeam}.`
    : game.isOpponent ? `Você está no Time ${game.viewerTeam}. Fiscalize as palavras proibidas!`
      : `Você está no Time ${game.viewerTeam}. ${game.activePlayerName} descreve para seu time.`;
  else role.textContent = game.isActive
    ? 'Descreva a palavra. Os outros dois tentam adivinhar.'
    : 'Adivinhe a palavra ou sinalize se alguém disser um termo proibido.';
  const card = document.querySelector('#np-card');
  const hiddenCard = document.querySelector('#np-hidden-card');
  card.hidden = !game.word || finished;
  hiddenCard.hidden = Boolean(game.word) || finished;
  document.querySelector('#np-word').textContent = game.word || '';
  document.querySelector('#np-forbidden').replaceChildren(...(game.forbidden || []).map(word => {
    const item = document.createElement('li'); item.textContent = word; return item;
  }));
  document.querySelector('#np-countdown').textContent = finished || !game.deadlineAt
    ? '—' : String(secondsUntilServerDeadline(game.deadlineAt));
  const correct = document.querySelector('#np-correct');
  correct.textContent = game.mode === 'free' ? 'Acertei!' : 'Acertamos!';
  const flag = document.querySelector('#np-flag');
  correct.hidden = !game.canCorrect || finished;
  correct.disabled = finished;
  flag.hidden = !game.canFlag || finished;
  flag.disabled = finished;
  const scores = document.querySelector('#np-scores');
  scores.replaceChildren(...game.scores.map(item => {
    const row = document.createElement('div'); row.className = 'nem-score';
    const name = document.createElement('strong');
    name.textContent = item.members ? `${item.name} · ${item.members.join(', ')}` : item.name;
    const score = document.createElement('span'); score.textContent = `${item.score} ${item.score === 1 ? 'ponto' : 'pontos'}`;
    row.append(name, score); return row;
  }));
  const result = document.querySelector('#np-result');
  result.hidden = !finished;
  if (!finished) return;
  const maxScore = Math.max(...game.scores.map(item => item.score));
  const winners = game.scores.filter(item => item.score === maxScore);
  const winnerText = winners.length > 1
    ? `${winners.slice(0, -1).map(item => item.name).join(', ')} e ${winners.at(-1).name}`
    : winners[0]?.name || 'A turma';
  const tied = winners.length > 1;
  document.querySelector('#np-result-title').textContent = game.mode === 'teams'
    ? tied ? `Empate entre ${winnerText}!` : `Vitória do ${winnerText}!`
      : tied ? `Empate: ${winnerText}!` : `${winnerText} acertou mais palavras!`;
  document.querySelector('#np-result-copy').textContent = game.mode === 'teams'
    ? 'Fim das rodadas. Confiram o placar da turma.' : 'Fim das rodadas no modo todos contra o passador.';
}
setInterval(() => {
  if (roomState?.game === 'Não Pode' && roomState.status === 'playing' && roomState.noPode?.deadlineAt) {
    document.querySelector('#np-countdown').textContent = String(secondsUntilServerDeadline(roomState.noPode.deadlineAt));
  }
}, 250);

function createRoomState(state) {
  roomState = state;
  if (Number.isFinite(state.serverNow)) serverClockOffsetMs = state.serverNow - Date.now();
  document.querySelector('#dialog-game').textContent = state.game;
  setRoomCode(state.code);
  document.querySelector('#lobby-view').hidden = state.status !== 'lobby';
  document.querySelector('#mind-view').hidden = state.game !== 'The Mind' || state.status === 'lobby';
  document.querySelector('#nem-view').hidden = state.game !== 'Nem a Pato' || state.status === 'lobby';
  document.querySelector('#no-pode-view').hidden = state.game !== 'Não Pode' || state.status === 'lobby';
  const maxPlayers = state.game === 'Nem a Pato' ? 10 : state.game === 'Não Pode' ? 8 : 6;
  document.querySelector('#player-count').textContent = `${state.players.length}/${maxPlayers}`;
  document.querySelector('#room-players').replaceChildren(...state.players.map((player, index) => {
    const row = document.createElement('div'); row.className = 'player-row';
    const badge = document.createElement('span'); badge.className = 'player-badge'; badge.textContent = ['\u273f\uFE0E', '\u263A\uFE0E', '\u2726\uFE0E', '\u263B\uFE0E', '\u2727\uFE0E', '\u2606\uFE0E', '\u2667\uFE0E', '\u2662\uFE0E', '\u2664\uFE0E', '\u263C\uFE0E'][index];
    const name = document.createElement('span'); name.className = 'player-name'; name.textContent = player.name;
    row.append(badge, name);
    if (player.connected === false) { const status = document.createElement('span'); status.className = 'player-status'; status.textContent = 'RETOMANDO…'; row.append(status); }
    if (player.id === state.hostId) { const host = document.createElement('span'); host.className = 'host-tag'; host.textContent = 'ANFITRIÃO'; row.append(host); }
    return row;
  }));
  const start = document.querySelector('#start-game');
  const isHost = state.myPlayerId === state.hostId;
  start.hidden = !isHost;
  const minPlayers = state.game === 'Não Pode' ? 3 : 2;
  document.querySelector('#host-hint').textContent = isHost ? (state.players.length < minPlayers ? `Espere mais ${minPlayers - state.players.length} pessoa${minPlayers - state.players.length === 1 ? '' : 's'} entrar para começar.` : 'Sua turma está pronta?') : 'Aguardando quem criou a sala começar.';
  dialogMessage.textContent = state.notice || (state.status === 'lobby' ? state.message : '');
  if (state.game === 'The Mind' && state.status !== 'lobby') {
    document.querySelector('#mind-level').textContent = state.level;
    document.querySelector('#mind-lives').textContent = '\u2665\uFE0E'.repeat(Math.max(0, state.lives)) || '—';
    document.querySelector('#mind-count').textContent = state.players.length;
    document.querySelector('#mind-message').textContent = state.message;
    document.querySelector('#played-cards').replaceChildren(...state.played.map(card => {
      const chip = document.createElement('span'); chip.className = 'played-chip'; chip.textContent = card; return chip;
    }));
    const discardedLabel = document.querySelector('#discarded-label');
    const discardedCards = document.querySelector('#discarded-cards');
    discardedLabel.hidden = !state.revealed?.length;
    discardedCards.replaceChildren(...(state.revealed || []).map(card => {
      const chip = document.createElement('span'); chip.className = 'played-chip discarded-chip'; chip.textContent = card; return chip;
    }));
    const hand = document.querySelector('#my-hand');
    const lowestCard = Math.min(...(state.hand || [Infinity]));
    hand.replaceChildren(...(state.hand || []).map(card => {
      const button = document.createElement('button'); button.className = 'hand-card'; button.textContent = card;
      button.disabled = state.status !== 'playing' || card !== lowestCard;
      if (card !== lowestCard) button.title = 'Jogue primeiro a menor carta da sua mão.';
      button.addEventListener('click', () => socket.emit('playCard', { card }, result => { if (result && !result.ok) showRoomError(result.error); }));
      return button;
    }));
    if (state.status === 'lost' || state.status === 'won') dialogMessage.textContent = state.message;
  }
  if (state.game === 'Nem a Pato' && state.status !== 'lobby') {
    renderNem(state);
    if (state.status === 'finished') dialogMessage.textContent = '';
  }
  if (state.game === 'Não Pode' && state.status !== 'lobby') renderNoPode(state);
}

socket.on('roomState', createRoomState);
socket.on('notice', showRoomError);
socket.on('roomClosed', message => {
  clearRoomSession(); roomState = null;
  document.querySelector('#lobby-view').hidden = true;
  document.querySelector('#mind-view').hidden = true;
  document.querySelector('#no-pode-view').hidden = true;
  if (dialog.open) dialogMessage.textContent = message;
  else notice.textContent = message;
});
socket.on('disconnect', () => { if (dialog.open) dialogMessage.textContent = 'Conexão interrompida. Tentando voltar à sala…'; });
socket.on('connect', () => {
  const session = readRoomSession();
  if (!session?.code || !session?.playerToken) return;
  socket.emit('resumeRoom', { code: session.code, playerToken: session.playerToken }, result => {
    if (!result?.ok) {
      clearRoomSession(); roomState = null;
      if (dialog.open) dialogMessage.textContent = result?.error || 'Não foi possível retomar esta sala.';
      else notice.textContent = result?.error || 'Não foi possível retomar esta sala.';
      return;
    }
    if (!nickname.value && session.name) nickname.value = session.name;
    openRoom(result.code);
  });
});
socket.on('connect_error', () => { if (dialog.open) dialogMessage.textContent = 'Sem conexão. Tentando novamente…'; });

document.querySelector('#create-room').addEventListener('click', () => {
  const name = getName(); if (!name) return;
  if (!['The Mind', 'Nem a Pato', 'Não Pode'].includes(selectedGame)) { notice.textContent = 'Esse jogo ainda está chegando.'; return; }
  clearRoomSession();
  socket.emit('createRoom', { name, game: selectedGame }, result => {
    if (!result?.ok) return showRoomError(result?.error || 'Não foi possível criar a sala.');
    saveRoomSession(result, name);
    openRoom(result.code);
  });
});

document.querySelector('#join-room').addEventListener('click', () => {
  const name = getName(); if (!name) return;
  const code = codeInput.value.trim().toUpperCase();
  if (code.length !== 6) { codeInput.focus(); notice.textContent = 'O código da sala tem 6 caracteres.'; return; }
  clearRoomSession();
  socket.emit('joinRoom', { name, code }, result => {
    if (!result?.ok) return showRoomError(result?.error || 'Não foi possível entrar nessa sala.');
    saveRoomSession(result, name);
    openRoom(result.code);
  });
});

document.querySelector('#start-game').addEventListener('click', () => {
  socket.emit('startGame', result => { if (result && !result.ok) showRoomError(result.error); });
});
document.querySelector('#nem-bid-form').addEventListener('submit', event => {
  event.preventDefault();
  const guess = Number(document.querySelector('#nem-guess').value);
  socket.emit('nemGuess', { guess }, result => {
    if (!result?.ok) return showRoomError(result?.error || 'Não foi possível registrar o palpite.');
    document.querySelector('#nem-guess').value = '';
  });
});
document.querySelector('#nem-challenge').addEventListener('click', () => {
  socket.emit('nemChallenge', result => { if (result && !result.ok) showRoomError(result.error); });
});
document.querySelector('#np-correct').addEventListener('click', () => {
  socket.emit('noPodeCorrect', result => { if (result && !result.ok) showRoomError(result.error); });
});
document.querySelector('#np-flag').addEventListener('click', () => {
  socket.emit('noPodeFlag', result => { if (result && !result.ok) showRoomError(result.error); });
});
document.querySelector('#copy-code').addEventListener('click', async event => {
  const code = event.currentTarget.dataset.code;
  try { await navigator.clipboard.writeText(code); dialogMessage.textContent = 'Código copiado! Manda pra sua turma.'; }
  catch { dialogMessage.textContent = `Compartilhe este código: ${code}`; }
});
function exitRoom() { clearRoomSession(); socket.emit('leaveRoom'); roomState = null; dialog.close(); }
document.querySelector('#leave-room').addEventListener('click', exitRoom);
document.querySelector('#close-dialog').addEventListener('click', exitRoom);
dialog.addEventListener('cancel', event => event.preventDefault());
codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.replace(/[^a-z0-9]/gi, '').toUpperCase(); });
