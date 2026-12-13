const socket = io();
const gameCards = [...document.querySelectorAll('.game-card')];
const nickname = document.querySelector('#nickname');
const codeInput = document.querySelector('#room-code');
const notice = document.querySelector('#notice');
const dialog = document.querySelector('#room-dialog');
const dialogMessage = document.querySelector('#dialog-message');
let selectedGame = 'Não Pode';
let roomState = null;

gameCards.forEach(card => card.addEventListener('click', () => {
  gameCards.forEach(item => { item.classList.remove('selected'); item.setAttribute('aria-pressed', 'false'); });
  card.classList.add('selected'); card.setAttribute('aria-pressed', 'true');
  selectedGame = card.dataset.game;
  notice.textContent = '';
}));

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

function createRoomState(state) {
  roomState = state;
  document.querySelector('#dialog-game').textContent = state.game;
  setRoomCode(state.code);
  document.querySelector('#lobby-view').hidden = state.status !== 'lobby';
  document.querySelector('#mind-view').hidden = state.status === 'lobby';
  document.querySelector('#player-count').textContent = `${state.players.length}/4`;
  document.querySelector('#room-players').replaceChildren(...state.players.map((player, index) => {
    const row = document.createElement('div'); row.className = 'player-row';
    const badge = document.createElement('span'); badge.className = 'player-badge'; badge.textContent = ['✿', '☺', '✦', '☻'][index];
    const name = document.createElement('span'); name.className = 'player-name'; name.textContent = player.name;
    row.append(badge, name);
    if (player.id === state.hostId) { const host = document.createElement('span'); host.className = 'host-tag'; host.textContent = 'ANFITRIÃO'; row.append(host); }
    return row;
  }));
  const start = document.querySelector('#start-game');
  const isHost = socket.id === state.hostId;
  start.hidden = !isHost;
  document.querySelector('#host-hint').textContent = isHost ? (state.players.length < 2 ? 'Espere mais alguém entrar para começar.' : 'Sua turma está pronta?') : 'Aguardando quem criou a sala começar.';
  if (state.status === 'lobby') dialogMessage.textContent = state.message;
  if (state.status !== 'lobby') {
    document.querySelector('#mind-level').textContent = state.level;
    document.querySelector('#mind-lives').textContent = '♥'.repeat(Math.max(0, state.lives)) || '—';
    document.querySelector('#mind-count').textContent = state.players.length;
    document.querySelector('#mind-message').textContent = state.message;
    document.querySelector('#played-cards').replaceChildren(...state.played.map(card => {
      const chip = document.createElement('span'); chip.className = 'played-chip'; chip.textContent = card; return chip;
    }));
    const hand = document.querySelector('#my-hand');
    hand.replaceChildren(...(state.hand || []).map(card => {
      const button = document.createElement('button'); button.className = 'hand-card'; button.textContent = card;
      button.disabled = state.status !== 'playing';
      button.addEventListener('click', () => socket.emit('playCard', { card }, result => { if (result && !result.ok) showRoomError(result.error); }));
      return button;
    }));
    if (state.status === 'lost' || state.status === 'won') dialogMessage.textContent = state.message;
  }
}

socket.on('roomState', createRoomState);
socket.on('notice', showRoomError);
socket.on('disconnect', () => { if (dialog.open) dialogMessage.textContent = 'Conexão perdida. Atualize a página para voltar a jogar.'; });
socket.on('connect', () => { if (roomState && dialog.open) dialogMessage.textContent = 'Conexão restabelecida. Se necessário, entre na sala novamente.'; });

document.querySelector('#create-room').addEventListener('click', () => {
  const name = getName(); if (!name) return;
  if (selectedGame !== 'The Mind') { notice.textContent = 'Esse jogo ainda está chegando. The Mind é o primeiro disponível para jogar.'; return; }
  socket.emit('createRoom', { name, game: selectedGame }, result => {
    if (!result?.ok) return showRoomError(result?.error || 'Não foi possível criar a sala.');
    openRoom(result.code);
  });
});

document.querySelector('#join-room').addEventListener('click', () => {
  const name = getName(); if (!name) return;
  const code = codeInput.value.trim().toUpperCase();
  if (code.length !== 6) { codeInput.focus(); notice.textContent = 'O código da sala tem 6 caracteres.'; return; }
  socket.emit('joinRoom', { name, code }, result => {
    if (!result?.ok) return showRoomError(result?.error || 'Não foi possível entrar nessa sala.');
    openRoom(result.code);
  });
});

document.querySelector('#start-game').addEventListener('click', () => {
  socket.emit('startGame', result => { if (result && !result.ok) showRoomError(result.error); });
});
document.querySelector('#copy-code').addEventListener('click', async event => {
  const code = event.currentTarget.dataset.code;
  try { await navigator.clipboard.writeText(code); dialogMessage.textContent = 'Código copiado! Manda pra sua turma.'; }
  catch { dialogMessage.textContent = `Compartilhe este código: ${code}`; }
});
function exitRoom() { socket.emit('leaveRoom'); roomState = null; dialog.close(); }
document.querySelector('#leave-room').addEventListener('click', exitRoom);
document.querySelector('#close-dialog').addEventListener('click', exitRoom);
dialog.addEventListener('click', event => { if (event.target === dialog) exitRoom(); });
codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.replace(/[^a-z0-9]/gi, '').toUpperCase(); });
