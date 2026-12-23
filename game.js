import { Game, ARENA, GOD_COLORS } from './simulation.js';

const game = new Game();
const canvas = document.querySelector('#game');
const ctx = canvas.getContext('2d');
const $ = id => document.getElementById(id);
const keys = new Set();
let width = 0, height = 0, pixelRatio = 1, zoom = 1;
let camera = { x: 0, y: 0 }, pointer = null, last = 0, accumulator = 0;
let renderPrevious = new Map();
let fireHeld = false, hasAimed = false;
let shownDialog = '', previousMode = game.mode;
let audioContext = null;
let masterGain = null;
let soundVolume = 0.65;
try {
  const stored = localStorage.getItem('2survival-sound-volume');
  const storedVolume = Number(stored);
  if (stored !== null && Number.isFinite(storedVolume) && storedVolume >= 0 && storedVolume <= 1) soundVolume = storedVolume;
} catch {}
const soundTimes = new Map();
const STEP = 1 / 60;
const TAU = Math.PI * 2;

function primeAudio() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  if (!audioContext) {
    audioContext = new Audio();
    masterGain = audioContext.createGain();
    masterGain.gain.value = soundVolume;
    masterGain.connect(audioContext.destination);
  }
  if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
}
function pianoNote(frequency, start, duration, volume = 0.035) {
  if (!audioContext) return;
  for (const [harmonic, strength] of [[1, 1], [2, 0.17], [3, 0.055]]) {
    const oscillator = audioContext.createOscillator(), envelope = audioContext.createGain();
    oscillator.type = 'sine'; oscillator.frequency.setValueAtTime(frequency * harmonic, start);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(volume * strength, start + 0.008);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(envelope); envelope.connect(masterGain || audioContext.destination);
    oscillator.start(start); oscillator.stop(start + duration + 0.02);
  }
}
function playSound(name) {
  if (!audioContext || audioContext.state !== 'running') return;
  const now = audioContext.currentTime, previous = soundTimes.get(name) || -10;
  const throttle = name === 'shoot' ? 0.075 : name === 'hit' ? 0.055 : 0;
  if (now - previous < throttle) return;
  soundTimes.set(name, now);
  const patterns = {
    shoot: [[784, 0, 0.055, 0.014]],
    hit: [[659, 0, 0.045, 0.014]],
    enemy: [[523, 0, 0.09, 0.026], [392, 0.055, 0.12, 0.02]],
    pickup: [[988, 0, 0.1, 0.022]],
    dash: [[294, 0, 0.1, 0.025], [587, 0.07, 0.13, 0.02]],
    impact: [[110, 0, 0.24, 0.055], [164.81, 0.035, 0.22, 0.045], [329.63, 0.08, 0.16, 0.035]],
    hurt: [[196, 0, 0.16, 0.045], [130.81, 0.045, 0.2, 0.04], [261.63, 0.025, 0.09, 0.022]],
    capture: [[440, 0, 0.2, 0.035], [554, 0.1, 0.23, 0.03], [659, 0.2, 0.28, 0.03]],
    choose: [[659, 0, 0.12, 0.028], [784, 0.07, 0.17, 0.025]],
    divine: [[392, 0, 0.28, 0.035], [494, 0.08, 0.3, 0.032], [587, 0.16, 0.34, 0.03], [784, 0.27, 0.4, 0.027]],
    rare: [[330, 0, 0.35, 0.04], [415, 0.07, 0.38, 0.034], [494, 0.15, 0.42, 0.03], [659, 0.25, 0.5, 0.027], [988, 0.4, 0.5, 0.022]],
    level: [[523, 0, 0.35, 0.04], [659, 0.07, 0.4, 0.035], [784, 0.15, 0.44, 0.032], [1046, 0.28, 0.55, 0.028]],
    boss: [[164.81, 0, 0.48, 0.04], [196, 0.12, 0.5, 0.035], [246.94, 0.25, 0.55, 0.03]],
    gift: [[523, 0, 0.32, 0.035], [659, 0.1, 0.36, 0.032], [784, 0.2, 0.42, 0.03]]
  };
  for (const [frequency, offset, duration, volume] of patterns[name] || [])
    pianoNote(frequency, now + offset, duration, volume);
}
const volumeSlider = $('sound-volume');
const volumeLabel = $('sound-volume-value');
volumeSlider.value = String(Math.round(soundVolume * 100));
volumeLabel.value = volumeSlider.value + '%';
volumeSlider.addEventListener('input', () => {
  soundVolume = Number(volumeSlider.value) / 100;
  volumeLabel.value = volumeSlider.value + '%';
  if (masterGain && audioContext) masterGain.gain.setTargetAtTime(soundVolume, audioContext.currentTime, 0.025);
  try { localStorage.setItem('2survival-sound-volume', String(soundVolume)); } catch {}
});
document.addEventListener('pointerdown', primeAudio, true);
document.addEventListener('keydown', primeAudio, true);

function resize() {
  const rect = canvas.getBoundingClientRect();
  width = rect.width; height = rect.height;
  pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  zoom = Math.max(0.65, Math.min(1.35, width / 960, height / 580));
}
window.addEventListener('resize', resize);
resize();
function screenToWorld(x, y) {
  return { x: camera.x + (x - width / 2) / zoom, y: camera.y + (y - height / 2) / zoom };
}
function updatePointer(event) {
  const rect = canvas.getBoundingClientRect();
  pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  hasAimed = true;
  const aim = screenToWorld(pointer.x, pointer.y);
  game.aimAt(aim.x, aim.y);
}
canvas.addEventListener('pointermove', updatePointer);
canvas.addEventListener('pointerleave', () => { pointer = null; });
canvas.addEventListener('pointerdown', event => {
  if (!event.isPrimary || game.mode !== 'playing') return;
  if (event.button !== 0) return;
  updatePointer(event);
  fireHeld = true;
  game.fire();
});
canvas.addEventListener('mousedown', event => {
  if (event.button === 2 && game.mode === 'playing') { updatePointer(event); game.dash(); }
});
window.addEventListener('pointerup', event => { if (event.button === 0) fireHeld = false; });
window.addEventListener('pointercancel', () => { fireHeld = false; });
canvas.addEventListener('contextmenu', event => event.preventDefault());
function restart() {
  game.reset(); camera = { x: 0, y: 0 }; keys.clear(); accumulator = 0; fireHeld = false; hasAimed = false;
  shownDialog = ''; pointer = null;
}
function togglePause() {
  if (game.mode === 'playing') { game.mode = 'paused'; keys.clear(); }
  else if (game.mode === 'paused') game.mode = 'playing';
}
$('pause').addEventListener('click', togglePause);
window.addEventListener('keydown', event => {
  const isControl = event.target instanceof Element && event.target.closest('button, input, summary, select, textarea');
  if (event.code === 'Space' && !event.repeat && !isControl && game.mode === 'playing') {
    event.preventDefault(); game.useItem(); return;
  }
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'].includes(event.code)) {
    if (game.mode === 'playing' || game.mode === 'intro') event.preventDefault();
    keys.add(event.code);
  }
  if (event.repeat) return;
  if (event.code === 'Escape') { event.preventDefault(); togglePause(); }
  if (event.code === 'KeyR' && game.mode === 'dead') restart();
  if (game.mode === 'choice' && /^Digit[1-9]$/.test(event.code)) {
    const option = game.choice.options[Number(event.code.slice(-1)) - 1];
    if (option) game.choose(option.id);
  }
});
window.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', () => {
  keys.clear(); pointer = null; fireHeld = false;
  if (game.mode === 'playing') game.mode = 'paused';
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    fireHeld = false;
    if (game.mode === 'playing') { game.mode = 'paused'; keys.clear(); }
  }
});
function movement() {
  const has = (...codes) => codes.some(code => keys.has(code)) ? 1 : 0;
  return { x: has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft'),
    y: has('KeyS', 'ArrowDown') - has('KeyW', 'ArrowUp') };
}

function setText(id, value) {
  if ($(id).textContent !== value) $(id).textContent = value;
}
function formatTime(seconds) {
  const n = Math.max(0, Math.floor(seconds));
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
}
function formatStat(value) {
  const rounded = Math.round((Number(value) + Number.EPSILON) * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}
function formatHealth(value) {
  return (Math.round((Number(value) + Number.EPSILON) * 10) / 10).toFixed(1);
}
function renderPlayerStats() {
  const p = game.player;
  const rows = [
    ['Рівень', p.level], ['Здоров’я', formatHealth(p.health) + ' / ' + formatHealth(p.maxHealth)],
    ['Досвід', p.xp + ' / ' + p.nextXp], ['Шкода пострілу', Math.round(p.damage * (p.god === 'Artemis' ? (p.artemisVolley ? 1 : 3) : p.god === 'Zeus' ? 0.5 : p.god === 'Heracles' ? 2 : 1) * p.divineDamageMultiplier) + (p.god === 'Artemis' && p.artemisVolley ? ' × 3' : '')],
    ['Швидкість руху', Math.round(p.speed)], ['Інтервал атаки', formatStat(p.interval * (p.god === 'Artemis' ? 3 : p.god === 'Heracles' ? 0.5 : 1)) + ' с'],
    ['Радіус підбору XP', Math.round(p.pickupRadius)], ['Швидкість захоплення', Math.round(p.captureRate * 100) + '%'],
    ['Регенерація', formatStat(p.regen) + ' / с'], ['Перезарядка ривка', formatStat(p.dashCooldownBase) + ' с'],
    ['Сила бога', p.god ? p.god + (p.duet ? ' + ' + p.duet : '') + ' · ' + p.boon : 'Немає'],
    ['Посилення шкоди', Math.round(p.divineDamageMultiplier * 100) + '%'],
    ['Вампіризм', formatStat(p.vampirism) + '%'], ['Бічний вартовий', p.autoRank ? 'Ранг ' + p.autoRank + ' · ' + Math.round(p.sidePush) + ' відкидання' : 'Немає'],
    ['Предмет', p.item ? game.itemName(p.item.type) : 'Немає']
  ];
  const panel = $('player-stats');
  panel.replaceChildren(...rows.map(([label, value]) => {
    const row = document.createElement('div'); row.className = 'stat-row';
    const name = document.createElement('span'); name.textContent = label;
    const amount = document.createElement('strong'); amount.textContent = value;
    row.append(name, amount); return row;
  }));
}
function updateHud() {
  const p = game.player;
  setText('time', formatTime(game.time));
  setText('wave-info', 'Орда ' + formatTime(Math.ceil(game.nextHorde - game.time)) +
    ' · Бос ' + formatTime(Math.ceil(game.nextBoss - game.time)));
  const bosses = game.enemies.filter(e => e.boss && !e.dead);
  $('boss-panel').hidden = bosses.length === 0;
  if (bosses.length) {
    const hp = bosses.reduce((sum, e) => sum + e.health, 0);
    const max = bosses.reduce((sum, e) => sum + e.maxHealth, 0);
    setText('boss-name', bosses.length === 1 ? 'Володар орди' : 'Боси · ' + bosses.length);
    setText('boss-health', formatStat(hp) + ' / ' + formatStat(max));
    $('boss-fill').style.width = (hp / max * 100) + '%';
  }
  setText('level', 'Рівень ' + p.level);
  setText('health-text', formatHealth(p.health) + ' / ' + formatHealth(p.maxHealth));
  setText('xp-text', p.xp + ' / ' + p.nextXp);
  const dashReady = p.dashCooldown <= 0;
  $('dash-status').classList.toggle('ready', dashReady);
  $('dash-indicator').classList.toggle('ready', dashReady);
  setText('dash-label', dashReady ? 'Ривок готовий' : 'Ривок · ' + p.dashCooldown.toFixed(1) + ' с');
  $('health-fill').style.width = (p.health / p.maxHealth * 100) + '%';
  $('xp-fill').style.width = (p.xp / p.nextXp * 100) + '%';
  setText('notice', game.noticeTime > 0 ? game.notice : '');
  const boonText = [p.god && p.god + ' · ' + p.boon, p.duet && 'Дует ' + p.god + ' + ' + p.duet,
    p.pickupRadius > 70 && 'Магніт XP · ' + Math.round((p.pickupRadius / 70 - 1) * 100) + '%',
    p.captureRate > 1 && 'Захоплення · ' + Math.round((p.captureRate - 1) * 100) + '%',
    p.item && 'Предмет · ' + game.itemName(p.item.type) + ' · Space',
    p.sniperCharge && 'Заряд · ' + Math.min(p.sniperCharge.duration, p.sniperCharge.elapsed).toFixed(1) + ' / ' + p.sniperCharge.duration + ' с',
    p.vampirism > 0 && 'Вампіризм · ' + p.vampirism.toFixed(1) + '%',
    p.heraclesDash && 'Ривок-удар',
    p.regen > 0 && 'Регенерація · ' + p.regen.toFixed(1).replace('.', ',') + '/с',
    p.autoRank && 'Бічний вартовий', p.slip > 0 && 'Ковзання · ' + Math.ceil(p.slip) + ' с'].filter(Boolean);
  const signature = boonText.join('|');
  if ($('boons').dataset.signature !== signature) {
    $('boons').replaceChildren(...boonText.map(text => {
      const tag = document.createElement('span'); tag.textContent = text; return tag;
    }));
    $('boons').dataset.signature = signature;
  }
  $('pause').disabled = !['playing', 'paused'].includes(game.mode);
}
function syncDialog() {
  const key = game.mode === 'choice' ? 'choice:' + game.choice.type + ':' + game.choice.level : game.mode;
  if (key === shownDialog) return;
  shownDialog = key;
  const overlay = $('overlay'), options = $('options');
  options.replaceChildren();
  $('pause-tabs').hidden = game.mode !== 'paused';
  $('player-stats').hidden = game.mode !== 'paused';
  options.hidden = false;
  if (!['choice', 'dead', 'paused'].includes(game.mode)) { overlay.hidden = true; return; }
  overlay.hidden = false;
  let choices;
  if (game.mode === 'choice') {
    const capture = game.choice.type === 'capture', duet = game.choice.type === 'duet';
    const hasDivineChoice = game.choice.options.some(option => option.divine);
    const ordinaryCircle = (capture || duet) && !hasDivineChoice;
    $('dialog-kicker').textContent = capture && hasDivineChoice ? 'Божественне коло'
      : duet && hasDivineChoice ? 'Два боги · одна сила' : ordinaryCircle ? 'Коло захоплено' : 'Новий рівень';
    $('dialog-title').textContent = capture && hasDivineChoice ? 'Обери благодать'
      : duet && hasDivineChoice ? 'Обери дар' : ordinaryCircle ? 'Обери покращення' : 'Рівень ' + game.choice.level;
    $('dialog-description').textContent = 'Час зупинено. Обери одне покращення.';
    choices = game.choice.options.map((o, i) => ({ ...o, title: (i + 1) + '. ' + o.title, action: () => game.choose(o.id) }));
  } else if (game.mode === 'dead') {
    $('dialog-kicker').textContent = 'Кінець забігу';
    $('dialog-title').textContent = 'Герой загинув';
    $('dialog-description').textContent = 'Досягнуто рівня ' + game.player.level + '.';
    choices = [{ title: 'Почати знову', detail: 'Enter або R', action: restart }];
  } else {
    $('dialog-kicker').textContent = '2Survival';
    $('dialog-title').textContent = 'Пауза';
    $('dialog-description').textContent = 'Арена чекає.';
    renderPlayerStats();
    $('player-stats').hidden = false;
    options.hidden = true;
    choices = [{ title: 'Продовжити', detail: 'Esc', action: togglePause }, { title: 'Новий забіг', detail: '', action: restart }];
  }
  if (game.mode === 'paused') {
    $('stats-tab').setAttribute('aria-selected', 'true');
    $('pause-menu-tab').setAttribute('aria-selected', 'false');
    $('stats-tab').onclick = () => { $('player-stats').hidden = false; options.hidden = true; $('stats-tab').setAttribute('aria-selected', 'true'); $('pause-menu-tab').setAttribute('aria-selected', 'false'); };
    $('pause-menu-tab').onclick = () => { $('player-stats').hidden = true; options.hidden = false; $('stats-tab').setAttribute('aria-selected', 'false'); $('pause-menu-tab').setAttribute('aria-selected', 'true'); };
  }
  for (const choice of choices) {
    const button = document.createElement('button');
    button.className = 'option'; button.type = 'button';
    if (choice.divine) button.classList.add('divine');
    if (choice.rare) button.classList.add('rare');
    if (choice.qualityIndex !== undefined)
      button.classList.add(['quality-low', 'quality-mid', 'quality-high'][choice.qualityIndex]);
    if (choice.id?.startsWith('refuseBlessing:')) button.classList.add('blessing-danger');
    const title = document.createElement('strong'), detail = document.createElement('small');
    title.textContent = choice.title; detail.textContent = choice.detail;
    button.append(title, detail);
    button.addEventListener('click', () => { keys.clear(); choice.action(); syncDialog(); });
    options.append(button);
  }
  options.firstElementChild?.focus();
}
window.addEventListener('keydown', event => {
  if (event.code === 'Enter' && game.mode === 'dead') restart();
});

// Stable terrain details keep the arena consistent across frames.
let seed = 1903;
function noise() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
const terrain = Array.from({ length: 2800 }, () => ({
  x: (noise() * 2 - 1) * ARENA.x, y: (noise() * 2 - 1) * ARENA.y,
  r: 0.6 + noise() * 1.8, bright: noise() > 0.72
}));
function circle(x, y, r, fill) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = fill; ctx.fill();
}
function polygon(x, y, radius, sides, rotation, fill, stroke) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rotation + i * TAU / sides;
    const px = x + Math.cos(a) * radius, py = y + Math.sin(a) * radius;
    if (!i) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); }
}
function drawArena() {
  ctx.fillStyle = '#101b21'; ctx.fillRect(camera.x - width / zoom, camera.y - height / zoom, width / zoom * 2, height / zoom * 2);
  ctx.save();
  ctx.beginPath(); ctx.ellipse(0, 0, ARENA.x, ARENA.y, 0, 0, TAU);
  const floor = ctx.createRadialGradient(0, 0, 40, 0, 0, 1700);
  floor.addColorStop(0, '#29443c'); floor.addColorStop(1, '#1a302f');
  ctx.fillStyle = floor; ctx.fill(); ctx.clip();
  const left = camera.x - width / zoom / 2, right = camera.x + width / zoom / 2;
  const top = camera.y - height / zoom / 2, bottom = camera.y + height / zoom / 2;
  ctx.strokeStyle = '#9fc8aa13'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = Math.floor(left / 60) * 60; x < right; x += 60) { ctx.moveTo(x, top); ctx.lineTo(x, bottom); }
  for (let y = Math.floor(top / 60) * 60; y < bottom; y += 60) { ctx.moveTo(left, y); ctx.lineTo(right, y); }
  ctx.stroke();
  for (const t of terrain) {
    if (t.x < left || t.x > right || t.y < top || t.y > bottom) continue;
    circle(t.x, t.y, t.r, t.bright ? '#99b99b35' : '#091b1b40');
  }
  ctx.strokeStyle = '#a5c8ab20'; ctx.lineWidth = 2;
  for (const k of [0.25, 0.5, 0.75]) {
    ctx.beginPath(); ctx.ellipse(0, 0, ARENA.x * k, ARENA.y * k, 0, 0, TAU); ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.ellipse(0, 0, ARENA.x, ARENA.y, 0, 0, TAU);
  ctx.strokeStyle = '#95c8a0'; ctx.lineWidth = 5; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, 0, ARENA.x - 13, ARENA.y - 13, 0, 0, TAU);
  ctx.setLineDash([5, 12]); ctx.strokeStyle = '#739d84'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);
}
function drawZone(z) {
  if (z.captured || z.inactive) return;
  const color = z.inactive ? '#73827e' : GOD_COLORS[z.god];
  circle(z.x, z.y, 58, color + '16');
  ctx.strokeStyle = color; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(z.x, z.y, 58, 0, TAU); ctx.stroke();
  ctx.setLineDash([3, 8]); ctx.beginPath(); ctx.arc(z.x, z.y, 47, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  if (z.progress > 0) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(z.x, z.y, 65, -Math.PI / 2, -Math.PI / 2 + TAU * z.progress / 3); ctx.stroke();
  }
  ctx.textAlign = 'center'; ctx.font = '600 14px system-ui'; ctx.fillStyle = color;
  ctx.fillText(z.kind === 'duet' ? 'Дует · ' + z.god : z.god + ' · Благодать', z.x, z.y + 82);
  ctx.font = '11px system-ui'; ctx.fillStyle = '#d1e2d7';
  ctx.fillText(z.progress > 0 ? z.progress.toFixed(1) + ' / 3 с' : 'Стій нерухомо 3 с', z.x, z.y + 97);
}
function drawEntities() {
  for (const item of game.items) {
    const colors = { jump: '#ff965d', sniper: '#9aaeff', food: '#83e6a4', magnet: '#f17bdf' };
    const symbols = { jump: '↗', sniper: '◎', food: '+', magnet: '✧' };
    const color = colors[item.type] || '#fff';
    const pulse = Math.sin(game.time * 4 + item.phase) * 2;
    circle(item.x, item.y, 24 + pulse, color + '30');
    ctx.strokeStyle = color; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(item.x, item.y, 20 + pulse, 0, TAU); ctx.stroke();
    polygon(item.x, item.y, 14, 6, Math.PI / 6, '#17272b', color);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 18px system-ui'; ctx.fillStyle = color;
    ctx.fillText(symbols[item.type] || '?', item.x, item.y + 1);
    if (item.type === 'jump' && item.progress > 0) {
      ctx.strokeStyle = '#fff3ca'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(item.x, item.y, 27, -Math.PI / 2, -Math.PI / 2 + TAU * item.progress / 1.5); ctx.stroke();
    }
    ctx.textBaseline = 'alphabetic';
  }
  for (const gem of game.gems) {
    const y = gem.y + Math.sin(game.time * 3 + gem.phase) * 2;
    const radius = gem.boss ? 14 : 4 + Math.log2(gem.value + 1) * 1.2;
    const color = gem.boss ? '#ffd45c' : gem.value >= 12 ? '#d58cff' : gem.value >= 5 ? '#829bff' : gem.value >= 2 ? '#72eed8' : '#a2d5ff';
    circle(gem.x, y, radius + 3, color + '24');
    polygon(gem.x, y, radius, 4, Math.PI / 4, color, gem.boss ? '#fff1b0' : gem.value >= 5 ? '#f0d0ff' : '#d5fff3');
  }
  for (const e of game.enemies) {
    if (e.boss && e.shotTimer < 0.65) {
      ctx.strokeStyle = '#ff739a80'; ctx.lineWidth = 2; ctx.setLineDash([7, 6]);
      ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(game.player.x, game.player.y); ctx.stroke(); ctx.setLineDash([]);
    }
    circle(e.x + 2, e.y + 5, e.radius + 1, '#0a171880');
    polygon(e.x, e.y, e.radius, 8, Math.PI / 8,
      e.boss ? '#8e355f' : e.elite ? '#6d35ad' : e.rare ? '#9f61db' : e.minion ? '#c86c4c' : '#d85f5b',
      e.boss ? '#ff91b2' : e.elite ? '#ffe1a1' : e.rare ? '#e6b6ff' : '#ff9285');
    circle(e.x, e.y, e.boss ? 8 : 3, e.boss ? '#ffbfd2' : e.rare ? '#fff1a0' : '#ffd0b9');
    if (!e.boss && e.health < e.maxHealth) {
      const max = e.maxHealth;
      ctx.fillStyle = '#122222'; ctx.fillRect(e.x - 12, e.y - e.radius - 7, 24, 3);
      ctx.fillStyle = '#ff8977'; ctx.fillRect(e.x - 12, e.y - e.radius - 7, 24 * Math.max(0, e.health / max), 3);
    }
  }
  for (const s of game.hostileShots) {
    if (s.type === 'divine') {
      const color = GOD_COLORS[s.god] || '#ff7895';
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(Math.atan2(s.dy, s.dx));
      ctx.shadowColor = color; ctx.shadowBlur = 22;
      circle(0, 0, s.radius, color);
      polygon(0, 0, s.radius * 0.72, 4, Math.PI / 4, '#fff5d9', color);
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-s.radius, -s.radius * 0.45);
      ctx.lineTo(-s.radius * 1.75, 0); ctx.lineTo(-s.radius, s.radius * 0.45); ctx.closePath(); ctx.fill();
      ctx.restore();
      continue;
    }
    if (s.type === 'rocket') {
      const trail = s.trail || [];
      for (let i = 1; i < trail.length; i++) {
        const fade = i / trail.length;
        ctx.strokeStyle = `rgba(255,${Math.round(74 + 110 * fade)},${Math.round(35 * fade)},${0.12 + fade * 0.48})`;
        ctx.lineWidth = 3 + fade * 5;
        ctx.beginPath(); ctx.moveTo(trail[i - 1].x, trail[i - 1].y); ctx.lineTo(trail[i].x, trail[i].y); ctx.stroke();
      }
      if (trail.length) {
        const tail = trail[trail.length - 1];
        ctx.fillStyle = '#ff8a3d99'; ctx.beginPath(); ctx.arc(tail.x, tail.y, 5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(Math.atan2(s.dy, s.dx));
      ctx.fillStyle = '#ff9c49'; ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(-23, -4); ctx.lineTo(-20, 0); ctx.lineTo(-23, 4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f04d55'; ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(2, -5); ctx.lineTo(-8, -4); ctx.lineTo(-8, 4); ctx.lineTo(2, 5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffe6ad'; ctx.beginPath(); ctx.arc(7, 0, 2, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      continue;
    }
    ctx.strokeStyle = '#ff729a99'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(s.x - s.dx * 19, s.y - s.dy * 19); ctx.lineTo(s.x, s.y); ctx.stroke();
    polygon(s.x, s.y, 7, 4, 0, '#ff527e', '#ffd1dc');
  }
  for (const s of game.shots) {
    const color = s.kind === 'side' ? '#ffd45c' : GOD_COLORS[s.kind] || '#bcfff1';
    if (s.kind === 'Poseidon') {
      ctx.strokeStyle = color; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.radius, Math.atan2(s.dy, s.dx) - 1.15, Math.atan2(s.dy, s.dx) + 1.15); ctx.stroke();
      circle(s.x, s.y, s.radius * 0.55, '#51caff22');
      continue;
    }
    if (s.kind === 'Heracles') {
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(Math.atan2(s.dy, s.dx));
      ctx.fillStyle = '#f0a35488'; ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(-66, -8); ctx.lineTo(-66, 8); ctx.closePath(); ctx.fill();
      circle(0, 0, s.radius, '#f0a354'); circle(5, 0, s.radius * 0.58, '#ffe0a3');
      ctx.restore();
      continue;
    }
    ctx.strokeStyle = color + '77'; ctx.lineWidth = Math.max(3, (s.radius || 4) * 0.65);
    ctx.beginPath(); ctx.moveTo(s.x - s.dx * 17, s.y - s.dy * 17); ctx.lineTo(s.x, s.y); ctx.stroke();
    if (s.kind === 'Artemis') {
      ctx.fillStyle = '#d8fff766'; ctx.beginPath(); ctx.arc(s.x, s.y, 14, 0, TAU); ctx.fill();
    }
    circle(s.x, s.y, Math.max(4, (s.radius || 5) * 0.65), color);
  }
  const p = game.player;
  const renderY = p.y - p.jumpHeight;
  if (p.jump) {
    ctx.strokeStyle = '#ffb16a99'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.arc(p.jump.targetX, p.jump.targetY, 170, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  }
  if (p.sniperCharge) {
    const charge = Math.min(1, p.sniperCharge.elapsed / p.sniperCharge.duration);
    ctx.fillStyle = '#82d9ff12'; ctx.beginPath(); ctx.arc(p.x, renderY, 50, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#8edfffaa'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, renderY, 50, 0, TAU); ctx.stroke();
    ctx.strokeStyle = `rgba(255,223,125,${0.35 + charge * 0.6})`; ctx.lineWidth = 3 + charge * 2;
    ctx.beginPath(); ctx.arc(p.x, renderY, 58, -Math.PI / 2, -Math.PI / 2 + TAU * charge); ctx.stroke();
  }
  if (p.god === 'Artemis' && p.charge > 0) {
    ctx.strokeStyle = `rgba(170,255,213,${0.28 + p.charge * 0.65})`;
    ctx.lineWidth = 2 + p.charge * 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 17 + p.charge * 10, 0, TAU); ctx.stroke();
  }
  const drop = game.mode === 'intro' ? -100 * (1 - Math.min(1, game.intro / 1.15) ** 2) : 0;
  ctx.globalAlpha = p.invulnerable > 0 && Math.floor(p.invulnerable * 16) % 2 === 0 ? 0.55 : 1;
  circle(p.x + 2, p.y + 5, Math.max(7, 14 - p.jumpHeight * 0.025), '#0a171880');
  if (p.god === 'Heracles') {
    ctx.fillStyle = '#f0a354'; ctx.beginPath(); ctx.arc(p.x - 4, renderY + drop, 9, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(p.x + 5, renderY + drop, 9, 0, TAU); ctx.fill();
    circle(p.x, renderY + drop, 8, '#ffe0a3');
  } else {
    polygon(p.x, renderY + drop, 13, 8, Math.PI / 8, '#42bce8', '#a6e9ff');
    ctx.save(); ctx.translate(p.x, renderY + drop); ctx.rotate(p.facing);
    ctx.beginPath(); ctx.moveTo(17, 0); ctx.lineTo(5, -5); ctx.lineTo(5, 5); ctx.closePath();
    ctx.fillStyle = '#e1fbff'; ctx.fill(); ctx.restore();
  }
  ctx.globalAlpha = 1;
  if (p.autoRank) polygon(p.x - 15, p.y + drop + 8, 4, 4, 0, '#ffd45c');
  for (const e of game.effects) {
    ctx.globalAlpha = Math.max(0, 1 - e.age / e.duration);
    ctx.strokeStyle = e.color; ctx.lineWidth = 2;
    ctx.beginPath();
    if (e.endX !== undefined) {
      ctx.moveTo(e.x, e.y);
      const dx = e.endX - e.x, dy = e.endY - e.y, length = Math.hypot(dx, dy) || 1;
      for (let i = 1; i < 8; i++) {
        const t = i / 8, jitter = Math.sin(i * 7.3 + e.x * 0.03) * 8;
        ctx.lineTo(e.x + dx * t - dy / length * jitter, e.y + dy * t + dx / length * jitter);
      }
      ctx.lineTo(e.endX, e.endY);
    }
    else ctx.arc(e.x, e.y, e.telegraph ? e.radius : 3 + e.radius * e.age / e.duration, 0, TAU);
    ctx.stroke(); ctx.globalAlpha = 1;
  }
}
function render() {
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.fillStyle = '#101b21'; ctx.fillRect(0, 0, width, height);
  ctx.save(); ctx.translate(width / 2, height / 2); ctx.scale(zoom, zoom); ctx.translate(-camera.x, -camera.y);
  drawArena(); for (const zone of game.zones) drawZone(zone); drawEntities(); ctx.restore();
  if (pointer && game.mode === 'playing') {
    const { x, y } = pointer;
    ctx.strokeStyle = '#d1ffe9'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU);
    ctx.moveTo(x - 13, y); ctx.lineTo(x - 5, y); ctx.moveTo(x + 5, y); ctx.lineTo(x + 13, y);
    ctx.moveTo(x, y - 13); ctx.lineTo(x, y - 5); ctx.moveTo(x, y + 5); ctx.lineTo(x, y + 13); ctx.stroke();
    if (game.player.cooldown > 0) {
      ctx.strokeStyle = '#f4c878';
      const cooldownScale = game.player.god === 'Artemis' && !game.player.artemisVolley ? 3 : game.player.god === 'Heracles' ? 0.5 : 1;
      ctx.beginPath(); ctx.arc(x, y, 11, -Math.PI / 2,
        -Math.PI / 2 + TAU * game.player.cooldown / (game.player.interval * cooldownScale)); ctx.stroke();
    }
    circle(x, y, 1.5, '#fff');
  }
}
function rememberRenderPositions() {
  renderPrevious = new Map();
  for (const object of [game.player, ...game.enemies, ...game.shots, ...game.hostileShots, ...game.gems, ...game.items])
    renderPrevious.set(object, { x: object.x, y: object.y });
}
function renderSmooth(alpha) {
  const changed = [];
  for (const object of [game.player, ...game.enemies, ...game.shots, ...game.hostileShots, ...game.gems, ...game.items]) {
    const previous = renderPrevious.get(object);
    if (!previous) continue;
    changed.push([object, object.x, object.y]);
    object.x = previous.x + (object.x - previous.x) * alpha;
    object.y = previous.y + (object.y - previous.y) * alpha;
  }
  render();
  for (const [object, x, y] of changed) { object.x = x; object.y = y; }
}
function frame(now) {
  const dt = last ? Math.min((now - last) / 1000, 0.05) : 0; last = now;
  if (game.mode === 'intro' || game.mode === 'playing') {
    accumulator += dt;
    while (accumulator >= STEP) {
      const a = pointer ? screenToWorld(pointer.x, pointer.y) : null;
      if (a) game.aimAt(a.x, a.y);
      game.setView({ left: camera.x - width / zoom / 2, right: camera.x + width / zoom / 2,
        top: camera.y - height / zoom / 2, bottom: camera.y + height / zoom / 2 });
      rememberRenderPositions();
      game.update(STEP, movement(), fireHeld || hasAimed); accumulator -= STEP;
      if (!['intro', 'playing'].includes(game.mode)) { accumulator = 0; keys.clear(); fireHeld = false; break; }
    }
  } else accumulator = 0;
  if (game.mode !== previousMode) {
    keys.clear();
    if (game.mode !== 'playing') fireHeld = false;
    previousMode = game.mode;
    renderPrevious.clear();
  }
  const follow = 1 - Math.exp(-7 * dt);
  camera.x += (game.player.x - camera.x) * follow;
  camera.y += (game.player.y - camera.y) * follow;
  const visibleWidth = width / zoom, visibleHeight = height / zoom;
  game.setView({ left: camera.x - visibleWidth / 2, right: camera.x + visibleWidth / 2,
    top: camera.y - visibleHeight / 2, bottom: camera.y + visibleHeight / 2 });
  renderSmooth(accumulator / STEP); updateHud(); syncDialog();
  for (const name of game.soundEvents.splice(0)) playSound(name);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
