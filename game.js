document.getElementById('lobby-rules-text').innerHTML =
  `<b>Luật chơi:</b> 2 bản đồ ngẫu nhiên 35&times;35 (<b>Level 0: Đèn Vàng</b> &amp; <b>Level 36: Sân Bay</b>). <b>&le;10 người</b> chọn <b>1 Người Bắt</b>, <b>&gt;10 người</b> chọn <b>2 Người Bắt</b>; trong lúc bị nhốt đầu trận, Người Bắt chọn 1 trong <b>4 Kỹ Năng</b> (⚡ Chạy Nhanh · 👻 Tàng Hình · 🪤 Đặt Bẫy &times;5 · 👁️ Xuyên Thấu). Người Chạy có <b>${HIDER_MAX_HEARTS} ❤️ Trái Tim</b>: bị bắt mất <b>1 ❤️</b> &amp; vào <b>Lồng Giam</b> khóa cứu <b>${JAIL_LOCK_SECONDS}s</b>. Mỗi <b>${EVENT_INTERVAL_SEC}s</b> nổ ra 1 <b>Sự Kiện Ngẫu Nhiên</b> (Người Bắt miễn nhiễm): <b>🌑 Cúp Điện (${Math.round(EVENT_PROB_BLACKOUT * 100)}%)</b>, <b>📡 Mất Tín Hiệu (${Math.round(EVENT_PROB_SIGNAL_LOSS * 100)}%)</b>, <b>🚪 Cánh Cửa Bí Ẩn (${Math.round(EVENT_PROB_MYSTERY_DOOR * 100)}%)</b>. Còn <b>1 phút cuối</b>: Người Bắt tăng tốc cố định &amp; Thấu Thị nháy <b>${XRAY_ON_SEC}s/${XRAY_OFF_SEC}s</b>!`;

let userSettings = { touchSens: 1.0, mouseSens: 1.0, invertY: false, lowLatency: false, bgmVol: 0.40, bgmMuted: false };
let myCosmetics = { skin: 'white', hat: 'hutao' };
let activeSecretChar = null; // null | 'sans' | 'knight'
let hutao3dUnlocked = false;
let nahida3dUnlocked = false;
let nahidaVolSep = '.';
let lastNormalSkin = 'white';
const HUTAO_SECRET_VOL_PCT = 67.6767;
const NAHIDA_SECRET_VOL_PCT = 48.916;

function parseBgmVolPercentText(rawText) {
  const cleaned = String(rawText == null ? '' : rawText).trim().replace(/%/g, '').replace(/\s+/g, '').replace(/,/g, '.');
  if (!cleaned || !/^-?\d*(?:\.\d*)?$/.test(cleaned) || cleaned === '.' || cleaned === '-') return null;
  const num = Number(cleaned);
  if (Number.isNaN(num) || !Number.isFinite(num)) return null;
  return { cleaned, num };
}

function isHutaoSecretVol(rawText, pctNum) {
  const cleaned = String(rawText == null ? '' : rawText).trim().replace(/%/g, '').replace(/\s+/g, '').replace(/,/g, '.');
  if (cleaned === '67.6767') return true;
  if (typeof pctNum === 'number' && !Number.isNaN(pctNum) && Math.abs(pctNum - HUTAO_SECRET_VOL_PCT) < 0.00005) return true;
  return false;
}

function isNahidaSecretVol(rawText, pctNum) {
  const cleaned = String(rawText == null ? '' : rawText).trim().replace(/%/g, '').replace(/\s+/g, '').replace(/,/g, '.');
  if (cleaned === '48.916') return true;
  if (typeof pctNum === 'number' && !Number.isNaN(pctNum) && Math.abs(pctNum - NAHIDA_SECRET_VOL_PCT) < 0.0005) return true;
  return false;
}

function formatBgmVolInputValue(vol01) {
  const pct = (typeof vol01 === 'number' && !Number.isNaN(vol01) ? vol01 : 0.40) * 100;
  if (Math.abs(pct - HUTAO_SECRET_VOL_PCT) < 0.00005) return '67,6767';
  if (Math.abs(pct - NAHIDA_SECRET_VOL_PCT) < 0.0005) return nahidaVolSep === ',' ? '48,916' : '48.916';
  return String(Math.round(pct));
}

function playHutaoUnlockChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [587.33, 659.25, 880.0, 1174.66];
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.075);
      gain.gain.setValueAtTime(0.001, now + idx * 0.075);
      gain.gain.linearRampToValueAtTime(0.11, now + idx * 0.075 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.075 + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.075);
      osc.stop(now + idx * 0.075 + 0.38);
    });
    setTimeout(() => ctx.close().catch(() => {}), 800);
  } catch (e) {}
}

function playNahidaUnlockChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99, 987.77, 1318.51];
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t0 = now + idx * 0.085;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.095, t0 + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.48);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.52);
    });
    setTimeout(() => ctx.close().catch(() => {}), 1050);
  } catch (e) {}
}

function detectSecretCharFromName(rawName) {
  const n = (rawName || '').trim().toLowerCase();
  if (n === 'sans') return 'sans';
  if (n === 'knight') return 'knight';
  return null;
}

function isSansSecretName(rawName) {
  return detectSecretCharFromName(rawName) === 'sans';
}

function isKnightSecretName(rawName) {
  return detectSecretCharFromName(rawName) === 'knight';
}

try {
  const savedSet = JSON.parse(localStorage.getItem('br3d_settings') || 'null');
  if (savedSet) {
    userSettings.touchSens = Math.max(0.2, Math.min(3.0, Number(savedSet.touchSens) || 1.0));
    userSettings.mouseSens = Math.max(0.2, Math.min(3.0, Number(savedSet.mouseSens) || 1.0));
    userSettings.invertY = !!savedSet.invertY;
    userSettings.lowLatency = !!savedSet.lowLatency;
    if (typeof savedSet.bgmVol === 'number' && !Number.isNaN(savedSet.bgmVol)) {
      userSettings.bgmVol = Math.max(0, Math.min(1, savedSet.bgmVol));
    }
    userSettings.bgmMuted = !!savedSet.bgmMuted;
  }
  const savedCos = JSON.parse(localStorage.getItem('br3d_cosmetics') || 'null');
  if (savedCos) {
    if (SKINS.some(s => s.id === savedCos.skin)) myCosmetics.skin = savedCos.skin;
    if (HATS.some(h => h.id === savedCos.hat)) myCosmetics.hat = savedCos.hat;
  }
  hutao3dUnlocked = (localStorage.getItem('br3d_hutao3d_unlocked') === '1');
  nahida3dUnlocked = (localStorage.getItem('br3d_nahida3d_unlocked') === '1');
  if (myCosmetics.skin === 'hutao3d' && !hutao3dUnlocked) myCosmetics.skin = 'white';
  if (myCosmetics.skin === 'nahida3d' && !nahida3dUnlocked) myCosmetics.skin = 'white';
  if (myCosmetics.skin !== 'hutao3d' && !isHutaoSecretVol('', userSettings.bgmVol * 100)) {
    hutao3dUnlocked = false;
    try { localStorage.removeItem('br3d_hutao3d_unlocked'); } catch (err) {}
  }
  if (myCosmetics.skin !== 'nahida3d' && !isNahidaSecretVol('', userSettings.bgmVol * 100)) {
    nahida3dUnlocked = false;
    try { localStorage.removeItem('br3d_nahida3d_unlocked'); } catch (err) {}
  }
  if (myCosmetics.skin && myCosmetics.skin !== 'hutao3d' && myCosmetics.skin !== 'nahida3d' && myCosmetics.skin !== 'spiderman3d') lastNormalSkin = myCosmetics.skin;
  const savedName = localStorage.getItem('br3d_name');
  if (savedName) {
    document.getElementById('player-name').value = savedName;
    activeSecretChar = detectSecretCharFromName(savedName);
  }
} catch (e) {}

function persistSettings() { try { localStorage.setItem('br3d_settings', JSON.stringify(userSettings)); } catch (e) {} }
function persistCosmetics() { try { localStorage.setItem('br3d_cosmetics', JSON.stringify(myCosmetics)); } catch (e) {} }
function getSkinInfo(id) { return SKINS.find(s => s.id === id) || SKINS[0]; }
function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// Âm thanh tiếng nói đặc trưng kiểu Undertale khi mở khóa Sans (Web Audio API)
function playUndertaleSansVoice() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [293.66, 329.63, 261.63, 392.0];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      const start = ctx.currentTime + idx * 0.055;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.06, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.052);
    });
    setTimeout(() => ctx.close().catch(() => {}), 450);
  } catch (e) {}
}

// Âm thanh chuông Linh Hồn du dương phong cách Hollow Knight khi mở khóa Knight
function playHollowKnightSoulChime() {
  try {
    const ctx = getSharedAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [440.0, 523.25, 659.25, 880.0]; // A4 - C5 - E5 - A5 (âm hưởng Hallownest)
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const sub = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      sub.type = 'triangle';
      const st = now + idx * 0.085;
      osc.frequency.setValueAtTime(freq, st);
      sub.frequency.setValueAtTime(freq * 0.5, st);
      gain.gain.setValueAtTime(0.001, st);
      gain.gain.linearRampToValueAtTime(0.075, st + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, st + 0.55);
      osc.connect(gain); sub.connect(gain); gain.connect(ctx.destination);
      osc.start(st); sub.start(st);
      osc.stop(st + 0.58); sub.stop(st + 0.58);
    });
  } catch (e) {}
}

// Hệ thống âm thanh kỹ năng chuẩn (Sans: gaster-blaster-sound-effect.mp3 & Knight: hero_fireball.wav)
// Hỗ trợ tải trước (preload) & phát mượt trên PC / Mobile / iPad
let sharedAudioCtx = null;

function getSharedAudioCtx() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
  if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume().catch(() => {});
  return sharedAudioCtx;
}

function createPreloadedSound(url) {
  const s = { url, buf: null, raw: null, fetching: false, decoding: false };
  const decodeIfReady = () => {
    if (s.buf || s.decoding || !s.raw) return;
    const ctx = getSharedAudioCtx();
    if (!ctx) return;
    s.decoding = true;
    const copy = s.raw.slice(0);
    new Promise((resolve, reject) => {
      const p = ctx.decodeAudioData(copy, resolve, reject);
      if (p && typeof p.then === 'function') p.then(resolve).catch(reject);
    })
      .then(buf => { if (buf) s.buf = buf; })
      .catch(() => {})
      .finally(() => { s.decoding = false; });
  };
  return {
    preload() {
      if (s.buf) return;
      if (s.raw) { decodeIfReady(); return; }
      if (s.fetching) return;
      if (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:') return;
      s.fetching = true;
      fetch(s.url)
        .then(res => {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.arrayBuffer();
        })
        .then(arr => {
          s.raw = arr;
          decodeIfReady();
        })
        .catch(() => { s.fetching = false; });
    },
    play(volume = 0.95) {
      const vol = Math.max(0.22, Math.min(1.0, volume));
      try {
        const ctx = getSharedAudioCtx();
        if (ctx && s.buf) {
          if (ctx.state === 'suspended') ctx.resume().catch(() => {});
          const src = ctx.createBufferSource();
          const gain = ctx.createGain();
          src.buffer = s.buf;
          gain.gain.setValueAtTime(vol, ctx.currentTime);
          src.connect(gain);
          gain.connect(ctx.destination);
          src.start(0);
          return;
        }
      } catch (e) {}

      try {
        const audio = new Audio(s.url);
        audio.volume = vol;
        audio.currentTime = 0;
        const p = audio.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (e) {}
    }
  };
}

const gasterBlasterSfx = createPreloadedSound('./gaster-blaster-sound-effect.mp3');
const shadeSoulSfx = createPreloadedSound('./hero_fireball.wav');

function preloadSkillAudios() {
  gasterBlasterSfx.preload();
  shadeSoulSfx.preload();
}

// Nhạc nền giao diện / phòng chờ (lobby-bgm.m4a), 2 bài ngẫu nhiên trong trận (bgm.mp3 / supermega.mp3)
// và nhạc nền riêng cho Backrooms Level 37 — The Poolrooms (poolrooms-bgm.m4a)
// Không tải trước nhạc nền trong trận ngay tại màn hình menu để tránh nghẽn băng thông lúc kết nối phòng
var LOBBY_BGM_TRACK = 'lobby-bgm.m4a';
var MATCH_BGM_TRACKS = ['bgm.mp3', 'supermega.mp3'];
var LEVEL37_BGM_TRACK = 'poolrooms-bgm.m4a';

var lobbyBgmAudio = new Audio(LOBBY_BGM_TRACK);
lobbyBgmAudio.loop = true;
lobbyBgmAudio.preload = 'metadata';

var bgmAudio = new Audio(MATCH_BGM_TRACKS[0]);
bgmAudio.loop = true;
bgmAudio.preload = 'none';
var gameBgmAudio = bgmAudio;
var activeMatchBgmIdx = 0;
var activeMatchBgmSrc = MATCH_BGM_TRACKS[0];

let lobbyBgmShouldPlay = true;
let gameBgmShouldPlay = false;

function safePlayAudio(audioEl, shouldPlayCheck) {
  if (!audioEl) return;
  try {
    const p = audioEl.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (shouldPlayCheck && !shouldPlayCheck()) {
          try { audioEl.pause(); audioEl.currentTime = 0; } catch (e) {}
        }
      }).catch(() => {});
    }
  } catch (e) {}
}

function applyBgmVolume() {
  const effectiveVol = userSettings.bgmMuted ? 0 : Math.max(0, Math.min(1, userSettings.bgmVol));
  bgmAudio.volume = effectiveVol;
  lobbyBgmAudio.volume = effectiveVol;
  const icon = (userSettings.bgmMuted || userSettings.bgmVol <= 0.001) ? '🔇' : '🎵';
  ['btn-menu-bgm', 'btn-lobby-bgm', 'btn-hud-bgm'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.textContent = icon;
  });
}

function startLobbyBgm(restart = false) {
  stopGameBgm();
  lobbyBgmShouldPlay = true;
  applyBgmVolume();
  if (restart) {
    try { lobbyBgmAudio.currentTime = 0; } catch (e) {}
  }
  if (userSettings.bgmMuted || userSettings.bgmVol <= 0.001) return;
  if (!restart && !lobbyBgmAudio.paused) return;
  safePlayAudio(lobbyBgmAudio, () => lobbyBgmShouldPlay && !gameBgmShouldPlay && !userSettings.bgmMuted && userSettings.bgmVol > 0.001);
}

function stopLobbyBgm() {
  lobbyBgmShouldPlay = false;
  try {
    lobbyBgmAudio.pause();
    lobbyBgmAudio.currentTime = 0;
  } catch (e) {}
}

function startGameBgm(restart = false, trackIdx, customSrc) {
  stopLobbyBgm();
  if (typeof customSrc === 'string' && customSrc) {
    const nextIdx = (typeof trackIdx === 'number' && isFinite(trackIdx)) ? Math.floor(trackIdx) : 2;
    if (customSrc !== activeMatchBgmSrc || nextIdx !== activeMatchBgmIdx || !bgmAudio.getAttribute('src')) {
      try { bgmAudio.pause(); } catch (e) {}
      activeMatchBgmIdx = nextIdx;
      activeMatchBgmSrc = customSrc;
      bgmAudio.src = customSrc;
      restart = true;
    }
  } else if (typeof trackIdx === 'number' && trackIdx >= 0 && trackIdx < MATCH_BGM_TRACKS.length) {
    const nextIdx = Math.floor(trackIdx);
    const nextSrc = MATCH_BGM_TRACKS[nextIdx];
    if (nextSrc !== activeMatchBgmSrc || nextIdx !== activeMatchBgmIdx || !bgmAudio.getAttribute('src')) {
      try { bgmAudio.pause(); } catch (e) {}
      activeMatchBgmIdx = nextIdx;
      activeMatchBgmSrc = nextSrc;
      bgmAudio.src = nextSrc;
      restart = true;
    }
  }
  gameBgmShouldPlay = true;
  applyBgmVolume();
  if (restart) {
    try { bgmAudio.currentTime = 0; } catch (e) {}
  }
  if (userSettings.bgmMuted || userSettings.bgmVol <= 0.001) return;
  if (!restart && !bgmAudio.paused) return;
  safePlayAudio(bgmAudio, () => gameBgmShouldPlay && !userSettings.bgmMuted && userSettings.bgmVol > 0.001);
}

function stopGameBgm() {
  gameBgmShouldPlay = false;
  try {
    bgmAudio.pause();
    bgmAudio.currentTime = 0;
  } catch (e) {}
}

function playSpeedBoostSound() {
  try {
    const ctx = getSharedAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.28);
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(1400, now);
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(flt); flt.connect(gain); gain.connect(ctx.destination);
    osc.start(now); osc.stop(now + 0.36);
  } catch (e) {}
}

function playLuckyBlockSound(mode) {
  try {
    const ctx = getSharedAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = (mode === 'exposed')
      ? [392.0, 349.23, 293.66, 233.08]   // Âm cảnh báo bị lộ vị trí
      : [523.25, 659.25, 783.99, 1046.5]; // Âm nhận hiệu ứng may mắn
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = mode === 'exposed' ? 'sawtooth' : 'triangle';
      const st = now + idx * 0.065;
      osc.frequency.setValueAtTime(freq, st);
      gain.gain.setValueAtTime(0.005, st);
      gain.gain.linearRampToValueAtTime(0.11, st + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, st + 0.22);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(st); osc.stop(st + 0.24);
    });
  } catch (e) {}
}

// Âm thanh tổng hợp Web Audio cho 3 Sự Kiện Ngẫu Nhiên & Kỹ Năng Tàng Hình Bất Tử
function playEventSound(kind) {
  try {
    const ctx = getSharedAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (kind === 'blackout') {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.72);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.76);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now); osc.stop(now + 0.78);
    } else if (kind === 'powerRestore') {
      [180, 270, 360, 540].forEach((f, idx) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'triangle';
        const st = now + idx * 0.07;
        osc.frequency.setValueAtTime(f, st);
        gain.gain.setValueAtTime(0.01, st);
        gain.gain.linearRampToValueAtTime(0.11, st + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.30);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(st); osc.stop(st + 0.32);
      });
    } else if (kind === 'signalLoss') {
      [980, 310, 840, 220].forEach((f, idx) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'square';
        const st = now + idx * 0.06;
        osc.frequency.setValueAtTime(f, st);
        gain.gain.setValueAtTime(0.06, st);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.055);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(st); osc.stop(st + 0.06);
      });
    } else if (kind === 'signalRestore') {
      [523.25, 659.25, 1046.5].forEach((f, idx) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'sine';
        const st = now + idx * 0.075;
        osc.frequency.setValueAtTime(f, st);
        gain.gain.setValueAtTime(0.01, st);
        gain.gain.linearRampToValueAtTime(0.10, st + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.28);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(st); osc.stop(st + 0.30);
      });
    } else if (kind === 'doorSpawn' || kind === 'enterHall') {
      const notes = kind === 'enterHall' ? [329.63, 392.0, 493.88, 659.25] : [392.0, 493.88, 587.33];
      notes.forEach((f, idx) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'triangle';
        const st = now + idx * 0.09;
        osc.frequency.setValueAtTime(f, st);
        gain.gain.setValueAtTime(0.005, st);
        gain.gain.linearRampToValueAtTime(0.11, st + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.55);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(st); osc.stop(st + 0.58);
      });
    } else if (kind === 'judgementWin') {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'triangle';
        const st = now + idx * 0.07;
        osc.frequency.setValueAtTime(f, st);
        gain.gain.setValueAtTime(0.008, st);
        gain.gain.linearRampToValueAtTime(0.11, st + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.42);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(st); osc.stop(st + 0.45);
      });
    } else if (kind === 'judgementPunish') {
      [220, 165, 110].forEach((f, idx) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'sawtooth';
        const st = now + idx * 0.11;
        osc.frequency.setValueAtTime(f, st);
        gain.gain.setValueAtTime(0.10, st);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.34);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(st); osc.stop(st + 0.36);
      });
    } else if (kind === 'cloakOn') {
      [660, 880, 1320].forEach((f, idx) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'sine';
        const st = now + idx * 0.055;
        osc.frequency.setValueAtTime(f, st);
        osc.frequency.exponentialRampToValueAtTime(f * 1.18, st + 0.25);
        gain.gain.setValueAtTime(0.005, st);
        gain.gain.linearRampToValueAtTime(0.095, st + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.36);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(st); osc.stop(st + 0.38);
      });
    } else if (kind === 'skillSelect') {
      [520, 780].forEach((f, idx) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'triangle';
        const st = now + idx * 0.045;
        osc.frequency.setValueAtTime(f, st);
        gain.gain.setValueAtTime(0.005, st);
        gain.gain.linearRampToValueAtTime(0.08, st + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.14);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(st); osc.stop(st + 0.16);
      });
    } else if (kind === 'seekerInvis') {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(170, now + 0.42);
      gain.gain.setValueAtTime(0.005, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now); osc.stop(now + 0.47);
    } else if (kind === 'trapPlace') {
      [210, 340].forEach((f, idx) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'triangle';
        const st = now + idx * 0.05;
        osc.frequency.setValueAtTime(f, st);
        gain.gain.setValueAtTime(0.09, st);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.12);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(st); osc.stop(st + 0.14);
      });
    } else if (kind === 'trapSnap') {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(860, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.24);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now); osc.stop(now + 0.30);
    } else if (kind === 'seekerXray') {
      [330, 495, 740].forEach((f, idx) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'sine';
        const st = now + idx * 0.06;
        osc.frequency.setValueAtTime(f, st);
        gain.gain.setValueAtTime(0.005, st);
        gain.gain.linearRampToValueAtTime(0.10, st + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.34);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(st); osc.stop(st + 0.36);
      });
    }
  } catch (e) {}
}

// Âm thanh kích hoạt Totem Bất Tử (cảm hứng chuông vàng Minecraft Totem of Undying)
function playTotemPopSound() {
  try {
    const ctx = getSharedAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    // 1. Chùm hợp âm vàng rực rỡ đi lên (C5 - E5 - G5 - B5 - C6 - E6)
    const arpeggio = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51];
    arpeggio.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const sparkle = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      sparkle.type = 'sine';
      const st = now + idx * 0.048;
      osc.frequency.setValueAtTime(freq, st);
      sparkle.frequency.setValueAtTime(freq * 2, st);
      gain.gain.setValueAtTime(0.002, st);
      gain.gain.linearRampToValueAtTime(0.11, st + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0008, st + 0.65);
      osc.connect(gain);
      sparkle.connect(gain);
      gain.connect(ctx.destination);
      osc.start(st);
      sparkle.start(st);
      osc.stop(st + 0.68);
      sparkle.stop(st + 0.68);
    });
    // 2. Hợp âm vang ấm nâng cao khí thế (C4 + G4 + C5)
    [261.63, 392.0, 523.25].forEach((freq) => {
      const pad = ctx.createOscillator();
      const padGain = ctx.createGain();
      pad.type = 'sawtooth';
      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(1600, now);
      flt.frequency.exponentialRampToValueAtTime(620, now + 0.95);
      pad.frequency.setValueAtTime(freq, now);
      padGain.gain.setValueAtTime(0.002, now);
      padGain.gain.linearRampToValueAtTime(0.045, now + 0.07);
      padGain.gain.exponentialRampToValueAtTime(0.0008, now + 1.05);
      pad.connect(flt);
      flt.connect(padGain);
      padGain.connect(ctx.destination);
      pad.start(now);
      pad.stop(now + 1.08);
    });
  } catch (e) {}
}

function unlockGameAudio(e) {
  const ctx = getSharedAudioCtx();
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  preloadSkillAudios();
  if (e && e.target && typeof e.target.closest === 'function' && e.target.closest('#btn-menu-bgm, #btn-lobby-bgm, #btn-hud-bgm')) {
    return;
  }
  if (userSettings.bgmMuted || userSettings.bgmVol <= 0.001) return;
  if (gameBgmShouldPlay && bgmAudio.paused) {
    stopLobbyBgm();
    applyBgmVolume();
    safePlayAudio(bgmAudio, () => gameBgmShouldPlay && !userSettings.bgmMuted && userSettings.bgmVol > 0.001);
  } else if (lobbyBgmShouldPlay && !gameBgmShouldPlay && lobbyBgmAudio.paused) {
    applyBgmVolume();
    safePlayAudio(lobbyBgmAudio, () => lobbyBgmShouldPlay && !gameBgmShouldPlay && !userSettings.bgmMuted && userSettings.bgmVol > 0.001);
  }
}
['pointerdown', 'click', 'touchstart', 'keydown'].forEach(ev => {
  window.addEventListener(ev, unlockGameAudio, { passive: true });
});
preloadSkillAudios();

function playGasterBlasterSound(volume = 0.95) {
  gasterBlasterSfx.play(volume);
}

function playStunHitSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(720, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.28);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(now); osc.stop(now + 0.32);
    setTimeout(() => ctx.close().catch(() => {}), 450);
  } catch (e) {}
}

// Âm thanh Shade Soul gốc của The Knight (hero_fireball.wav)
function playShadeSoulSound(volume = 0.95) {
  shadeSoulSfx.play(volume);
}

function isSpidermanActive(p) {
  return !!(p && p.skin === 'spiderman3d' && !p.secretChar && !p.sansActive && !p.knightActive);
}

function playSpiderWebSound(volume = 0.9, isPull = false) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const dur = isPull ? 0.24 : 0.16;
    const bufLen = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = isPull ? 2.4 : 3.2;
    filter.frequency.setValueAtTime(isPull ? 2600 : 3800, now);
    filter.frequency.exponentialRampToValueAtTime(isPull ? 680 : 950, now + dur);
    const nGain = ctx.createGain();
    const v = Math.max(0.05, Math.min(1.0, volume));
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.18 * v, now + 0.015);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter); filter.connect(nGain); nGain.connect(ctx.destination);
    noise.start(now); noise.stop(now + dur);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isPull ? 520 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(isPull ? 1250 : 280, now + (isPull ? 0.18 : 0.11));
    oGain.gain.setValueAtTime(0.08 * v, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + (isPull ? 0.20 : 0.12));
    osc.connect(oGain); oGain.connect(ctx.destination);
    osc.start(now); osc.stop(now + (isPull ? 0.21 : 0.13));
    setTimeout(() => ctx.close().catch(() => {}), 380);
  } catch (e) {}
}

function createPreviewBox(canvasId, w, h) {
  const cvs = document.getElementById(canvasId);
  const ren = new THREE.WebGLRenderer({ canvas: cvs, alpha: true, antialias: true, powerPreference: 'high-performance' });
  ren.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  ren.setSize(w, h, false);
  const sc = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(36, w / h, 0.1, 20);
  cam.position.set(0, 0.98, 3.30);
  cam.lookAt(0, 0.88, 0);

  // Ánh sáng Studio anime ấm cân bằng (không bóng xám lạnh dưới cằm/gối, không cháy trắng)
  sc.add(new THREE.HemisphereLight(0xfff8ee, 0x3b2f2f, 0.72));
  const keyLight = new THREE.DirectionalLight(0xfff4e0, 0.82);
  keyLight.position.set(2.6, 3.8, 3.4);
  sc.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xa8d4ff, 0.42);
  rimLight.position.set(-2.8, 2.4, -2.6);
  sc.add(rimLight);
  const frontFill = new THREE.DirectionalLight(0xfff2e6, 0.28);
  frontFill.position.set(-0.6, 0.5, 3.2);
  sc.add(frontFill);

  const state = { cvs, ren, sc, cam, char: null, angle: Math.PI - 0.28, dragging: false, lastX: 0 };
  cvs.addEventListener('pointerdown', (e) => { state.dragging = true; state.lastX = e.clientX; });
  window.addEventListener('pointerup', () => { state.dragging = false; });
  window.addEventListener('pointermove', (e) => {
    if (!state.dragging) return;
    state.angle += (e.clientX - state.lastX) * 0.016;
    state.lastX = e.clientX;
  });
  return state;
}

const menuPreview = createPreviewBox('preview-3d-canvas', 116, 148);
const lobbyPreview = createPreviewBox('lobby-3d-canvas', 116, 148);

function disposeCharacterMesh(mesh) {
  if (!mesh) return;
  if (mesh.userData && mesh.userData.totemAuraGroup) disposeObject3D(mesh.userData.totemAuraGroup);
  if (mesh.userData && mesh.userData.isHutao3D && typeof BRHutao3D === 'object' && typeof BRHutao3D.disposeInstance === 'function') {
    try { BRHutao3D.disposeInstance(mesh); } catch (e) { console.warn('[disposeCharacterMesh]', e); }
  }
  if (mesh.userData && mesh.userData.isNahida3D && typeof BRNahida3D === 'object' && typeof BRNahida3D.disposeInstance === 'function') {
    try { BRNahida3D.disposeInstance(mesh); } catch (e) { console.warn('[disposeCharacterMesh]', e); }
  }
  if (mesh.userData && mesh.userData.isSpiderman3D && typeof BRSpiderman3D === 'object' && typeof BRSpiderman3D.disposeInstance === 'function') {
    try { BRSpiderman3D.disposeInstance(mesh); } catch (e) { console.warn('[disposeCharacterMesh]', e); }
  }
}

function refreshPreviewModels() {
  const hex = getSkinInfo(myCosmetics.skin).hex;
  [menuPreview, lobbyPreview].forEach(box => {
    if (box.char) {
      box.sc.remove(box.char);
      disposeCharacterMesh(box.char);
    }
    box.char = buildCharacterMesh(hex, myCosmetics.hat, false, false, activeSecretChar, myCosmetics.skin);
    box.char.rotation.y = box.angle;
    box.sc.add(box.char);
  });
}

function updateWardrobeLockUI() {
  const isSans = (activeSecretChar === 'sans');
  const isKnight = (activeSecretChar === 'knight');
  const locked = isSans || isKnight;
  const isHutao = (!locked && myCosmetics.skin === 'hutao3d');
  const isNahida = (!locked && myCosmetics.skin === 'nahida3d');
  const isSpiderman = (!locked && myCosmetics.skin === 'spiderman3d');
  const isModelSkinActive = isHutao || isNahida || isSpiderman;
  ['menu', 'lobby'].forEach(prefix => {
    const box = document.getElementById(`${prefix}-wardrobe-box`);
    const customEl = document.getElementById(`${prefix}-wardrobe-custom`);
    const hatSectionEl = document.getElementById(`${prefix}-hat-section`);
    const hutaoLockEl = document.getElementById(`${prefix}-hutao-hat-locked`);
    const nahidaLockEl = document.getElementById(`${prefix}-nahida-hat-locked`);
    const spidermanLockEl = document.getElementById(`${prefix}-spiderman-hat-locked`);
    const sansLockEl = document.getElementById(`${prefix}-sans-locked`);
    const knightLockEl = document.getElementById(`${prefix}-knight-locked`);
    if (box) {
      box.classList.toggle('sans-locked-theme', isSans);
      box.classList.toggle('knight-locked-theme', isKnight);
      box.classList.toggle('hutao-locked-theme', isHutao);
      box.classList.toggle('nahida-locked-theme', isNahida);
      box.classList.toggle('spiderman-locked-theme', isSpiderman);
    }
    if (customEl) customEl.classList.toggle('hidden', locked);
    if (hatSectionEl) hatSectionEl.classList.toggle('hidden', isModelSkinActive);
    if (hutaoLockEl) hutaoLockEl.classList.toggle('hidden', !isHutao);
    if (nahidaLockEl) nahidaLockEl.classList.toggle('hidden', !isNahida);
    if (spidermanLockEl) spidermanLockEl.classList.toggle('hidden', !isSpiderman);
    if (sansLockEl) sansLockEl.classList.toggle('hidden', !isSans);
    if (knightLockEl) knightLockEl.classList.toggle('hidden', !isKnight);
  });
}

function setSecretCharState(newSecret, playSound = false) {
  const changed = (activeSecretChar !== newSecret);
  activeSecretChar = newSecret;
  updateWardrobeLockUI();
  refreshPreviewModels();
  if (changed) {
    if (playSound) {
      if (newSecret === 'sans') playUndertaleSansVoice();
      else if (newSecret === 'knight') playHollowKnightSoulChime();
    }
    syncMyCosmeticsToRoom();
  }
}

function relockHutao3DSecret() {
  hutao3dUnlocked = false;
  try { localStorage.removeItem('br3d_hutao3d_unlocked'); } catch (e) {}
}

function relockNahida3DSecret() {
  nahida3dUnlocked = false;
  try { localStorage.removeItem('br3d_nahida3d_unlocked'); } catch (e) {}
}

function syncSecretSkinLocksOnVolumeChange() {
  let changed = false;
  if (hutao3dUnlocked && myCosmetics.skin !== 'hutao3d' && !isHutaoSecretVol('', userSettings.bgmVol * 100)) {
    relockHutao3DSecret();
    changed = true;
  }
  if (nahida3dUnlocked && myCosmetics.skin !== 'nahida3d' && !isNahidaSecretVol('', userSettings.bgmVol * 100)) {
    relockNahida3DSecret();
    changed = true;
  }
  if (changed) renderWardrobeUI();
}

function unlockHutao3DSecret(autoEquip = true) {
  const wasUnlocked = hutao3dUnlocked;
  const wasEquipped = (myCosmetics.skin === 'hutao3d');
  hutao3dUnlocked = true;
  try { localStorage.setItem('br3d_hutao3d_unlocked', '1'); } catch (e) {}
  if (autoEquip && !activeSecretChar) {
    if (myCosmetics.skin !== 'hutao3d' && myCosmetics.skin !== 'nahida3d' && myCosmetics.skin !== 'spiderman3d') lastNormalSkin = myCosmetics.skin;
    myCosmetics.skin = 'hutao3d';
    persistCosmetics();
  }
  if (!isNahidaSecretVol('', userSettings.bgmVol * 100) && myCosmetics.skin !== 'nahida3d') {
    relockNahida3DSecret();
  }
  renderWardrobeUI();
  refreshPreviewModels();
  syncMyCosmeticsToRoom();
  if (!wasUnlocked || (autoEquip && !wasEquipped)) {
    playHutaoUnlockChime();
    if (typeof showToast === 'function') showToast('🌸 Đã mở khóa Skin bí mật: HUTAO 3D!', 'info');
  }
}

function unlockNahida3DSecret(autoEquip = true) {
  const wasUnlocked = nahida3dUnlocked;
  const wasEquipped = (myCosmetics.skin === 'nahida3d');
  nahida3dUnlocked = true;
  try { localStorage.setItem('br3d_nahida3d_unlocked', '1'); } catch (e) {}
  if (autoEquip && !activeSecretChar) {
    if (myCosmetics.skin !== 'nahida3d' && myCosmetics.skin !== 'hutao3d' && myCosmetics.skin !== 'spiderman3d') lastNormalSkin = myCosmetics.skin;
    myCosmetics.skin = 'nahida3d';
    persistCosmetics();
  }
  if (!isHutaoSecretVol('', userSettings.bgmVol * 100) && myCosmetics.skin !== 'hutao3d') {
    relockHutao3DSecret();
  }
  renderWardrobeUI();
  refreshPreviewModels();
  syncMyCosmeticsToRoom();
  if (!wasUnlocked || (autoEquip && !wasEquipped)) {
    playNahidaUnlockChime();
    if (typeof showToast === 'function') showToast('🌿 Đã mở khóa Skin bí mật: NAHIDA 3D!', 'info');
  }
}

function renderWardrobeUI() {
  ['menu-skin-grid', 'lobby-skin-grid'].forEach(gid => {
    const box = document.getElementById(gid);
    box.innerHTML = '';
    SKINS.forEach(s => {
      if (s.id === 'hutao3d' && !hutao3dUnlocked) return;
      if (s.id === 'nahida3d' && !nahida3dUnlocked) return;
      const btn = document.createElement('button');
      btn.type = 'button'; btn.title = s.name;
      if (s.isModelSkin) {
        btn.className = 'skin-model-btn' + (myCosmetics.skin === s.id ? ' selected' : '');
        btn.dataset.skinId = s.id;
        btn.style.background = s.css;
        const icon = s.id === 'nahida3d' ? '🌿' : (s.id === 'spiderman3d' ? '🕷️' : '🌸');
        if (s.id === 'spiderman3d') {
          btn.innerHTML = `<span class="skin-model-name">${icon} ${escapeHtml(s.name)}</span>`;
        } else {
          btn.innerHTML = `<span class="skin-model-name">${icon} ${escapeHtml(s.name)}</span><span class="skin-model-badge">3D</span>`;
        }
      } else {
        btn.className = 'skin-dot' + (myCosmetics.skin === s.id ? ' selected' : '');
        btn.dataset.skinId = s.id;
        btn.style.background = s.css;
      }
      btn.addEventListener('click', () => {
        if (activeSecretChar) return;
        const restoreNormal = (lastNormalSkin && lastNormalSkin !== 'hutao3d' && lastNormalSkin !== 'nahida3d' && lastNormalSkin !== 'spiderman3d') ? lastNormalSkin : 'white';
        const isCurrentNormal = (myCosmetics.skin !== 'hutao3d' && myCosmetics.skin !== 'nahida3d' && myCosmetics.skin !== 'spiderman3d');
        if (s.id === 'hutao3d') {
          if (myCosmetics.skin === 'hutao3d') {
            myCosmetics.skin = restoreNormal;
            relockHutao3DSecret();
          } else {
            if (isCurrentNormal) lastNormalSkin = myCosmetics.skin;
            myCosmetics.skin = 'hutao3d';
            if (!isNahidaSecretVol('', userSettings.bgmVol * 100)) relockNahida3DSecret();
          }
        } else if (s.id === 'nahida3d') {
          if (myCosmetics.skin === 'nahida3d') {
            myCosmetics.skin = restoreNormal;
            relockNahida3DSecret();
          } else {
            if (isCurrentNormal) lastNormalSkin = myCosmetics.skin;
            myCosmetics.skin = 'nahida3d';
            if (!isHutaoSecretVol('', userSettings.bgmVol * 100)) relockHutao3DSecret();
          }
        } else if (s.id === 'spiderman3d') {
          if (myCosmetics.skin === 'spiderman3d') {
            myCosmetics.skin = restoreNormal;
          } else {
            if (isCurrentNormal) lastNormalSkin = myCosmetics.skin;
            myCosmetics.skin = 'spiderman3d';
            if (!isHutaoSecretVol('', userSettings.bgmVol * 100)) relockHutao3DSecret();
            if (!isNahidaSecretVol('', userSettings.bgmVol * 100)) relockNahida3DSecret();
          }
        } else {
          lastNormalSkin = s.id;
          myCosmetics.skin = s.id;
          if (!isHutaoSecretVol('', userSettings.bgmVol * 100)) relockHutao3DSecret();
          if (!isNahidaSecretVol('', userSettings.bgmVol * 100)) relockNahida3DSecret();
        }
        persistCosmetics();
        renderWardrobeUI(); refreshPreviewModels(); syncMyCosmeticsToRoom();
      });
      box.appendChild(btn);
    });
  });

  ['menu-hat-grid', 'lobby-hat-grid'].forEach(gid => {
    const box = document.getElementById(gid);
    box.innerHTML = '';
    HATS.forEach(h => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hat-btn' + (myCosmetics.hat === h.id ? ' selected' : '');
      btn.textContent = h.name;
      btn.addEventListener('click', () => {
        if (activeSecretChar) return;
        myCosmetics.hat = h.id;
        persistCosmetics();
        renderWardrobeUI(); refreshPreviewModels(); syncMyCosmeticsToRoom();
      });
      box.appendChild(btn);
    });
  });
  updateWardrobeLockUI();
}
renderWardrobeUI();
refreshPreviewModels();

const settingsOverlay = document.getElementById('settings-overlay');
const sliderTouchSens = document.getElementById('slider-touch-sens');
const sliderMouseSens = document.getElementById('slider-mouse-sens');
const valTouchSens = document.getElementById('val-touch-sens');
const valMouseSens = document.getElementById('val-mouse-sens');
const sliderBgmVol = document.getElementById('slider-bgm-vol');
const valBgmVol = document.getElementById('val-bgm-vol');
const chkInvertY = document.getElementById('chk-invert-y');
const chkLowLatency = document.getElementById('chk-low-latency');

let lastShadowEnabled = false;
let lastToneMapPool = false;
let smoothCamSurfaceY = 0;
var sunLight = null;

function applyGraphicsQuality() {
  if (typeof renderer === 'undefined' || !renderer) return;
  const isLow = !!userSettings.lowLatency;
  if (document.body) document.body.classList.toggle('smooth-mode', isLow);
  const isPool = (typeof currentMapId !== 'undefined' && currentMapId === 'level37');
  const maxPr = isLow ? 0.78 : 1.5;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPr));

  try {
    if (typeof camera !== 'undefined' && camera) {
      const wantFar = isLow ? 68 : 145;
      if (camera.far !== wantFar) {
        camera.far = wantFar;
        camera.updateProjectionMatrix();
      }
    }
  } catch (e) {}

  const wantShadows = isPool && !isLow;
  const shadowChanged = (renderer.shadowMap.enabled !== wantShadows) || (lastShadowEnabled !== wantShadows);
  renderer.shadowMap.enabled = wantShadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  lastShadowEnabled = wantShadows;

  if (sunLight) {
    sunLight.castShadow = wantShadows;
    let mood = 'normal';
    try { if (typeof currentVisualMood !== 'undefined') mood = currentVisualMood; } catch (e) {}
    if (mood === 'normal' && isPool) {
      sunLight.intensity = isLow ? 1.15 : 2.50;
    } else if (!isPool) {
      sunLight.intensity = 0;
    }
  }

  const toneChanged = (lastToneMapPool !== isPool);
  lastToneMapPool = isPool;
  renderer.toneMapping = isPool ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = isPool ? 1.06 : 1.0;

  if (typeof BRMaps !== 'undefined' && typeof BRMaps.setGraphicsMode === 'function') {
    BRMaps.setGraphicsMode(isLow);
  }

  // Update active trap meshes & Seeker aura blending immediately when toggling Smooth Mode
  try {
    if (typeof trapMeshes !== 'undefined' && trapMeshes && typeof applyTrapQuality === 'function') {
      for (const tid in trapMeshes) applyTrapQuality(trapMeshes[tid], isLow);
    }
  } catch (e) {}
  try {
    if (typeof playerMeshes !== 'undefined' && playerMeshes) {
      for (const pid in playerMeshes) {
        const ring = playerMeshes[pid].mesh && playerMeshes[pid].mesh.userData && playerMeshes[pid].mesh.userData.seekerAuraRing;
        if (ring && ring.material) {
          const wantBlend = isLow ? THREE.NormalBlending : THREE.AdditiveBlending;
          if (ring.material.blending !== wantBlend) {
            ring.material.blending = wantBlend;
            ring.material.needsUpdate = true;
          }
          if (isLow) { ring.scale.set(1, 1, 1); ring.material.opacity = 0.55; }
        }
      }
    }
  } catch (e) {}

  let wg = null;
  try { if (typeof worldGroup !== 'undefined') wg = worldGroup; } catch (e) {}
  if ((shadowChanged || toneChanged) && wg) {
    const refreshMats = (root) => {
      if (!root) return;
      root.traverse(o => {
        if (!o.material) return;
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (let i = 0; i < ms.length; i++) {
          if (ms[i]) ms[i].needsUpdate = true;
        }
      });
    };
    refreshMats(wg);
    try {
      if (typeof playerMeshes !== 'undefined' && playerMeshes) {
        for (const id in playerMeshes) refreshMats(playerMeshes[id].mesh);
      }
    } catch (e) {}
  }
}

function syncSettingsUI() {
  sliderTouchSens.value = userSettings.touchSens;
  sliderMouseSens.value = userSettings.mouseSens;
  valTouchSens.textContent = userSettings.touchSens.toFixed(2) + 'x';
  valMouseSens.textContent = userSettings.mouseSens.toFixed(2) + 'x';
  if (sliderBgmVol) sliderBgmVol.value = userSettings.bgmVol;
  if (valBgmVol) valBgmVol.value = formatBgmVolInputValue(userSettings.bgmVol);
  chkInvertY.checked = userSettings.invertY;
  if (chkLowLatency) chkLowLatency.checked = userSettings.lowLatency;
  applyBgmVolume();
}
syncSettingsUI();
startLobbyBgm(false);

function openSettingsModal(e) {
  if (e) e.stopPropagation();
  if (document.pointerLockElement) document.exitPointerLock();
  syncSettingsUI();
  settingsOverlay.classList.remove('hidden');
}

function closeSettingsModal() {
  persistSettings();
  settingsOverlay.classList.add('hidden');
  updateLockHint();
}

['btn-menu-settings', 'btn-lobby-settings', 'btn-hud-settings'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', openSettingsModal);
});

sliderTouchSens.addEventListener('input', () => {
  userSettings.touchSens = Number(sliderTouchSens.value);
  valTouchSens.textContent = userSettings.touchSens.toFixed(2) + 'x';
  persistSettings();
});
sliderMouseSens.addEventListener('input', () => {
  userSettings.mouseSens = Number(sliderMouseSens.value);
  valMouseSens.textContent = userSettings.mouseSens.toFixed(2) + 'x';
  persistSettings();
});
chkInvertY.addEventListener('change', () => { userSettings.invertY = chkInvertY.checked; persistSettings(); });
if (chkLowLatency) {
  chkLowLatency.addEventListener('change', () => {
    userSettings.lowLatency = chkLowLatency.checked;
    applyGraphicsQuality();
    if (typeof resize3D === 'function') resize3D();
    persistSettings();
  });
}
function applyBgmPlaybackState() {
  if (userSettings.bgmVol <= 0.001) {
    try { bgmAudio.pause(); } catch (e) {}
    try { lobbyBgmAudio.pause(); } catch (e) {}
  } else if (gameBgmShouldPlay && bgmAudio.paused) {
    startGameBgm(false);
  } else if (lobbyBgmShouldPlay && !gameBgmShouldPlay && lobbyBgmAudio.paused) {
    startLobbyBgm(false);
  }
}
if (sliderBgmVol) {
  sliderBgmVol.addEventListener('input', () => {
    const pct = Math.round(Number(sliderBgmVol.value) * 100);
    userSettings.bgmVol = Math.max(0, Math.min(1, pct / 100));
    if (userSettings.bgmVol > 0) userSettings.bgmMuted = false;
    if (valBgmVol) valBgmVol.value = String(pct);
    applyBgmVolume();
    applyBgmPlaybackState();
    syncSecretSkinLocksOnVolumeChange();
    persistSettings();
  });
}
if (valBgmVol) {
  valBgmVol.addEventListener('input', () => {
    const raw = valBgmVol.value;
    const parsed = parseBgmVolPercentText(raw);
    if (!parsed) return;
    if (parsed.num >= 0 && parsed.num <= 100) {
      userSettings.bgmVol = Math.max(0, Math.min(1, parsed.num / 100));
      if (userSettings.bgmVol > 0) userSettings.bgmMuted = false;
      if (sliderBgmVol) sliderBgmVol.value = userSettings.bgmVol;
      applyBgmVolume();
      applyBgmPlaybackState();
      persistSettings();
      if (isHutaoSecretVol(raw, parsed.num)) {
        unlockHutao3DSecret(true);
      } else if (isNahidaSecretVol(raw, parsed.num)) {
        nahidaVolSep = String(raw).includes(',') ? ',' : '.';
        unlockNahida3DSecret(true);
      } else {
        syncSecretSkinLocksOnVolumeChange();
      }
    }
  });
  valBgmVol.addEventListener('blur', () => {
    valBgmVol.value = formatBgmVolInputValue(userSettings.bgmVol);
  });
  valBgmVol.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (isHutaoSecretVol(valBgmVol.value, userSettings.bgmVol * 100)) {
        unlockHutao3DSecret(true);
      } else if (isNahidaSecretVol(valBgmVol.value, userSettings.bgmVol * 100)) {
        nahidaVolSep = String(valBgmVol.value).includes(',') ? ',' : '.';
        unlockNahida3DSecret(true);
      }
      valBgmVol.blur();
    }
  });
}
function toggleBgmMute(e) {
  if (e) e.stopPropagation();
  userSettings.bgmMuted = !userSettings.bgmMuted;
  if (!userSettings.bgmMuted && userSettings.bgmVol <= 0.001) userSettings.bgmVol = 0.40;
  if (sliderBgmVol) sliderBgmVol.value = userSettings.bgmVol;
  if (valBgmVol) valBgmVol.value = formatBgmVolInputValue(userSettings.bgmVol);
  applyBgmVolume();
  if (userSettings.bgmMuted) {
    try { bgmAudio.pause(); } catch (err) {}
    try { lobbyBgmAudio.pause(); } catch (err) {}
  } else if (gameBgmShouldPlay) {
    startGameBgm(false);
  } else if (lobbyBgmShouldPlay) {
    startLobbyBgm(false);
  }
  persistSettings();
}
['btn-menu-bgm', 'btn-lobby-bgm', 'btn-hud-bgm'].forEach(id => {
  const btn = document.getElementById(id);
  if (btn) btn.addEventListener('click', toggleBgmMute);
});

document.querySelectorAll('.preset-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    userSettings.touchSens = Number(btn.dataset.touch);
    userSettings.mouseSens = Number(btn.dataset.mouse);
    syncSettingsUI(); persistSettings();
  });
});

document.getElementById('btn-reset-settings').addEventListener('click', () => {
  userSettings = { touchSens: 1.0, mouseSens: 1.0, invertY: false, lowLatency: false, bgmVol: 0.40, bgmMuted: false };
  applyGraphicsQuality();
  if (typeof resize3D === 'function') resize3D();
  syncSettingsUI();
  syncSecretSkinLocksOnVolumeChange();
  if (gameBgmShouldPlay && bgmAudio.paused) startGameBgm(false);
  else if (lobbyBgmShouldPlay && !gameBgmShouldPlay && lobbyBgmAudio.paused) startLobbyBgm(false);
  persistSettings();
});
document.getElementById('btn-close-settings').addEventListener('click', closeSettingsModal);

function isInFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
function updateFullscreenButtons() {
  const label = isInFullscreen() ? '✕ Thoát' : '⛶ Full';
  ['btn-menu-fs', 'btn-lobby-fs', 'btn-hud-fs'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = label;
  });
}

function tryEnterFullscreen(silent = false) {
  const docEl = document.documentElement;
  const req = docEl.requestFullscreen || docEl.webkitRequestFullscreen || docEl.msRequestFullscreen;
  if (req) {
    try {
      const res = req.call(docEl, { navigationUI: 'hide' });
      if (res && typeof res.catch === 'function') res.catch(() => {});
      if (isTouchDevice && screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
    } catch (e) {}
  } else if (!silent) {
    const msg = 'Trên iPhone/iPad: Bấm Chia sẻ (↑) → "Thêm vào Màn hình chính" để chơi Full màn hình 100%!';
    if (gameScreen.classList.contains('active')) showToast(msg, 'info');
    else { menuError.textContent = msg; lobbyError.textContent = msg; }
  }
}

function toggleFullscreen(e) {
  if (e) e.stopPropagation();
  if (isInFullscreen()) { const exit = document.exitFullscreen || document.webkitExitFullscreen; if (exit) exit.call(document); }
  else tryEnterFullscreen(false);
}

['btn-menu-fs', 'btn-lobby-fs', 'btn-hud-fs'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', toggleFullscreen);
});
document.addEventListener('fullscreenchange', () => { updateFullscreenButtons(); resize3D(); });
document.addEventListener('webkitfullscreenchange', () => { updateFullscreenButtons(); resize3D(); });

function createBackgroundSafeLoop(callback, intervalMs) {
  try {
    const code = `let t=null; self.onmessage=e=>{ if(e.data==='start'){ clearInterval(t); t=setInterval(()=>self.postMessage(1), ${intervalMs}); } else if(e.data==='stop'){ clearInterval(t); } };`;
    const blob = new Blob([code], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    worker.onmessage = () => callback();
    worker.postMessage('start');
    return { stop() { worker.postMessage('stop'); worker.terminate(); URL.revokeObjectURL(url); } };
  } catch (err) {
    const id = setInterval(callback, intervalMs);
    return { stop() { clearInterval(id); } };
  }
}

let activeMapGrid = [], flowToCenter = [], validFloorTiles = [], validHiderSpawns = [];
var activeMapGridUpper = null;
var activeMapStairs = [];
var activeMapRooms = [];
var activeMapPropColliders = [];
var flowToStairUpper = [];
var flowToStairLower = [];
var currentMapId = 'level0';
var currentMapSeed = 1;
var lastMapBuildStats = null;
var lastMapVisualDebug = null;

function getSameFloorLightScale(objZ, viewerZ) {
  if (currentMapId !== 'level36') return 1;
  const dz = Math.abs((Number(objZ) || 0) - (Number(viewerZ) || 0));
  if (dz <= 0.25) return 1;
  if (dz >= 0.48) return 0;
  return 1 - (dz - 0.25) / 0.23;
}

function isSpawnPosClearOfProps(x, y, z = 0, pad = 4, propColliders = activeMapPropColliders) {
  if (!propColliders || propColliders.length === 0 || typeof BRMaps === 'undefined' || typeof BRMaps.collidesWithProps !== 'function') return true;
  const fIdx = getFloorIndexFromZ(z);
  return !BRMaps.collidesWithProps(x, y, PLAYER_RADIUS + pad, fIdx, propColliders, { forSpawn: true });
}

function getFloorHeight3D(z, mapId = currentMapId) {
  if (typeof BRMaps !== 'undefined' && typeof BRMaps.getFloorHeight3D === 'function') {
    return BRMaps.getFloorHeight3D(z, mapId);
  }
  return (mapId === 'level36') ? ((Number(z) || 0) * 4.4) : 0;
}

function getFloorIndexFromZ(z) {
  return (activeMapGridUpper && activeMapGridUpper.length > 0 && (Number(z) || 0) >= 0.5) ? 1 : 0;
}

function getGridForFloor(floorIdx) {
  return (floorIdx >= 1 && activeMapGridUpper && activeMapGridUpper.length > 0) ? activeMapGridUpper : activeMapGrid;
}

function isOnSameFloorBand(z1, z2) {
  return Math.abs((Number(z1) || 0) - (Number(z2) || 0)) < 0.45;
}

function updatePlayerElevation(player) {
  if (!player) return;
  if (player.inMysteryRoom || !activeMapGridUpper || !activeMapStairs || activeMapStairs.length === 0) {
    player.z = 0;
    return;
  }
  if (typeof BRMaps !== 'undefined' && typeof BRMaps.getStairElevation === 'function') {
    const sz = BRMaps.getStairElevation(player.x, player.y, activeMapStairs);
    if (sz !== null && typeof sz === 'number' && isFinite(sz)) {
      player.z = Math.max(0, Math.min(1, sz));
      return;
    }
  }
  player.z = (Number(player.z) || 0) >= 0.5 ? 1 : 0;
}

function resolveMapId(mapId) {
  if (typeof BRMaps !== 'undefined' && typeof BRMaps.normalizeMapId === 'function') {
    return BRMaps.normalizeMapId(mapId);
  }
  if (mapId === 'level36') return 'level36';
  if (mapId === 'level37') return 'level37';
  return 'level0';
}

function getMapMeta(mapId) {
  const id = resolveMapId(mapId);
  if (typeof BRMaps !== 'undefined' && BRMaps.MAP_META && BRMaps.MAP_META[id]) {
    return BRMaps.MAP_META[id];
  }
  return {
    id: 'level0',
    name: 'Level 0: Mê Cung Đèn Vàng',
    shortName: 'Level 0',
    badgeText: '🗺️ Level 0',
    toastTitle: '🗺️ Bản đồ: LEVEL 0 — Mê Cung Đèn Vàng',
    ceilingHeight: 3.6,
    bgHex: 0x1b1809,
    fogHex: 0x1b1809,
    normalFogDensity: 0.038,
    blackoutBgHex: 0x070603,
    blackoutFogHex: 0x070603,
    blackoutFogDensity: 0.155,
    ambientColor: 0xfff1c2,
    ambientIntensity: 0.72,
    hemiSky: 0xfff6d1,
    hemiGround: 0x4d431b,
    hemiIntensity: 0.45,
    centerLightColor: 0xffdf6b,
    centerLightIntensity: 1.4,
    centerLightY: 3.0,
    minimapWallColor: '#5c5228',
    minimapFloorColor: '#1f1c0e',
    minimapJailColor: '#e3c852'
  };
}

function generateRandomBackroomsMap(mapId = 'level0', seed = 1) {
  if (typeof BRMaps !== 'undefined' && typeof BRMaps.generateMapGrid === 'function') {
    return BRMaps.generateMapGrid(mapId, seed);
  }
  const N = MAP_SIZE;
  const g = Array.from({ length: N }, () => Array(N).fill(1));
  const dirs = [[-2, 0], [2, 0], [0, -2], [0, 2]];
  const stack = [{ r: 1, c: 1 }];
  g[1][1] = 0;

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const shuffled = dirs.slice().sort(() => Math.random() - 0.5);
    let carved = false;
    for (const [dr, dc] of shuffled) {
      const nr = cur.r + dr, nc = cur.c + dc;
      if (nr > 0 && nr < N - 1 && nc > 0 && nc < N - 1 && g[nr][nc] === 1) {
        g[cur.r + dr / 2][cur.c + dc / 2] = 0; g[nr][nc] = 0;
        stack.push({ r: nr, c: nc }); carved = true; break;
      }
    }
    if (!carved) stack.pop();
  }

  for (let r = CENTER_TILE - 3; r <= CENTER_TILE + 3; r++) {
    for (let c = CENTER_TILE - 3; c <= CENTER_TILE + 3; c++) g[r][c] = 0;
  }
  for (let r = CENTER_TILE - 2; r <= CENTER_TILE + 2; r++) {
    for (let c = CENTER_TILE - 2; c <= CENTER_TILE + 2; c++) {
      const isEdgeR = (r === CENTER_TILE - 2 || r === CENTER_TILE + 2);
      const isEdgeC = (c === CENTER_TILE - 2 || c === CENTER_TILE + 2);
      if (isEdgeR && isEdgeC) g[r][c] = 1;
      else if (isEdgeR || isEdgeC) g[r][c] = 3;
      else g[r][c] = 2;
    }
  }
  for (let i = 0; i < N; i++) { g[0][i] = 1; g[N - 1][i] = 1; g[i][0] = 1; g[i][N - 1] = 1; }
  return g;
}

function encodeMapGrid(grid) { return grid.map(row => row.join('')); }
function decodeMapGrid(rows) { return rows.map(str => str.split('').map(Number)); }

function findClosestStairShaftTile(stair, targetR, targetC) {
  let best = { r: stair.minR, c: stair.minC };
  let bestD = Infinity;
  for (let r = stair.minR; r <= stair.maxR; r++) {
    for (let c = stair.minC; c <= stair.maxC; c++) {
      const d = Math.abs(r - targetR) + Math.abs(c - targetC);
      if (d < bestD) { bestD = d; best = { r, c }; }
    }
  }
  return best;
}

function computeMapNavigationData(grid, gridUpper = activeMapGridUpper, stairs = activeMapStairs, propColliders = activeMapPropColliders) {
  const N = grid.length;
  const d4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  flowToCenter = Array.from({ length: N }, () => Array(N).fill(null));
  const visited = Array.from({ length: N }, () => Array(N).fill(false));
  const queue = [{ r: CENTER_TILE, c: CENTER_TILE }];
  visited[CENTER_TILE][CENTER_TILE] = true;
  flowToCenter[CENTER_TILE][CENTER_TILE] = { r: CENTER_TILE, c: CENTER_TILE };

  while (queue.length > 0) {
    const cur = queue.shift();
    for (const [dr, dc] of d4) {
      const nr = cur.r + dr, nc = cur.c + dc;
      if (nr >= 0 && nr < N && nc >= 0 && nc < N && !visited[nr][nc] && grid[nr][nc] !== 1) {
        visited[nr][nc] = true; flowToCenter[nr][nc] = { r: cur.r, c: cur.c }; queue.push({ r: nr, c: nc });
      }
    }
  }

  flowToStairUpper = [];
  flowToStairLower = [];
  const hasUpper = !!(gridUpper && gridUpper.length === N && stairs && stairs.length > 0);
  if (hasUpper) {
    // BFS on Floor 1 (gridUpper) leading down through each staircase to Floor 0
    flowToStairUpper = Array.from({ length: N }, () => Array(N).fill(null));
    const visUp = Array.from({ length: N }, () => Array(N).fill(false));
    const qUp = [];
    for (let i = 0; i < stairs.length; i++) {
      const st = stairs[i];
      const bShaft = findClosestStairShaftTile(st, st.bottomR, st.bottomC);
      if (bShaft.r >= 0 && bShaft.r < N && bShaft.c >= 0 && bShaft.c < N && !visUp[bShaft.r][bShaft.c]) {
        visUp[bShaft.r][bShaft.c] = true;
        flowToStairUpper[bShaft.r][bShaft.c] = { r: st.bottomR, c: st.bottomC };
        qUp.push(bShaft);
      }
    }
    while (qUp.length > 0) {
      const cur = qUp.shift();
      for (const [dr, dc] of d4) {
        const nr = cur.r + dr, nc = cur.c + dc;
        if (nr >= 0 && nr < N && nc >= 0 && nc < N && !visUp[nr][nc] && gridUpper[nr][nc] !== 1) {
          visUp[nr][nc] = true;
          flowToStairUpper[nr][nc] = { r: cur.r, c: cur.c };
          qUp.push({ r: nr, c: nc });
        }
      }
    }

    // BFS on Floor 0 (grid) leading up through each staircase to Floor 1
    flowToStairLower = Array.from({ length: N }, () => Array(N).fill(null));
    const visLo = Array.from({ length: N }, () => Array(N).fill(false));
    const qLo = [];
    for (let i = 0; i < stairs.length; i++) {
      const st = stairs[i];
      const tShaft = findClosestStairShaftTile(st, st.topR, st.topC);
      if (tShaft.r >= 0 && tShaft.r < N && tShaft.c >= 0 && tShaft.c < N && !visLo[tShaft.r][tShaft.c]) {
        visLo[tShaft.r][tShaft.c] = true;
        flowToStairLower[tShaft.r][tShaft.c] = { r: st.topR, c: st.topC };
        qLo.push(tShaft);
      }
    }
    while (qLo.length > 0) {
      const cur = qLo.shift();
      for (const [dr, dc] of d4) {
        const nr = cur.r + dr, nc = cur.c + dc;
        if (nr >= 0 && nr < N && nc >= 0 && nc < N && !visLo[nr][nc] && grid[nr][nc] !== 1) {
          visLo[nr][nc] = true;
          flowToStairLower[nr][nc] = { r: cur.r, c: cur.c };
          qLo.push({ r: nr, c: nc });
        }
      }
    }
  }

  validFloorTiles = []; validHiderSpawns = [];
  for (let r = 1; r < N - 1; r++) {
    for (let c = 1; c < N - 1; c++) {
      const tileCx = (c + 0.5) * TILE_SIZE;
      const tileCy = (r + 0.5) * TILE_SIZE;
      if (grid[r][c] === 0 && visited[r][c] && isSpawnPosClearOfProps(tileCx, tileCy, 0, 4, propColliders)) {
        const distFromCenter = Math.hypot(r - CENTER_TILE, c - CENTER_TILE);
        if (distFromCenter >= 5) validFloorTiles.push({ r, c, z: 0 });
        if (distFromCenter >= 9) validHiderSpawns.push({ r, c, z: 0 });
      }
      if (hasUpper && gridUpper[r][c] === 0 && flowToStairUpper[r]?.[c] && isSpawnPosClearOfProps(tileCx, tileCy, 1, 4, propColliders)) {
        validFloorTiles.push({ r, c, z: 1 });
        const distFromCenter = Math.hypot(r - CENTER_TILE, c - CENTER_TILE);
        if (distFromCenter >= 5) validHiderSpawns.push({ r, c, z: 1 });
      }
    }
  }
}

function isSolidTileForPlayer(r, c, phase, player, floorIdx) {
  const fIdx = (typeof floorIdx === 'number')
    ? floorIdx
    : getFloorIndexFromZ(player ? player.z : 0);
  const grid = getGridForFloor(fIdx);
  const N = grid.length;
  if (N === 0 || r < 0 || r >= N || c < 0 || c >= N) return true;
  const t = grid[r][c];
  if (t === 1) return true;
  if (fIdx === 0 && t === 3 && (phase === 'prep' || (player && player.status === 'jailed'))) return true;
  return false;
}

function collidesWithMap(x, y, radius, phase, player, floorIdxOverride) {
  if (player && player.inMysteryRoom) {
    const ud = judgementHallGroup ? judgementHallGroup.userData : null;
    const minX = ud ? ud.minX / WORLD_SCALE : (MYSTERY_ORIGIN_X - MYSTERY_HALF_W);
    const maxX = ud ? ud.maxX / WORLD_SCALE : (MYSTERY_ORIGIN_X + MYSTERY_HALF_W);
    const minY = ud ? ud.minZ / WORLD_SCALE : (MYSTERY_END_Y - 12);
    const maxY = ud ? ud.maxZ / WORLD_SCALE : (MYSTERY_START_Y + 32);
    if (x - radius < minX || x + radius > maxX || y - radius < minY || y + radius > maxY) return true;
    if (ud && ud.pillarColliders) {
      for (let i = 0; i < ud.pillarColliders.length; i++) {
        const pc = ud.pillarColliders[i];
        const sumR = pc.r + radius;
        const dx = x - pc.x, dy = y - pc.y;
        if (dx * dx + dy * dy < sumR * sumR) return true;
      }
    }
    return false;
  }
  const fIdx = (typeof floorIdxOverride === 'number')
    ? floorIdxOverride
    : getFloorIndexFromZ(player ? player.z : 0);
  const minC = Math.floor((x - radius) / TILE_SIZE), maxC = Math.floor((x + radius) / TILE_SIZE);
  const minR = Math.floor((y - radius) / TILE_SIZE), maxR = Math.floor((y + radius) / TILE_SIZE);
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (isSolidTileForPlayer(r, c, phase, player, fIdx)) {
        const cx = Math.max(c * TILE_SIZE, Math.min(x, (c + 1) * TILE_SIZE));
        const cy = Math.max(r * TILE_SIZE, Math.min(y, (r + 1) * TILE_SIZE));
        if ((x - cx) ** 2 + (y - cy) ** 2 < radius * radius) return true;
      }
    }
  }
  if (activeMapPropColliders.length > 0 && typeof BRMaps !== 'undefined' && typeof BRMaps.collidesWithProps === 'function') {
    if (BRMaps.collidesWithProps(x, y, radius, fIdx, activeMapPropColliders)) return true;
  }
  return false;
}

function moveWithCollision(player, vx, vy, dt, phase) {
  const nx = player.x + vx * dt;
  if (!collidesWithMap(nx, player.y, PLAYER_RADIUS, phase, player)) player.x = nx;
  const ny = player.y + vy * dt;
  if (!collidesWithMap(player.x, ny, PLAYER_RADIUS, phase, player)) player.y = ny;
  updatePlayerElevation(player);
}

function hasLineOfSight(x1, y1, x2, y2, z1 = 0, z2 = 0) {
  if (!isOnSameFloorBand(z1, z2)) return false;
  const avgZ = ((Number(z1) || 0) + (Number(z2) || 0)) * 0.5;
  const fIdx = getFloorIndexFromZ(avgZ);
  const grid = getGridForFloor(fIdx);
  const N = grid.length;
  if (N === 0) return false;
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.ceil(dist / 10);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const r = Math.floor((y1 + (y2 - y1) * t) / TILE_SIZE);
    const c = Math.floor((x1 + (x2 - x1) * t) / TILE_SIZE);
    if (r < 0 || r >= N || c < 0 || c >= N) return false;
    if (grid[r][c] === 1) return false;
  }
  if (activeMapPropColliders.length > 0 && typeof BRMaps !== 'undefined' && typeof BRMaps.rayBlockedByProps === 'function') {
    if (BRMaps.rayBlockedByProps(x1, y1, x2, y2, fIdx, activeMapPropColliders)) return false;
  }
  return true;
}

function castRayToWall(x, y, yaw, maxDist, z = 0) {
  const fIdx = getFloorIndexFromZ(z);
  const grid = getGridForFloor(fIdx);
  const N = grid.length;
  if (N === 0) return 0;
  const fx = -Math.sin(yaw), fy = -Math.cos(yaw);
  const step = 8;
  let wallDist = maxDist;
  for (let d = step; d <= maxDist; d += step) {
    const px = x + fx * d, py = y + fy * d;
    const r = Math.floor(py / TILE_SIZE), c = Math.floor(px / TILE_SIZE);
    if (r < 0 || r >= N || c < 0 || c >= N) { wallDist = Math.max(0, d - step); break; }
    if (grid[r][c] === 1) { wallDist = Math.max(0, d - step); break; }
  }
  if (wallDist > 0 && activeMapPropColliders.length > 0 && typeof BRMaps !== 'undefined') {
    if (typeof BRMaps.castRayToProps === 'function') {
      const propDist = BRMaps.castRayToProps(x, y, yaw, wallDist, fIdx, activeMapPropColliders);
      if (typeof propDist === 'number' && isFinite(propDist) && propDist < wallDist) {
        wallDist = Math.max(0, propDist);
      }
    } else if (typeof BRMaps.rayBlockedByProps === 'function') {
      for (let d = step; d <= wallDist; d += step) {
        if (BRMaps.rayBlockedByProps(x, y, x + fx * d, y + fy * d, fIdx, activeMapPropColliders)) {
          wallDist = Math.max(0, d - step);
          break;
        }
      }
    }
  }
  return wallDist;
}

function isWallTileAt(x, y, z = 0) {
  const fIdx = getFloorIndexFromZ(z);
  const grid = getGridForFloor(fIdx);
  const N = grid.length;
  if (N === 0) return true;
  const r = Math.floor(y / TILE_SIZE), c = Math.floor(x / TILE_SIZE);
  if (r < 0 || r >= N || c < 0 || c >= N) return true;
  return grid[r][c] === 1;
}

function isBlockedByPropAt(x, y, z = 0, r = 4) {
  const fIdx = getFloorIndexFromZ(z);
  if (activeMapPropColliders.length > 0 && typeof BRMaps !== 'undefined' && typeof BRMaps.collidesWithProps === 'function') {
    return !!BRMaps.collidesWithProps(x, y, r, fIdx, activeMapPropColliders);
  }
  return false;
}

function distPointToBeam(px, py, sx, sy, yaw, beamDist) {
  const fx = -Math.sin(yaw), fy = -Math.cos(yaw);
  const dx = px - sx, dy = py - sy;
  const proj = dx * fx + dy * fy;
  if (proj < -16 || proj > beamDist + 14) return Infinity;
  const clamped = Math.max(0, Math.min(beamDist, proj));
  return Math.hypot(px - (sx + fx * clamped), py - (sy + fy * clamped));
}

function distPointToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 0.0001) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

function extrapolateWithCollision(startX, startY, vx, vy, sec, phase, player) {
  if (sec <= 0.0005 || (!vx && !vy)) return { x: startX, y: startY };
  const r = PLAYER_RADIUS - 1.5;
  const substeps = sec > 0.05 ? 2 : 1;
  const stepDt = sec / substeps;
  let cx = startX, cy = startY;
  for (let i = 0; i < substeps; i++) {
    const nx = cx + vx * stepDt;
    if (!collidesWithMap(nx, cy, r, phase, player)) cx = nx;
    const ny = cy + vy * stepDt;
    if (!collidesWithMap(cx, ny, r, phase, player)) cy = ny;
  }
  return { x: cx, y: cy };
}

function recordPlayerPosHistory(p, nowMs = performance.now()) {
  if (!p) return;
  if (!p.posHistory) p.posHistory = [];
  const hist = p.posHistory;
  const pz = Number(p.z) || 0;
  const last = hist[hist.length - 1];
  if (last && ((typeof last.tpSeq === 'number' && typeof p.tpSeq === 'number' && last.tpSeq !== p.tpSeq) || Math.hypot(p.x - last.x, p.y - last.y) > 220)) {
    hist.length = 0;
  }
  const curLast = hist[hist.length - 1];
  if (curLast && (nowMs - curLast.t < 16) && Math.hypot(p.x - curLast.x, p.y - curLast.y) < 1 && Math.abs(pz - (curLast.z || 0)) < 0.02) return;
  hist.push({ t: nowMs, x: p.x, y: p.y, z: pz, tpSeq: p.tpSeq });
  while (hist.length > 40 || (hist.length > 1 && nowMs - hist[0].t > 850)) {
    hist.shift();
  }
}

function getPlayerPosAtTime(p, targetMs) {
  if (!p) return { x: 0, y: 0, z: 0 };
  const pz = Number(p.z) || 0;
  const hist = p.posHistory;
  if (!hist || hist.length === 0) return { x: p.x, y: p.y, z: pz };
  const newest = hist[hist.length - 1];
  if (typeof newest.tpSeq === 'number' && typeof p.tpSeq === 'number' && newest.tpSeq !== p.tpSeq) {
    return { x: p.x, y: p.y, z: pz };
  }
  if (targetMs <= hist[0].t) return { x: hist[0].x, y: hist[0].y, z: hist[0].z || 0 };
  if (targetMs > newest.t) return { x: p.x, y: p.y, z: pz };
  for (let i = hist.length - 1; i > 0; i--) {
    const a = hist[i - 1], b = hist[i];
    if (targetMs >= a.t && targetMs <= b.t) {
      const span = Math.max(1, b.t - a.t);
      const frac = Math.max(0, Math.min(1, (targetMs - a.t) / span));
      const az = a.z || 0, bz = b.z || 0;
      return { x: a.x + (b.x - a.x) * frac, y: a.y + (b.y - a.y) * frac, z: az + (bz - az) * frac };
    }
  }
  return { x: newest.x, y: newest.y, z: newest.z || 0 };
}

function isInRescueZone(x, y, extra = 0) {
  const min = (CENTER_TILE - 3.3) * TILE_SIZE - extra, max = (CENTER_TILE + 4.3) * TILE_SIZE + extra;
  return x >= min && x <= max && y >= min && y <= max;
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

const gameCanvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas: gameCanvas, antialias: true, powerPreference: 'high-performance' });
applyGraphicsQuality();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b1809);
scene.fog = new THREE.FogExp2(0x1b1809, 0.038);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 145);
camera.rotation.order = 'YXZ';
scene.add(camera);

const fpFlashlight = createFlashlightMesh(0.75);
fpFlashlight.position.set(0.36, -0.30, -0.58);
fpFlashlight.rotation.set(0.06, -0.14, 0);
fpFlashlight.visible = false;
camera.add(fpFlashlight);

const ambientLight = new THREE.AmbientLight(0xfff1c2, 0.72);
scene.add(ambientLight);
const hemiLight = new THREE.HemisphereLight(0xfff6d1, 0x4d431b, 0.45);
scene.add(hemiLight);

// Đèn mặt trời DirectionalLight cố định dành cho Level 37 Poolrooms (KHÔNG phải PointLight -> giữ nguyên đúng 10 PointLights!)
sunLight = new THREE.DirectionalLight(0xfff2d2, 0);
sunLight.position.set(84, 32, 80);
sunLight.castShadow = false;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -24;
sunLight.shadow.camera.right = 24;
sunLight.shadow.camera.top = 24;
sunLight.shadow.camera.bottom = -24;
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 65;
sunLight.shadow.bias = -0.0003;
sunLight.shadow.normalBias = 0.022;
scene.add(sunLight);
scene.add(sunLight.target);

const playerFlashLight = new THREE.PointLight(0xfff2c6, 0, 18);
scene.add(playerFlashLight);

// Toàn bộ PointLight giữ visible=true cố định trong scene (chỉ chỉnh intensity=0 khi tắt)
// để Three.js KHÔNG BAO GIỜ biên dịch lại shader giữa trận gây đứng hình / delay chuột!
// Có 2 đèn cố định cho tối đa 2 Người Bắt (khi phòng > 10 người)!
const seekerRedLights = [
  new THREE.PointLight(0xff1a24, 0, SEEKER_LIGHT_RANGE, 1.45),
  new THREE.PointLight(0xff1a24, 0, SEEKER_LIGHT_RANGE, 1.45)
];
seekerRedLights.forEach(l => { l.position.set(0, -100, 0); scene.add(l); });
const seekerRedLight = seekerRedLights[0];
function resetSeekerLights() {
  seekerRedLights.forEach(l => { l.intensity = 0; l.position.set(0, -100, 0); });
}

const centerLight = new THREE.PointLight(0xffdf6b, 1.4, 24);
centerLight.position.set((CENTER_TILE + 0.5) * 4, 3.0, (CENTER_TILE + 0.5) * 4);
scene.add(centerLight);

const luckyBlockLight = new THREE.PointLight(0xffca28, 0, 12);
luckyBlockLight.position.set(0, -100, 0);
scene.add(luckyBlockLight);

// Đèn cố định dành cho các vật thể sự kiện (Máy Phát Điện, Máy Phát Sóng, Cánh Cửa Bí Ẩn, Cửa Phán Xét)
const eventAccentLight = new THREE.PointLight(0xffca28, 0, 24);
eventAccentLight.position.set(0, -100, 0);
scene.add(eventAccentLight);

// Dựng sẵn 1 lần duy nhất Hành Lang Phán Xét (Undertale Judgement Hall) ở tọa độ tách biệt -> 0 giật khi bước vào
const judgementHallGroup = buildJudgementHall3D();
scene.add(judgementHallGroup);

const fxLightPool = [];
for (let i = 0; i < 4; i++) {
  const pl = new THREE.PointLight(0xffffff, 0, 28);
  pl.position.set(0, -100, 0);
  scene.add(pl);
  fxLightPool.push({ light: pl, inUse: false, acquiredAt: 0 });
}

function acquireFxLight(colorHex, intensity, distance) {
  let slot = fxLightPool.find(s => !s.inUse);
  if (!slot) {
    slot = fxLightPool.reduce((a, b) => (a.acquiredAt <= b.acquiredAt ? a : b));
  }
  slot.inUse = true;
  slot.acquiredAt = performance.now();
  slot.light.color.setHex(colorHex);
  slot.light.distance = distance || 28;
  slot.light.intensity = intensity || 0;
  return slot;
}

function releaseFxLight(slot) {
  if (!slot || !slot.light) return;
  slot.inUse = false;
  slot.light.intensity = 0;
  slot.light.position.set(0, -100, 0);
}

function releaseAllFxLights() {
  fxLightPool.forEach(releaseFxLight);
}

let worldGroup = null, cageBarsGroup = null, cageBarMat = null, jailRing = null;
let powerGeneratorMesh = null, signalTowerMesh = null, mysteryDoorMesh = null;
const trapMeshes = {};
const minimapBaseCanvas = document.createElement('canvas'); minimapBaseCanvas.width = 320; minimapBaseCanvas.height = 320;
const minimapBaseCanvasUpper = document.createElement('canvas'); minimapBaseCanvasUpper.width = 320; minimapBaseCanvasUpper.height = 320;

function renderMinimapFloorToCanvas(canvas, grid, wallCol, floorCol, jailCol, stairCol, stairs, propColliders, floorIdx, tallPropCol, lowPropCol) {
  const N = grid.length, cell = canvas.width / N;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const t = grid[r][c];
      if (t === 1) g.fillStyle = wallCol;
      else if (t === 2) g.fillStyle = jailCol;
      else if (t === 4) g.fillStyle = stairCol;
      else g.fillStyle = floorCol;
      g.fillRect(c * cell, r * cell, cell + 0.35, cell + 0.35);
    }
  }
  if (propColliders && propColliders.length > 0) {
    const fTarget = floorIdx || 0;
    for (let i = 0; i < propColliders.length; i++) {
      const col = propColliders[i];
      if ((col.floor || 0) !== fTarget) continue;
      if (col.noSpawn) continue;
      const px0 = (col.minX / TILE_SIZE) * cell;
      const py0 = (col.minY / TILE_SIZE) * cell;
      const pw = Math.max(1.2, ((col.maxX - col.minX) / TILE_SIZE) * cell);
      const ph = Math.max(1.2, ((col.maxY - col.minY) / TILE_SIZE) * cell);
      g.fillStyle = col.blocksLos ? (tallPropCol || '#7a95ab') : (lowPropCol || '#526b80');
      g.fillRect(px0, py0, pw, ph);
    }
  }
  if (stairs && stairs.length > 0) {
    for (let i = 0; i < stairs.length; i++) {
      const st = stairs[i];
      const x0 = st.minC * cell, y0 = st.minR * cell;
      const bw = (st.maxC - st.minC + 1) * cell;
      const bh = (st.maxR - st.minR + 1) * cell;
      g.fillStyle = 'rgba(245, 158, 11, 0.32)';
      g.fillRect(x0, y0, bw, bh);
      g.strokeStyle = '#38bdf8';
      g.lineWidth = Math.max(0.7, cell * 0.18);
      g.strokeRect(x0 + 0.3, y0 + 0.3, bw - 0.6, bh - 0.6);
      // Draw crisp stair step lines inside the shaft
      g.strokeStyle = '#fbbf24';
      g.lineWidth = Math.max(0.5, cell * 0.14);
      const horizontalSteps = (st.dir === 'N' || st.dir === 'S');
      const steps = 6;
      for (let s = 1; s < steps; s++) {
        const frac = s / steps;
        g.beginPath();
        if (horizontalSteps) {
          const sy = y0 + bh * frac;
          g.moveTo(x0 + cell * 0.15, sy);
          g.lineTo(x0 + bw - cell * 0.15, sy);
        } else {
          const sx = x0 + bw * frac;
          g.moveTo(sx, y0 + cell * 0.15);
          g.lineTo(sx, y0 + bh - cell * 0.15);
        }
        g.stroke();
      }
    }
  }
}

function rebuildMinimapBase(grid, mapId, gridUpper = activeMapGridUpper, stairs = activeMapStairs, propColliders = activeMapPropColliders) {
  const meta = getMapMeta(mapId || currentMapId);
  const wallCol = meta.minimapWallColor || '#5c5228';
  const floorCol = meta.minimapFloorColor || '#1f1c0e';
  const jailCol = meta.minimapJailColor || '#e3c852';
  renderMinimapFloorToCanvas(minimapBaseCanvas, grid, wallCol, floorCol, jailCol, '#1d3b53', stairs, propColliders, 0, '#7a95ab', '#506a7f');
  if (gridUpper && gridUpper.length === grid.length) {
    renderMinimapFloorToCanvas(minimapBaseCanvasUpper, gridUpper, '#36506b', '#142334', jailCol, '#4a3210', stairs, propColliders, 1, '#79aed4', '#4e7796');
  } else {
    minimapBaseCanvasUpper.getContext('2d').clearRect(0, 0, minimapBaseCanvasUpper.width, minimapBaseCanvasUpper.height);
  }
}

function disposeCurrentMapWorld() {
  if (typeof BRMaps !== 'undefined' && typeof BRMaps.disposeMap3D === 'function') {
    BRMaps.disposeMap3D(scene);
  } else if (worldGroup) {
    scene.remove(worldGroup);
    disposeObject3D(worldGroup);
  }
  worldGroup = null;
  cageBarsGroup = null;
  cageBarMat = null;
  jailRing = null;
  activeMapGridUpper = null;
  activeMapStairs = [];
  activeMapRooms = [];
  activeMapPropColliders = [];
  flowToStairUpper = [];
  flowToStairLower = [];
  lastMapBuildStats = null;
  lastMapVisualDebug = null;
  if (typeof minimapFloorPill !== 'undefined' && minimapFloorPill) {
    setElClass(minimapFloorPill, 'hidden', true);
  }
}

function updateHudMapBadge(mapId) {
  const meta = getMapMeta(mapId || currentMapId);
  const isAirport = (meta.id === 'level36');
  const isPool = (meta.id === 'level37');
  if (typeof hudMapBadge !== 'undefined' && hudMapBadge) {
    setElText(hudMapBadge, meta.badgeText || (isPool ? '🏊 LEVEL 37 · Hồ Bơi' : (isAirport ? '✈️ Level 36: Sân Bay' : '🗺️ Level 0')));
    setElClass(hudMapBadge, 'map-level36', isAirport);
    setElClass(hudMapBadge, 'map-level37', isPool);
    setElClass(hudMapBadge, 'hidden', false);
  }
  const mmWrap = document.getElementById('minimap-wrap');
  if (mmWrap) {
    setElClass(mmWrap, 'map-level36', isAirport);
    setElClass(mmWrap, 'map-level37', isPool);
  }
}

function rebuildBackroomsWorld3D(grid, mapId, mapSeed) {
  const safeId = resolveMapId(mapId);
  const safeSeed = (typeof mapSeed === 'number' && isFinite(mapSeed) && mapSeed > 0) ? (mapSeed >>> 0) : 1;
  currentMapId = safeId;
  currentMapSeed = safeSeed;
  smoothCamSurfaceY = 0;

  disposeCurrentMapWorld();
  applyGraphicsQuality();

  if (typeof BRMaps !== 'undefined' && typeof BRMaps.buildMap3D === 'function') {
    const built = BRMaps.buildMap3D(scene, grid, safeId, safeSeed, { lowGraphics: !!userSettings.lowLatency }) || {};
    worldGroup = built.worldGroup || null;
    cageBarsGroup = built.cageBarsGroup || null;
    cageBarMat = built.cageBarMat || null;
    jailRing = built.jailRing || null;
    activeMapGridUpper = built.gridUpper || null;
    activeMapStairs = Array.isArray(built.stairs) ? built.stairs : [];
    activeMapRooms = Array.isArray(built.rooms) ? built.rooms : [];
    activeMapPropColliders = Array.isArray(built.propColliders) ? built.propColliders : [];
    lastMapBuildStats = {
      mapId: built.mapId || safeId,
      seed: built.seed || safeSeed,
      workingLights: built.workingLights || 0,
      deadLights: built.deadLights || 0,
      flickeringLights: built.flickeringLights || 0,
      propCount: built.propCount || 0,
      propColliderCount: activeMapPropColliders.length,
      stairCount: built.stairCount || activeMapStairs.length,
      roomCount: built.roomCount || activeMapRooms.length
    };
  }

  const meta = getMapMeta(safeId);
  const cx = (CENTER_TILE + 0.5) * 4;
  centerLight.color.setHex(meta.centerLightColor != null ? meta.centerLightColor : 0xffdf6b);
  centerLight.intensity = meta.centerLightIntensity != null ? meta.centerLightIntensity : 1.4;
  centerLight.distance = (safeId === 'level36') ? 18 : 24;
  centerLight.position.set(cx, meta.centerLightY != null ? meta.centerLightY : 3.0, cx);

  rebuildMinimapBase(grid, safeId, activeMapGridUpper, activeMapStairs, activeMapPropColliders);
  updateHudMapBadge(safeId);
}

const groundItemMeshes = {}, activeFlashBeams = [], activeBlasters3D = [], activeShadeSouls3D = [], activeVoidBursts3D = [], activeTotemBursts3D = [], activeWebShots3D = [], activeWebSplats3D = [], activeWebTethers3D = [], playerMeshes = {};
let luckyBlockMesh = null;

// Hào quang Totem Bất Tử 3D (chỉ dùng MeshBasicMaterial phát sáng, KHÔNG thêm PointLight!)
function createTotemAuraGroup() {
  const grp = new THREE.Group();
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0xfde047, transparent: true, opacity: 0.78, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending
  });
  const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.64, 24), outerMat);
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.y = 0.07;
  grp.add(outerRing);

  const innerMat = new THREE.MeshBasicMaterial({
    color: 0x10b981, transparent: true, opacity: 0.70, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending
  });
  const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.40, 20), innerMat);
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.10;
  grp.add(innerRing);

  const sparks = [];
  const sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  for (let i = 0; i < 8; i++) {
    const isEmerald = (i % 2 === 1);
    const spMat = new THREE.MeshBasicMaterial({
      color: isEmerald ? 0x10b981 : 0xfde047,
      transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending
    });
    const sp = new THREE.Mesh(sparkGeo, spMat);
    sp.userData = {
      baseAng: (i / 8) * Math.PI * 2,
      rad: 0.56 + (i % 2) * 0.14,
      baseY: 0.35 + (i % 4) * 0.34,
      phase: i * 0.9
    };
    grp.add(sp);
    sparks.push(sp);
  }
  grp.visible = false;
  grp.userData = { outerRing, outerMat, innerRing, innerMat, sparks };
  return grp;
}

// Vụ nổ hạt vàng-ngọc 3D khi Totem Bất Tử kích hoạt (0 PointLight)
function spawnTotemBurst3D(x, y, z = 0) {
  const floorY = getFloorHeight3D(z, currentMapId);
  const grp = new THREE.Group();
  grp.position.set(x * WORLD_SCALE, 0.15 + floorY, y * WORLD_SCALE);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xfde047, transparent: true, opacity: 0.92, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.65, 24), ringMat);
  ring.rotation.x = -Math.PI / 2;
  grp.add(ring);

  const emRingMat = new THREE.MeshBasicMaterial({
    color: 0x10b981, transparent: true, opacity: 0.85, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending
  });
  const emRing = new THREE.Mesh(new THREE.RingGeometry(0.20, 0.42, 20), emRingMat);
  emRing.rotation.x = -Math.PI / 2;
  emRing.position.y = 0.08;
  grp.add(emRing);

  const particles = [];
  const pGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  for (let i = 0; i < 12; i++) {
    const isEm = (i % 3 === 0);
    const pMat = new THREE.MeshBasicMaterial({
      color: isEm ? 0x10b981 : 0xfef08a,
      transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending
    });
    const m = new THREE.Mesh(pGeo, pMat);
    const ang = (i / 12) * Math.PI * 2;
    const spd = 1.4 + (i % 3) * 0.55;
    m.userData = { vx: Math.cos(ang) * spd, vy: 1.6 + (i % 4) * 0.45, vz: Math.sin(ang) * spd };
    m.position.set(0, 0.9, 0);
    grp.add(m);
    particles.push(m);
  }
  scene.add(grp);
  activeTotemBursts3D.push({ grp, ring, ringMat, emRing, emRingMat, particles, elapsed: 0, duration: 1.0 });
}

function createGroundItemMesh() {
  const grp = new THREE.Group();
  const fl = createFlashlightMesh(1.55); fl.position.y = 0.65; fl.rotation.x = 0.25; grp.add(fl);
  const glowRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.68, 20), new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.82 }));
  glowRing.rotation.x = -Math.PI / 2; glowRing.position.y = 0.05; grp.add(glowRing);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.45, 1.8, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
  beam.position.y = 0.9; grp.add(beam);
  grp.userData = { fl }; return grp;
}

function spawnFlashBeamEffect(x, y, yaw, z = 0) {
  const fxZ = Number(z) || 0;
  const floorY = getFloorHeight3D(fxZ, currentMapId);
  const length = FLASH_RANGE * WORLD_SCALE;
  const radius = Math.tan(FLASH_HALF_ANGLE) * length * 0.68;
  const geo = new THREE.ConeGeometry(radius, length, 22, 1, true);
  geo.translate(0, -length / 2, 0); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffe8, transparent: true, opacity: 0.56, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const cone = new THREE.Mesh(geo, mat); cone.position.set(x * WORLD_SCALE, 1.42 + floorY, y * WORLD_SCALE); cone.rotation.y = yaw; scene.add(cone);
  const initScale = getSameFloorLightScale(fxZ, localPlayer.initialized ? (localPlayer.z || 0) : 0);
  const lightSlot = acquireFxLight(0xffffff, 3.6 * initScale, Math.max(26, length * 1.15));
  lightSlot.light.position.set((x - Math.sin(yaw) * 65) * WORLD_SCALE, 1.65 + floorY, (y - Math.cos(yaw) * 65) * WORLD_SCALE);
  activeFlashBeams.push({ mesh: cone, lightSlot, z: fxZ, life: 0.72, maxLife: 0.72 });
}

function spawnGasterBlaster3D(x, y, yaw, beamDist, chargeSec, beamSec, z = 0) {
  const fxZ = Number(z) || 0;
  const floorY = getFloorHeight3D(fxZ, currentMapId);
  const beamWorldLen = Math.max(1.5, beamDist * WORLD_SCALE);
  const mesh = createGasterBlasterMesh(beamWorldLen);
  mesh.position.set(x * WORLD_SCALE, 1.92 + floorY, y * WORLD_SCALE);
  mesh.rotation.y = yaw;
  mesh.scale.set(0.15, 0.15, 0.15);
  scene.add(mesh);

  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const initScale = getSameFloorLightScale(fxZ, localPlayer.initialized ? (localPlayer.z || 0) : 0);
  const lightSlot = acquireFxLight(0x38bdf8, 1.5 * initScale, 32);
  lightSlot.light.position.set(x * WORLD_SCALE + fx * 1.2, 1.92 + floorY, y * WORLD_SCALE + fz * 1.2);

  // Tính âm lượng theo khoảng cách tới đầu xương / đường tia laser (gần nghe cực đã, xa nhỏ dần)
  let vol = 0.96;
  if (localPlayer.initialized) {
    const dSkull = Math.hypot(localPlayer.x - x, localPlayer.y - y);
    const dLine = distPointToBeam(localPlayer.x, localPlayer.y, x, y, yaw, beamDist);
    const nearest = Math.min(dSkull, dLine) + Math.abs((localPlayer.z || 0) - fxZ) * 220;
    vol = Math.max(0.32, Math.min(1.0, 1.0 - (nearest / 1450) * 0.68));
  }
  playGasterBlasterSound(vol);

  activeBlasters3D.push({
    mesh,
    lightSlot,
    z: fxZ,
    baseX: x * WORLD_SCALE,
    baseY: 1.92 + floorY,
    baseZ: y * WORLD_SCALE,
    yaw,
    elapsed: 0,
    chargeSec: chargeSec || BLASTER_CHARGE_SEC,
    beamSec: beamSec || BLASTER_BEAM_SEC,
    beamShown: false
  });
}

function spawnShadeSoul3D(x, y, yaw, range, speed, z = 0) {
  const fxZ = Number(z) || 0;
  const floorY = getFloorHeight3D(fxZ, currentMapId);
  const r = range || SHADE_SOUL_RANGE;
  const spd = speed || SHADE_SOUL_SPEED;
  const initScale = getSameFloorLightScale(fxZ, localPlayer.initialized ? (localPlayer.z || 0) : 0);

  // 1. Hiệu ứng vòng nổ Hư Không đen-tím tại điểm phóng (giống ảnh mẫu)
  const burstMesh = createShadeSoulBurstMesh();
  burstMesh.position.set(x * WORLD_SCALE, 1.48 + floorY, y * WORLD_SCALE);
  burstMesh.rotation.y = yaw;
  burstMesh.scale.set(0.35, 0.35, 0.35);
  scene.add(burstMesh);
  const burstLightSlot = acquireFxLight(0xa78bfa, 3.6 * initScale, 22);
  burstLightSlot.light.position.set(x * WORLD_SCALE, 1.48 + floorY, y * WORLD_SCALE);
  activeVoidBursts3D.push({ mesh: burstMesh, lightSlot: burstLightSlot, z: fxZ, elapsed: 0, duration: 0.42 });

  // 2. Tinh linh Hư Không Shade Soul lao thẳng siêu xa xuyên tường
  const mesh = createShadeSoulMesh();
  mesh.position.set(x * WORLD_SCALE, 1.48 + floorY, y * WORLD_SCALE);
  mesh.rotation.y = yaw;
  mesh.scale.set(0.45, 0.45, 0.45);
  scene.add(mesh);
  const soulLightSlot = acquireFxLight(0x8b6dff, 3.2 * initScale, 28);
  soulLightSlot.light.position.set(x * WORLD_SCALE, 1.48 + floorY, y * WORLD_SCALE);

  // Tính âm lượng theo khoảng cách gần nhất tới đường bay Shade Soul
  let vol = 0.96;
  if (localPlayer.initialized) {
    const dStart = Math.hypot(localPlayer.x - x, localPlayer.y - y);
    const dLine = distPointToBeam(localPlayer.x, localPlayer.y, x, y, yaw, r);
    const nearest = Math.min(dStart, dLine) + Math.abs((localPlayer.z || 0) - fxZ) * 220;
    vol = Math.max(0.32, Math.min(1.0, 1.0 - (nearest / 1450) * 0.68));
  }
  playShadeSoulSound(vol);

  activeShadeSouls3D.push({
    mesh,
    lightSlot: soulLightSlot,
    z: fxZ,
    startX: x,
    startY: y,
    baseY: 1.48 + floorY,
    yaw,
    traveled: 0,
    range: r,
    speed: spd,
    elapsed: 0
  });
}

function spawnWebShot3D(id, x, y, yaw, range, speed, z = 0) {
  const fxZ = Number(z) || 0;
  const floorY = getFloorHeight3D(fxZ, currentMapId);
  const mesh = createWebShotMesh();
  mesh.position.set(x * WORLD_SCALE, 1.32 + floorY, y * WORLD_SCALE);
  mesh.rotation.y = yaw;
  scene.add(mesh);
  let vol = 0.92;
  if (localPlayer.initialized) {
    const d = Math.hypot(localPlayer.x - x, localPlayer.y - y) + Math.abs((localPlayer.z || 0) - fxZ) * 220;
    vol = Math.max(0.28, Math.min(1.0, 1.0 - (d / 1200) * 0.72));
  }
  playSpiderWebSound(vol, false);
  activeWebShots3D.push({
    id, mesh, z: fxZ,
    startX: x, startY: y, x, y,
    baseY: 1.32 + floorY,
    yaw,
    traveled: 0,
    range: range || WEB_SHOT_RANGE,
    speed: speed || WEB_SHOT_SPEED,
    elapsed: 0
  });
}

function spawnWebSplat3D(x, y, z = 0, yaw = 0, duration = 1.15) {
  const fxZ = Number(z) || 0;
  const floorY = getFloorHeight3D(fxZ, currentMapId);
  const mesh = createWebSplatMesh();
  // Đẩy nhẹ ra khỏi tường theo hướng ngược yaw để không z-fight
  const ox = Math.sin(yaw) * 0.08, oz = Math.cos(yaw) * 0.08;
  mesh.position.set(x * WORLD_SCALE + ox, 1.25 + floorY, y * WORLD_SCALE + oz);
  mesh.rotation.y = yaw;
  scene.add(mesh);
  activeWebSplats3D.push({ mesh, elapsed: 0, duration });
}

function spawnWebTether3D(mode, fromId, targetId, anchorX, anchorY, z = 0, duration = 0.5) {
  const fxZ = Number(z) || 0;
  const floorY = getFloorHeight3D(fxZ, currentMapId);
  const mesh = createWebTetherMesh();
  scene.add(mesh);
  let splat = null;
  if (mode === 'grappleWall' && typeof anchorX === 'number' && typeof anchorY === 'number') {
    splat = createWebSplatMesh();
    splat.position.set(anchorX * WORLD_SCALE, 1.28 + floorY, anchorY * WORLD_SCALE);
    splat.lookAt(camera.position);
    scene.add(splat);
  }
  let vol = 0.95;
  if (localPlayer.initialized) {
    const d = Math.hypot(localPlayer.x - (anchorX || localPlayer.x), localPlayer.y - (anchorY || localPlayer.y));
    vol = Math.max(0.32, Math.min(1.0, 1.0 - (d / 1200) * 0.65));
  }
  playSpiderWebSound(vol, true);
  activeWebTethers3D.push({
    mode, fromId, targetId: targetId || null,
    anchorX: anchorX || 0, anchorY: anchorY || 0,
    z: fxZ, floorY, mesh, splat,
    elapsed: 0, duration: Math.max(0.2, duration || 0.45)
  });
}

function syncPlayerMesh3D(p) {
  const existing = playerMeshes[p.id];
  const secChar = p.secretChar || (p.sansActive ? 'sans' : (p.knightActive ? 'knight' : null));
  const needRebuild = !existing || existing.skin !== p.skin || existing.hat !== p.hat || existing.role !== p.role || existing.secretChar !== secChar;
  if (needRebuild) {
    if (existing) {
      disposeCharacterMesh(existing.mesh);
      disposeNameTag(existing.nameTag);
      scene.remove(existing.mesh);
    }
    const charMesh = buildCharacterMesh(getSkinInfo(p.skin).hex, p.hat, p.role === 'seeker', true, secChar, p.skin);
    charMesh.traverse(o => { if (o.isMesh && !(o.userData && o.userData.__xray)) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(charMesh);
    playerMeshes[p.id] = { mesh: charMesh, skin: p.skin, hat: p.hat, role: p.role, secretChar: secChar, tagKey: '', nameTag: null };
  }
  const entry = playerMeshes[p.id];
  const lockSec = p.status === 'jailed' ? Math.ceil(p.lockTimer || 0) : 0;
  const blindSec = p.blindTimer > 0 ? Math.ceil(p.blindTimer) : 0;
  const stunSec = p.stunTimer > 0 ? Math.ceil(p.stunTimer) : 0;
  const totemSec = (p.totemTimer || 0) > 0 ? Math.ceil(p.totemTimer) : 0;
  const hearts = (typeof p.hearts === 'number') ? p.hearts : HIDER_MAX_HEARTS;
  const tagKey = `${p.status}|${lockSec}|${blindSec}|${stunSec}|${totemSec}|${p.stunSource || ''}|${p.grace ? 1 : 0}|${hearts}|${secChar || ''}`;
  if (entry.tagKey !== tagKey) {
    entry.tagKey = tagKey;
    if (entry.nameTag) { entry.mesh.remove(entry.nameTag); disposeNameTag(entry.nameTag); }
    let label = `${p.name} [${hearts}❤️]`, color = hearts <= 1 ? '#fda4af' : '#ffffff';
    const stunCol = p.stunSource === 'knight' ? '#c4b5fd' : (p.stunSource === 'trap' ? '#fb7185' : (p.stunSource === 'web' ? '#f1f5f9' : '#38bdf8'));
    if (p.role === 'seeker') {
      if (stunSec > 0) { label = p.stunSource === 'web' ? `[🕸️ TRÓI TƠ ${stunSec}s] ${p.name}` : `[⚡ CHOÁNG ${stunSec}s] ${p.name}`; color = stunCol; }
      else if (blindSec > 0) { label = `[⚡ CHÓI ${blindSec}s] ${p.name}`; color = '#fde047'; }
      else { label = `[BẮT] ${p.name}`; color = (secChar === 'sans' ? '#38bdf8' : (secChar === 'knight' ? '#c4b5fd' : '#ff6b6b')); }
    }
    else if (p.status === 'jailed') { label = lockSec > 0 ? `[KHÓA ${lockSec}s · ${hearts}❤️] ${p.name}` : `[CỨU! · ${hearts}❤️] ${p.name}`; color = lockSec > 0 ? '#ff9f1c' : '#4ade80'; }
    else if (totemSec > 0) { label = `[✨ BẤT TỬ ${totemSec}s · ${hearts}❤️] ${p.name}`; color = '#fde047'; }
    else if (stunSec > 0) { label = p.stunSource === 'trap' ? `[🪤 MẮC BẪY ${stunSec}s] ${p.name}` : (p.stunSource === 'web' ? `[🕸️ TRÓI TƠ ${stunSec}s] ${p.name}` : `[⚡ CHOÁNG ${stunSec}s] ${p.name}`); color = stunCol; }
    else if (p.grace) { label = `[MIỄN NHIỄM · ${hearts}❤️] ${p.name}`; color = '#38bdf8'; }
    entry.nameTag = createNameTagSprite(label, color); entry.nameTag.visible = false; entry.mesh.add(entry.nameTag);
  }
  if (entry.mesh.userData.handItem) entry.mesh.userData.handItem.visible = !!(p.hasItem && p.status === 'alive');
  return entry;
}

let hostNetSession = null, guestNetSession = null, isHost = false, myId = null, currentRoomCode = null;
let hostRoom = null, hostLoopHandle = null, botCounter = 0, itemUidCounter = 0, trapUidCounter = 0;

let configuredDuration = 180, gamePhase = 'lobby', gameTimer = 0;
let isFinalMinute = false, xrayActive = false, xrayCountdown = 0;
let renderPlayers = [], renderItems = [], renderLuckyBlock = null, renderActiveEvent = null, renderTraps = []; const smoothPlayers = {};
let localPlayer = {
  x: 0, y: 0, z: 0, vx: 0, vy: 0, tpSeq: -1, initialized: false,
  moving: false, lastSentMoving: false, lastSentVx: 0, lastSentVy: 0,
  lastSentDirX: 0, lastSentDirY: 0, lastKeyMask: 0, lastEdgeSendMs: 0,
  lastCatchCheckMs: 0, stoppedAtMs: 0, wasInMysteryRoom: false,
  desyncSinceMs: 0, lastPickupCheckMs: 0, localFlashPendingUntilMs: 0
};
let lastPosSendMs = 0, lastLocalFlashMs = 0, swipeTipTimer = null, hudDirty = false, lastReqMapMs = 0, currentVisualMood = 'normal', currentVisualMoodKey = '';

// Valorant / Source-Engine Snapshot Interpolation Clock (slews <= ±2ms/frame)
const interpClock = {
  initialized: false,
  hasBracketed: false,
  renderServerTime: 0,
  currentDelayMs: 75,
  targetDelayMs: 75,
  envOffset: 0,
  localJitterMs: 0,
  lastRxLocalMs: 0,
  lastRxSt: 0
};

function resetInterpClock() {
  interpClock.initialized = false;
  interpClock.hasBracketed = false;
  interpClock.renderServerTime = 0;
  interpClock.currentDelayMs = isHost ? 52 : 95;
  interpClock.targetDelayMs = interpClock.currentDelayMs;
  interpClock.envOffset = 0;
  interpClock.localJitterMs = 0;
  interpClock.lastRxLocalMs = 0;
  interpClock.lastRxSt = 0;
}

function getClientServerNow() {
  if (isHost) {
    return (hostNetSession && hostNetSession.getServerNow) ? hostNetSession.getServerNow() : Math.round(performance.now());
  }
  if (guestNetSession && guestNetSession.getServerNow) {
    return guestNetSession.getServerNow();
  }
  return Math.round(performance.now());
}

function getLocalViewTime() {
  if (isHost) return getClientServerNow();
  if (interpClock.initialized && Number.isFinite(interpClock.renderServerTime)) {
    return Math.round(interpClock.renderServerTime);
  }
  return getClientServerNow();
}

function computeTargetInterpDelayMs() {
  if (isHost) return 52;
  const mode = (guestNetSession && guestNetSession.getMode) ? guestNetSession.getMode() : 'relay';
  const netJitter = (guestNetSession && guestNetSession.getJitterMs) ? (guestNetSession.getJitterMs() || 0) : 0;
  const effJitter = Math.max(netJitter, interpClock.localJitterMs || 0);
  if (mode === 'p2p' || mode === 'peerjs') {
    return Math.max(55, Math.min(80, 55 + effJitter * 1.25));
  }
  return Math.max(95, Math.min(165, 95 + effJitter * 1.4));
}

function updateInterpArrival(pktSt, nowRx) {
  if (typeof pktSt !== 'number' || Number.isNaN(pktSt)) return;
  if (interpClock.lastRxLocalMs > 0 && pktSt > interpClock.lastRxSt) {
    const transitDiff = (nowRx - interpClock.lastRxLocalMs) - (pktSt - interpClock.lastRxSt);
    const d = Math.abs(transitDiff);
    interpClock.localJitterMs = interpClock.localJitterMs + (Math.min(250, d) - interpClock.localJitterMs) / 16;
  }
  interpClock.lastRxLocalMs = nowRx;
  interpClock.lastRxSt = Math.max(interpClock.lastRxSt || 0, pktSt);

  const sampleOffset = pktSt - nowRx;
  if (!interpClock.initialized) {
    interpClock.envOffset = sampleOffset;
    interpClock.currentDelayMs = computeTargetInterpDelayMs();
    interpClock.targetDelayMs = interpClock.currentDelayMs;
    interpClock.renderServerTime = pktSt - interpClock.currentDelayMs;
    interpClock.initialized = true;
    interpClock.hasBracketed = false;
  } else {
    const diff = sampleOffset - interpClock.envOffset;
    if (Math.abs(diff) > 900) {
      interpClock.envOffset = sampleOffset;
      interpClock.renderServerTime = pktSt - interpClock.currentDelayMs;
      interpClock.hasBracketed = false;
    } else if (diff > 0) {
      interpClock.envOffset += diff * 0.35;
    } else {
      interpClock.envOffset += diff * 0.03;
    }
  }
}

function advanceInterpClock(now, dtMs) {
  const targetDelay = computeTargetInterpDelayMs();
  interpClock.targetDelayMs = targetDelay;
  const delayDelta = targetDelay - interpClock.currentDelayMs;
  interpClock.currentDelayMs += Math.max(-0.8, Math.min(0.8, delayDelta * 0.08));

  if (!interpClock.initialized) {
    interpClock.renderServerTime = getClientServerNow() - interpClock.currentDelayMs;
    return interpClock.renderServerTime;
  }

  const latestExpectedSt = now + interpClock.envOffset;
  const desiredRenderTime = latestExpectedSt - interpClock.currentDelayMs;
  const naturalNext = interpClock.renderServerTime + dtMs;
  const err = desiredRenderTime - naturalNext;
  if (Math.abs(err) > 500) {
    interpClock.renderServerTime = desiredRenderTime;
  } else {
    // Slew gently at most ±2ms/frame (and <= 25% of dtMs so playback never reverses on 240Hz)
    const maxSlew = Math.min(2.0, Math.max(0.5, dtMs * 0.25));
    const slew = Math.max(-maxSlew, Math.min(maxSlew, err * 0.12));
    interpClock.renderServerTime = naturalNext + slew;
  }
  return interpClock.renderServerTime;
}

function sampleRemotePlayerInterp(p, sp, renderT, dt) {
  const snaps = sp.snapshots;
  if (!snaps || snaps.length === 0) {
    return { x: p.x, y: p.y, z: p.z || 0, yaw: p.yaw, extrapolating: false };
  }

  // Startup catch-up if an initial burst already bracketed desired renderT
  if (!interpClock.hasBracketed && snaps.length >= 2) {
    if (renderT < snaps[0].st && snaps[snaps.length - 1].st >= snaps[0].st + 20) {
      const targetStart = Math.max(snaps[0].st, snaps[snaps.length - 1].st - interpClock.currentDelayMs);
      if (targetStart > renderT) {
        interpClock.renderServerTime = targetStart;
        renderT = targetStart;
      }
    }
    if (renderT >= snaps[0].st) interpClock.hasBracketed = true;
  }

  let ix = p.x, iy = p.y, iz = p.z || 0, iyaw = p.yaw, extrapolating = false;

  if (snaps.length === 1 || renderT <= snaps[0].st) {
    const s0 = snaps[0];
    ix = s0.x; iy = s0.y; iz = s0.z || 0; iyaw = s0.yaw;
  } else {
    const last = snaps[snaps.length - 1];
    if (renderT <= last.st) {
      // Find bracketing pair A.st <= renderT <= B.st
      let idx = snaps.length - 1;
      while (idx > 1 && snaps[idx - 1].st > renderT) idx--;
      const A = snaps[idx - 1];
      const B = snaps[idx];
      const spanMs = Math.max(1, B.st - A.st);
      const u = Math.max(0, Math.min(1, (renderT - A.st) / spanMs));
      const dtSec = spanMs / 1000;
      const dx = B.x - A.x, dy = B.y - A.y;
      const chord = Math.hypot(dx, dy);
      iz = (A.z || 0) + ((B.z || 0) - (A.z || 0)) * u;

      if (dtSec > 0.22 || chord < 0.5) {
        ix = A.x + dx * u;
        iy = A.y + dy * u;
      } else {
        // Hermite cubic spline with tangent clamping to prevent corner overshoot
        const maxTan = Math.max(chord * 1.45, 2.0);
        let m0x = (A.vx || 0) * dtSec, m0y = (A.vy || 0) * dtSec;
        const m0Len = Math.hypot(m0x, m0y);
        if (m0Len > maxTan) { m0x = (m0x / m0Len) * maxTan; m0y = (m0y / m0Len) * maxTan; }

        let m1x = (B.vx || 0) * dtSec, m1y = (B.vy || 0) * dtSec;
        const m1Len = Math.hypot(m1x, m1y);
        if (m1Len > maxTan) { m1x = (m1x / m1Len) * maxTan; m1y = (m1y / m1Len) * maxTan; }

        const u2 = u * u, u3 = u2 * u;
        const h00 = 2 * u3 - 3 * u2 + 1;
        const h10 = u3 - 2 * u2 + u;
        const h01 = -2 * u3 + 3 * u2;
        const h11 = u3 - u2;
        ix = h00 * A.x + h10 * m0x + h01 * B.x + h11 * m1x;
        iy = h00 * A.y + h10 * m0y + h01 * B.y + h11 * m1y;
        if (!p.inMysteryRoom && collidesWithMap(ix, iy, PLAYER_RADIUS - 2, gamePhase, p, getFloorIndexFromZ(iz))) {
          ix = A.x + dx * u;
          iy = A.y + dy * u;
        }
      }

      let dyaw = B.yaw - A.yaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      iyaw = A.yaw + dyaw * u;
    } else {
      // Temporary packet gap exceeded buffer: wall-safe damped extrapolation capped at 140ms
      extrapolating = true;
      const extraMs = Math.min(140, renderT - last.st);
      const extraSec = extraMs / 1000;
      const dampedSec = extraSec * (1 - 0.35 * (extraMs / 140));
      if (last.moving && !p.inMysteryRoom && (last.vx || last.vy)) {
        const ex = extrapolateWithCollision(last.x, last.y, last.vx, last.vy, dampedSec, gamePhase, p);
        ix = ex.x; iy = ex.y;
      } else {
        ix = last.x; iy = last.y;
      }
      iz = last.z || 0;
      if (!p.inMysteryRoom && activeMapGridUpper && activeMapStairs.length > 0 && typeof BRMaps !== 'undefined' && typeof BRMaps.getStairElevation === 'function') {
        const szEx = BRMaps.getStairElevation(ix, iy, activeMapStairs);
        if (szEx !== null && isFinite(szEx)) iz = szEx;
      }
      iyaw = last.yaw;
    }
  }

  // Prune old snapshots while keeping at least 1 sample <= renderT and newest 2 samples
  while (snaps.length > 3 && snaps[1].st <= renderT && (renderT - snaps[0].st > 900)) {
    snaps.shift();
  }

  // Smooth error blending when transitioning out of extrapolation or on minor corrections
  if (Math.hypot(ix - sp.x, iy - sp.y) > 220) {
    sp.x = ix; sp.y = iy; sp.z = iz;
    sp.errX = 0; sp.errY = 0;
    sp.lastExtrapolating = extrapolating;
  } else {
    if (sp.lastExtrapolating && !extrapolating) {
      sp.errX = sp.x - ix;
      sp.errY = sp.y - iy;
      sp.lastExtrapolating = false;
    } else if (extrapolating) {
      sp.lastExtrapolating = true;
      const exAlpha = 1 - Math.exp(-26 * dt);
      sp.x += (ix - sp.x) * exAlpha;
      sp.y += (iy - sp.y) * exAlpha;
      sp.errX = 0; sp.errY = 0;
    }
    if (!extrapolating) {
      const errDecay = Math.exp(-16 * dt);
      sp.errX = (sp.errX || 0) * errDecay;
      sp.errY = (sp.errY || 0) * errDecay;
      if (Math.hypot(sp.errX, sp.errY) < 0.25) { sp.errX = 0; sp.errY = 0; }
      sp.x = ix + sp.errX;
      sp.y = iy + sp.errY;
    }
    const zAlpha = 1 - Math.exp(-24 * dt);
    sp.z = (typeof sp.z === 'number') ? (sp.z + (iz - sp.z) * zAlpha) : iz;
  }

  let dyaw = iyaw - sp.yaw;
  while (dyaw > Math.PI) dyaw -= Math.PI * 2;
  while (dyaw < -Math.PI) dyaw += Math.PI * 2;
  sp.yaw += dyaw * (1 - Math.exp(-26 * dt));
  return { x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, extrapolating };
}

const menuScreen = document.getElementById('menu-screen');
const lobbyScreen = document.getElementById('lobby-screen');
const gameScreen = document.getElementById('game-screen');
const nameInput = document.getElementById('player-name');
const roomCodeInput = document.getElementById('room-code-input');
const menuError = document.getElementById('menu-error');
const lobbyError = document.getElementById('lobby-error');
const btnCreate = document.getElementById('btn-create');
const btnJoin = document.getElementById('btn-join');
const lobbyCodeEl = document.getElementById('lobby-room-code');
const lobbyNetStatus = document.getElementById('lobby-net-status');
const lobbyNetMode = document.getElementById('lobby-net-mode');
const btnDurMinus = document.getElementById('btn-dur-minus');
const btnDurPlus = document.getElementById('btn-dur-plus');
const durationDisplay = document.getElementById('duration-display');
const playerCountEl = document.getElementById('player-count');
const playerListEl = document.getElementById('player-list');
const hostBotControls = document.getElementById('host-bot-controls');
const btnStartGame = document.getElementById('btn-start-game');
const waitingHostText = document.getElementById('waiting-host-text');
const hudRole = document.getElementById('hud-role');
const hudHearts = document.getElementById('hud-hearts');
const hudTimer = document.getElementById('hud-timer');
const hudStats = document.getElementById('hud-stats');
const hudMapBadge = document.getElementById('hud-map-badge');
const hudNetPing = document.getElementById('hud-net-ping');
const hudItemBadge = document.getElementById('hud-item-badge');
const hudXrayBadge = document.getElementById('hud-xray-badge');
const blindOverlay = document.getElementById('blind-overlay');
const blindCountdown = document.getElementById('blind-countdown');
const hudBlasterBadge = document.getElementById('hud-blaster-badge');
const hudShadeBadge = document.getElementById('hud-shade-badge');
const hudWebShotBadge = document.getElementById('hud-webshot-badge');
const hudWebPullBadge = document.getElementById('hud-webpull-badge');
const hudBoostBadge = document.getElementById('hud-boost-badge');
const hudLuckyBadge = document.getElementById('hud-lucky-badge');
const hudEventBadge = document.getElementById('hud-event-badge');
const hudCloakBadge = document.getElementById('hud-cloak-badge');
const hudTotemBadge = document.getElementById('hud-totem-badge');
const hudTotemText = document.getElementById('hud-totem-text');
const stunOverlay = document.getElementById('stun-overlay');
const stunTitle = document.getElementById('stun-title');
const stunCountdown = document.getElementById('stun-countdown');
const caughtVignette = document.getElementById('caught-vignette');
const xrayVignette = document.getElementById('xray-vignette');
const boostVignette = document.getElementById('boost-vignette');
const seekerInvisVignette = document.getElementById('seeker-invis-vignette');
const luckyVignette = document.getElementById('lucky-vignette');
const blackoutVignette = document.getElementById('blackout-vignette');
const cloakVignette = document.getElementById('cloak-vignette');
const mysteryVignette = document.getElementById('mystery-vignette');
const totemVignette = document.getElementById('totem-vignette');
const totemPopOverlay = document.getElementById('totem-pop-overlay');
let totemPopTimer = null;

function triggerTotemPopOverlay() {
  if (!totemPopOverlay) return;
  if (totemPopTimer) { clearTimeout(totemPopTimer); totemPopTimer = null; }
  totemPopOverlay.classList.remove('active');
  totemPopOverlay.classList.remove('hidden');
  void totemPopOverlay.offsetWidth;
  totemPopOverlay.classList.add('active');
  totemPopTimer = setTimeout(() => {
    totemPopOverlay.classList.remove('active');
    totemPopOverlay.classList.add('hidden');
    totemPopTimer = null;
  }, 1350);
}
const minimapOffline = document.getElementById('minimap-offline');
const minimapFloorPill = document.getElementById('minimap-floor-pill');
const seekerSkillPicker = document.getElementById('seeker-skill-picker');
const sspCountdown = document.getElementById('ssp-countdown');
const sspCards = Array.from(document.querySelectorAll('.ssp-card'));

// Đồng bộ thông số hiển thị trên bảng chọn kỹ năng theo config.js
sspCards.forEach(card => {
  const sk = card.dataset.skill;
  const descEl = card.querySelector('.ssp-desc');
  if (descEl) {
    if (sk === 'boost') descEl.textContent = `Tăng tốc ${SEEKER_BOOST_DURATION}s • Hồi ${SEEKER_BOOST_COOLDOWN}s`;
    else if (sk === 'invis') descEl.textContent = `Ẩn thân ${SEEKER_INVIS_DURATION}s • Hồi ${SEEKER_INVIS_COOLDOWN}s`;
    else if (sk === 'trap') descEl.textContent = `${SEEKER_TRAP_MAX_COUNT} bẫy ẩn • Choáng ${SEEKER_TRAP_STUN_SEC}s + Lộ vị trí`;
    else if (sk === 'xray') descEl.textContent = `Thấy mọi người ${SEEKER_XRAY_DURATION}s • Hồi ${SEEKER_XRAY_COOLDOWN}s`;
  }
  const onPick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    sendSelectSeekerSkill(sk);
  };
  card.addEventListener('touchstart', onPick, { passive: false });
  card.addEventListener('click', onPick);
});
const pcLockHint = document.getElementById('pc-lock-hint');
const mobileSwipeTip = document.getElementById('mobile-swipe-tip');
const toastContainer = document.getElementById('toast-container');
const rescuePrompt = document.getElementById('rescue-prompt');
const interactPrompt = document.getElementById('interact-prompt');
const cloakPrompt = document.getElementById('cloak-prompt');
const flashPrompt = document.getElementById('flash-prompt');
const blasterPrompt = document.getElementById('blaster-prompt');
const shadePrompt = document.getElementById('shade-prompt');
const webShotPrompt = document.getElementById('webshot-prompt');
const webPullPrompt = document.getElementById('webpull-prompt');
const boostPrompt = document.getElementById('boost-prompt');
const mobileControls = document.getElementById('mobile-controls');
const btnMobileRescue = document.getElementById('btn-mobile-rescue');
const btnMobileInteract = document.getElementById('btn-mobile-interact');
const btnMobileCloak = document.getElementById('btn-mobile-cloak');
const btnMobileFlash = document.getElementById('btn-mobile-flash');
const btnMobileBlaster = document.getElementById('btn-mobile-blaster');
const btnMobileShade = document.getElementById('btn-mobile-shade');
const btnMobileWeb = document.getElementById('btn-mobile-web');
const btnMobileWebPull = document.getElementById('btn-mobile-webpull');
const btnMobileBoost = document.getElementById('btn-mobile-boost');
const endOverlay = document.getElementById('end-overlay');
const endPersonalTitle = document.getElementById('end-personal-title');
const endPersonalSub = document.getElementById('end-personal-sub');
const endResultsList = document.getElementById('end-results-list');
const btnBackLobby = document.getElementById('btn-back-lobby');
const endWaitHost = document.getElementById('end-wait-host');
const minimapCanvas = document.getElementById('minimap-canvas');
const mctx = minimapCanvas.getContext('2d');

// Chỉ mở khóa nhân vật ẩn khi nhập đúng tên bí mật ("sans" hoặc "knight")
nameInput.addEventListener('input', () => {
  const detected = detectSecretCharFromName(nameInput.value);
  setSecretCharState(detected, !!detected && detected !== activeSecretChar);
});

function showScreen(sc) {
  [menuScreen, lobbyScreen, gameScreen].forEach(s => s.classList.remove('active'));
  sc.classList.add('active');
  if (sc !== gameScreen && document.pointerLockElement) document.exitPointerLock();
  if (sc === menuScreen) {
    disposeCurrentMapWorld();
    if (hudMapBadge) setElClass(hudMapBadge, 'hidden', true);
  }
  if (sc === menuScreen || sc === lobbyScreen) {
    stopGameBgm();
    startLobbyBgm(false);
  } else if (sc === gameScreen) {
    stopLobbyBgm();
  }
}
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
function showToast(message, style = 'info') {
  while (toastContainer.children.length >= 3) toastContainer.firstElementChild.remove();
  const el = document.createElement('div'); el.className = `toast ${style}`; el.textContent = message;
  toastContainer.appendChild(el); setTimeout(() => el.remove(), 4200);
}
function showTemporarySwipeTip() {
  if (!isTouchDevice) return; clearTimeout(swipeTipTimer);
  mobileSwipeTip.classList.remove('hidden'); mobileSwipeTip.style.opacity = '1';
  swipeTipTimer = setTimeout(hideSwipeTip, 3600);
}
function hideSwipeTip() {
  clearTimeout(swipeTipTimer); mobileSwipeTip.style.opacity = '0';
  setTimeout(() => mobileSwipeTip.classList.add('hidden'), 450);
}

function createPlayerObj(id, name, cosmetics, isBot = false) {
  const cleanName = (name || 'Người chơi').trim().slice(0, 14) || 'Người chơi';
  const secretWanted = isBot ? null : detectSecretCharFromName(cleanName);
  return {
    id, name: cleanName,
    skin: cosmetics?.skin || 'white', hat: cosmetics?.hat || 'none',
    wantsSans: secretWanted === 'sans',
    wantsKnight: secretWanted === 'knight',
    sansActive: false, knightActive: false, secretChar: null, isBot,
    x: (CENTER_TILE + 0.5) * TILE_SIZE, y: (CENTER_TILE + 0.5) * TILE_SIZE, z: 0,
    yaw: 0, tpSeq: 0, role: 'hider', status: 'alive', hearts: HIDER_MAX_HEARTS, elimReason: '',
    lockTimer: 0, graceTimer: 0, blindTimer: 0, stunTimer: 0, stunSource: 'sans', blasterCooldown: 0, shadeCooldown: 0, webShotCooldown: 0, webPullCooldown: 0, webPullState: null, boostTimer: 0, boostCooldown: 0, luckySpeedTimer: 0, luckyVisionTimer: 0, luckyExposedTimer: 0, luckyInvisTimer: 0, hasItem: false,
    inMysteryRoom: false, mysteryReturnPos: null, hasCloakSkill: false, cloakTimer: 0, hasTotem: false, totemShieldTimer: 0,
    seekerSkill: 'boost', seekerInvisTimer: 0, seekerInvisCooldown: 0, seekerXrayTimer: 0, seekerXrayCooldown: 0, trapCount: SEEKER_TRAP_MAX_COUNT, trapExposedTimer: 0, _lastTrapAtMs: 0,
    posHistory: [],
    vx: 0, vy: 0, _lastPosRxMs: 0, _lastViewTime: null, _lastViewTimeRxMs: 0,
    input: { dx: 0, dy: 0 }, moving: false, botDir: { dx: 0, dy: 0 }, botThink: 0
  };
}

// Mỗi phòng chỉ tối đa 1 Sans và tối đa 1 Knight; nếu có >= 2 người nhập trùng tên ẩn thì chọn ngẫu nhiên đúng 1 người
function assignUniqueSecretsInRoom(forceReroll = false) {
  if (!hostRoom) return;
  const all = Object.values(hostRoom.players);

  const pickOneFor = (secretKey) => {
    const candidates = all.filter(p => !p.isBot && detectSecretCharFromName(p.name) === secretKey);
    const currentHolder = candidates.find(p => p.secretChar === secretKey);
    let chosen = null;
    if (candidates.length === 1) {
      chosen = candidates[0];
    } else if (candidates.length > 1) {
      chosen = (!forceReroll && currentHolder) ? currentHolder : candidates[Math.floor(Math.random() * candidates.length)];
    }
    return chosen ? chosen.id : null;
  };

  const sansHolderId = pickOneFor('sans');
  const knightHolderId = pickOneFor('knight');

  all.forEach(p => {
    p.sansActive = (p.id === sansHolderId);
    p.knightActive = (p.id === knightHolderId);
    p.secretChar = p.sansActive ? 'sans' : (p.knightActive ? 'knight' : null);
  });
}

function syncMyCosmeticsToRoom() {
  const secretWanted = detectSecretCharFromName(nameInput.value);
  if (isHost && hostRoom && hostRoom.players[myId]) {
    hostRoom.players[myId].skin = myCosmetics.skin;
    hostRoom.players[myId].hat = myCosmetics.hat;
    hostRoom.players[myId].wantsSans = (secretWanted === 'sans');
    hostRoom.players[myId].wantsKnight = (secretWanted === 'knight');
    assignUniqueSecretsInRoom(false);
    if (hostRoom.phase === 'lobby') hostEmitLobby();
  } else if (guestNetSession && guestNetSession.isOpen()) {
    guestNetSession.send({
      type: 'cosmetics', skin: myCosmetics.skin, hat: myCosmetics.hat,
      wantsSans: secretWanted === 'sans', wantsKnight: secretWanted === 'knight'
    });
  }
}

function hostBroadcast(packet) {
  handleClientPacket(packet);
  if (hostNetSession) hostNetSession.broadcast(packet);
}
function hostSendTo(pid, packet) {
  if (pid === myId) handleClientPacket(packet);
  else if (hostNetSession) hostNetSession.sendTo(pid, packet);
}
function hostEmitLobby() {
  if (!hostRoom) return;
  assignUniqueSecretsInRoom(false);
  hostBroadcast({
    type: 'lobbyUpdate', code: hostRoom.code, hostId: hostRoom.hostId,
    phase: hostRoom.phase, matchDuration: hostRoom.matchDuration,
    players: Object.values(hostRoom.players).map(p => ({
      id: p.id, name: p.name, skin: p.skin, hat: p.hat,
      sansActive: !!p.sansActive, knightActive: !!p.knightActive, secretChar: p.secretChar || null, isBot: p.isBot
    }))
  });
}

function hostMaintainFlashlights() {
  if (!hostRoom || validFloorTiles.length === 0) return;
  const heldCount = Object.values(hostRoom.players).filter(p => p.hasItem).length;
  const need = MAX_ITEMS_TOTAL - (hostRoom.items.length + heldCount);
  for (let i = 0; i < need; i++) {
    let bestTile = null;
    for (let attempt = 0; attempt < 25; attempt++) {
      const cand = validFloorTiles[Math.floor(Math.random() * validFloorTiles.length)];
      const cx = (cand.c + 0.5) * TILE_SIZE, cy = (cand.r + 0.5) * TILE_SIZE, cz = cand.z || 0;
      const closeItem = hostRoom.items.some(it => isOnSameFloorBand(it.z, cz) && Math.hypot(it.x - cx, it.y - cy) < TILE_SIZE * 5);
      const closePl = Object.values(hostRoom.players).some(p => isOnSameFloorBand(p.z, cz) && Math.hypot(p.x - cx, p.y - cy) < TILE_SIZE * 2.5);
      if (!closeItem && !closePl && isSpawnPosClearOfProps(cx, cy, cz, 4)) { bestTile = { x: cx, y: cy, z: cz }; break; }
    }
    if (!bestTile) {
      const fb = validFloorTiles[Math.floor(Math.random() * validFloorTiles.length)];
      bestTile = { x: (fb.c + 0.5) * TILE_SIZE, y: (fb.r + 0.5) * TILE_SIZE, z: fb.z || 0 };
    }
    itemUidCounter++;
    hostRoom.items.push({ id: 'fl-' + itemUidCounter, x: Math.round(bestTile.x), y: Math.round(bestTile.y), z: bestTile.z || 0 });
  }
}

function hostSpawnLuckyBlock() {
  if (!hostRoom || hostRoom.luckyBlock || validFloorTiles.length === 0) return;
  let bestTile = null;
  for (let attempt = 0; attempt < 30; attempt++) {
    const cand = validFloorTiles[Math.floor(Math.random() * validFloorTiles.length)];
    const cx = (cand.c + 0.5) * TILE_SIZE, cy = (cand.r + 0.5) * TILE_SIZE, cz = cand.z || 0;
    const closePl = Object.values(hostRoom.players).some(p => isOnSameFloorBand(p.z, cz) && Math.hypot(p.x - cx, p.y - cy) < TILE_SIZE * 4);
    const closeItem = hostRoom.items.some(it => isOnSameFloorBand(it.z, cz) && Math.hypot(it.x - cx, it.y - cy) < TILE_SIZE * 2.5);
    if (!closePl && !closeItem && isSpawnPosClearOfProps(cx, cy, cz, 4)) { bestTile = { x: cx, y: cy, z: cz }; break; }
  }
  if (!bestTile) {
    const fb = validFloorTiles[Math.floor(Math.random() * validFloorTiles.length)];
    bestTile = { x: (fb.c + 0.5) * TILE_SIZE, y: (fb.r + 0.5) * TILE_SIZE, z: fb.z || 0 };
  }
  itemUidCounter++;
  // Bí mật: KHÔNG gửi bất kỳ thông báo toast nào cho phòng khi Lucky Block xuất hiện
  hostRoom.luckyBlock = { id: 'lb-' + itemUidCounter, x: Math.round(bestTile.x), y: Math.round(bestTile.y), z: bestTile.z || 0 };
}

function hostBroadcastGameState(urgent = false, isEdge = false) {
  if (!hostRoom || (hostRoom.phase !== 'prep' && hostRoom.phase !== 'playing')) return;
  const inFinalMin = (hostRoom.phase === 'playing' && hostRoom.timer <= FINAL_MINUTE_SEC);
  let pulseOn = false, pulseCountdown = 0;
  if (inFinalMin) {
    const mod = Math.max(0, FINAL_MINUTE_SEC - hostRoom.timer) % XRAY_CYCLE_SEC;
    if (mod < XRAY_ON_SEC) { pulseOn = true; pulseCountdown = Number((XRAY_ON_SEC - mod).toFixed(1)); }
    else { pulseOn = false; pulseCountdown = Math.ceil(XRAY_CYCLE_SEC - mod); }
  }
  const serverNow = (hostNetSession && hostNetSession.getServerNow) ? hostNetSession.getServerNow() : Math.round(performance.now());
  const players = Object.values(hostRoom.players);
  hostBroadcast({
    type: 'gameState', st: serverNow, _urgent: !!urgent, _edge: !!isEdge, phase: hostRoom.phase, timer: Math.ceil(hostRoom.timer),
    isFinalMinute: inFinalMin, xrayActive: pulseOn, xrayCountdown: pulseCountdown, items: hostRoom.items, luckyBlock: hostRoom.luckyBlock,
    activeEvent: hostRoom.phase === 'playing' ? serializeActiveEvent(hostRoom.activeEvent) : null,
    traps: (hostRoom.traps || []).map(tr => ({ id: tr.id, x: tr.x, y: tr.y, z: tr.z || 0, o: tr.o })),
    players: players.map(p => ({
      id: p.id, name: p.name, skin: p.skin, hat: p.hat, sansActive: !!p.sansActive, knightActive: !!p.knightActive, secretChar: p.secretChar || null,
      x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: Math.round((p.z || 0) * 100) / 100,
      vx: p.moving ? Math.round(p.vx || 0) : 0, vy: p.moving ? Math.round(p.vy || 0) : 0,
      yaw: Number(p.yaw.toFixed(2)),
      tpSeq: p.tpSeq, role: p.role, status: p.status, hearts: p.hearts, lockTimer: Math.ceil(p.lockTimer),
      blindTimer: Number(p.blindTimer.toFixed(1)),
      stunTimer: Number(p.stunTimer.toFixed(1)),
      stunSource: p.stunSource || 'sans',
      blasterCd: Math.ceil(p.blasterCooldown),
      shadeCd: Math.ceil(p.shadeCooldown),
      webCd: Math.ceil(p.webShotCooldown || 0),
      pullCd: Math.ceil(p.webPullCooldown || 0),
      pulling: !!p.webPullState,
      boostTimer: Number(p.boostTimer.toFixed(1)),
      boostCd: Math.ceil(p.boostCooldown),
      luckySpeed: Number((p.luckySpeedTimer || 0).toFixed(1)),
      luckyVision: Number((p.luckyVisionTimer || 0).toFixed(1)),
      luckyExposed: Number((p.luckyExposedTimer || 0).toFixed(1)),
      luckyInvis: Number((p.luckyInvisTimer || 0).toFixed(1)),
      hasItem: p.hasItem, grace: p.graceTimer > 0, moving: p.moving,
      inMysteryRoom: !!p.inMysteryRoom,
      hasCloakSkill: !!p.hasCloakSkill,
      cloakTimer: Number((p.cloakTimer || 0).toFixed(1)),
      hasTotem: !!p.hasTotem,
      totemTimer: Number((p.totemShieldTimer || 0).toFixed(1)),
      seekerSkill: p.seekerSkill || 'boost',
      seekerInvis: Number((p.seekerInvisTimer || 0).toFixed(1)),
      seekerInvisCd: Math.ceil(p.seekerInvisCooldown || 0),
      seekerXray: Number((p.seekerXrayTimer || 0).toFixed(1)),
      seekerXrayCd: Math.ceil(p.seekerXrayCooldown || 0),
      trapCount: typeof p.trapCount === 'number' ? p.trapCount : SEEKER_TRAP_MAX_COUNT,
      trapExposed: Number((p.trapExposedTimer || 0).toFixed(1))
    }))
  });
}

function hostFlushUrgentState() {
  if (!hostRoom) return;
  hostRoom._urgentSync = false;
  hostRoom._lastUrgentFlushMs = performance.now();
  hostBroadcastGameState(true, false);
}

function hostScheduleEdgeSync() {
  if (!hostRoom || (hostRoom.phase !== 'prep' && hostRoom.phase !== 'playing')) return;
  const nowMs = performance.now();
  const pCount = Object.keys(hostRoom.players).length;
  const minGap = pCount > 8 ? 30 : 18;
  const lastPush = Math.max(hostRoom._lastUrgentFlushMs || 0, hostRoom._lastEdgePushMs || 0);
  if (nowMs - lastPush >= minGap) {
    hostRoom._lastEdgePushMs = nowMs;
    hostBroadcastGameState(false, true);
  }
}

function markHostUrgentSync() {
  hostFlushUrgentState();
}

function hostCheckPlayerPickups(p, prevX = p.x, prevY = p.y) {
  if (!hostRoom || !p || (hostRoom.phase !== 'prep' && hostRoom.phase !== 'playing')) return;
  if (Math.hypot(p.x - prevX, p.y - prevY) > 220) { prevX = p.x; prevY = p.y; }
  const pz = p.z || 0;
  let pickedAny = false;
  if (p.role === 'hider' && p.status === 'alive' && !p.inMysteryRoom && !p.hasItem && !p.secretChar && !isSpidermanActive(p)) {
    for (let i = hostRoom.items.length - 1; i >= 0; i--) {
      const it = hostRoom.items[i];
      if (isOnSameFloorBand(pz, it.z) && distPointToSegment(it.x, it.y, prevX, prevY, p.x, p.y) < 46) {
        p.hasItem = true;
        hostRoom.items.splice(i, 1);
        hostSendTo(p.id, { type: 'toast', message: `🔦 Đã nhặt ĐÈN PIN! Chiếu làm chói Người Bắt ${BLIND_DURATION}s!`, style: 'success' });
        pickedAny = true;
        break;
      }
    }
  }
  if (hostRoom.phase === 'playing' && hostRoom.luckyBlock && !p.isBot && !p.inMysteryRoom && (p.role === 'seeker' || (p.role === 'hider' && p.status === 'alive'))) {
    if (isOnSameFloorBand(pz, hostRoom.luckyBlock.z) && distPointToSegment(hostRoom.luckyBlock.x, hostRoom.luckyBlock.y, prevX, prevY, p.x, p.y) < 48) {
      hostTriggerLuckyBlockPickup(p);
      return;
    }
  }
  if (pickedAny) hostFlushUrgentState();
}

function hostCheckTrapTriggerForHider(h, prevX = h.x, prevY = h.y) {
  if (!hostRoom || hostRoom.phase !== 'playing' || !hostRoom.traps || hostRoom.traps.length === 0) return false;
  if (!h || h.role !== 'hider' || h.status !== 'alive' || h.inMysteryRoom || h.graceTimer > 0 || (h.cloakTimer || 0) > 0 || (h.totemShieldTimer || 0) > 0) return false;
  if (Math.hypot(h.x - prevX, h.y - prevY) > 220) { prevX = h.x; prevY = h.y; }
  const hz = h.z || 0;
  for (let ti = hostRoom.traps.length - 1; ti >= 0; ti--) {
    const tr = hostRoom.traps[ti];
    if (isOnSameFloorBand(hz, tr.z) && distPointToSegment(tr.x, tr.y, prevX, prevY, h.x, h.y) <= SEEKER_TRAP_TRIGGER_RADIUS) {
      hostRoom.traps.splice(ti, 1);
      h.stunTimer = Math.max(h.stunTimer || 0, SEEKER_TRAP_STUN_SEC);
      h.stunSource = 'trap';
      h.trapExposedTimer = Math.max(h.trapExposedTimer || 0, SEEKER_TRAP_EXPOSE_SEC);
      h.moving = false;
      h.vx = 0; h.vy = 0;
      h.tpSeq++;
      h.posHistory = [];
      hostSendTo(h.id, { type: 'stunned', duration: SEEKER_TRAP_STUN_SEC, source: 'trap' });
      hostSendTo(h.id, { type: 'eventSound', kind: 'trapSnap' });
      hostSendToRole('seeker', { type: 'eventSound', kind: 'trapSnap' });
      hostBroadcast({
        type: 'toast',
        message: `🪤 ${h.name} đã ĐẠP TRÚNG BẪY! Bị choáng ${SEEKER_TRAP_STUN_SEC}s & lộ vị trí!`,
        style: 'danger'
      });
      hostFlushUrgentState();
      return true;
    }
  }
  return false;
}

function hostCheckSeekerCatch(seeker, h, sPrevX, sPrevY, hPrevX, hPrevY, inFinalMin, nowMs, viewTime = null) {
  if (!hostRoom || hostRoom.phase !== 'playing') return false;
  if (!seeker || !h || seeker.blindTimer > 0 || seeker.stunTimer > 0) return false;
  if (h.role !== 'hider' || h.status !== 'alive' || h.inMysteryRoom || h.graceTimer > 0 || (h.cloakTimer || 0) > 0 || (h.totemShieldTimer || 0) > 0) return false;
  const sz = seeker.z || 0, hz = h.z || 0;
  if (!isOnSameFloorBand(sz, hz)) return false;

  if (Math.hypot(seeker.x - sPrevX, seeker.y - sPrevY) > 220) { sPrevX = seeker.x; sPrevY = seeker.y; }
  if (Math.hypot(h.x - hPrevX, h.y - hPrevY) > 220) { hPrevX = h.x; hPrevY = h.y; }
  const catchR = PLAYER_RADIUS * 2.3;
  const dDirect = Math.min(
    distPointToSegment(h.x, h.y, sPrevX, sPrevY, seeker.x, seeker.y),
    distPointToSegment(seeker.x, seeker.y, hPrevX, hPrevY, h.x, h.y)
  );
  let caught = (dDirect < catchR && hasLineOfSight(seeker.x, seeker.y, h.x, h.y, sz, hz));

  if (!caught) {
    // 1. Explicit client viewTime lag compensation (Valorant "Favor the Actor" + strict LOS)
    const effViewTime = (typeof viewTime === 'number' && !Number.isNaN(viewTime))
      ? viewTime
      : ((seeker.id !== myId && !seeker.isBot && typeof seeker._lastViewTime === 'number' && (nowMs - (seeker._lastViewTimeRxMs || 0) < 250)) ? seeker._lastViewTime : null);
    if (effViewTime !== null) {
      const clampedVT = Math.max(nowMs - 450, Math.min(nowMs, effViewTime));
      const histH = getPlayerPosAtTime(h, clampedVT);
      if (isOnSameFloorBand(sz, histH.z) && Math.hypot(histH.x - h.x, histH.y - h.y) <= 220 && distPointToSegment(histH.x, histH.y, sPrevX, sPrevY, seeker.x, seeker.y) < catchR + 3 && hasLineOfSight(seeker.x, seeker.y, histH.x, histH.y, sz, histH.z)) {
        caught = true;
      }
    }
    // 2. Fallback ping-based rewind for Guest Seeker (when viewTime unavailable or slightly behind)
    if (!caught && seeker.id !== myId && !seeker.isBot) {
      const gPing = (hostNetSession && hostNetSession.getGuestPing) ? hostNetSession.getGuestPing(seeker.id) : null;
      const rewindMs = Math.min(260, Math.max(70, (typeof gPing === 'number' ? gPing : 80) * 0.72 + 40));
      const histH = getPlayerPosAtTime(h, nowMs - rewindMs);
      if (isOnSameFloorBand(sz, histH.z) && Math.hypot(histH.x - h.x, histH.y - h.y) <= 220 && distPointToSegment(histH.x, histH.y, sPrevX, sPrevY, seeker.x, seeker.y) < catchR && hasLineOfSight(seeker.x, seeker.y, histH.x, histH.y, sz, histH.z)) {
        caught = true;
      }
    }
    // 3. Symmetrical Host Seeker catching a moving high-ping Guest Hider
    if (!caught && seeker.id === myId && h.id !== myId && !h.isBot) {
      const hPing = (hostNetSession && hostNetSession.getGuestPing) ? hostNetSession.getGuestPing(h.id) : null;
      const hostRewindMs = Math.min(200, Math.max(50, (typeof hPing === 'number' ? hPing : 80) * 0.55));
      const cands = [getPlayerPosAtTime(h, nowMs - hostRewindMs)];
      if (interpClock.initialized && Number.isFinite(interpClock.renderServerTime)) {
        cands.push(getPlayerPosAtTime(h, Math.max(nowMs - 450, Math.min(nowMs, interpClock.renderServerTime))));
      }
      for (let ci = 0; ci < cands.length; ci++) {
        const histH = cands[ci];
        if (isOnSameFloorBand(sz, histH.z) && Math.hypot(histH.x - h.x, histH.y - h.y) <= 220 && distPointToSegment(histH.x, histH.y, sPrevX, sPrevY, seeker.x, seeker.y) < catchR && hasLineOfSight(seeker.x, seeker.y, histH.x, histH.y, sz, histH.z)) {
          caught = true;
          break;
        }
      }
    }
  }
  if (!caught) return false;

  // TOTEM BẤT TỬ (Bị động): tự kích hoạt cứu người chơi khi bị bắt (kể cả Phút Cuối & khi còn 1 tim!)
  if (h.hasTotem) {
    const tDur = (typeof TOTEM_DURATION !== 'undefined') ? TOTEM_DURATION : 5;
    h.hasTotem = false;
    h.stunTimer = 0;
    h.trapExposedTimer = 0;
    h.totemShieldTimer = tDur;
    hostBroadcast({ type: 'totemPop', targetId: h.id, x: Math.round(h.x), y: Math.round(h.y), z: Math.round((h.z || 0) * 100) / 100 });
    hostBroadcast({
      type: 'toast',
      message: `✨ TOTEM BẤT TỬ đã kích hoạt cứu ${h.name}! Miễn sát thương, Bất tử & Tăng tốc ${tDur}s!`,
      style: 'success'
    });
    hostFlushUrgentState();
    return false;
  }

  h.stunTimer = 0; h.trapExposedTimer = 0; h.luckySpeedTimer = 0; h.luckyVisionTimer = 0; h.luckyExposedTimer = 0; h.luckyInvisTimer = 0;
  h.vx = 0; h.vy = 0; h.moving = false;
  h.posHistory = [];
  if (h.hasItem) { h.hasItem = false; hostMaintainFlashlights(); }
  h.hearts = Math.max(0, (typeof h.hearts === 'number' ? h.hearts : HIDER_MAX_HEARTS) - 1);
  if (inFinalMin) {
    h.hearts = 0; h.status = 'eliminated'; h.elimReason = 'finalMinute'; h.lockTimer = 0; h.hasTotem = false; h.totemShieldTimer = 0; h.tpSeq++;
    hostBroadcast({ type: 'toast', message: `💀 [PHÚT CUỐI] ${h.name} bị ${seeker.name} bắt và THUA NGAY!`, style: 'danger' });
  } else if (h.hearts <= 0) {
    h.status = 'eliminated'; h.elimReason = 'hearts'; h.lockTimer = 0; h.hasTotem = false; h.totemShieldTimer = 0; h.tpSeq++;
    hostBroadcast({ type: 'toast', message: `💔 ${h.name} bị bắt lần ${HIDER_MAX_HEARTS} (hết tim) và CHẾT NGAY!`, style: 'danger' });
  } else {
    h.status = 'jailed'; h.lockTimer = JAIL_LOCK_SECONDS; const a = Math.random() * Math.PI * 2;
    h.x = (CENTER_TILE + 0.5) * TILE_SIZE + Math.cos(a) * 28; h.y = (CENTER_TILE + 0.5) * TILE_SIZE + Math.sin(a) * 28; h.z = 0; h.tpSeq++;
    hostBroadcast({ type: 'toast', message: `⛓️ ${h.name} bị ${seeker.name} đưa vào Lồng Giam! Còn ${h.hearts}/${HIDER_MAX_HEARTS} ❤️ (Khóa cứu ${JAIL_LOCK_SECONDS}s)`, style: 'warning' });
  }
  hostCheckMatchEnd();
  if (hostRoom && hostRoom.phase === 'playing') hostFlushUrgentState();
  return true;
}

function hostTriggerLuckyBlockPickup(p) {
  if (!hostRoom || !hostRoom.luckyBlock || !p) return;
  hostRoom.luckyBlock = null;
  hostRoom.luckySpawnTimer = LUCKY_RESPAWN_SEC;

  // 4 chế độ ngẫu nhiên công bằng
  const roll = Math.floor(Math.random() * 4);
  if (roll === 0) {
    p.luckySpeedTimer = LUCKY_SPEED_DURATION;
    hostSendTo(p.id, { type: 'luckySound', mode: 'speed' });
    hostSendTo(p.id, { type: 'toast', message: `🎲 LUCKY BLOCK: ⚡ Tăng tốc chạy trong ${LUCKY_SPEED_DURATION} giây!`, style: 'success' });
  } else if (roll === 1) {
    p.luckyVisionTimer = LUCKY_VISION_DURATION;
    hostSendTo(p.id, { type: 'luckySound', mode: 'vision' });
    const desc = p.role === 'seeker' ? 'tất cả Người Chạy' : 'Người Bắt';
    hostSendTo(p.id, { type: 'toast', message: `🎲 LUCKY BLOCK: 👁️ Nhìn thấy ${desc} xuyên tường trong ${LUCKY_VISION_DURATION} giây!`, style: 'success' });
  } else if (roll === 2) {
    p.luckyExposedTimer = LUCKY_EXPOSED_DURATION;
    hostSendTo(p.id, { type: 'luckySound', mode: 'exposed' });
    hostSendTo(p.id, { type: 'toast', message: `🎲 LUCKY BLOCK: 📍 Xui rồi! Vị trí của bạn bị lộ cho MỌI NGƯỜI trong ${LUCKY_EXPOSED_DURATION} giây!`, style: 'danger' });
  } else {
    p.luckyInvisTimer = LUCKY_INVIS_DURATION;
    hostSendTo(p.id, { type: 'luckySound', mode: 'invis' });
    const desc = p.role === 'seeker' ? 'Tàng hình & giấu ánh sáng' : 'Tàng hình hoàn toàn';
    hostSendTo(p.id, { type: 'toast', message: `🎲 LUCKY BLOCK: 👻 ${desc} trong ${LUCKY_INVIS_DURATION} giây!`, style: 'success' });
  }
  hostFlushUrgentState();
}

function hostFinalizeMatch(endReason, seekerWonAll) {
  if (!hostRoom || hostRoom.phase === 'ended') return;
  hostRoom.phase = 'ended';
  const players = Object.values(hostRoom.players);
  const survivors = players.filter(p => p.role === 'hider' && p.status === 'alive').length;
  const results = players.map(p => {
    if (p.role === 'seeker') {
      return seekerWonAll
        ? { id: p.id, name: p.name, role: 'seeker', outcome: 'win', detail: 'THẮNG (Bắt sạch toàn bộ)' }
        : { id: p.id, name: p.name, role: 'seeker', outcome: 'lose', detail: `THUA (Còn ${survivors} người sống sót)` };
    }
    if (!seekerWonAll && p.status === 'alive') return { id: p.id, name: p.name, role: 'hider', outcome: 'win', detail: `THẮNG (Sống sót · ${p.hearts}❤️)` };
    if (p.status === 'jailed') return { id: p.id, name: p.name, role: 'hider', outcome: 'lose', detail: `THUA (Bị nhốt · còn ${p.hearts}❤️)` };
    if (p.elimReason === 'hearts') return { id: p.id, name: p.name, role: 'hider', outcome: 'lose', detail: `THUA (Hết ${HIDER_MAX_HEARTS} tim)` };
    if (p.elimReason === 'mysteryRoom') return { id: p.id, name: p.name, role: 'hider', outcome: 'lose', detail: 'THUA (Bị Phán Xét)' };
    return { id: p.id, name: p.name, role: 'hider', outcome: 'lose', detail: 'THUA (Bị bắt phút cuối)' };
  });
  hostBroadcast({ type: 'gameEnded', endReason, seekerWonAll, results });
}

function hostCheckMatchEnd() {
  if (!hostRoom || hostRoom.phase !== 'playing') return;
  const players = Object.values(hostRoom.players);
  const seekers = players.filter(p => p.role === 'seeker');
  const hiders = players.filter(p => p.role === 'hider');
  if (seekers.length === 0) { hostFinalizeMatch('Tất cả Người Bắt đã rời khỏi phòng!', false); return; }
  if (hiders.length === 0) { hostFinalizeMatch('Không còn Người Chạy nào trong mê cung!', true); return; }
  if (hiders.every(h => h.status !== 'alive')) {
    const seekerNames = seekers.map(s => s.name).join(' & ');
    hostFinalizeMatch(`👹 ${seekerNames} đã bắt toàn bộ Người Chạy và CHIẾN THẮNG!`, true);
  }
}

function hostAcceptGuestPos(playerId, msg) {
  if (!hostRoom) return;
  const p = hostRoom.players[playerId];
  if (!p || p.isBot || msg.tpSeq !== p.tpSeq) return;
  const nowMs = performance.now();
  const prevX = p.x, prevY = p.y;
  const prevMoving = !!p.moving;
  const prevVx = p.vx || 0, prevVy = p.vy || 0;
  const prevRxMs = p._lastPosRxMs || nowMs;
  p._lastPosRxMs = nowMs;
  if (typeof msg.viewTime === 'number' && !Number.isNaN(msg.viewTime)) {
    p._lastViewTime = msg.viewTime;
    p._lastViewTimeRxMs = nowMs;
  }
  let acceptedPos = false;
  let blockedX = false, blockedY = false;
  if (typeof msg.yaw === 'number' && !Number.isNaN(msg.yaw)) p.yaw = msg.yaw;
  if (p.stunTimer > 0) { p.moving = false; p.vx = 0; p.vy = 0; return; }
  if (p.webPullState) { return; }
  if (typeof msg.moving === 'boolean') p.moving = msg.moving;
  if (typeof msg.x === 'number' && typeof msg.y === 'number' && !Number.isNaN(msg.x) && !Number.isNaN(msg.y)) {
    const physPhase = p.status === 'eliminated' ? 'playing' : hostRoom.phase;
    const jumpDist = Math.hypot(msg.x - p.x, msg.y - p.y);
    const rCheck = PLAYER_RADIUS - 2.2;
    if (jumpDist < 780) {
      // Determine safe floor index for collision: only allow floor transition if on or crossing a staircase!
      let checkFloor = getFloorIndexFromZ(p.z || 0);
      let stairExitFloor = null;
      if (!p.inMysteryRoom && activeMapGridUpper && activeMapStairs && activeMapStairs.length > 0 && typeof BRMaps !== 'undefined' && typeof BRMaps.isOnStair === 'function') {
        const wasOnStair = !!BRMaps.isOnStair(p.x, p.y, activeMapStairs);
        const nowOnStair = !!BRMaps.isOnStair(msg.x, msg.y, activeMapStairs);
        const midOnStair = !wasOnStair && !nowOnStair && !!BRMaps.isOnStair((p.x + msg.x) * 0.5, (p.y + msg.y) * 0.5, activeMapStairs);
        if ((wasOnStair || midOnStair) && !nowOnStair && typeof msg.z === 'number' && isFinite(msg.z)) {
          const candFloor = msg.z >= 0.5 ? 1 : 0;
          if (candFloor !== checkFloor) {
            stairExitFloor = candFloor;
            checkFloor = candFloor;
          }
        }
      }
      if (!collidesWithMap(msg.x, msg.y, rCheck, physPhase, p, checkFloor)) {
        p.x = msg.x; p.y = msg.y; acceptedPos = true;
        if (stairExitFloor !== null) p.z = stairExitFloor;
      } else {
        // Thử tách từng trục X/Y để trượt sát tường không bao giờ bị vứt gói vị trí
        let movedAxis = false;
        if (!collidesWithMap(msg.x, p.y, rCheck, physPhase, p, checkFloor)) { p.x = msg.x; movedAxis = true; } else blockedX = true;
        if (!collidesWithMap(p.x, msg.y, rCheck, physPhase, p, checkFloor)) { p.y = msg.y; movedAxis = true; } else blockedY = true;
        if (movedAxis) {
          acceptedPos = true;
          if (stairExitFloor !== null) p.z = stairExitFloor;
        } else if (jumpDist > 90) {
          if (nowMs - (p._lastSnapMs || 0) > 400) {
            p._lastSnapMs = nowMs;
            p.tpSeq++;
            p.vx = 0; p.vy = 0;
            p.posHistory = [];
            hostFlushUrgentState();
          }
        }
      }
      if (acceptedPos) {
        updatePlayerElevation(p);
      }
    } else {
      // Nếu lệch quá xa (do rớt mạng tạm) -> kéo đồng bộ về đúng vị trí Host thay vì để Guest thành bóng ma lệch vị trí mãi mãi!
      if (nowMs - (p._lastSnapMs || 0) > 400) {
        p._lastSnapMs = nowMs;
        p.tpSeq++;
        p.vx = 0; p.vy = 0;
        p.posHistory = [];
        hostFlushUrgentState();
      }
    }
  }
  // Track smooth velocity for snapshot interpolation
  if (!p.moving) {
    p.vx = 0; p.vy = 0;
  } else if (typeof msg.vx === 'number' && typeof msg.vy === 'number' && !Number.isNaN(msg.vx) && !Number.isNaN(msg.vy)) {
    let vx = blockedX ? 0 : msg.vx;
    let vy = blockedY ? 0 : msg.vy;
    const spd = Math.hypot(vx, vy);
    if (spd > 380) { vx = (vx / spd) * 380; vy = (vy / spd) * 380; }
    p.vx = vx; p.vy = vy;
  } else if (acceptedPos) {
    const dtSec = Math.max(0.016, Math.min(0.25, (nowMs - prevRxMs) / 1000));
    let rvx = (p.x - prevX) / dtSec, rvy = (p.y - prevY) / dtSec;
    const spd = Math.hypot(rvx, rvy);
    if (spd > 360) { rvx = (rvx / spd) * 360; rvy = (rvy / spd) * 360; }
    p.vx = (p.vx || 0) * 0.35 + rvx * 0.65;
    p.vy = (p.vy || 0) * 0.35 + rvy * 0.65;
  }

  // Detect abrupt movement edge (start/stop or >25 deg turn) -> push fast state update to everyone
  let velocityTurned = false;
  const prevSpd = Math.hypot(prevVx, prevVy);
  const newSpd = Math.hypot(p.vx || 0, p.vy || 0);
  if (prevSpd > 25 && newSpd > 25) {
    const dot = (prevVx * p.vx + prevVy * p.vy) / (prevSpd * newSpd);
    if (dot < 0.9063) velocityTurned = true;
  }
  const isEdge = !!msg._edge || (p.moving !== prevMoving) || velocityTurned;

  if (acceptedPos) {
    recordPlayerPosHistory(p, nowMs);
    if (hostRoom.phase === 'prep' || hostRoom.phase === 'playing') {
      hostCheckPlayerPickups(p, prevX, prevY);
    }
    if (hostRoom.phase === 'playing') {
      const inFinalMin = (hostRoom.timer <= FINAL_MINUTE_SEC);
      if (p.role === 'hider' && p.status === 'alive') {
        hostCheckTrapTriggerForHider(p, prevX, prevY);
        if (p.status === 'alive') {
          const seekers = Object.values(hostRoom.players).filter(pl => pl.role === 'seeker');
          for (const sk of seekers) {
            if (hostCheckSeekerCatch(sk, p, sk.x, sk.y, prevX, prevY, inFinalMin, nowMs)) break;
          }
        }
      } else if (p.role === 'seeker') {
        const players = Object.values(hostRoom.players);
        for (const h of players) {
          hostCheckSeekerCatch(p, h, prevX, prevY, h.x, h.y, inFinalMin, nowMs, msg.viewTime);
        }
      }
    }
  }
  if (isEdge) hostScheduleEdgeSync();
}

function hostHandleCatchCheck(playerId, msg) {
  if (!hostRoom || hostRoom.phase !== 'playing') return;
  if (msg) hostAcceptGuestPos(playerId, msg);
  if (!hostRoom || hostRoom.phase !== 'playing') return;
  const seeker = hostRoom.players[playerId];
  if (!seeker || seeker.role !== 'seeker' || seeker.blindTimer > 0 || seeker.stunTimer > 0) return;
  const nowMs = performance.now();
  const inFinalMin = (hostRoom.timer <= FINAL_MINUTE_SEC);
  const viewTime = (msg && typeof msg.viewTime === 'number' && !Number.isNaN(msg.viewTime)) ? msg.viewTime : null;
  if (msg && msg.targetId && hostRoom.players[msg.targetId]) {
    const target = hostRoom.players[msg.targetId];
    hostCheckSeekerCatch(seeker, target, seeker.x, seeker.y, target.x, target.y, inFinalMin, nowMs, viewTime);
    return;
  }
  const players = Object.values(hostRoom.players);
  for (const h of players) {
    if (hostCheckSeekerCatch(seeker, h, seeker.x, seeker.y, h.x, h.y, inFinalMin, nowMs, viewTime)) break;
  }
}

function hostHandleRescue(playerId, msg) {
  if (!hostRoom || hostRoom.phase !== 'playing') return;
  if (msg) hostAcceptGuestPos(playerId, msg);
  const rescuer = hostRoom.players[playerId];
  if (!rescuer || rescuer.role !== 'hider' || rescuer.status !== 'alive' || rescuer.inMysteryRoom || !isOnSameFloorBand(rescuer.z, 0) || !isInRescueZone(rescuer.x, rescuer.y, 10)) return;
  const rescuable = Object.values(hostRoom.players).filter(h => h.role === 'hider' && h.status === 'jailed' && h.lockTimer <= 0);
  if (rescuable.length > 0) {
    const names = rescuable.map(h => {
      h.status = 'alive'; h.lockTimer = 0; h.graceTimer = 3.5; h.x = rescuer.x; h.y = rescuer.y; h.z = rescuer.z || 0; h.vx = 0; h.vy = 0; h.tpSeq++; h.posHistory = []; return h.name;
    });
    hostBroadcast({ type: 'toast', message: `🔓 ${rescuer.name} đã GIẢI CỨU ${names.join(', ')} khỏi Lồng Giam!`, style: 'success' });
    hostFlushUrgentState();
  }
}

function hostHandleUseFlashlight(playerId, msg) {
  if (!hostRoom || (hostRoom.phase !== 'playing' && hostRoom.phase !== 'prep')) return;
  if (msg) hostAcceptGuestPos(playerId, msg);
  const user = hostRoom.players[playerId];
  if (!user || user.role !== 'hider' || user.status !== 'alive' || user.inMysteryRoom || !user.hasItem) return;

  user.hasItem = false;
  const uz = user.z || 0;
  hostBroadcast({ type: 'flashEffect', casterId: user.id, x: user.x, y: user.y, z: Math.round(uz * 100) / 100, yaw: user.yaw });

  const nowMs = performance.now();
  const isGuestCaster = (playerId !== myId && !user.isBot);
  const isHostCaster = (playerId === myId && !user.isBot);
  const msgViewTime = (msg && typeof msg.viewTime === 'number' && !Number.isNaN(msg.viewTime)) ? msg.viewTime : null;
  const gPing = isGuestCaster && hostNetSession && hostNetSession.getGuestPing ? hostNetSession.getGuestPing(playerId) : null;
  const fallbackRewindMs = isGuestCaster ? Math.min(360, Math.max(125, (typeof gPing === 'number' ? gPing : 100) * 0.95 + 60)) : 0;
  const halfAngle = FLASH_HALF_ANGLE + (isGuestCaster ? 0.08 : 0.04);
  const cosCut = Math.cos(halfAngle);
  const closeCosCut = Math.cos(FLASH_HALF_ANGLE + 0.16);
  const fx = -Math.sin(user.yaw), fy = -Math.cos(user.yaw);

  const seekers = Object.values(hostRoom.players).filter(p => p.role === 'seeker');
  const hitNames = [];
  seekers.forEach(seeker => {
    const cands = [{ x: seeker.x, y: seeker.y, z: seeker.z || 0 }];
    if (isGuestCaster) {
      if (msgViewTime !== null) {
        const clampedVT = Math.max(nowMs - 450, Math.min(nowMs, msgViewTime));
        cands.push(getPlayerPosAtTime(seeker, clampedVT));
      }
      if (fallbackRewindMs > 0) {
        cands.push(getPlayerPosAtTime(seeker, nowMs - fallbackRewindMs));
      }
    } else if (isHostCaster && seeker.id !== myId && !seeker.isBot) {
      // Symmetrical Host-side lag compensation for high-ping moving Guest Seekers
      if (interpClock.initialized && Number.isFinite(interpClock.renderServerTime)) {
        cands.push(getPlayerPosAtTime(seeker, Math.max(nowMs - 450, Math.min(nowMs, interpClock.renderServerTime))));
      }
      const sPing = (hostNetSession && hostNetSession.getGuestPing) ? hostNetSession.getGuestPing(seeker.id) : null;
      const hostRewindMs = Math.min(280, Math.max(60, (typeof sPing === 'number' ? sPing : 90) * 0.6));
      cands.push(getPlayerPosAtTime(seeker, nowMs - hostRewindMs));
      cands.push(getPlayerPosAtTime(seeker, nowMs - hostRewindMs * 0.5));
    } else if (msgViewTime !== null && !user.isBot) {
      const clampedVT = Math.max(nowMs - 450, Math.min(nowMs, msgViewTime));
      cands.push(getPlayerPosAtTime(seeker, clampedVT));
    }

    let hit = false;
    for (let ci = 0; ci < cands.length; ci++) {
      const sp = cands[ci];
      if (!isOnSameFloorBand(uz, sp.z)) continue;
      const dx = sp.x - user.x, dy = sp.y - user.y, dist = Math.hypot(dx, dy);
      if (dist <= FLASH_RANGE) {
        const dot = dist > 1 ? (dx * fx + dy * fy) / dist : 1;
        const reqCos = dist <= 95 ? closeCosCut : cosCut;
        if (dot >= reqCos && hasLineOfSight(user.x, user.y, sp.x, sp.y, uz, sp.z)) {
          hit = true;
          break;
        }
      }
    }
    if (hit) {
      seeker.blindTimer = BLIND_DURATION;
      hitNames.push(seeker.name);
      hostSendTo(seeker.id, { type: 'blinded', duration: BLIND_DURATION });
    }
  });
  if (hitNames.length > 0) {
    hostBroadcast({ type: 'toast', message: `⚡ ${user.name} chiếu ĐÈN PIN làm chói mắt ${hitNames.join(' & ')} trong ${BLIND_DURATION}s!`, style: 'success' });
  } else {
    hostSendTo(playerId, { type: 'toast', message: '🔦 Đã chiếu đèn pin nhưng không trúng Người Bắt!', style: 'info' });
  }
  hostMaintainFlashlights();
  hostFlushUrgentState();
}

function hostHandleBlaster(playerId, msg) {
  if (!hostRoom || hostRoom.phase !== 'playing') return;
  if (msg) hostAcceptGuestPos(playerId, msg);
  const p = hostRoom.players[playerId];
  const canCastRole = p && !p.inMysteryRoom && (p.role === 'seeker' || (p.role === 'hider' && p.status === 'alive'));
  if (!canCastRole || !p.sansActive || p.blasterCooldown > 0 || p.stunTimer > 0) return;

  p.blasterCooldown = BLASTER_COOLDOWN;
  const pz = Math.round((p.z || 0) * 100) / 100;
  const nearWall = castRayToWall(p.x, p.y, p.yaw, 46, pz);
  const fx = -Math.sin(p.yaw), fy = -Math.cos(p.yaw);
  const spawnOffset = Math.min(32, Math.max(6, nearWall - 12));
  const bx = p.x + fx * spawnOffset;
  const by = p.y + fy * spawnOffset;
  const beamDist = BLASTER_RANGE;
  const nowMs = performance.now();
  let castRewindMs = 0;
  if (msg && typeof msg.viewTime === 'number' && !Number.isNaN(msg.viewTime)) {
    const clampedVT = Math.max(nowMs - 450, Math.min(nowMs, msg.viewTime));
    castRewindMs = Math.max(0, Math.min(450, nowMs - clampedVT));
  }

  if (!hostRoom.activeBlasters) hostRoom.activeBlasters = [];
  hostRoom.activeBlasters.push({
    casterId: p.id,
    casterRole: p.role,
    x: bx, y: by, z: pz, yaw: p.yaw, beamDist,
    elapsed: 0,
    chargeSec: BLASTER_CHARGE_SEC,
    beamSec: BLASTER_BEAM_SEC,
    castRewindMs,
    hitIds: new Set()
  });

  hostBroadcast({
    type: 'blasterEffect',
    x: Math.round(bx * 10) / 10,
    y: Math.round(by * 10) / 10,
    z: pz,
    yaw: Number(p.yaw.toFixed(3)),
    beamDist: Math.round(beamDist),
    chargeSec: BLASTER_CHARGE_SEC,
    beamSec: BLASTER_BEAM_SEC
  });
  hostFlushUrgentState();
}

function hostHandleShadeSoul(playerId, msg) {
  if (!hostRoom || hostRoom.phase !== 'playing') return;
  if (msg) hostAcceptGuestPos(playerId, msg);
  const p = hostRoom.players[playerId];
  const canCastRole = p && !p.inMysteryRoom && (p.role === 'seeker' || (p.role === 'hider' && p.status === 'alive'));
  if (!canCastRole || !p.knightActive || p.shadeCooldown > 0 || p.stunTimer > 0) return;

  p.shadeCooldown = SHADE_SOUL_COOLDOWN;
  const pz = Math.round((p.z || 0) * 100) / 100;
  const fx = -Math.sin(p.yaw), fy = -Math.cos(p.yaw);
  const sx = p.x + fx * 22;
  const sy = p.y + fy * 22;
  const nowMs = performance.now();
  let castRewindMs = 0;
  if (msg && typeof msg.viewTime === 'number' && !Number.isNaN(msg.viewTime)) {
    const clampedVT = Math.max(nowMs - 450, Math.min(nowMs, msg.viewTime));
    castRewindMs = Math.max(0, Math.min(450, nowMs - clampedVT));
  }

  if (!hostRoom.activeShadeSouls) hostRoom.activeShadeSouls = [];
  hostRoom.activeShadeSouls.push({
    casterId: p.id,
    casterRole: p.role,
    x: sx, y: sy, z: pz, yaw: p.yaw,
    fx, fy,
    traveled: 0,
    range: SHADE_SOUL_RANGE,
    speed: SHADE_SOUL_SPEED,
    castRewindMs,
    hitIds: new Set()
  });

  hostBroadcast({
    type: 'shadeSoulEffect',
    x: Math.round(sx * 10) / 10,
    y: Math.round(sy * 10) / 10,
    z: pz,
    yaw: Number(p.yaw.toFixed(3)),
    range: SHADE_SOUL_RANGE,
    speed: SHADE_SOUL_SPEED
  });
  hostFlushUrgentState();
}

function findSafeWebPullDest(startX, startY, endX, endY, z, phase, player) {
  const dx = endX - startX, dy = endY - startY;
  const total = Math.hypot(dx, dy);
  if (total < 1) return { x: startX, y: startY };
  const ux = dx / total, uy = dy / total;
  for (let d = total; d >= 0; d -= 6) {
    const cx = startX + ux * d, cy = startY + uy * d;
    if (!collidesWithMap(cx, cy, PLAYER_RADIUS, phase, player, getFloorIndexFromZ(z))) {
      return { x: cx, y: cy };
    }
  }
  return { x: startX, y: startY };
}

function hostHandleWebShot(playerId, msg) {
  if (!hostRoom || hostRoom.phase !== 'playing') return;
  if (msg) hostAcceptGuestPos(playerId, msg);
  const p = hostRoom.players[playerId];
  if (!p || !isSpidermanActive(p) || p.inMysteryRoom) return;
  const isAliveRole = (p.role === 'seeker' || (p.role === 'hider' && p.status === 'alive'));
  if (!isAliveRole || p.stunTimer > 0 || (p.webShotCooldown || 0) > 0) return;

  p.webShotCooldown = WEB_SHOT_COOLDOWN;
  const yaw = (msg && typeof msg.yaw === 'number' && isFinite(msg.yaw)) ? msg.yaw : p.yaw;
  p.yaw = yaw;
  const oz = Math.round((p.z || 0) * 100) / 100;
  const dx = -Math.sin(yaw), dy = -Math.cos(yaw);
  const ox = p.x + dx * 20;
  const oy = p.y + dy * 20;
  if (!hostRoom.webShots) hostRoom.webShots = [];
  const shotId = 'ws-' + (++itemUidCounter);

  // Kiểm tra ngay nếu đứng sát tường
  if (isWallTileAt(ox, oy, oz) || isBlockedByPropAt(ox, oy, oz, 4)) {
    hostBroadcast({
      type: 'webShotFired', id: shotId,
      x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: oz,
      yaw: Number(yaw.toFixed(3)), range: 24, speed: WEB_SHOT_SPEED
    });
    hostBroadcast({
      type: 'webShotImpact', id: shotId, kind: 'wall',
      x: Math.round(ox * 10) / 10, y: Math.round(oy * 10) / 10, z: oz, yaw: Number(yaw.toFixed(3))
    });
    hostFlushUrgentState();
    return;
  }

  hostRoom.webShots.push({
    id: shotId,
    casterId: p.id,
    casterRole: p.role,
    x: ox, y: oy, z: oz, yaw,
    dx, dy,
    traveled: 0,
    range: WEB_SHOT_RANGE,
    speed: WEB_SHOT_SPEED
  });
  hostBroadcast({
    type: 'webShotFired', id: shotId,
    x: Math.round(ox * 10) / 10, y: Math.round(oy * 10) / 10, z: oz,
    yaw: Number(yaw.toFixed(3)), range: WEB_SHOT_RANGE, speed: WEB_SHOT_SPEED
  });
  hostFlushUrgentState();
}

function hostHandleWebPull(playerId, msg) {
  if (!hostRoom || hostRoom.phase !== 'playing') return;
  if (msg) hostAcceptGuestPos(playerId, msg);
  const p = hostRoom.players[playerId];
  if (!p || !isSpidermanActive(p) || p.role !== 'seeker' || p.inMysteryRoom) return;
  if (p.status !== 'alive' && p.status !== 'seeking') return;
  if (p.stunTimer > 0 || (p.webPullCooldown || 0) > 0 || p.webPullState) return;

  const yaw = (msg && typeof msg.yaw === 'number' && isFinite(msg.yaw)) ? msg.yaw : p.yaw;
  p.yaw = yaw;
  const oz = Math.round((p.z || 0) * 100) / 100;
  const ox = p.x, oy = p.y;
  const dx = -Math.sin(yaw), dy = -Math.cos(yaw);
  const players = Object.values(hostRoom.players);
  const step = 8;

  for (let d = step; d <= WEB_PULL_RANGE; d += step) {
    const rx = ox + dx * d;
    const ry = oy + dy * d;

    // 1. Ưu tiên kiểm tra Người Chạy còn sống -> Kéo Người Chạy về phía Spider-Man
    let hitHider = null;
    let bestHiderDist = Infinity;
    for (let i = 0; i < players.length; i++) {
      const t = players[i];
      if (t.id === p.id || t.role !== 'hider' || t.status !== 'alive' || t.inMysteryRoom) continue;
      if (!isOnSameFloorBand(t.z, oz)) continue;
      const hd = Math.hypot(t.x - rx, t.y - ry);
      if (hd <= WEB_PULL_HIT_RADIUS && hd < bestHiderDist) {
        bestHiderDist = hd;
        hitHider = t;
      }
    }
    if (hitHider) {
      const destRawX = ox + dx * 38;
      const destRawY = oy + dy * 38;
      const safeDest = findSafeWebPullDest(ox, oy, destRawX, destRawY, oz, hostRoom.phase, hitHider);
      const pullDist = Math.hypot(hitHider.x - safeDest.x, hitHider.y - safeDest.y);
      const dur = Math.min(WEB_PULL_MAX_DURATION, Math.max(0.22, pullDist / WEB_PULL_SPEED));
      hitHider.webPullState = {
        mode: 'pulled',
        byId: p.id,
        targetX: safeDest.x,
        targetY: safeDest.y,
        z: oz,
        timer: dur
      };
      hitHider.moving = false;
      hitHider.vx = 0; hitHider.vy = 0;
      hitHider.posHistory = [];
      p.webPullCooldown = WEB_PULL_COOLDOWN;
      hostBroadcast({
        type: 'webPullEvent',
        mode: 'pullHider',
        fromId: p.id,
        targetId: hitHider.id,
        anchorX: Math.round(hitHider.x * 10) / 10,
        anchorY: Math.round(hitHider.y * 10) / 10,
        z: oz,
        duration: Number(dur.toFixed(2))
      });
      hostBroadcast({
        type: 'toast',
        message: `🪝 Spider-Man phóng tơ KÉO ${hitHider.name} về phía mình!`,
        style: 'danger'
      });
      hostFlushUrgentState();
      return;
    }

    // 2. Kiểm tra tường / vật cản -> Kéo Spider-Man lao tới bức tường đó
    if (isWallTileAt(rx, ry, oz) || isBlockedByPropAt(rx, ry, oz, 4)) {
      if (d < 42) {
        p.webPullCooldown = WEB_PULL_MISS_COOLDOWN;
        hostSendTo(p.id, { type: 'toast', message: '🕸️ Đứng quá sát tường!', style: 'info' });
        hostFlushUrgentState();
        return;
      }
      const stopBack = Math.max(0, d - (PLAYER_RADIUS + 14));
      const safeDest = findSafeWebPullDest(ox, oy, ox + dx * stopBack, oy + dy * stopBack, oz, hostRoom.phase, p);
      const grappleDist = Math.hypot(safeDest.x - ox, safeDest.y - oy);
      if (grappleDist < 16) {
        p.webPullCooldown = WEB_PULL_MISS_COOLDOWN;
        hostSendTo(p.id, { type: 'toast', message: '🕸️ Đứng quá sát tường!', style: 'info' });
        hostFlushUrgentState();
        return;
      }
      const dur = Math.min(WEB_PULL_MAX_DURATION, Math.max(0.20, grappleDist / WEB_PULL_SPEED));
      p.webPullState = {
        mode: 'grapple',
        wallX: rx,
        wallY: ry,
        targetX: safeDest.x,
        targetY: safeDest.y,
        z: oz,
        timer: dur
      };
      p.moving = false;
      p.vx = 0; p.vy = 0;
      p.posHistory = [];
      p.webPullCooldown = WEB_PULL_COOLDOWN;
      hostBroadcast({
        type: 'webPullEvent',
        mode: 'grappleWall',
        fromId: p.id,
        wallX: Math.round(rx * 10) / 10,
        wallY: Math.round(ry * 10) / 10,
        z: oz,
        duration: Number(dur.toFixed(2))
      });
      hostFlushUrgentState();
      return;
    }
  }

  // Trượt mục tiêu (không trúng tường lẫn Người Chạy trong tầm)
  p.webPullCooldown = WEB_PULL_MISS_COOLDOWN;
  hostBroadcast({
    type: 'webPullEvent',
    mode: 'miss',
    fromId: p.id,
    wallX: Math.round((ox + dx * WEB_PULL_RANGE) * 10) / 10,
    wallY: Math.round((oy + dy * WEB_PULL_RANGE) * 10) / 10,
    z: oz,
    duration: 0.25
  });
  hostSendTo(p.id, { type: 'toast', message: '🕸️ Tơ không trúng tường hay Người Chạy!', style: 'info' });
  hostFlushUrgentState();
}

function getSeekerMoveSpeed(seekerObj, inFinalMin) {
  if (inFinalMin) return SEEKER_FINAL_SPEED;
  const isHidden = !!(seekerObj && (seekerObj.secretChar || seekerObj.sansActive || seekerObj.knightActive || isSpidermanActive(seekerObj)));
  if (seekerObj && !isHidden && seekerObj.boostTimer > 0) return SEEKER_BOOST_SPEED;
  return SEEKER_SPEED;
}

function getPlayerMoveSpeed(pObj, inFinalMin) {
  if (!pObj) return HIDER_SPEED;
  let baseSpd = pObj.role === 'seeker' ? getSeekerMoveSpeed(pObj, inFinalMin) : HIDER_SPEED;
  const hasLuckySpd = ((pObj.luckySpeedTimer || pObj.luckySpeed || 0) > 0);
  const hasTotemSpd = ((pObj.totemTimer || pObj.totemShieldTimer || 0) > 0);
  if (hasLuckySpd) baseSpd = Math.round(baseSpd * LUCKY_SPEED_MULT);
  if (hasTotemSpd) {
    const totemMult = (typeof TOTEM_SPEED_MULT !== 'undefined') ? TOTEM_SPEED_MULT : 1.42;
    baseSpd = Math.round(baseSpd * totemMult);
  }
  if (hasLuckySpd || hasTotemSpd) baseSpd = Math.min(295, baseSpd);
  return baseSpd;
}

const VALID_SEEKER_SKILLS = ['boost', 'invis', 'trap', 'xray'];

function hostHandleSelectSeekerSkill(playerId, skillId) {
  if (!hostRoom || hostRoom.phase !== 'prep') return;
  if (!VALID_SEEKER_SKILLS.includes(skillId)) return;
  const p = hostRoom.players[playerId];
  const isHidden = !!(p && (p.secretChar || p.sansActive || p.knightActive || isSpidermanActive(p)));
  if (!p || p.role !== 'seeker' || isHidden) return;
  if (p.seekerSkill === skillId) return;
  p.seekerSkill = skillId;
  hostSendTo(playerId, { type: 'eventSound', kind: 'skillSelect' });
  hostFlushUrgentState();
}

function hostHandleSeekerSkill(playerId, msg) {
  if (!hostRoom || hostRoom.phase !== 'playing') return;
  if (msg) hostAcceptGuestPos(playerId, msg);
  const p = hostRoom.players[playerId];
  const isHidden = !!(p && (p.secretChar || p.sansActive || p.knightActive || isSpidermanActive(p)));
  if (!p || p.role !== 'seeker' || isHidden || p.stunTimer > 0) return;

  const skill = p.seekerSkill || 'boost';
  if (skill === 'boost') {
    if (hostRoom.timer <= FINAL_MINUTE_SEC) return; // Vào 1 phút cuối đã có tốc độ phút cuối cố định
    if (p.boostCooldown > 0 || p.boostTimer > 0) return;
    p.boostTimer = SEEKER_BOOST_DURATION;
    p.boostCooldown = SEEKER_BOOST_COOLDOWN;
    hostSendTo(playerId, { type: 'boostSound' });
    hostBroadcast({
      type: 'toast',
      message: `⚡ Người Bắt ${p.name} kích hoạt TĂNG TỐC trong ${SEEKER_BOOST_DURATION} giây!`,
      style: 'warning'
    });
    hostFlushUrgentState();
  } else if (skill === 'invis') {
    if ((p.seekerInvisCooldown || 0) > 0 || (p.seekerInvisTimer || 0) > 0) return;
    p.seekerInvisTimer = SEEKER_INVIS_DURATION;
    p.seekerInvisCooldown = SEEKER_INVIS_COOLDOWN;
    hostSendTo(playerId, { type: 'eventSound', kind: 'seekerInvis' });
    hostSendTo(playerId, {
      type: 'toast',
      message: `👻 Đã kích hoạt TÀNG HÌNH trong ${SEEKER_INVIS_DURATION} giây! (Giấu thân & ánh sáng · Hồi ${SEEKER_INVIS_COOLDOWN}s)`,
      style: 'success'
    });
    hostFlushUrgentState();
  } else if (skill === 'trap') {
    if ((p.trapCount || 0) <= 0) return;
    const nowMs = performance.now();
    if (nowMs - (p._lastTrapAtMs || 0) < 350) return;
    p._lastTrapAtMs = nowMs;
    p.trapCount--;
    if (!hostRoom.traps) hostRoom.traps = [];
    trapUidCounter++;
    hostRoom.traps.push({
      id: 'tr-' + trapUidCounter,
      x: Math.round(p.x),
      y: Math.round(p.y),
      z: Math.round((p.z || 0) * 100) / 100,
      o: p.id,
      ownerName: p.name
    });
    hostSendTo(playerId, { type: 'eventSound', kind: 'trapPlace' });
    hostSendTo(playerId, {
      type: 'toast',
      message: `🪤 Đã đặt BẪY TÀNG HÌNH! (Còn ${p.trapCount}/${SEEKER_TRAP_MAX_COUNT} bẫy)`,
      style: 'info'
    });
    hostFlushUrgentState();
  } else if (skill === 'xray') {
    if ((p.seekerXrayCooldown || 0) > 0 || (p.seekerXrayTimer || 0) > 0) return;
    p.seekerXrayTimer = SEEKER_XRAY_DURATION;
    p.seekerXrayCooldown = SEEKER_XRAY_COOLDOWN;
    hostSendTo(playerId, { type: 'eventSound', kind: 'seekerXray' });
    hostSendTo(playerId, {
      type: 'toast',
      message: `👁️ Đã kích hoạt NHÌN XUYÊN THẤU trong ${SEEKER_XRAY_DURATION} giây! (Hồi ${SEEKER_XRAY_COOLDOWN}s)`,
      style: 'warning'
    });
    hostFlushUrgentState();
  }
}
function hostHandleSeekerBoost(playerId, msg) { hostHandleSeekerSkill(playerId, msg); }

// =========================================================================
// HỆ THỐNG SỰ KIỆN NGẪU NHIÊN MỖI 60S (CÚP ĐIỆN 40% · MẤT TÍN HIỆU 40% · CỬA BÍ ẨN 20%)
// =========================================================================
function pickEventSpawnTile(minDistTiles = 6, maxDistTiles = 15) {
  const pool = validFloorTiles.filter(t => {
    const d = Math.hypot(t.r - CENTER_TILE, t.c - CENTER_TILE);
    return d >= minDistTiles && d <= maxDistTiles;
  });
  const candidates = pool.length > 0 ? pool : validFloorTiles;
  if (candidates.length === 0) return { x: (CENTER_TILE + 6.5) * TILE_SIZE, y: (CENTER_TILE + 0.5) * TILE_SIZE, z: 0 };
  for (let attempt = 0; attempt < 35; attempt++) {
    const cand = candidates[Math.floor(Math.random() * candidates.length)];
    const cx = (cand.c + 0.5) * TILE_SIZE, cy = (cand.r + 0.5) * TILE_SIZE, cz = cand.z || 0;
    const closePl = hostRoom && Object.values(hostRoom.players).some(p => !p.inMysteryRoom && isOnSameFloorBand(p.z, cz) && Math.hypot(p.x - cx, p.y - cy) < TILE_SIZE * 3);
    const closeIt = hostRoom && hostRoom.items.some(it => isOnSameFloorBand(it.z, cz) && Math.hypot(it.x - cx, it.y - cy) < TILE_SIZE * 2.5);
    if (!closePl && !closeIt && isSpawnPosClearOfProps(cx, cy, cz, 4)) return { x: Math.round(cx), y: Math.round(cy), z: cz };
  }
  const fb = candidates[Math.floor(Math.random() * candidates.length)];
  return { x: Math.round((fb.c + 0.5) * TILE_SIZE), y: Math.round((fb.r + 0.5) * TILE_SIZE), z: fb.z || 0 };
}

function hostEndActiveEvent() {
  if (!hostRoom) return;
  hostRoom.activeEvent = null;
  hostRoom.eventTimer = EVENT_INTERVAL_SEC;
  hostFlushUrgentState();
}

function hostSendToRole(role, packet) {
  if (!hostRoom) return;
  Object.values(hostRoom.players).forEach(pl => {
    if (!pl.isBot && pl.role === role) hostSendTo(pl.id, packet);
  });
}

function hostSpawnRandomEvent(forcedType = null) {
  if (!hostRoom || hostRoom.phase !== 'playing' || hostRoom.activeEvent) return null;
  let evType = forcedType;
  if (!evType) {
    const roll = Math.random();
    if (roll < EVENT_PROB_BLACKOUT) evType = 'blackout';
    else if (roll < EVENT_PROB_BLACKOUT + EVENT_PROB_SIGNAL_LOSS) evType = 'signalLoss';
    else evType = 'mysteryDoor';
  }
  const pos = pickEventSpawnTile(6, evType === 'blackout' ? 15 : 14);
  if (evType === 'blackout') {
    hostRoom.activeEvent = { type: 'blackout', x: pos.x, y: pos.y, z: pos.z || 0 };
    hostSendToRole('hider', { type: 'eventSound', kind: 'blackout' });
    hostSendToRole('hider', { type: 'toast', message: '🌑 SỰ KIỆN: CÚP ĐIỆN! Tầm nhìn giảm mạnh — hãy tìm & nhấn E sửa MÁY PHÁT ĐIỆN!', style: 'danger' });
    hostSendToRole('seeker', { type: 'toast', message: '🌑 SỰ KIỆN: CÚP ĐIỆN! Tầm nhìn Người Chạy đã giảm (Người Bắt miễn nhiễm)!', style: 'info' });
  } else if (evType === 'signalLoss') {
    hostRoom.activeEvent = { type: 'signalLoss', x: pos.x, y: pos.y, z: pos.z || 0 };
    hostSendToRole('hider', { type: 'eventSound', kind: 'signalLoss' });
    hostSendToRole('hider', { type: 'toast', message: '📡 SỰ KIỆN: MẤT TÍN HIỆU! Bản đồ đã tắt — hãy tìm & nhấn E sửa MÁY PHÁT TÍN HIỆU!', style: 'warning' });
    hostSendToRole('seeker', { type: 'toast', message: '📡 SỰ KIỆN: MẤT TÍN HIỆU! Bản đồ Người Chạy đã tắt (Người Bắt miễn nhiễm)!', style: 'info' });
  } else {
    hostRoom.activeEvent = {
      type: 'mysteryDoor', x: pos.x, y: pos.y, z: pos.z || 0,
      doorOpen: true, doorWaitTimer: MYSTERY_DOOR_WAIT_SEC,
      occupantId: null, roomTimer: 0
    };
    hostSendToRole('hider', { type: 'eventSound', kind: 'doorSpawn' });
    hostSendToRole('hider', { type: 'toast', message: '🚪 SỰ KIỆN: CÁNH CỬA BÍ ẨN đã xuất hiện trong mê cung! (Tối đa 1 Người Chạy bước vào)', style: 'warning' });
    hostSendToRole('seeker', { type: 'toast', message: '🚪 SỰ KIỆN: CÁNH CỬA BÍ ẨN đã xuất hiện (chỉ dành cho Người Chạy)!', style: 'info' });
  }
  hostFlushUrgentState();
  return hostRoom.activeEvent;
}

function hostFindSafeReturnPos(preferred) {
  const seekers = hostRoom ? Object.values(hostRoom.players).filter(pl => pl.role === 'seeker') : [];
  const minDistSeekers = (px, py, pz) => seekers.length
    ? Math.min(...seekers.map(s => Math.hypot(s.x - px, s.y - py) + (isOnSameFloorBand(s.z, pz) ? 0 : 350)))
    : 999;
  if (preferred && minDistSeekers(preferred.x, preferred.y, preferred.z || 0) > 135 && isSpawnPosClearOfProps(preferred.x, preferred.y, preferred.z || 0, 2)) {
    return { x: preferred.x, y: preferred.y, z: preferred.z || 0 };
  }
  const pool = validHiderSpawns.length > 0 ? validHiderSpawns : validFloorTiles;
  let best = preferred ? { x: preferred.x, y: preferred.y, z: preferred.z || 0 } : { x: (CENTER_TILE + 6.5) * TILE_SIZE, y: (CENTER_TILE + 0.5) * TILE_SIZE, z: 0 };
  let bestDist = -1;
  for (let i = 0; i < Math.min(24, pool.length); i++) {
    const t = pool[Math.floor(Math.random() * pool.length)];
    const cx = (t.c + 0.5) * TILE_SIZE, cy = (t.r + 0.5) * TILE_SIZE, cz = t.z || 0;
    const d = minDistSeekers(cx, cy, cz);
    if (d > bestDist) { bestDist = d; best = { x: cx, y: cy, z: cz }; }
  }
  return best;
}

function hostExitMysteryRoom(p, outcome) {
  if (!hostRoom || !p) return;
  const ret = hostFindSafeReturnPos(p.mysteryReturnPos);
  p.inMysteryRoom = false;
  p.mysteryReturnPos = null;
  p.x = ret.x;
  p.y = ret.y;
  p.z = ret.z || 0;
  p.vx = 0; p.vy = 0;
  p.tpSeq++;
  p.posHistory = [];

  if (outcome === 'reward') {
    const forcedReward = hostRoom._forceMysteryReward;
    hostRoom._forceMysteryReward = null;
    const ownsTotem = !!p.hasTotem;
    const ownsCloak = !!p.hasCloakSkill;
    let rewardType = null;
    if (forcedReward === 'totem' || forcedReward === 'cloak') {
      rewardType = forcedReward;
    } else if (!ownsTotem && !ownsCloak) {
      rewardType = Math.random() < 0.5 ? 'totem' : 'cloak';
    } else if (ownsCloak && !ownsTotem) {
      rewardType = 'totem';
    } else if (ownsTotem && !ownsCloak) {
      rewardType = 'cloak';
    } else {
      rewardType = 'totem';
    }

    p.graceTimer = Math.max(p.graceTimer, 2.0);
    hostSendTo(p.id, { type: 'eventSound', kind: 'judgementWin' });

    if (rewardType === 'totem') {
      p.hasTotem = true;
      if (ownsTotem) {
        hostSendTo(p.id, { type: 'toast', message: `✨ PHÁN XÉT THÀNH CÔNG! Bạn đã có sẵn TOTEM BẤT TỬ (tối đa 1, không cộng dồn)!`, style: 'info' });
      } else {
        const tDur = (typeof TOTEM_DURATION !== 'undefined') ? TOTEM_DURATION : 5;
        hostSendTo(p.id, { type: 'toast', message: `✨ PHÁN XÉT THÀNH CÔNG! Nhận TOTEM BẤT TỬ (Bị động: tự cứu khi bị bắt — không mất tim, Bất tử & Tăng tốc ${tDur}s)!`, style: 'success' });
      }
      hostBroadcast({ type: 'toast', message: `🏛️ ${p.name} đã mở Cửa Phán Xét thành công và rời khỏi Căn Phòng Bí Ẩn!`, style: 'info' });
    } else {
      p.hasCloakSkill = true;
      if (ownsCloak) {
        hostSendTo(p.id, { type: 'toast', message: `✨ PHÁN XÉT THÀNH CÔNG! Bạn đã có sẵn kỹ năng 👻 TÀNG HÌNH BẤT TỬ [R] (không cộng dồn)!`, style: 'info' });
      } else {
        hostSendTo(p.id, { type: 'toast', message: `✨ PHÁN XÉT THÀNH CÔNG! Nhận kỹ năng chủ động 👻 TÀNG HÌNH BẤT TỬ ${CLOAK_SKILL_DURATION}s (Nhấn R)!`, style: 'success' });
      }
      hostBroadcast({ type: 'toast', message: `🏛️ ${p.name} đã mở Cửa Phán Xét thành công và rời khỏi Căn Phòng Bí Ẩn!`, style: 'info' });
    }
  } else {
    p.hearts = Math.max(0, (typeof p.hearts === 'number' ? p.hearts : HIDER_MAX_HEARTS) - 1);
    hostSendTo(p.id, { type: 'eventSound', kind: 'judgementPunish' });
    if (p.hearts <= 0) {
      p.status = 'eliminated';
      p.elimReason = 'mysteryRoom';
      p.lockTimer = 0;
      p.hasTotem = false;
      p.totemShieldTimer = 0;
      if (p.hasItem) { p.hasItem = false; hostMaintainFlashlights(); }
      const deathMsg = outcome === 'timeout'
        ? `💀 ${p.name} ở quá ${MYSTERY_ROOM_TIME_LIMIT}s trong Căn Phòng Bí Ẩn, hết tim và đã CHẾT!`
        : `💀 ${p.name} mở Cửa Phán Xét bị mất tim cuối cùng và đã CHẾT!`;
      hostBroadcast({ type: 'toast', message: deathMsg, style: 'danger' });
      hostCheckMatchEnd();
    } else {
      p.graceTimer = Math.max(p.graceTimer, 2.0);
      const hurtMsg = outcome === 'timeout'
        ? `💔 ${p.name} ở quá ${MYSTERY_ROOM_TIME_LIMIT}s trong Căn Phòng Bí Ẩn — mất 1 ❤️ và bị đá ra ngoài! (Còn ${p.hearts}/${HIDER_MAX_HEARTS} ❤️)`
        : `💔 ${p.name} mở Cửa Phán Xét bị mất 1 ❤️ và bị đẩy ra ngoài! (Còn ${p.hearts}/${HIDER_MAX_HEARTS} ❤️)`;
      hostBroadcast({ type: 'toast', message: hurtMsg, style: 'warning' });
    }
  }
  hostEndActiveEvent();
}

function hostHandleEventInteract(playerId, msg) {
  if (!hostRoom || hostRoom.phase !== 'playing' || !hostRoom.activeEvent) return;
  if (msg) hostAcceptGuestPos(playerId, msg);
  const p = hostRoom.players[playerId];
  // Người Bắt hoàn toàn miễn nhiễm sự kiện & KHÔNG ĐƯỢC phép sửa máy hay vào Cánh Cửa Bí Ẩn
  if (!p || p.role !== 'hider' || p.status !== 'alive' || p.stunTimer > 0) return;

  const ev = hostRoom.activeEvent;
  if (ev.type === 'blackout') {
    if (!p.inMysteryRoom && isOnSameFloorBand(p.z, ev.z) && Math.hypot(p.x - ev.x, p.y - ev.y) <= EVENT_INTERACT_DIST + 18) {
      hostBroadcast({ type: 'eventSound', kind: 'powerRestore' });
      hostBroadcast({ type: 'toast', message: `⚡ ${p.name} đã sửa xong MÁY PHÁT ĐIỆN! Ánh sáng đã trở lại bình thường!`, style: 'success' });
      hostEndActiveEvent();
    }
  } else if (ev.type === 'signalLoss') {
    if (!p.inMysteryRoom && isOnSameFloorBand(p.z, ev.z) && Math.hypot(p.x - ev.x, p.y - ev.y) <= EVENT_INTERACT_DIST + 18) {
      hostBroadcast({ type: 'eventSound', kind: 'signalRestore' });
      hostBroadcast({ type: 'toast', message: `📡 ${p.name} đã sửa xong MÁY PHÁT TÍN HIỆU! Bản đồ đã hoạt động trở lại!`, style: 'success' });
      hostEndActiveEvent();
    }
  } else if (ev.type === 'mysteryDoor') {
    if (ev.doorOpen && !p.inMysteryRoom && !p.isBot && isOnSameFloorBand(p.z, ev.z) && Math.hypot(p.x - ev.x, p.y - ev.y) <= EVENT_INTERACT_DIST + 20) {
      // Cánh cửa chỉ chứa tối đa 1 người -> biến mất ngay khi có người bước vào!
      ev.doorOpen = false;
      ev.occupantId = p.id;
      ev.roomTimer = MYSTERY_ROOM_TIME_LIMIT;
      p.mysteryReturnPos = { x: p.x, y: p.y, z: p.z || 0 };
      p.inMysteryRoom = true;
      p.x = MYSTERY_ORIGIN_X;
      p.y = MYSTERY_START_Y;
      p.z = 0;
      p.yaw = 0;
      p.vx = 0; p.vy = 0;
      p.tpSeq++;
      p.posHistory = [];
      hostSendTo(p.id, { type: 'eventSound', kind: 'enterHall' });
      hostBroadcast({ type: 'toast', message: `🚪 ${p.name} đã bước vào CÁNH CỬA BÍ ẨN! Cánh cửa đã biến mất!`, style: 'warning' });
      hostSendTo(p.id, { type: 'toast', message: `🏛️ Chào mừng tới Hành Lang Phán Xét! Chạy tới cuối đường mở cửa trong ${MYSTERY_ROOM_TIME_LIMIT}s!`, style: 'info' });
      hostFlushUrgentState();
    } else if (!ev.doorOpen && ev.occupantId === p.id && p.inMysteryRoom && Math.hypot(p.x - MYSTERY_ORIGIN_X, p.y - MYSTERY_END_Y) <= EVENT_INTERACT_DIST + 28) {
      // Cuối đường mở cửa -> 2 trường hợp ngẫu nhiên 50/50
      const forced = hostRoom._forceMysteryOutcome;
      hostRoom._forceMysteryOutcome = null;
      const winReward = forced ? (forced === 'reward') : (Math.random() < 0.5);
      hostExitMysteryRoom(p, winReward ? 'reward' : 'punish');
    }
  }
}

function hostHandleUseCloak(playerId, msg) {
  if (!hostRoom || hostRoom.phase !== 'playing') return;
  if (msg) hostAcceptGuestPos(playerId, msg);
  const p = hostRoom.players[playerId];
  if (!p || p.role !== 'hider' || p.status !== 'alive' || p.inMysteryRoom || !p.hasCloakSkill || (p.cloakTimer || 0) > 0) return;

  p.hasCloakSkill = false;
  p.cloakTimer = CLOAK_SKILL_DURATION;
  p.stunTimer = 0;
  hostSendTo(p.id, { type: 'eventSound', kind: 'cloakOn' });
  hostSendTo(p.id, { type: 'toast', message: `👻 Đã kích hoạt TÀNG HÌNH & BẤT TỬ trong ${CLOAK_SKILL_DURATION} giây!`, style: 'success' });
  hostFlushUrgentState();
}

function serializeActiveEvent(ev) {
  if (!ev) return null;
  if (ev.type === 'blackout') return { t: 'blackout', x: ev.x, y: ev.y, z: ev.z || 0 };
  if (ev.type === 'signalLoss') return { t: 'signalLoss', x: ev.x, y: ev.y, z: ev.z || 0 };
  if (ev.type === 'mysteryDoor') {
    return {
      t: 'mysteryDoor',
      x: ev.x, y: ev.y, z: ev.z || 0,
      open: !!ev.doorOpen,
      wait: Math.ceil(ev.doorWaitTimer || 0),
      occ: ev.occupantId || null,
      rem: Number((ev.roomTimer || 0).toFixed(1))
    };
  }
  return null;
}

function followFlowField(bot, flowField) {
  if (!flowField || flowField.length === 0) return false;
  const r = Math.max(0, Math.min(MAP_SIZE - 1, Math.floor(bot.y / TILE_SIZE)));
  const c = Math.max(0, Math.min(MAP_SIZE - 1, Math.floor(bot.x / TILE_SIZE)));
  const nxt = flowField[r]?.[c];
  if (!nxt) return false;
  const dx = (nxt.c + 0.5) * TILE_SIZE - bot.x;
  const dy = (nxt.r + 0.5) * TILE_SIZE - bot.y;
  const d = Math.hypot(dx, dy) || 1;
  bot.input = { dx: dx / d, dy: dy / d };
  bot.yaw = Math.atan2(-bot.input.dx, -bot.input.dy);
  return true;
}

function updateBotAI(bot, players, seekers, dt, xrayOn) {
  if (bot.stunTimer > 0) { bot.input = { dx: 0, dy: 0 }; return; }
  bot.botThink -= dt;
  const botFloor = getFloorIndexFromZ(bot.z || 0);
  if (bot.role === 'seeker') {
    if (hostRoom.phase === 'prep') { bot.input = { dx: 0, dy: 0 }; return; }
    if (bot.blindTimer > 0) {
      if (bot.botThink <= 0) { bot.botThink = 0.6; const a = Math.random() * Math.PI * 2; bot.botDir = { dx: Math.cos(a) * 0.45, dy: Math.sin(a) * 0.45 }; }
      bot.input = { ...bot.botDir }; return;
    }
    let target = null, bestScore = Infinity, targetDist = Infinity;
    const botXrayOn = xrayOn || (bot.seekerXrayTimer || 0) > 0;
    const visionRange = botXrayOn ? 9999 : 400;
    players.forEach(p => {
      if (p.role === 'hider' && p.status === 'alive' && !p.inMysteryRoom && p.graceTimer <= 0 && (p.cloakTimer || 0) <= 0 && (p.totemShieldTimer || 0) <= 0 && (p.luckyInvisTimer || 0) <= 0) {
        const sameFl = isOnSameFloorBand(bot.z, p.z);
        const d = Math.hypot(p.x - bot.x, p.y - bot.y);
        const canSee = botXrayOn || (p.luckyExposedTimer || 0) > 0 || (p.trapExposedTimer || 0) > 0 || (sameFl && d < visionRange && hasLineOfSight(bot.x, bot.y, p.x, p.y, bot.z || 0, p.z || 0));
        const score = d + (sameFl ? 0 : 280);
        if (score < bestScore && canSee) { bestScore = score; targetDist = d; target = p; }
      }
    });
    if (target) {
      const targetFloor = getFloorIndexFromZ(target.z || 0);
      if (activeMapGridUpper && targetFloor !== botFloor) {
        const stairFlow = (botFloor === 0) ? flowToStairLower : flowToStairUpper;
        if (followFlowField(bot, stairFlow)) return;
      }
      bot.input = { dx: (target.x - bot.x) / (targetDist || 1), dy: (target.y - bot.y) / (targetDist || 1) };
      if (isOnSameFloorBand(bot.z, target.z) && targetDist > 90 && targetDist < 360) hostHandleSeekerSkill(bot.id, null);
    }
    else if (bot.botThink <= 0) {
      bot.botThink = 1.0 + Math.random(); const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
      bot.botDir = { dx: dirs[Math.floor(Math.random() * 4)][0], dy: dirs[Math.floor(Math.random() * 4)][1] };
      bot.input = { ...bot.botDir };
    } else bot.input = { ...bot.botDir };
    if (Math.hypot(bot.input.dx, bot.input.dy) > 0.1) bot.yaw = Math.atan2(-bot.input.dx, -bot.input.dy);
  } else if (bot.status === 'alive') {
    const visibleSeekers = (seekers || []).filter(s => (s.luckyInvisTimer || 0) <= 0 && (s.seekerInvisTimer || 0) <= 0 && isOnSameFloorBand(bot.z, s.z));
    let nearestSeeker = null, nearestDist = Infinity;
    visibleSeekers.forEach(s => {
      const d = Math.hypot(s.x - bot.x, s.y - bot.y);
      if (d < nearestDist) { nearestDist = d; nearestSeeker = s; }
    });
    if (bot.hasItem && nearestSeeker && nearestSeeker.blindTimer <= 0) {
      if (nearestDist < FLASH_RANGE * 0.8 && hasLineOfSight(bot.x, bot.y, nearestSeeker.x, nearestSeeker.y, bot.z || 0, nearestSeeker.z || 0)) {
        bot.yaw = Math.atan2(-(nearestSeeker.x - bot.x), -(nearestSeeker.y - bot.y)); hostHandleUseFlashlight(bot.id, null); return;
      }
    }
    if (nearestSeeker && nearestDist < 260) {
      const dx = bot.x - nearestSeeker.x, dy = bot.y - nearestSeeker.y, d = Math.hypot(dx, dy) || 1;
      bot.input = { dx: dx / d, dy: dy / d }; bot.yaw = Math.atan2(-bot.input.dx, -bot.input.dy); return;
    }
    const needRescue = players.some(p => p.role === 'hider' && p.status === 'jailed' && p.lockTimer <= 0);
    const seekerNearCenter = (seekers || []).some(s => (s.luckyInvisTimer || 0) <= 0 && (s.seekerInvisTimer || 0) <= 0 && isOnSameFloorBand(s.z, 0) && Math.hypot(s.x - (CENTER_TILE + 0.5) * TILE_SIZE, s.y - (CENTER_TILE + 0.5) * TILE_SIZE) < 270);
    if (hostRoom.phase === 'playing' && needRescue && !seekerNearCenter) {
      if (botFloor === 1 && followFlowField(bot, flowToStairUpper)) return;
      if (isOnSameFloorBand(bot.z, 0) && isInRescueZone(bot.x, bot.y)) { hostHandleRescue(bot.id, null); return; }
      if (followFlowField(bot, flowToCenter)) return;
    }
    if (bot.botThink <= 0) {
      bot.botThink = 1.0 + Math.random() * 1.4; const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
      const pick = dirs[Math.floor(Math.random() * 4)]; bot.botDir = { dx: pick[0], dy: pick[1] };
    }
    bot.input = { ...bot.botDir };
    if (Math.hypot(bot.input.dx, bot.input.dy) > 0.1) bot.yaw = Math.atan2(-bot.input.dx, -bot.input.dy);
  } else bot.input = { dx: 0, dy: 0 };
}

function startHostGameLoop() {
  if (hostLoopHandle) hostLoopHandle.stop();
  let lastTick = performance.now();
  hostLoopHandle = createBackgroundSafeLoop(() => {
    const nowMs = performance.now();
    const DT = Math.min(0.1, Math.max(0.005, (nowMs - lastTick) / 1000)); lastTick = nowMs;
    if (!hostRoom || (hostRoom.phase !== 'prep' && hostRoom.phase !== 'playing')) return;

    hostRoom.timer -= DT;
    if (hostRoom.phase === 'prep' && hostRoom.timer <= 0) {
      hostRoom.phase = 'playing'; hostRoom.timer = hostRoom.matchDuration; hostRoom.finalMinuteAlerted = false; hostRoom.luckyBlock = null; hostRoom.luckySpawnTimer = LUCKY_FIRST_SPAWN_SEC; hostRoom.activeEvent = null; hostRoom.eventTimer = EVENT_INTERVAL_SEC;
      hostBroadcast({ type: 'toast', message: '🚨 LỒNG ĐÃ MỞ! Hãy chú ý ánh sáng đỏ của Người Bắt!', style: 'danger' });
    } else if (hostRoom.phase === 'playing') {
      if (hostRoom.timer <= FINAL_MINUTE_SEC && !hostRoom.finalMinuteAlerted) {
        hostRoom.finalMinuteAlerted = true;
        Object.values(hostRoom.players).forEach(pl => { pl.boostTimer = 0; });
        hostBroadcast({ type: 'toast', message: `👁️ 1 PHÚT CUỐI! Người Bắt tăng tốc cố định & Đôi Mắt Thấu Thị nháy ${XRAY_ON_SEC}s/${XRAY_OFF_SEC}s!`, style: 'danger' });
      }
      if (hostRoom.timer <= 0) { hostRoom.timer = 0; hostFinalizeMatch('⏱️ HẾT GIỜ! Những Người Chạy còn sống sót đã chiến thắng!', false); return; }
      // Cơ chế Lucky Block bí mật: tối đa 1 khối trong map, xuất hiện sau 30s và hồi sau 50s kể từ lúc nhặt
      if (!hostRoom.luckyBlock) {
        hostRoom.luckySpawnTimer = Math.max(0, (hostRoom.luckySpawnTimer ?? LUCKY_FIRST_SPAWN_SEC) - DT);
        if (hostRoom.luckySpawnTimer <= 0) hostSpawnLuckyBlock();
      }
      // Hệ thống Sự Kiện Ngẫu Nhiên mỗi 60s (chỉ đếm giờ khi KHÔNG có sự kiện đang diễn ra!)
      if (!hostRoom.activeEvent) {
        hostRoom.eventTimer = Math.max(0, (hostRoom.eventTimer ?? EVENT_INTERVAL_SEC) - DT);
        if (hostRoom.eventTimer <= 0) hostSpawnRandomEvent();
      } else if (hostRoom.activeEvent.type === 'mysteryDoor') {
        const ev = hostRoom.activeEvent;
        if (ev.doorOpen) {
          ev.doorWaitTimer = Math.max(0, (ev.doorWaitTimer ?? MYSTERY_DOOR_WAIT_SEC) - DT);
          if (ev.doorWaitTimer <= 0) {
            hostBroadcast({ type: 'toast', message: '🚪 Cánh Cửa Bí Ẩn đã khép lại vì không có ai bước vào!', style: 'info' });
            hostEndActiveEvent();
          }
        } else if (ev.occupantId) {
          const occ = hostRoom.players[ev.occupantId];
          if (!occ || occ.status !== 'alive' || !occ.inMysteryRoom) {
            hostEndActiveEvent();
          } else {
            ev.roomTimer = Math.max(0, (ev.roomTimer ?? MYSTERY_ROOM_TIME_LIMIT) - DT);
            if (ev.roomTimer <= 0) {
              hostExitMysteryRoom(occ, 'timeout');
            }
          }
        }
      }
    }

    const inFinalMin = (hostRoom.phase === 'playing' && hostRoom.timer <= FINAL_MINUTE_SEC);
    let pulseOn = false, pulseCountdown = 0;
    if (inFinalMin) {
      const mod = Math.max(0, FINAL_MINUTE_SEC - hostRoom.timer) % XRAY_CYCLE_SEC;
      if (mod < XRAY_ON_SEC) { pulseOn = true; pulseCountdown = Number((XRAY_ON_SEC - mod).toFixed(1)); }
      else { pulseOn = false; pulseCountdown = Math.ceil(XRAY_CYCLE_SEC - mod); }
    }

    const players = Object.values(hostRoom.players), seekers = players.filter(p => p.role === 'seeker');
    const prevPos = {};
    for (const p of players) {
      if (p.graceTimer > 0) p.graceTimer = Math.max(0, p.graceTimer - DT);
      if (p.blindTimer > 0) p.blindTimer = Math.max(0, p.blindTimer - DT);
      if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - DT);
      if (p.blasterCooldown > 0) p.blasterCooldown = Math.max(0, p.blasterCooldown - DT);
      if (p.shadeCooldown > 0) p.shadeCooldown = Math.max(0, p.shadeCooldown - DT);
      if (p.webShotCooldown > 0) p.webShotCooldown = Math.max(0, p.webShotCooldown - DT);
      if (p.webPullCooldown > 0) p.webPullCooldown = Math.max(0, p.webPullCooldown - DT);
      if (inFinalMin) { p.boostTimer = 0; }
      else if (p.boostTimer > 0) { p.boostTimer = Math.max(0, p.boostTimer - DT); }
      if (p.boostCooldown > 0) p.boostCooldown = Math.max(0, p.boostCooldown - DT);
      if (p.seekerInvisTimer > 0) p.seekerInvisTimer = Math.max(0, p.seekerInvisTimer - DT);
      if (p.seekerInvisCooldown > 0) p.seekerInvisCooldown = Math.max(0, p.seekerInvisCooldown - DT);
      if (p.seekerXrayTimer > 0) p.seekerXrayTimer = Math.max(0, p.seekerXrayTimer - DT);
      if (p.seekerXrayCooldown > 0) p.seekerXrayCooldown = Math.max(0, p.seekerXrayCooldown - DT);
      if (p.trapExposedTimer > 0) p.trapExposedTimer = Math.max(0, p.trapExposedTimer - DT);
      if (p.luckySpeedTimer > 0) p.luckySpeedTimer = Math.max(0, p.luckySpeedTimer - DT);
      if (p.luckyVisionTimer > 0) p.luckyVisionTimer = Math.max(0, p.luckyVisionTimer - DT);
      if (p.luckyExposedTimer > 0) p.luckyExposedTimer = Math.max(0, p.luckyExposedTimer - DT);
      if (p.luckyInvisTimer > 0) p.luckyInvisTimer = Math.max(0, p.luckyInvisTimer - DT);
      if (p.cloakTimer > 0) p.cloakTimer = Math.max(0, p.cloakTimer - DT);
      if (p.totemShieldTimer > 0) p.totemShieldTimer = Math.max(0, p.totemShieldTimer - DT);
      if (p.status === 'jailed' && p.lockTimer > 0) {
        const prev = Math.ceil(p.lockTimer); p.lockTimer = Math.max(0, p.lockTimer - DT);
        if (prev > 0 && p.lockTimer === 0) hostBroadcast({ type: 'toast', message: `🔓 ${p.name} đã hết ${JAIL_LOCK_SECONDS}s khóa! Có thể CỨU!`, style: 'success' });
      }
      if (p.webPullState) {
        const st = p.webPullState;
        const canContinue = (p.stunTimer <= 0 && !p.inMysteryRoom && (p.status === 'alive' || p.status === 'seeking'));
        if (!canContinue) {
          p.webPullState = null;
          p.vx = 0; p.vy = 0;
          p.tpSeq++;
        } else {
          const px = p.x, py = p.y;
          const dx = st.targetX - p.x, dy = st.targetY - p.y;
          const dist = Math.hypot(dx, dy);
          st.timer -= DT;
          if (dist < 14 || st.timer <= 0) {
            if (dist >= 1 && dist < 14 && !collidesWithMap(st.targetX, st.targetY, PLAYER_RADIUS, hostRoom.phase, p)) {
              p.x = st.targetX; p.y = st.targetY;
            }
            p.webPullState = null;
            p.vx = 0; p.vy = 0;
            p.moving = false;
            p.tpSeq++;
          } else {
            const moveDist = Math.min(dist, WEB_PULL_SPEED * DT);
            const subSteps = Math.max(1, Math.ceil(moveDist / 10));
            const sx = (dx / dist) * (moveDist / subSteps);
            const sy = (dy / dist) * (moveDist / subSteps);
            for (let k = 0; k < subSteps; k++) {
              const nx = p.x + sx, ny = p.y + sy;
              if (!collidesWithMap(nx, ny, PLAYER_RADIUS, hostRoom.phase, p)) {
                p.x = nx; p.y = ny;
              } else {
                let slid = false;
                if (!collidesWithMap(nx, p.y, PLAYER_RADIUS, hostRoom.phase, p)) { p.x = nx; slid = true; }
                if (!collidesWithMap(p.x, ny, PLAYER_RADIUS, hostRoom.phase, p)) { p.y = ny; slid = true; }
                if (!slid) { st.timer = 0; break; }
              }
            }
            updatePlayerElevation(p);
            p.moving = true;
            p.vx = DT > 0.001 ? (p.x - px) / DT : 0;
            p.vy = DT > 0.001 ? (p.y - py) / DT : 0;
            p._loopPrevX = p.x; p._loopPrevY = p.y; p._loopPrevTpSeq = p.tpSeq;
            if (st.timer <= 0) {
              p.webPullState = null;
              p.vx = 0; p.vy = 0;
              p.moving = false;
              p.tpSeq++;
            }
          }
          prevPos[p.id] = { x: px, y: py };
          recordPlayerPosHistory(p, nowMs);
        }
      } else if (p.isBot && (p.status === 'alive' || p.status === 'seeking')) {
        const px = p.x, py = p.y; updateBotAI(p, players, seekers, DT, pulseOn);
        if ((p._botSlideTimer || 0) > 0) {
          p._botSlideTimer = Math.max(0, p._botSlideTimer - DT);
          const ilen = Math.hypot(p.input.dx, p.input.dy);
          if (ilen > 0.1) {
            const nx = p.input.dx / ilen, ny = p.input.dy / ilen;
            const sign = p._botSlideSign || 1;
            const sx = nx * 0.45 + (-ny * sign) * 0.89;
            const sy = ny * 0.45 + (nx * sign) * 0.89;
            const sm = Math.hypot(sx, sy) || 1;
            p.input = { dx: sx / sm, dy: sy / sm };
            p.yaw = Math.atan2(-p.input.dx, -p.input.dy);
          }
        }
        const botSpd = getPlayerMoveSpeed(p, inFinalMin); moveWithCollision(p, p.input.dx * botSpd, p.input.dy * botSpd, DT, hostRoom.phase);
        p.moving = Math.hypot(p.x - px, p.y - py) > 0.5;
        if (!p.moving && Math.hypot(p.input.dx, p.input.dy) > 0.1 && p.stunTimer <= 0 && !(p.role === 'seeker' && hostRoom.phase === 'prep')) {
          p._botStuckSec = (p._botStuckSec || 0) + DT;
          if (p._botStuckSec > 0.25) {
            p._botStuckSec = 0;
            p.botThink = 0;
            const len = Math.hypot(p.input.dx, p.input.dy) || 1;
            const nx = p.input.dx / len, ny = p.input.dy / len;
            const probe = PLAYER_RADIUS + 14;
            const leftFree = !collidesWithMap(p.x - ny * probe, p.y + nx * probe, PLAYER_RADIUS, hostRoom.phase, p);
            const rightFree = !collidesWithMap(p.x + ny * probe, p.y - nx * probe, PLAYER_RADIUS, hostRoom.phase, p);
            if (leftFree && !rightFree) p._botSlideSign = 1;
            else if (rightFree && !leftFree) p._botSlideSign = -1;
            else p._botSlideSign = (p._botSlideSign === 1) ? -1 : 1;
            p._botSlideTimer = 0.55;
          }
        } else {
          p._botStuckSec = 0;
        }
        if (p.moving && DT > 0.001) {
          let bvx = (p.x - px) / DT, bvy = (p.y - py) / DT;
          const bSpd = Math.hypot(bvx, bvy);
          if (bSpd > 360) { bvx = (bvx / bSpd) * 360; bvy = (bvy / bSpd) * 360; }
          p.vx = bvx; p.vy = bvy;
        } else {
          p.vx = 0; p.vy = 0;
        }
        prevPos[p.id] = { x: px, y: py };
        recordPlayerPosHistory(p, nowMs);
      } else {
        if (!p.moving) { p.vx = 0; p.vy = 0; }
        else if (p.id !== myId && p._lastPosRxMs && nowMs - p._lastPosRxMs > 220) {
          p.vx *= 0.78; p.vy *= 0.78;
        }
        const teleported = (p._loopPrevTpSeq !== p.tpSeq) || (typeof p._loopPrevX !== 'number') || (Math.hypot(p.x - p._loopPrevX, p.y - p._loopPrevY) > 220);
        if (teleported) { p.posHistory = []; p.vx = 0; p.vy = 0; }
        const px = teleported ? p.x : p._loopPrevX;
        const py = teleported ? p.y : p._loopPrevY;
        p._loopPrevX = p.x; p._loopPrevY = p.y; p._loopPrevTpSeq = p.tpSeq;
        prevPos[p.id] = { x: px, y: py };
        recordPlayerPosHistory(p, nowMs);
      }
      hostCheckPlayerPickups(p, prevPos[p.id].x, prevPos[p.id].y);
    }

    // Xử lý Người Chạy đạp trúng BẪY TÀNG HÌNH của Người Bắt -> Choáng 5s + Lộ vị trí!
    if (hostRoom.phase === 'playing' && hostRoom.traps && hostRoom.traps.length > 0) {
      for (const h of players) {
        const pv = prevPos[h.id] || h;
        hostCheckTrapTriggerForHider(h, pv.x, pv.y);
      }
    }

    if (hostRoom.phase === 'playing' && seekers.length > 0) {
      for (const seeker of seekers) {
        if (seeker.blindTimer > 0 || seeker.stunTimer > 0) continue;
        const spv = prevPos[seeker.id] || seeker;
        for (const h of players) {
          const hpv = prevPos[h.id] || h;
          hostCheckSeekerCatch(seeker, h, spv.x, spv.y, hpv.x, hpv.y, inFinalMin, nowMs);
        }
      }
    }

    // Xử lý va chạm tia Gaster Blaster của Sans (cả 2 phe, xuyên tường, choáng đứng im 5s)
    if (hostRoom.phase === 'playing' && hostRoom.activeBlasters && hostRoom.activeBlasters.length > 0) {
      for (let bi = hostRoom.activeBlasters.length - 1; bi >= 0; bi--) {
        const b = hostRoom.activeBlasters[bi];
        b.elapsed += DT;
        if (b.elapsed >= b.chargeSec && b.elapsed <= b.chargeSec + b.beamSec) {
          const casterIsGuest = (b.casterId !== myId && hostRoom.players[b.casterId] && !hostRoom.players[b.casterId].isBot);
          const casterIsHost = (b.casterId === myId);
          const gPing = casterIsGuest && hostNetSession && hostNetSession.getGuestPing ? hostNetSession.getGuestPing(b.casterId) : null;
          const pingRewindMs = casterIsGuest ? Math.min(260, Math.max(40, (typeof gPing === 'number' ? gPing : 80) * 0.8)) : 0;
          const baseRewindMs = Math.max(b.castRewindMs || 0, pingRewindMs);
          for (const target of players) {
            if (target.id === b.casterId || b.hitIds.has(target.id)) continue;
            const validTarget = (b.casterRole === 'seeker')
              ? (target.role === 'hider' && target.status === 'alive' && !target.inMysteryRoom && target.graceTimer <= 0 && (target.cloakTimer || 0) <= 0 && (target.totemShieldTimer || 0) <= 0)
              : (target.role === 'seeker');
            if (validTarget) {
              let hit = isOnSameFloorBand(target.z, b.z) && distPointToBeam(target.x, target.y, b.x, b.y, b.yaw, b.beamDist) <= BLASTER_HIT_WIDTH + PLAYER_RADIUS;
              if (!hit && baseRewindMs > 0) {
                const tp = getPlayerPosAtTime(target, nowMs - Math.min(450, baseRewindMs));
                hit = isOnSameFloorBand(tp.z, b.z) && distPointToBeam(tp.x, tp.y, b.x, b.y, b.yaw, b.beamDist) <= BLASTER_HIT_WIDTH + PLAYER_RADIUS;
              }
              if (!hit && casterIsHost && target.id !== myId && !target.isBot) {
                const tPing = hostNetSession && hostNetSession.getGuestPing ? hostNetSession.getGuestPing(target.id) : null;
                const tRewind = Math.min(220, Math.max(50, (typeof tPing === 'number' ? tPing : 80) * 0.55));
                const tp = getPlayerPosAtTime(target, nowMs - tRewind);
                hit = isOnSameFloorBand(tp.z, b.z) && distPointToBeam(tp.x, tp.y, b.x, b.y, b.yaw, b.beamDist) <= BLASTER_HIT_WIDTH + PLAYER_RADIUS;
              }
              if (hit) {
                b.hitIds.add(target.id);
                target.stunTimer = BLASTER_STUN_DURATION;
                target.stunSource = 'sans';
                target.moving = false;
                target.vx = 0; target.vy = 0;
                target.tpSeq++;
                target.posHistory = [];
                hostSendTo(target.id, { type: 'stunned', duration: BLASTER_STUN_DURATION, source: 'sans' });
                hostSendTo(target.id, { type: 'stunnedSound' });
                hostBroadcast({
                  type: 'toast',
                  message: target.role === 'seeker'
                    ? `⚡ Người Bắt ${target.name} trúng tia năng lượng và bị CHOÁNG đứng im ${BLASTER_STUN_DURATION} giây!`
                    : `⚡ ${target.name} trúng tia năng lượng và bị CHOÁNG đứng im ${BLASTER_STUN_DURATION} giây!`,
                  style: target.role === 'seeker' ? 'success' : 'danger'
                });
                hostFlushUrgentState();
              }
            }
          }
        }
        if (b.elapsed >= b.chargeSec + b.beamSec + 0.35) {
          hostRoom.activeBlasters.splice(bi, 1);
        }
      }
    }

    // Xử lý va chạm Shade Soul của The Knight (cả 2 phe, siêu xa xuyên tường, choáng đứng im 5s)
    if (hostRoom.phase === 'playing' && hostRoom.activeShadeSouls && hostRoom.activeShadeSouls.length > 0) {
      for (let si = hostRoom.activeShadeSouls.length - 1; si >= 0; si--) {
        const s = hostRoom.activeShadeSouls[si];
        const stepDist = Math.min(s.speed * DT, s.range - s.traveled);
        const prevX = s.x, prevY = s.y;
        s.x += s.fx * stepDist;
        s.y += s.fy * stepDist;
        s.traveled += stepDist;
        const casterIsGuest = (s.casterId !== myId && hostRoom.players[s.casterId] && !hostRoom.players[s.casterId].isBot);
        const casterIsHost = (s.casterId === myId);
        const gPing = casterIsGuest && hostNetSession && hostNetSession.getGuestPing ? hostNetSession.getGuestPing(s.casterId) : null;
        const pingRewindMs = casterIsGuest ? Math.min(260, Math.max(40, (typeof gPing === 'number' ? gPing : 80) * 0.8)) : 0;
        const baseRewindMs = Math.max(s.castRewindMs || 0, pingRewindMs);

        for (const target of players) {
          if (target.id === s.casterId || s.hitIds.has(target.id)) continue;
          const validTarget = (s.casterRole === 'seeker')
            ? (target.role === 'hider' && target.status === 'alive' && !target.inMysteryRoom && target.graceTimer <= 0 && (target.cloakTimer || 0) <= 0 && (target.totemShieldTimer || 0) <= 0)
            : (target.role === 'seeker');
          if (validTarget) {
            let hit = isOnSameFloorBand(target.z, s.z) && distPointToBeam(target.x, target.y, prevX, prevY, s.yaw, Math.max(1, stepDist)) <= SHADE_SOUL_HIT_RADIUS + PLAYER_RADIUS;
            if (!hit && baseRewindMs > 0) {
              const tp = getPlayerPosAtTime(target, nowMs - Math.min(450, baseRewindMs));
              hit = isOnSameFloorBand(tp.z, s.z) && distPointToBeam(tp.x, tp.y, prevX, prevY, s.yaw, Math.max(1, stepDist)) <= SHADE_SOUL_HIT_RADIUS + PLAYER_RADIUS;
            }
            if (!hit && casterIsHost && target.id !== myId && !target.isBot) {
              const tPing = hostNetSession && hostNetSession.getGuestPing ? hostNetSession.getGuestPing(target.id) : null;
              const tRewind = Math.min(220, Math.max(50, (typeof tPing === 'number' ? tPing : 80) * 0.55));
              const tp = getPlayerPosAtTime(target, nowMs - tRewind);
              hit = isOnSameFloorBand(tp.z, s.z) && distPointToBeam(tp.x, tp.y, prevX, prevY, s.yaw, Math.max(1, stepDist)) <= SHADE_SOUL_HIT_RADIUS + PLAYER_RADIUS;
            }
            if (hit) {
              s.hitIds.add(target.id);
              target.stunTimer = SHADE_SOUL_STUN_DURATION;
              target.stunSource = 'knight';
              target.moving = false;
              target.vx = 0; target.vy = 0;
              target.tpSeq++;
              target.posHistory = [];
              hostSendTo(target.id, { type: 'stunned', duration: SHADE_SOUL_STUN_DURATION, source: 'knight' });
              hostSendTo(target.id, { type: 'stunnedSound' });
              hostBroadcast({
                type: 'toast',
                message: target.role === 'seeker'
                  ? `🌑 Người Bắt ${target.name} trúng Shade Soul và bị CHOÁNG đứng im ${SHADE_SOUL_STUN_DURATION} giây!`
                  : `🌑 ${target.name} trúng Shade Soul và bị CHOÁNG đứng im ${SHADE_SOUL_STUN_DURATION} giây!`,
                style: target.role === 'seeker' ? 'success' : 'danger'
              });
              hostFlushUrgentState();
            }
          }
        }

        if (s.traveled >= s.range) {
          hostRoom.activeShadeSouls.splice(si, 1);
        }
      }
    }

    // Xử lý đạn Tơ Nhện Spider-Man (CHẶN bởi tường & vật cản, sub-step mỗi 12 units chống xuyên tường!)
    if (hostRoom.phase === 'playing' && hostRoom.webShots && hostRoom.webShots.length > 0) {
      for (let wi = hostRoom.webShots.length - 1; wi >= 0; wi--) {
        const ws = hostRoom.webShots[wi];
        const totalStep = Math.min(ws.speed * DT, ws.range - ws.traveled);
        const subCount = Math.max(1, Math.ceil(totalStep / 12));
        const subStep = totalStep / subCount;
        let stopped = false;

        for (let k = 0; k < subCount; k++) {
          const nx = ws.x + ws.dx * subStep;
          const ny = ws.y + ws.dy * subStep;
          ws.traveled += subStep;

          // 1. Chặn bởi tường hoặc prop vật cản
          if (isWallTileAt(nx, ny, ws.z) || isBlockedByPropAt(nx, ny, ws.z, 4)) {
            hostBroadcast({
              type: 'webShotImpact', id: ws.id, kind: 'wall',
              x: Math.round(nx * 10) / 10, y: Math.round(ny * 10) / 10, z: ws.z, yaw: Number(ws.yaw.toFixed(3))
            });
            stopped = true;
            break;
          }

          ws.x = nx; ws.y = ny;

          // 2. Va chạm người chơi khác phe
          for (let ti = 0; ti < players.length; ti++) {
            const target = players[ti];
            if (target.id === ws.casterId || target.role === ws.casterRole) continue;
            const validTarget = (ws.casterRole === 'seeker')
              ? (target.role === 'hider' && target.status === 'alive' && !target.inMysteryRoom && target.graceTimer <= 0 && (target.cloakTimer || 0) <= 0 && (target.totemShieldTimer || 0) <= 0)
              : (target.role === 'seeker' && (target.status === 'alive' || target.status === 'seeking'));
            if (!validTarget || !isOnSameFloorBand(target.z, ws.z)) continue;
            if (Math.hypot(target.x - ws.x, target.y - ws.y) <= WEB_SHOT_HIT_RADIUS) {
              target.stunTimer = Math.max(target.stunTimer || 0, WEB_SHOT_STUN_DURATION);
              target.stunSource = 'web';
              target.webPullState = null;
              target.moving = false;
              target.vx = 0; target.vy = 0;
              target.tpSeq++;
              target.posHistory = [];
              hostBroadcast({
                type: 'webShotImpact', id: ws.id, kind: 'hit', targetId: target.id,
                x: Math.round(target.x * 10) / 10, y: Math.round(target.y * 10) / 10, z: ws.z, yaw: Number(ws.yaw.toFixed(3))
              });
              hostSendTo(target.id, { type: 'stunned', duration: WEB_SHOT_STUN_DURATION, source: 'web' });
              hostSendTo(target.id, { type: 'stunnedSound' });
              hostBroadcast({
                type: 'toast',
                message: `🕸️ Spider-Man bắn tơ trói chân ${target.name} ${WEB_SHOT_STUN_DURATION}s!`,
                style: target.role === 'seeker' ? 'success' : 'danger'
              });
              hostFlushUrgentState();
              stopped = true;
              break;
            }
          }
          if (stopped) break;
        }

        if (stopped || ws.traveled >= ws.range) {
          if (!stopped) {
            hostBroadcast({
              type: 'webShotImpact', id: ws.id, kind: 'expire',
              x: Math.round(ws.x * 10) / 10, y: Math.round(ws.y * 10) / 10, z: ws.z, yaw: Number(ws.yaw.toFixed(3))
            });
          }
          hostRoom.webShots.splice(wi, 1);
        }
      }
    }

    const lastBroadcastPush = Math.max(hostRoom._lastUrgentFlushMs || 0, hostRoom._lastEdgePushMs || 0);
    if (performance.now() - lastBroadcastPush >= 14) {
      hostBroadcastGameState(false, false);
    }
  }, 1000 / 30);
}

function hideAllEventAndLuckyHud() {
  renderActiveEvent = null;
  blackoutVignette.classList.add('hidden');
  mysteryVignette.classList.add('hidden');
  if (totemVignette) totemVignette.classList.add('hidden');
  if (hudTotemBadge) {
    hudTotemBadge.classList.add('hidden');
    hudTotemBadge.classList.remove('ready', 'active-totem');
  }
  if (totemPopTimer) { clearTimeout(totemPopTimer); totemPopTimer = null; }
  if (totemPopOverlay) {
    totemPopOverlay.classList.remove('active');
    totemPopOverlay.classList.add('hidden');
  }
  minimapOffline.classList.add('hidden');
  luckyVignette.classList.add('hidden');
  luckyVignette.classList.remove('lucky-speed', 'lucky-vision', 'lucky-exposed', 'lucky-invis');
  hudEventBadge.classList.add('hidden');
  hudEventBadge.classList.remove('ev-blackout', 'ev-signal', 'ev-door', 'ev-hall');
  hudEventBadge._evKey = '';
  hudLuckyBadge.classList.add('hidden');
  hudLuckyBadge.classList.remove('lucky-speed', 'lucky-vision', 'lucky-exposed', 'lucky-invis');
  hudLuckyBadge._luckyKey = '';
}

function handleClientPacket(data) {
  if (!data || !data.type) return;
  if (data.type === 'lobbyUpdate') {
    gamePhase = data.phase; currentRoomCode = data.code; configuredDuration = data.matchDuration || 180;
    lobbyCodeEl.textContent = data.code; durationDisplay.textContent = formatClock(configuredDuration);
    renderTraps = [];
    hideAllEventAndLuckyHud();
    endOverlay.classList.add('hidden'); blindOverlay.style.opacity = '0'; stunOverlay.classList.add('hidden'); boostVignette.classList.add('hidden'); seekerInvisVignette.classList.add('hidden'); cloakVignette.classList.add('hidden'); seekerSkillPicker.classList.add('hidden');
    resetSeekerLights();
    luckyBlockLight.intensity = 0; luckyBlockLight.position.set(0, -100, 0);
    eventAccentLight.intensity = 0; eventAccentLight.position.set(0, -100, 0);
    if (powerGeneratorMesh) powerGeneratorMesh.visible = false;
    if (signalTowerMesh) signalTowerMesh.visible = false;
    if (mysteryDoorMesh) mysteryDoorMesh.visible = false;
    for (const id in trapMeshes) { scene.remove(trapMeshes[id]); disposeObject3D(trapMeshes[id]); delete trapMeshes[id]; }
    for (let i = activeTotemBursts3D.length - 1; i >= 0; i--) { scene.remove(activeTotemBursts3D[i].grp); disposeObject3D(activeTotemBursts3D[i].grp); }
    activeTotemBursts3D.length = 0;
    for (let i = activeWebShots3D.length - 1; i >= 0; i--) { scene.remove(activeWebShots3D[i].mesh); disposeObject3D(activeWebShots3D[i].mesh); }
    activeWebShots3D.length = 0;
    for (let i = activeWebSplats3D.length - 1; i >= 0; i--) { scene.remove(activeWebSplats3D[i].mesh); disposeObject3D(activeWebSplats3D[i].mesh); }
    activeWebSplats3D.length = 0;
    for (let i = activeWebTethers3D.length - 1; i >= 0; i--) { scene.remove(activeWebTethers3D[i].mesh); disposeObject3D(activeWebTethers3D[i].mesh); if (activeWebTethers3D[i].splat) { scene.remove(activeWebTethers3D[i].splat); disposeObject3D(activeWebTethers3D[i].splat); } }
    activeWebTethers3D.length = 0;
    releaseAllFxLights();
    stopGameBgm();
    showScreen(lobbyScreen);

    const meLobby = data.players.find(p => p.id === myId);
    const myAssignedSecret = meLobby ? (meLobby.secretChar || (meLobby.sansActive ? 'sans' : (meLobby.knightActive ? 'knight' : null))) : null;
    if (myAssignedSecret !== activeSecretChar) {
      activeSecretChar = myAssignedSecret;
      updateWardrobeLockUI();
    }
    refreshPreviewModels();

    playerCountEl.textContent = data.players.length; playerListEl.innerHTML = '';
    data.players.forEach(p => {
      const li = document.createElement('li');
      const meTag = p.id === myId ? ' (Bạn)' : '';
      // Nhân vật ẩn được giấu kín và không hiển thị tên phụ kiện (mũ/mặt nạ) kế tên
      const isSecretPlayer = !!(p.secretChar || p.sansActive || p.knightActive);
      const sk = getSkinInfo(p.skin);
      const hatObj = HATS.find(h => h.id === p.hat);
      const hideHatLabel = isSecretPlayer || p.skin === 'hutao3d' || p.skin === 'nahida3d' || p.skin === 'spiderman3d';
      const hatLabel = (!hideHatLabel && hatObj && hatObj.id !== 'none') ? ` · ${hatObj.name}` : '';
      let badge = '';
      if (p.id === data.hostId) badge = '<span class="host-badge">★ Chủ phòng</span>';
      else if (p.isBot) badge = '<span class="bot-badge">BOT</span>';
      li.innerHTML = `<span class="p-meta"><span class="p-swatch" style="background:${sk.css}"></span><span>${escapeHtml(p.name)}${meTag}<small style="color:#a89a64">${hatLabel}</small></span></span>${badge}`;
      playerListEl.appendChild(li);
    });
    btnStartGame.classList.toggle('hidden', !isHost); hostBotControls.classList.toggle('hidden', !isHost);
    btnDurMinus.classList.toggle('hidden', !isHost); btnDurPlus.classList.toggle('hidden', !isHost);
    waitingHostText.classList.toggle('hidden', isHost);
  } else if (data.type === 'gameStarted') {
    gamePhase = data.phase; gameTimer = data.timer; isFinalMinute = false; xrayActive = false; renderTraps = []; currentVisualMood = ''; currentVisualMoodKey = '';
    endOverlay.classList.add('hidden'); settingsOverlay.classList.add('hidden');
    camYaw = 0; camPitch = 0;
    localPlayer = {
      x: 0, y: 0, z: 0, vx: 0, vy: 0, tpSeq: -1, initialized: false,
      moving: false, lastSentMoving: false, lastSentVx: 0, lastSentVy: 0,
      lastSentDirX: 0, lastSentDirY: 0, lastKeyMask: 0, lastEdgeSendMs: 0,
      lastCatchCheckMs: 0, stoppedAtMs: 0, wasInMysteryRoom: false,
      desyncSinceMs: 0, lastPickupCheckMs: 0, localFlashPendingUntilMs: 0
    };
    resetInterpClock();
    const resolvedMapId = resolveMapId(data.mapId);
    const resolvedMapSeed = (typeof data.mapSeed === 'number' && isFinite(data.mapSeed) && data.mapSeed > 0) ? (data.mapSeed >>> 0) : 1;
    currentMapId = resolvedMapId;
    currentMapSeed = resolvedMapSeed;
    activeMapGrid = decodeMapGrid(data.mapRows);
    rebuildBackroomsWorld3D(activeMapGrid, currentMapId, currentMapSeed);
    if (!isHost) computeMapNavigationData(activeMapGrid, activeMapGridUpper, activeMapStairs, activeMapPropColliders);
    for (const id in playerMeshes) {
      disposeCharacterMesh(playerMeshes[id].mesh);
      disposeNameTag(playerMeshes[id].nameTag); scene.remove(playerMeshes[id].mesh); delete playerMeshes[id];
    }
    for (const id in groundItemMeshes) { scene.remove(groundItemMeshes[id]); delete groundItemMeshes[id]; }
    for (const id in trapMeshes) { scene.remove(trapMeshes[id]); disposeObject3D(trapMeshes[id]); delete trapMeshes[id]; }
    if (luckyBlockMesh) { scene.remove(luckyBlockMesh); luckyBlockMesh = null; }
    if (powerGeneratorMesh) powerGeneratorMesh.visible = false;
    if (signalTowerMesh) signalTowerMesh.visible = false;
    if (mysteryDoorMesh) mysteryDoorMesh.visible = false;
    renderLuckyBlock = null;
    for (let i = activeFlashBeams.length - 1; i >= 0; i--) { scene.remove(activeFlashBeams[i].mesh); activeFlashBeams[i].mesh.geometry.dispose(); activeFlashBeams[i].mesh.material.dispose(); releaseFxLight(activeFlashBeams[i].lightSlot); }
    activeFlashBeams.length = 0;
    for (let i = activeBlasters3D.length - 1; i >= 0; i--) { scene.remove(activeBlasters3D[i].mesh); disposeObject3D(activeBlasters3D[i].mesh); releaseFxLight(activeBlasters3D[i].lightSlot); }
    activeBlasters3D.length = 0;
    for (let i = activeShadeSouls3D.length - 1; i >= 0; i--) { scene.remove(activeShadeSouls3D[i].mesh); disposeObject3D(activeShadeSouls3D[i].mesh); releaseFxLight(activeShadeSouls3D[i].lightSlot); }
    activeShadeSouls3D.length = 0;
    for (let i = activeWebShots3D.length - 1; i >= 0; i--) { scene.remove(activeWebShots3D[i].mesh); disposeObject3D(activeWebShots3D[i].mesh); }
    activeWebShots3D.length = 0;
    for (let i = activeWebSplats3D.length - 1; i >= 0; i--) { scene.remove(activeWebSplats3D[i].mesh); disposeObject3D(activeWebSplats3D[i].mesh); }
    activeWebSplats3D.length = 0;
    for (let i = activeWebTethers3D.length - 1; i >= 0; i--) { scene.remove(activeWebTethers3D[i].mesh); disposeObject3D(activeWebTethers3D[i].mesh); if (activeWebTethers3D[i].splat) { scene.remove(activeWebTethers3D[i].splat); disposeObject3D(activeWebTethers3D[i].splat); } }
    activeWebTethers3D.length = 0;
    for (let i = activeVoidBursts3D.length - 1; i >= 0; i--) { scene.remove(activeVoidBursts3D[i].mesh); disposeObject3D(activeVoidBursts3D[i].mesh); releaseFxLight(activeVoidBursts3D[i].lightSlot); }
    activeVoidBursts3D.length = 0;
    for (let i = activeTotemBursts3D.length - 1; i >= 0; i--) { scene.remove(activeTotemBursts3D[i].grp); disposeObject3D(activeTotemBursts3D[i].grp); }
    activeTotemBursts3D.length = 0;
    for (let i = activeWebShots3D.length - 1; i >= 0; i--) { scene.remove(activeWebShots3D[i].mesh); disposeObject3D(activeWebShots3D[i].mesh); }
    activeWebShots3D.length = 0;
    for (let i = activeWebSplats3D.length - 1; i >= 0; i--) { scene.remove(activeWebSplats3D[i].mesh); disposeObject3D(activeWebSplats3D[i].mesh); }
    activeWebSplats3D.length = 0;
    for (let i = activeWebTethers3D.length - 1; i >= 0; i--) { scene.remove(activeWebTethers3D[i].mesh); disposeObject3D(activeWebTethers3D[i].mesh); if (activeWebTethers3D[i].splat) { scene.remove(activeWebTethers3D[i].splat); disposeObject3D(activeWebTethers3D[i].splat); } }
    activeWebTethers3D.length = 0;
    releaseAllFxLights();
    luckyBlockLight.intensity = 0; luckyBlockLight.position.set(0, -100, 0);
    resetSeekerLights();
    eventAccentLight.intensity = 0; eventAccentLight.position.set(0, -100, 0);
    stunOverlay.classList.add('hidden');
    for (const id in smoothPlayers) delete smoothPlayers[id];
    hideAllEventAndLuckyHud();
    boostVignette.classList.add('hidden'); seekerInvisVignette.classList.add('hidden'); cloakVignette.classList.add('hidden'); seekerSkillPicker.classList.add('hidden');
    hudDirty = true;
    showScreen(gameScreen); resize3D(); detectTouchControls(); showTemporarySwipeTip();
    if ((typeof data.bgmSrc === 'string' && data.bgmSrc) || (currentMapId === 'level37' && data.bgmTrack !== 0 && data.bgmTrack !== 1)) {
      startGameBgm(true, 2, data.bgmSrc || LEVEL37_BGM_TRACK);
    } else {
      const matchTrackIdx = (data.bgmTrack === 0 || data.bgmTrack === 1) ? data.bgmTrack : (Math.random() < 0.5 ? 0 : 1);
      startGameBgm(true, matchTrackIdx, null);
    }
    const mapMeta = getMapMeta(currentMapId);
    showToast(mapMeta.toastTitle || (currentMapId === 'level36' ? '✈️ Bản đồ: LEVEL 36 — Sân Bay Bỏ Hoang' : '🗺️ Bản đồ: LEVEL 0 — Mê Cung Đèn Vàng'), 'info');
  } else if (data.type === 'gameState') {
    gamePhase = data.phase; gameTimer = data.timer; isFinalMinute = !!data.isFinalMinute;
    xrayActive = !!data.xrayActive; xrayCountdown = data.xrayCountdown || 0;
    renderPlayers = data.players; renderItems = data.items || []; renderLuckyBlock = data.luckyBlock || null;
    renderActiveEvent = (gamePhase === 'playing') ? (data.activeEvent || null) : null;
    renderTraps = data.traps || [];
    const nowRx = performance.now();
    const pktSt = (typeof data.st === 'number' && !Number.isNaN(data.st)) ? data.st : getClientServerNow();
    updateInterpArrival(pktSt, nowRx);
    const me = renderPlayers.find(p => p.id === myId);
    if (me && !isHost) {
      if (!me.hasItem) localPlayer.localFlashPendingUntilMs = 0;
      else if (nowRx < (localPlayer.localFlashPendingUntilMs || 0)) me.hasItem = false;
    }
    if (me && (!localPlayer.initialized || me.tpSeq !== localPlayer.tpSeq)) {
      localPlayer.x = me.x; localPlayer.y = me.y; localPlayer.z = me.z || 0; localPlayer.vx = 0; localPlayer.vy = 0; localPlayer.tpSeq = me.tpSeq; localPlayer.initialized = true;
      localPlayer.desyncSinceMs = 0;
      if (me.inMysteryRoom && !localPlayer.wasInMysteryRoom) {
        // Vừa bước vào Hành Lang Phán Xét -> tự quay thẳng dọc hành lang tuyệt đẹp!
        camYaw = 0; camPitch = 0.02;
      }
      localPlayer.wasInMysteryRoom = !!me.inMysteryRoom;
    } else if (me) {
      localPlayer.wasInMysteryRoom = !!me.inMysteryRoom;
      // Tự chữa lệch vị trí trên máy Guest chỉ sau khi đã dừng đủ lâu (> 2.0x ping) để không giật ngược khi vừa nhả phím
      if (!isHost && localPlayer.initialized && (gamePhase === 'prep' || gamePhase === 'playing')) {
        const drift = Math.hypot(me.x - localPlayer.x, me.y - localPlayer.y);
        const zDrift = Math.abs((me.z || 0) - (localPlayer.z || 0));
        const estPingMs = (guestNetSession && guestNetSession.getPingMs && typeof guestNetSession.getPingMs() === 'number') ? guestNetSession.getPingMs() : 80;
        const stopWaitMs = Math.max(380, Math.min(950, estPingMs * 2.0));
        const largeSnapMs = Math.max(750, estPingMs * 3);
        if (!localPlayer.moving && (nowRx - (localPlayer.stoppedAtMs || 0)) >= stopWaitMs && ((drift > 14 && drift < 180) || zDrift > 0.35)) {
          localPlayer.x += (me.x - localPlayer.x) * 0.35;
          localPlayer.y += (me.y - localPlayer.y) * 0.35;
          if (zDrift > 0.35) localPlayer.z = me.z || 0;
          localPlayer.desyncSinceMs = 0;
        } else if (drift > 240) {
          if (!localPlayer.desyncSinceMs) localPlayer.desyncSinceMs = nowRx;
          else if (nowRx - localPlayer.desyncSinceMs > largeSnapMs) {
            localPlayer.x = me.x; localPlayer.y = me.y; localPlayer.z = me.z || 0;
            localPlayer.desyncSinceMs = 0;
          }
        } else {
          localPlayer.desyncSinceMs = 0;
        }
      }
    }
    renderPlayers.forEach(p => {
      const prev = smoothPlayers[p.id];
      const pz = p.z || 0;
      const pktHasNonZeroVel = (typeof p.vx === 'number' && typeof p.vy === 'number' && (p.vx !== 0 || p.vy !== 0));
      if (!prev) {
        const ivx = (p.moving && pktHasNonZeroVel) ? p.vx : 0;
        const ivy = (p.moving && pktHasNonZeroVel) ? p.vy : 0;
        smoothPlayers[p.id] = {
          x: p.x, y: p.y, z: pz, yaw: p.yaw, tx: p.x, ty: p.y, tz: pz,
          vx: ivx, vy: ivy, rxMs: nowRx, lastMovedMs: nowRx,
          tpSeq: p.tpSeq, errX: 0, errY: 0, lastExtrapolating: false,
          snapshots: [{ st: pktSt, x: p.x, y: p.y, z: pz, yaw: p.yaw, vx: ivx, vy: ivy, moving: !!p.moving, tpSeq: p.tpSeq }]
        };
      } else {
        if (!prev.snapshots) prev.snapshots = [];
        const lastSnap = prev.snapshots.length ? prev.snapshots[prev.snapshots.length - 1] : null;
        const refX = lastSnap ? lastSnap.x : prev.tx;
        const refY = lastSnap ? lastSnap.y : prev.ty;
        const dx = p.x - refX, dy = p.y - refY;
        const stepDist = Math.hypot(dx, dy);
        const tpChanged = (typeof p.tpSeq === 'number' && typeof prev.tpSeq === 'number' && p.tpSeq !== prev.tpSeq);

        if (tpChanged || stepDist > 220) {
          prev.x = p.x; prev.y = p.y; prev.z = pz; prev.yaw = p.yaw;
          prev.vx = 0; prev.vy = 0; prev.errX = 0; prev.errY = 0;
          prev.lastExtrapolating = false;
          prev.lastMovedMs = nowRx;
          prev.snapshots = [{ st: pktSt, x: p.x, y: p.y, z: pz, yaw: p.yaw, vx: 0, vy: 0, moving: !!p.moving, tpSeq: p.tpSeq }];
        } else {
          let svx = prev.vx || 0, svy = prev.vy || 0;
          if (pktHasNonZeroVel && p.moving) {
            let cvx = p.vx, cvy = p.vy;
            const cspd = Math.hypot(cvx, cvy);
            if (cspd > 380) { cvx = (cvx / cspd) * 380; cvy = (cvy / cspd) * 380; }
            prev.vx = cvx; prev.vy = cvy;
            svx = cvx; svy = cvy;
            if (stepDist > 0.4) prev.lastMovedMs = nowRx;
          } else if (p.moving && stepDist > 0.4) {
            const dtMsSnap = (lastSnap && pktSt > lastSnap.st + 5) ? (pktSt - lastSnap.st) : (nowRx - (prev.lastMovedMs || prev.rxMs || nowRx));
            const dtSec = Math.max(0.016, Math.min(0.25, dtMsSnap / 1000));
            let rvx = dx / dtSec, rvy = dy / dtSec;
            const spd = Math.hypot(rvx, rvy);
            if (spd > 360) { rvx = (rvx / spd) * 360; rvy = (rvy / spd) * 360; }
            prev.vx = prev.vx * 0.35 + rvx * 0.65;
            prev.vy = prev.vy * 0.35 + rvy * 0.65;
            svx = prev.vx; svy = prev.vy;
            prev.lastMovedMs = nowRx;
          } else if (!p.moving) {
            prev.vx = 0; prev.vy = 0;
            svx = 0; svy = 0;
          } else {
            // Duplicate tick while still moving: preserve velocity within 105ms grace, else decay
            if (nowRx - (prev.lastMovedMs || 0) > 105) {
              prev.vx *= 0.25; prev.vy *= 0.25;
            }
            svx = prev.vx; svy = prev.vy;
          }

          const snapObj = { st: pktSt, x: p.x, y: p.y, z: pz, yaw: p.yaw, vx: svx, vy: svy, moving: !!p.moving, tpSeq: p.tpSeq };
          if (!lastSnap || pktSt > lastSnap.st) {
            prev.snapshots.push(snapObj);
            while (prev.snapshots.length > 24) prev.snapshots.shift();
          } else if (pktSt === lastSnap.st) {
            prev.snapshots[prev.snapshots.length - 1] = snapObj;
          }
        }
        prev.tx = p.x; prev.ty = p.y; prev.tz = pz; prev.rxMs = nowRx; prev.tpSeq = p.tpSeq;
      }
    });
    // Tự phục hồi nếu gói gameStarted bị rớt trên mạng yếu lúc chủ phòng bấm Bắt Đầu
    if (!isHost && (gamePhase === 'prep' || gamePhase === 'playing') && !gameScreen.classList.contains('active')) {
      const nowMs = performance.now();
      if (guestNetSession && guestNetSession.isOpen() && nowMs - lastReqMapMs >= 800) {
        lastReqMapMs = nowMs;
        guestNetSession.send({ type: 'reqMap' });
      }
    }
    hudDirty = true;
  } else if (data.type === 'flashEffect') {
    const isMyRecentFlash = !isHost && (data.casterId === myId || (performance.now() - lastLocalFlashMs < 950 && Math.hypot(data.x - localPlayer.x, data.y - localPlayer.y) < 140));
    if (!isMyRecentFlash) spawnFlashBeamEffect(data.x, data.y, data.yaw, data.z || 0);
  }
  else if (data.type === 'blinded') {
    const meP = renderPlayers.find(p => p.id === myId);
    if (meP) meP.blindTimer = Math.max(meP.blindTimer || 0, data.duration || BLIND_DURATION);
    hudDirty = true;
  }
  else if (data.type === 'stunned') {
    const meP = renderPlayers.find(p => p.id === myId);
    if (meP) {
      meP.stunTimer = Math.max(meP.stunTimer || 0, data.duration || BLASTER_STUN_DURATION);
      meP.stunSource = data.source || 'sans';
    }
    localPlayer.moving = false;
    hudDirty = true;
  }
  else if (data.type === 'blasterEffect') spawnGasterBlaster3D(data.x, data.y, data.yaw, data.beamDist, data.chargeSec, data.beamSec, data.z || 0);
  else if (data.type === 'shadeSoulEffect') spawnShadeSoul3D(data.x, data.y, data.yaw, data.range, data.speed, data.z || 0);
  else if (data.type === 'webShotFired') spawnWebShot3D(data.id, data.x, data.y, data.yaw, data.range, data.speed, data.z || 0);
  else if (data.type === 'webShotImpact') {
    for (let wi = activeWebShots3D.length - 1; wi >= 0; wi--) {
      if (activeWebShots3D[wi].id === data.id) {
        scene.remove(activeWebShots3D[wi].mesh);
        disposeObject3D(activeWebShots3D[wi].mesh);
        activeWebShots3D.splice(wi, 1);
      }
    }
    if (data.kind === 'wall' || data.kind === 'hit') {
      spawnWebSplat3D(data.x, data.y, data.z || 0, data.yaw || 0, 1.15);
    }
  }
  else if (data.type === 'webPullEvent') {
    const ax = (data.mode === 'grappleWall' || data.mode === 'miss') ? data.wallX : data.anchorX;
    const ay = (data.mode === 'grappleWall' || data.mode === 'miss') ? data.wallY : data.anchorY;
    spawnWebTether3D(data.mode, data.fromId, data.targetId || null, ax, ay, data.z || 0, data.duration || 0.45);
  }
  else if (data.type === 'stunnedSound') playStunHitSound();
  else if (data.type === 'boostSound') playSpeedBoostSound();
  else if (data.type === 'luckySound') playLuckyBlockSound(data.mode);
  else if (data.type === 'eventSound') playEventSound(data.kind);
  else if (data.type === 'totemPop') {
    playTotemPopSound();
    if (data.targetId === myId) triggerTotemPopOverlay();
    if (typeof data.x === 'number' && typeof data.y === 'number') spawnTotemBurst3D(data.x, data.y, data.z || 0);
  }
  else if (data.type === 'toast') showToast(data.message, data.style || 'info');
  else if (data.type === 'gameEnded') {
    gamePhase = 'ended'; isFinalMinute = false; xrayActive = false; renderTraps = []; hideAllEventAndLuckyHud(); blindOverlay.style.opacity = '0'; stunOverlay.classList.add('hidden'); boostVignette.classList.add('hidden'); seekerInvisVignette.classList.add('hidden'); cloakVignette.classList.add('hidden'); seekerSkillPicker.classList.add('hidden');
    resetSeekerLights();
    luckyBlockLight.intensity = 0; luckyBlockLight.position.set(0, -100, 0);
    eventAccentLight.intensity = 0; eventAccentLight.position.set(0, -100, 0);
    if (powerGeneratorMesh) powerGeneratorMesh.visible = false;
    if (signalTowerMesh) signalTowerMesh.visible = false;
    if (mysteryDoorMesh) mysteryDoorMesh.visible = false;
    for (const id in trapMeshes) { scene.remove(trapMeshes[id]); disposeObject3D(trapMeshes[id]); delete trapMeshes[id]; }
    for (let i = activeTotemBursts3D.length - 1; i >= 0; i--) { scene.remove(activeTotemBursts3D[i].grp); disposeObject3D(activeTotemBursts3D[i].grp); }
    activeTotemBursts3D.length = 0;
    for (let i = activeWebShots3D.length - 1; i >= 0; i--) { scene.remove(activeWebShots3D[i].mesh); disposeObject3D(activeWebShots3D[i].mesh); }
    activeWebShots3D.length = 0;
    for (let i = activeWebSplats3D.length - 1; i >= 0; i--) { scene.remove(activeWebSplats3D[i].mesh); disposeObject3D(activeWebSplats3D[i].mesh); }
    activeWebSplats3D.length = 0;
    for (let i = activeWebTethers3D.length - 1; i >= 0; i--) { scene.remove(activeWebTethers3D[i].mesh); disposeObject3D(activeWebTethers3D[i].mesh); if (activeWebTethers3D[i].splat) { scene.remove(activeWebTethers3D[i].splat); disposeObject3D(activeWebTethers3D[i].splat); } }
    activeWebTethers3D.length = 0;
    releaseAllFxLights();
    stopGameBgm();
    stopLobbyBgm();
    settingsOverlay.classList.add('hidden'); if (document.pointerLockElement) document.exitPointerLock();
    const myRes = data.results.find(r => r.id === myId);
    if (myRes) { endPersonalTitle.textContent = myRes.outcome === 'win' ? '🏆 BẠN ĐÃ CHIẾN THẮNG!' : '💀 BẠN ĐÃ THUA CUỘC!'; endPersonalTitle.style.color = myRes.outcome === 'win' ? '#4ade80' : '#ff6b6b'; }
    endPersonalSub.textContent = data.endReason || ''; endResultsList.innerHTML = '';
    data.results.forEach(r => {
      const li = document.createElement('li');
      const cls = r.outcome === 'win' ? 'res-win' : 'res-lose';
      li.innerHTML = `<span>${r.role === 'seeker' ? '🔴 Bắt' : '⚪ Chạy'} · <b>${escapeHtml(r.name)}${r.id === myId ? ' (Bạn)' : ''}</b></span><span class="${cls}">${escapeHtml(r.detail)}</span>`;
      endResultsList.appendChild(li);
    });
    endOverlay.classList.remove('hidden'); btnBackLobby.classList.toggle('hidden', !isHost); endWaitHost.classList.toggle('hidden', isHost);
  } else if (data.type === 'error') { menuError.textContent = data.message; lobbyError.textContent = data.message; }
}

function setMenuLoading(loading, text) { btnCreate.disabled = loading; btnJoin.disabled = loading; if (text !== undefined) menuError.textContent = text; }
btnDurMinus.addEventListener('click', () => { if (isHost && hostRoom) { hostRoom.matchDuration = Math.max(90, hostRoom.matchDuration - 30); hostEmitLobby(); } });
btnDurPlus.addEventListener('click', () => { if (isHost && hostRoom) { hostRoom.matchDuration = Math.min(600, hostRoom.matchDuration + 30); hostEmitLobby(); } });

function setLobbyNetBadge(state, titleText, modeTag = '') {
  if (lobbyNetStatus) {
    lobbyNetStatus.classList.remove('online', 'reconnecting', 'offline');
    lobbyNetStatus.classList.add(state);
    lobbyNetStatus.title = titleText || '';
  }
  if (lobbyNetMode) {
    lobbyNetMode.classList.remove('relay', 'reconnecting', 'hidden');
    if (!modeTag) {
      lobbyNetMode.classList.add('hidden');
      lobbyNetMode.textContent = '';
    } else {
      lobbyNetMode.textContent = modeTag;
      if (state === 'reconnecting') lobbyNetMode.classList.add('reconnecting');
      else if (modeTag.toLowerCase().includes('relay')) lobbyNetMode.classList.add('relay');
    }
  }
}

function getGuestTransportLabel(mode) {
  if (mode === 'reconnecting') return 'Nối lại';
  if (mode === 'p2p' || mode === 'peerjs') {
    const pathType = (guestNetSession && typeof guestNetSession.getP2PPathType === 'function')
      ? guestNetSession.getP2PPathType()
      : null;
    if (pathType === 'lan') return 'LAN P2P';
    if (pathType === 'turn') return 'P2P TURN';
    return 'P2P';
  }
  return 'Relay';
}

function updateHudNetPing(mode, pingMs) {
  if (!hudNetPing) return;
  if (isHost) {
    setElClass(hudNetPing, 'hidden', false);
    setElClass(hudNetPing, 'ping-mid', false);
    setElClass(hudNetPing, 'ping-high', mode === 'reconnecting');
    setElText(hudNetPing, mode === 'reconnecting' ? '📡 Nối lại...' : '📡 HOST');
    return;
  }
  setElClass(hudNetPing, 'hidden', false);
  const label = getGuestTransportLabel(mode);
  const text = (typeof pingMs === 'number' && mode !== 'reconnecting') ? `📡 ${label} ${pingMs}ms` : `📡 ${label}`;
  setElText(hudNetPing, text);
  const isHigh = (mode === 'reconnecting') || (typeof pingMs === 'number' && pingMs >= 180);
  const isMid = !isHigh && (typeof pingMs === 'number' && pingMs >= 80);
  setElClass(hudNetPing, 'ping-mid', isMid);
  setElClass(hudNetPing, 'ping-high', isHigh);
}

function wakeNetConnectionsIfNeeded() {
  if (hostNetSession) hostNetSession.wake();
  if (guestNetSession) guestNetSession.wake();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) wakeNetConnectionsIfNeeded(); });
window.addEventListener('pageshow', wakeNetConnectionsIfNeeded);
window.addEventListener('online', wakeNetConnectionsIfNeeded);
window.addEventListener('pagehide', (e) => {
  if (!e.persisted) {
    if (hostNetSession) hostNetSession.destroy();
    if (guestNetSession) guestNetSession.destroy();
  }
});

// Tự động dọn khoảng trắng & viết hoa khi dán mã phòng từ Discord/Zalo trên điện thoại
function sanitizeRoomCode(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}
roomCodeInput.addEventListener('paste', (e) => {
  const txt = (e.clipboardData || window.clipboardData)?.getData('text');
  if (txt) {
    e.preventDefault();
    roomCodeInput.value = sanitizeRoomCode(txt);
  }
});
roomCodeInput.addEventListener('input', () => {
  const clean = sanitizeRoomCode(roomCodeInput.value);
  if (roomCodeInput.value !== clean) roomCodeInput.value = clean;
});
roomCodeInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); btnJoin.click(); }
});

function resetPreviousNetworkSession() {
  if (hostLoopHandle) { hostLoopHandle.stop(); hostLoopHandle = null; }
  if (hostNetSession) { try { hostNetSession.destroy(); } catch (e) {} hostNetSession = null; }
  if (guestNetSession) { try { guestNetSession.destroy(); } catch (e) {} guestNetSession = null; }
  hostRoom = null;
}

btnCreate.addEventListener('click', () => {
  startLobbyBgm(false);
  const name = nameInput.value.trim(); if (!name) { menuError.textContent = 'Vui lòng nhập tên của bạn!'; return; }
  try { localStorage.setItem('br3d_name', name); } catch (e) {}

  resetPreviousNetworkSession();
  setMenuLoading(true, 'Đang khởi tạo phòng 20 người...');
  const code = generateRoomCode();
  isHost = true;

  hostNetSession = BRNet.createHostRoom(code, {
    onReady: ({ hostId }) => {
      myId = hostId;
      currentRoomCode = code;
      setMenuLoading(false, '');
      setLobbyNetBadge('online', 'Phòng đang hoạt động ổn định', 'HOST');
      updateHudNetPing('host', 0);
      if (!hostRoom || hostRoom.code !== code) {
        hostRoom = {
          code, hostId, phase: 'lobby', timer: 0, matchDuration: 180, finalMinuteAlerted: false, bgmTrack: 0, bgmSrc: null,
          mapId: 'level0', mapSeed: 1, mapGrid: null,
          items: [], luckyBlock: null, luckySpawnTimer: LUCKY_FIRST_SPAWN_SEC,
          activeEvent: null, eventTimer: EVENT_INTERVAL_SEC,
          activeBlasters: [], activeShadeSouls: [], webShots: [],
          players: { [hostId]: createPlayerObj(hostId, name, myCosmetics, false) }
        };
        startHostGameLoop();
      }
      hostEmitLobby();
    },

    onStatus: (state, detail) => {
      setLobbyNetBadge(state, detail, state === 'reconnecting' ? 'Nối lại...' : 'HOST');
      updateHudNetPing(state === 'reconnecting' ? 'reconnecting' : 'host', 0);
    },

    validateJoin: (msg) => {
      if (!hostRoom) return { ok: false, reason: 'Phòng chưa sẵn sàng, vui lòng thử lại!' };
      if (typeof GAME_VERSION !== 'undefined' && msg.version && msg.version !== GAME_VERSION) {
        return { ok: false, reason: `Khác phiên bản game (Chủ phòng v${GAME_VERSION}, bạn v${msg.version})! Hãy tải lại trang (Ctrl+F5).` };
      }
      if (hostRoom.phase !== 'lobby' && hostRoom.phase !== 'ended') {
        return { ok: false, reason: 'Phòng đang trong trận!' };
      }
      if (Object.keys(hostRoom.players).length >= MAX_PLAYERS) {
        return { ok: false, reason: `Phòng đã đầy (${MAX_PLAYERS}/${MAX_PLAYERS})!` };
      }
      return { ok: true };
    },

    onGuestJoined: (peerId, msg) => {
      if (!hostRoom) return;
      hostRoom.players[peerId] = createPlayerObj(peerId, msg.name, { skin: msg.skin, hat: msg.hat }, false);
      hostEmitLobby();
    },

    onGuestResync: () => {
      if (hostRoom && (hostRoom.phase === 'lobby' || hostRoom.phase === 'ended')) hostEmitLobby();
    },

    onGuestData: (peerId, msg) => {
      if (!hostRoom || !msg || !msg.type) return;
      if (msg.type === 'cosmetics') {
        const pl = hostRoom.players[peerId];
        if (pl) {
          pl.skin = msg.skin; pl.hat = msg.hat;
          pl.wantsSans = !!msg.wantsSans; pl.wantsKnight = !!msg.wantsKnight;
          if (hostRoom.phase === 'lobby') hostEmitLobby();
        }
      }
      else if (msg.type === 'pos' || msg.type === 'pickupCheck') hostAcceptGuestPos(peerId, msg);
      else if (msg.type === 'catchCheck') hostHandleCatchCheck(peerId, msg);
      else if (msg.type === 'rescue') hostHandleRescue(peerId, msg);
      else if (msg.type === 'useItem') hostHandleUseFlashlight(peerId, msg);
      else if (msg.type === 'blaster') hostHandleBlaster(peerId, msg);
      else if (msg.type === 'shadeSoul') hostHandleShadeSoul(peerId, msg);
      else if (msg.type === 'webShot') hostHandleWebShot(peerId, msg);
      else if (msg.type === 'webPull') hostHandleWebPull(peerId, msg);
      else if (msg.type === 'selectSeekerSkill') hostHandleSelectSeekerSkill(peerId, msg.skill);
      else if (msg.type === 'seekerSkill' || msg.type === 'seekerBoost') hostHandleSeekerSkill(peerId, msg);
      else if (msg.type === 'eventInteract') hostHandleEventInteract(peerId, msg);
      else if (msg.type === 'useCloak') hostHandleUseCloak(peerId, msg);
      else if (msg.type === 'reqMap') {
        if ((hostRoom.phase === 'prep' || hostRoom.phase === 'playing') && activeMapGrid.length > 0) {
          hostSendTo(peerId, {
            type: 'gameStarted',
            phase: hostRoom.phase,
            timer: Math.ceil(hostRoom.timer),
            mapRows: encodeMapGrid(activeMapGrid),
            mapId: hostRoom.mapId || currentMapId || 'level0',
            mapSeed: hostRoom.mapSeed || currentMapSeed || 1,
            bgmTrack: typeof hostRoom.bgmTrack === 'number' ? hostRoom.bgmTrack : 0,
            bgmSrc: hostRoom.bgmSrc || null
          });
        }
      }
    },

    onGuestClose: (peerId) => {
      if (!hostRoom) return;
      const left = hostRoom.players[peerId], hadItem = left?.hasItem;
      if (hostRoom.activeEvent && hostRoom.activeEvent.type === 'mysteryDoor' && hostRoom.activeEvent.occupantId === peerId) {
        hostEndActiveEvent();
      }
      delete hostRoom.players[peerId];
      if (hadItem) hostMaintainFlashlights();
      if (left) hostBroadcast({ type: 'toast', message: `${left.name} đã rời phòng.`, style: 'info' });
      if (hostRoom.phase === 'lobby' || hostRoom.phase === 'ended') hostEmitLobby(); else hostCheckMatchEnd();
    },

    onFatalError: (msg) => {
      resetPreviousNetworkSession();
      setMenuLoading(false, msg);
    }
  });
});

btnJoin.addEventListener('click', () => {
  startLobbyBgm(false);
  const name = nameInput.value.trim();
  const code = sanitizeRoomCode(roomCodeInput.value);
  roomCodeInput.value = code;
  if (!name) { menuError.textContent = 'Vui lòng nhập tên của bạn!'; return; }
  if (code.length !== 4) { menuError.textContent = 'Mã phòng phải gồm 4 ký tự!'; return; }
  try { localStorage.setItem('br3d_name', name); } catch (e) {}

  resetPreviousNetworkSession();
  isHost = false;
  setMenuLoading(true, `Đang kết nối tới phòng ${code}...`);

  guestNetSession = BRNet.joinRoom(code, {
    name,
    skin: myCosmetics.skin,
    hat: myCosmetics.hat,
    version: typeof GAME_VERSION !== 'undefined' ? GAME_VERSION : 40
  }, {
    onProgress: (text) => {
      setMenuLoading(true, text);
    },

    onJoined: (assignedId, mode) => {
      myId = assignedId;
      currentRoomCode = code;
      setMenuLoading(false, '');
      const tag = getGuestTransportLabel(mode);
      const title = (mode === 'p2p' || mode === 'peerjs')
        ? 'Đã kết nối trực tiếp tới chủ phòng (P2P)'
        : 'Đã kết nối qua máy chủ chuyển tiếp ổn định (Relay)';
      setLobbyNetBadge('online', title, tag);
      updateHudNetPing(mode, null);
    },

    onTransportChange: (mode, text) => {
      if (mode === 'reconnecting') setLobbyNetBadge('reconnecting', text || 'Đang nối lại...', 'Nối lại...');
      else if (mode === 'p2p' || mode === 'peerjs') setLobbyNetBadge('online', text || 'Đã kết nối trực tiếp (P2P)', getGuestTransportLabel(mode));
      else setLobbyNetBadge('online', text || 'Kết nối ổn định qua Relay', 'Relay');
      updateHudNetPing(mode, guestNetSession ? guestNetSession.getPingMs() : null);
    },

    onPing: (pingMs, mode) => {
      updateHudNetPing(mode, pingMs);
      const tag = `${getGuestTransportLabel(mode)} ${pingMs}ms`;
      if (lobbyNetMode && !lobbyNetMode.classList.contains('hidden')) lobbyNetMode.textContent = tag;
    },

    onData: (msg) => handleClientPacket(msg),

    onRejected: (reason) => {
      guestNetSession = null;
      setMenuLoading(false, reason);
    },

    onFailed: (reason) => {
      guestNetSession = null;
      setMenuLoading(false, reason);
    },

    onDisconnect: (reason) => {
      guestNetSession = null;
      stopGameBgm();
      showScreen(menuScreen);
      setMenuLoading(false, reason || 'Chủ phòng đã đóng phòng hoặc mất kết nối.');
    }
  });
});

document.getElementById('btn-copy-code').addEventListener('click', () => {
  if (!currentRoomCode) return; navigator.clipboard?.writeText(currentRoomCode);
  const b = document.getElementById('btn-copy-code'); b.textContent = 'Đã chép!'; setTimeout(() => (b.textContent = 'Sao chép'), 1500);
});
document.getElementById('btn-add-bot').addEventListener('click', () => {
  if (!isHost || !hostRoom || Object.keys(hostRoom.players).length >= MAX_PLAYERS) return;
  botCounter++;
  const botSkins = SKINS.filter(s => !s.isModelSkin);
  hostRoom.players['bot-' + botCounter] = createPlayerObj('bot-' + botCounter, 'Bot ' + botCounter, { skin: botSkins[Math.floor(Math.random() * botSkins.length)].id, hat: HATS[Math.floor(Math.random() * HATS.length)].id }, true);
  hostEmitLobby();
});
document.getElementById('btn-clear-bots').addEventListener('click', () => {
  if (!isHost || !hostRoom) return;
  for (const id in hostRoom.players) if (hostRoom.players[id].isBot) delete hostRoom.players[id];
  hostEmitLobby();
});

btnStartGame.addEventListener('click', () => {
  if (!isHost || !hostRoom) return; lobbyError.textContent = '';
  const list = Object.values(hostRoom.players);
  if (list.length < 2) { lobbyError.textContent = 'Cần ít nhất 2 người (hoặc bấm "+ Thêm Bot")!'; return; }
  if (isTouchDevice && !isInFullscreen()) tryEnterFullscreen(true);

  assignUniqueSecretsInRoom(true);
  let chosenMapId;
  if (hostRoom._forceMapId === 'level0' || hostRoom._forceMapId === 'level36' || hostRoom._forceMapId === 'level37') {
    chosenMapId = hostRoom._forceMapId;
    delete hostRoom._forceMapId;
  } else {
    chosenMapId = (typeof BRMaps !== 'undefined' && typeof BRMaps.pickRandomMapId === 'function')
      ? BRMaps.pickRandomMapId()
      : (Math.random() < (1 / 3) ? 'level0' : (Math.random() < 0.5 ? 'level36' : 'level37'));
  }
  let chosenMapSeed;
  if (typeof hostRoom._forceMapSeed === 'number' && isFinite(hostRoom._forceMapSeed) && hostRoom._forceMapSeed > 0) {
    chosenMapSeed = hostRoom._forceMapSeed >>> 0;
    delete hostRoom._forceMapSeed;
  } else {
    chosenMapSeed = (Math.floor(Math.random() * 0x7fffffff) + 1) >>> 0;
  }
  let mapData;
  if (typeof BRMaps !== 'undefined' && typeof BRMaps.generateMapData === 'function') {
    mapData = BRMaps.generateMapData(chosenMapId, chosenMapSeed);
  } else {
    const fallbackGrid = (typeof BRMaps !== 'undefined' && typeof BRMaps.generateMapGrid === 'function')
      ? BRMaps.generateMapGrid(chosenMapId, chosenMapSeed)
      : generateRandomBackroomsMap(chosenMapId, chosenMapSeed);
    mapData = { mapId: chosenMapId, seed: chosenMapSeed, grid: fallbackGrid, gridUpper: null, stairs: [], rooms: [], propColliders: [] };
  }
  const newMap = mapData.grid;
  hostRoom.mapId = chosenMapId;
  hostRoom.mapSeed = chosenMapSeed;
  hostRoom.mapGrid = newMap;
  activeMapGrid = newMap;
  activeMapGridUpper = mapData.gridUpper || null;
  activeMapStairs = Array.isArray(mapData.stairs) ? mapData.stairs : [];
  activeMapRooms = Array.isArray(mapData.rooms) ? mapData.rooms : [];
  activeMapPropColliders = Array.isArray(mapData.propColliders) ? mapData.propColliders : [];
  computeMapNavigationData(newMap, activeMapGridUpper, activeMapStairs, activeMapPropColliders);
  // Quy tắc số Người Bắt: > 10 người (từ 11..20 người) -> 2 Người Bắt; <= 10 người -> 1 Người Bắt
  const seekerCount = list.length >= MULTI_SEEKER_MIN_PLAYERS ? 2 : 1;
  const shuffledIdx = list.map((_, i) => i);
  for (let i = shuffledIdx.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledIdx[i], shuffledIdx[j]] = [shuffledIdx[j], shuffledIdx[i]];
  }
  const seekerSet = new Set(shuffledIdx.slice(0, seekerCount));
  const spawns = validHiderSpawns.slice().sort(() => Math.random() - 0.5);
  let sIdx = 0, seekerOrder = 0;
  const seekerNames = [];
  list.forEach((p, idx) => {
    p.input = { dx: 0, dy: 0 }; p.hearts = HIDER_MAX_HEARTS; p.elimReason = ''; p.lockTimer = 0; p.graceTimer = 0; p.blindTimer = 0; p.stunTimer = 0; p.stunSource = 'sans'; p.blasterCooldown = 0; p.shadeCooldown = 0; p.webShotCooldown = 0; p.webPullCooldown = 0; p.webPullState = null; p.boostTimer = 0; p.boostCooldown = 0; p.luckySpeedTimer = 0; p.luckyVisionTimer = 0; p.luckyExposedTimer = 0; p.luckyInvisTimer = 0; p.hasItem = false; p.inMysteryRoom = false; p.mysteryReturnPos = null; p.hasCloakSkill = false; p.cloakTimer = 0; p.hasTotem = false; p.totemShieldTimer = 0;
    p.seekerSkill = 'boost'; p.seekerInvisTimer = 0; p.seekerInvisCooldown = 0; p.seekerXrayTimer = 0; p.seekerXrayCooldown = 0; p.trapCount = SEEKER_TRAP_MAX_COUNT; p.trapExposedTimer = 0; p._lastTrapAtMs = 0;
    p.posHistory = []; p.vx = 0; p.vy = 0; p._lastPosRxMs = 0; p._lastViewTime = null; p._lastViewTimeRxMs = 0; p._loopPrevX = undefined; p._loopPrevY = undefined;
    p.yaw = 0; p.tpSeq++;
    if (seekerSet.has(idx)) {
      p.role = 'seeker'; p.status = 'seeking';
      const offsetX = seekerCount > 1 ? (seekerOrder === 0 ? -34 : 34) : 0;
      p.x = (CENTER_TILE + 0.5) * TILE_SIZE + offsetX; p.y = (CENTER_TILE + 0.5) * TILE_SIZE; p.z = 0;
      seekerOrder++;
      seekerNames.push(p.name);
      if (p.isBot) {
        const botSkills = ['boost', 'invis', 'xray'];
        p.seekerSkill = botSkills[Math.floor(Math.random() * botSkills.length)];
      }
    }
    else { p.role = 'hider'; p.status = 'alive'; const sp = spawns[sIdx % spawns.length] || { r: 1, c: 1, z: 0 }; sIdx++; p.x = (sp.c + 0.5) * TILE_SIZE; p.y = (sp.r + 0.5) * TILE_SIZE; p.z = sp.z || 0; }
  });

  let chosenBgmTrack;
  let chosenBgmSrc = null;
  if (hostRoom._forceBgmTrack === 0 || hostRoom._forceBgmTrack === 1) {
    chosenBgmTrack = hostRoom._forceBgmTrack;
    delete hostRoom._forceBgmTrack;
  } else if (chosenMapId === 'level37') {
    chosenBgmTrack = 2;
    chosenBgmSrc = LEVEL37_BGM_TRACK;
  } else {
    chosenBgmTrack = Math.random() < 0.5 ? 0 : 1;
  }
  hostRoom.bgmTrack = chosenBgmTrack;
  hostRoom.bgmSrc = chosenBgmSrc;
  hostRoom.items = []; hostRoom.traps = []; hostRoom.luckyBlock = null; hostRoom.luckySpawnTimer = LUCKY_FIRST_SPAWN_SEC; hostRoom.activeEvent = null; hostRoom.eventTimer = EVENT_INTERVAL_SEC; hostRoom.activeBlasters = []; hostRoom.activeShadeSouls = []; hostRoom.webShots = []; hostRoom._urgentSync = false; hostRoom._lastUrgentFlushMs = 0; hostRoom._lastEdgePushMs = 0; hostMaintainFlashlights(); hostRoom.phase = 'prep'; hostRoom.timer = PREP_DURATION; hostRoom.finalMinuteAlerted = false;
  hostBroadcast({
    type: 'gameStarted',
    phase: 'prep',
    timer: PREP_DURATION,
    mapRows: encodeMapGrid(newMap),
    mapId: hostRoom.mapId,
    mapSeed: hostRoom.mapSeed,
    bgmTrack: hostRoom.bgmTrack,
    bgmSrc: hostRoom.bgmSrc
  });
  hostBroadcast({
    type: 'toast',
    message: seekerCount > 1
      ? `👹 ${seekerNames.join(' & ')} là ${seekerCount} NGƯỜI BẮT! Hãy chạy trốn trong ${PREP_DURATION}s!`
      : `${seekerNames[0]} là NGƯỜI BẮT! Hãy chạy trốn trong ${PREP_DURATION}s!`,
    style: 'warning'
  });
  Object.values(hostRoom.players).forEach(pl => {
    const isHid = !!(pl.secretChar || pl.sansActive || pl.knightActive || isSpidermanActive(pl));
    if (!pl.isBot && pl.role === 'seeker' && !isHid) {
      hostSendTo(pl.id, { type: 'toast', message: `🎯 Chọn 1 trong 4 KỸ NĂNG Người Bắt (phím 1-4 hoặc bấm chọn) trong ${PREP_DURATION}s!`, style: 'info' });
    }
  });
});
btnBackLobby.addEventListener('click', () => { if (isHost && hostRoom) { hostRoom.phase = 'lobby'; hostEmitLobby(); } });

const keys = {}; let camYaw = 0, camPitch = 0, joystickVec = { dx: 0, dy: 0 }, isTouchDevice = false, pointerLockGraceUntil = 0;
let pendingMouseX = 0, pendingMouseY = 0, lastRawPointerMs = 0, tryingUnadjustedLock = false;

function detectTouchControls() {
  const isIPad = /iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isMobileUA = /Android|iPhone|iPod|Mobile/i.test(navigator.userAgent);
  const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  isTouchDevice = isIPad || isMobileUA || isCoarse;
  mobileControls.classList.toggle('hidden', !isTouchDevice); updateLockHint();
}
function updateLockHint() {
  const modalOpen = !endOverlay.classList.contains('hidden') || !settingsOverlay.classList.contains('hidden') || !seekerSkillPicker.classList.contains('hidden');
  pcLockHint.classList.toggle('hidden', !(gameScreen.classList.contains('active') && !isTouchDevice && document.pointerLockElement !== gameCanvas && !modalOpen));
}
function requestGamePointerLock() {
  try {
    tryingUnadjustedLock = true;
    const res = gameCanvas.requestPointerLock({ unadjustedMovement: true });
    if (res && typeof res.catch === 'function') {
      res.catch(() => {
        tryingUnadjustedLock = false;
        try { gameCanvas.requestPointerLock(); } catch (e) {}
      });
    }
  } catch (e) {
    tryingUnadjustedLock = false;
    try { gameCanvas.requestPointerLock?.(); } catch (err) {}
  }
}

gameCanvas.addEventListener('click', () => { const modalOpen = !endOverlay.classList.contains('hidden') || !settingsOverlay.classList.contains('hidden'); if (!isTouchDevice && gameScreen.classList.contains('active') && !modalOpen) requestGamePointerLock(); });
gameCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('mousedown', (e) => {
  const modalOpen = !endOverlay.classList.contains('hidden') || !settingsOverlay.classList.contains('hidden');
  if (!gameScreen.classList.contains('active') || modalOpen) return;
  const me = renderPlayers.find(p => p.id === myId);
  if (e.button === 0 && e.target === gameCanvas && document.pointerLockElement === gameCanvas) {
    if (isSpidermanActive(me) && gamePhase === 'playing') sendUseWebShot();
    return;
  }
  if (e.button === 2) {
    if (isSpidermanActive(me) && me.role === 'seeker') sendUseWebPull();
    else sendPrimarySkillOrItem();
  }
});
document.addEventListener('pointerlockchange', () => {
  tryingUnadjustedLock = false;
  pendingMouseX = 0; pendingMouseY = 0;
  if (document.pointerLockElement === gameCanvas) pointerLockGraceUntil = performance.now() + 45;
  updateLockHint();
});
document.addEventListener('pointerlockerror', () => {
  if (tryingUnadjustedLock) {
    tryingUnadjustedLock = false;
    try { gameCanvas.requestPointerLock(); } catch (e) {}
  }
});
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; joystickVec = { dx: 0, dy: 0 }; pendingMouseX = 0; pendingMouseY = 0; });

// Gom tín hiệu chuột trực tiếp ở độ trễ thấp (ưu tiên pointerrawupdate trên Chrome/Edge HTTPS, tự dự phòng mousemove trên Firefox/Safari)
// Không còn loại bỏ cú xoay chuột nhanh (trước đây |mx| > 220 bị vứt bỏ khiến cảm giác chuột bị delay/khựng)
function queueMouseDelta(mx, my) {
  if (!mx && !my) return;
  // Chỉ lọc spike lỗi warp của Chromium (>750px trong 1 gói đơn lẻ), giữ nguyên mọi cú vẩy chuột nhanh thực tế
  if (Math.abs(mx) > 750 || Math.abs(my) > 750) return;
  pendingMouseX += Math.max(-360, Math.min(360, mx));
  pendingMouseY += Math.max(-360, Math.min(360, my));
}

function applyPendingMouseLook() {
  if (pendingMouseX === 0 && pendingMouseY === 0) return;
  const ySign = userSettings.invertY ? -1 : 1;
  camYaw -= pendingMouseX * 0.0024 * userSettings.mouseSens;
  camPitch = Math.max(-1.05, Math.min(1.05, camPitch - pendingMouseY * 0.0022 * userSettings.mouseSens * ySign));
  pendingMouseX = 0;
  pendingMouseY = 0;
}

if ('onpointerrawupdate' in window) {
  window.addEventListener('pointerrawupdate', (e) => {
    if (document.pointerLockElement !== gameCanvas || performance.now() < pointerLockGraceUntil) return;
    const mx = e.movementX || 0, my = e.movementY || 0;
    if (mx !== 0 || my !== 0) {
      lastRawPointerMs = performance.now();
      queueMouseDelta(mx, my);
    }
  });
}

window.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== gameCanvas) return;
  const nowMs = performance.now();
  if (nowMs < pointerLockGraceUntil) return;
  // Nếu pointerrawupdate đang hoạt động bình thường thì không tính trùng trên mousemove
  if (lastRawPointerMs > 0 && nowMs - lastRawPointerMs < 140) return;
  queueMouseDelta(e.movementX || 0, e.movementY || 0);
});

function buildActionSnapshot() {
  return {
    x: Math.round(localPlayer.x * 10) / 10,
    y: Math.round(localPlayer.y * 10) / 10,
    z: Math.round((localPlayer.z || 0) * 100) / 100,
    vx: localPlayer.moving ? Math.round(localPlayer.vx || 0) : 0,
    vy: localPlayer.moving ? Math.round(localPlayer.vy || 0) : 0,
    yaw: Number(camYaw.toFixed(3)),
    moving: localPlayer.moving,
    tpSeq: localPlayer.tpSeq,
    viewTime: getLocalViewTime()
  };
}
function sendRescue() { const s = buildActionSnapshot(); if (isHost) hostHandleRescue(myId, s); else if (guestNetSession && guestNetSession.isOpen()) guestNetSession.send({ type: 'rescue', ...s }); }
function sendUseFlashlight() {
  const me = renderPlayers.find(p => p.id === myId);
  if (!me || me.role !== 'hider' || me.status !== 'alive' || me.inMysteryRoom || !me.hasItem) return;
  const s = buildActionSnapshot();
  if (isHost) {
    hostHandleUseFlashlight(myId, s);
  } else if (guestNetSession && guestNetSession.isOpen()) {
    // Phản hồi tức thì 0ms trên máy Guest & chặn in-flight gameState nhấp nháy lại trong 900ms
    localPlayer.localFlashPendingUntilMs = performance.now() + 900;
    me.hasItem = false;
    fpFlashlight.visible = false;
    hudDirty = true;
    lastLocalFlashMs = performance.now();
    spawnFlashBeamEffect(localPlayer.x, localPlayer.y, camYaw, localPlayer.z || 0);
    guestNetSession.send({ type: 'useItem', ...s });
  }
}
function sendUseBlaster() { const s = buildActionSnapshot(); if (isHost) hostHandleBlaster(myId, s); else if (guestNetSession && guestNetSession.isOpen()) guestNetSession.send({ type: 'blaster', ...s }); }
function sendUseShadeSoul() { const s = buildActionSnapshot(); if (isHost) hostHandleShadeSoul(myId, s); else if (guestNetSession && guestNetSession.isOpen()) guestNetSession.send({ type: 'shadeSoul', ...s }); }
function sendUseWebShot() {
  const me = renderPlayers.find(p => p.id === myId);
  if (!me || gamePhase !== 'playing' || !isSpidermanActive(me) || me.inMysteryRoom) return;
  const isAliveRole = (me.role === 'seeker' || (me.role === 'hider' && me.status === 'alive'));
  if (!isAliveRole || (me.stunTimer || 0) > 0 || (me.webCd || 0) > 0) return;
  const s = buildActionSnapshot();
  if (isHost) hostHandleWebShot(myId, s);
  else if (guestNetSession && guestNetSession.isOpen()) guestNetSession.send({ type: 'webShot', ...s });
}
function sendUseWebPull() {
  const me = renderPlayers.find(p => p.id === myId);
  if (!me || gamePhase !== 'playing' || !isSpidermanActive(me) || me.role !== 'seeker' || me.inMysteryRoom) return;
  if ((me.stunTimer || 0) > 0 || (me.pullCd || 0) > 0 || me.pulling) return;
  const s = buildActionSnapshot();
  if (isHost) hostHandleWebPull(myId, s);
  else if (guestNetSession && guestNetSession.isOpen()) guestNetSession.send({ type: 'webPull', ...s });
}
function sendSelectSeekerSkill(skillId) {
  if (gamePhase !== 'prep' || !VALID_SEEKER_SKILLS.includes(skillId)) return;
  const me = renderPlayers.find(p => p.id === myId);
  if (!me || me.role !== 'seeker' || me.sansActive || me.knightActive || me.secretChar || isSpidermanActive(me)) return;
  if (isHost) hostHandleSelectSeekerSkill(myId, skillId);
  else if (guestNetSession && guestNetSession.isOpen()) guestNetSession.send({ type: 'selectSeekerSkill', skill: skillId });
}
function sendUseSeekerSkill() {
  const me = renderPlayers.find(p => p.id === myId);
  if (!me || me.role !== 'seeker' || me.sansActive || me.knightActive || me.secretChar || isSpidermanActive(me)) return;
  const s = buildActionSnapshot();
  if (isHost) hostHandleSeekerSkill(myId, s);
  else if (guestNetSession && guestNetSession.isOpen()) guestNetSession.send({ type: 'seekerSkill', ...s });
}
function sendUseSeekerBoost() { sendUseSeekerSkill(); }
function getAvailableEventAction(me, curX, curY, curZ = 0) {
  if (!me || gamePhase !== 'playing' || !renderActiveEvent) return null;
  if (me.role !== 'hider' || me.status !== 'alive' || (me.stunTimer || 0) > 0) return null;
  const ev = renderActiveEvent;
  if (ev.t === 'blackout' && !me.inMysteryRoom && isOnSameFloorBand(curZ, ev.z) && Math.hypot(curX - ev.x, curY - ev.y) <= EVENT_INTERACT_DIST) {
    return { kind: 'blackout', pcText: '⚡ Nhấn E / SPACE để SỬA MÁY PHÁT ĐIỆN!', mobHtml: '⚡<br>SỬA ĐIỆN', cls: '' };
  }
  if (ev.t === 'signalLoss' && !me.inMysteryRoom && isOnSameFloorBand(curZ, ev.z) && Math.hypot(curX - ev.x, curY - ev.y) <= EVENT_INTERACT_DIST) {
    return { kind: 'signalLoss', pcText: '📡 Nhấn E / SPACE để SỬA MÁY PHÁT TÍN HIỆU!', mobHtml: '📡<br>SỬA SÓNG', cls: 'signal-mode' };
  }
  if (ev.t === 'mysteryDoor') {
    if (ev.open && !me.inMysteryRoom && isOnSameFloorBand(curZ, ev.z) && Math.hypot(curX - ev.x, curY - ev.y) <= EVENT_INTERACT_DIST + 4) {
      return { kind: 'enterDoor', pcText: '🚪 Nhấn E / SPACE để BƯỚC VÀO CÁNH CỬA BÍ ẨN!', mobHtml: '🚪<br>VÀO CỬA', cls: 'door-mode' };
    }
    if (!ev.open && ev.occ === myId && me.inMysteryRoom && Math.hypot(curX - MYSTERY_ORIGIN_X, curY - MYSTERY_END_Y) <= EVENT_INTERACT_DIST + 12) {
      return { kind: 'openEndDoor', pcText: '✦ Nhấn E / SPACE để MỞ CỬA PHÁN XÉT! ✦', mobHtml: '✦<br>MỞ CỬA', cls: 'door-mode' };
    }
  }
  return null;
}

function sendEventInteract() {
  const me = renderPlayers.find(p => p.id === myId);
  if (!me || me.role !== 'hider' || me.status !== 'alive' || (me.stunTimer || 0) > 0) return;
  const s = buildActionSnapshot();
  if (isHost) hostHandleEventInteract(myId, s);
  else if (guestNetSession && guestNetSession.isOpen()) guestNetSession.send({ type: 'eventInteract', ...s });
}

function sendUseCloak() {
  const me = renderPlayers.find(p => p.id === myId);
  if (!me || me.role !== 'hider' || me.status !== 'alive' || me.inMysteryRoom || !me.hasCloakSkill || (me.cloakTimer || 0) > 0) return;
  const s = buildActionSnapshot();
  if (isHost) hostHandleUseCloak(myId, s);
  else if (guestNetSession && guestNetSession.isOpen()) guestNetSession.send({ type: 'useCloak', ...s });
}

function sendPrimarySkillOrItem() {
  const me = renderPlayers.find(p => p.id === myId);
  if (!me || me.inMysteryRoom) return;
  if (me.sansActive) sendUseBlaster();
  else if (me.knightActive) sendUseShadeSoul();
  else if (isSpidermanActive(me)) sendUseWebShot();
  else if (me.role === 'seeker') sendUseSeekerBoost();
  else sendUseFlashlight();
}

window.addEventListener('keydown', (e) => {
  if (!gameScreen.classList.contains('active') || !settingsOverlay.classList.contains('hidden')) return;
  const k = e.key.toLowerCase(); keys[k] = true;
  if (gamePhase === 'prep' && (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4')) {
    const mapSkill = { '1': 'boost', '2': 'invis', '3': 'trap', '4': 'xray' };
    sendSelectSeekerSkill(mapSkill[e.key]);
  }
  if (e.key === 'Shift') {
    const me = renderPlayers.find(p => p.id === myId);
    if (me && me.role === 'seeker' && !me.sansActive && !me.knightActive && !me.secretChar) {
      e.preventDefault();
      if (isSpidermanActive(me)) sendUseWebPull();
      else sendUseSeekerSkill();
    }
  }
  if (e.code === 'Space' || k === 'e') {
    e.preventDefault();
    const me = renderPlayers.find(p => p.id === myId);
    if (me && me.role === 'seeker') {
      if (isSpidermanActive(me)) {
        if (k === 'e') sendUseWebPull();
        else sendUseWebShot();
      } else if (!me.sansActive && !me.knightActive && !me.secretChar) {
        sendUseSeekerSkill();
      }
    } else if (me) {
      const cx = localPlayer.initialized ? localPlayer.x : me.x;
      const cy = localPlayer.initialized ? localPlayer.y : me.y;
      const cz = localPlayer.initialized ? (localPlayer.z || 0) : (me.z || 0);
      if (getAvailableEventAction(me, cx, cy, cz)) sendEventInteract();
      else if (isSpidermanActive(me) && e.code === 'Space' && !renderPlayers.some(p => p.role === 'hider' && p.status === 'jailed' && p.lockTimer <= 0 && isInRescueZone(cx, cy))) sendUseWebShot();
      else sendRescue();
    }
  }
  if (k === 'r') { e.preventDefault(); sendUseCloak(); }
  if (k === 'f' || k === 'q') { e.preventDefault(); sendPrimarySkillOrItem(); }
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

const joystickZone = document.getElementById('joystick-zone'), joystickBase = document.getElementById('joystick-base'), joystickKnob = document.getElementById('joystick-knob');
let joyTouchId = null;
function updateJoystick(cx, cy) {
  const rect = joystickBase.getBoundingClientRect(), maxDist = Math.max(30, rect.width * 0.37);
  let dx = cx - (rect.left + rect.width / 2), dy = cy - (rect.top + rect.height / 2), d = Math.hypot(dx, dy);
  if (d > maxDist) { dx = (dx / d) * maxDist; dy = (dy / d) * maxDist; }
  joystickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  joystickVec = { dx: dx / maxDist, dy: dy / maxDist };
}
joystickZone.addEventListener('touchstart', (e) => { e.preventDefault(); if (joyTouchId === null) { const t = e.changedTouches[0]; joyTouchId = t.identifier; updateJoystick(t.clientX, t.clientY); } }, { passive: false });
joystickZone.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === joyTouchId) { updateJoystick(t.clientX, t.clientY); break; } }, { passive: false });
function releaseJoystick(e) { for (const t of e.changedTouches) if (t.identifier === joyTouchId) { joyTouchId = null; joystickKnob.style.transform = 'translate(-50%, -50%)'; joystickVec = { dx: 0, dy: 0 }; break; } }
joystickZone.addEventListener('touchend', releaseJoystick); joystickZone.addEventListener('touchcancel', releaseJoystick);

let lookTouchId = null, lastLookX = 0, lastLookY = 0;
gameCanvas.addEventListener('touchstart', (e) => {
  e.preventDefault();
  for (const t of e.changedTouches) if (lookTouchId === null && t.identifier !== joyTouchId) { lookTouchId = t.identifier; lastLookX = t.clientX; lastLookY = t.clientY; hideSwipeTip(); break; }
}, { passive: false });
gameCanvas.addEventListener('touchmove', (e) => {
  e.preventDefault();
  const sensX = (window.innerWidth >= 768 ? 0.0044 : 0.0056) * userSettings.touchSens;
  const sensY = (window.innerWidth >= 768 ? 0.0038 : 0.0046) * userSettings.touchSens * (userSettings.invertY ? -1 : 1);
  for (const t of e.changedTouches) if (t.identifier === lookTouchId) {
    camYaw -= (t.clientX - lastLookX) * sensX;
    camPitch = Math.max(-1.0, Math.min(1.0, camPitch - (t.clientY - lastLookY) * sensY));
    lastLookX = t.clientX; lastLookY = t.clientY; break;
  }
}, { passive: false });
function releaseLookTouch(e) { for (const t of e.changedTouches) if (t.identifier === lookTouchId) { lookTouchId = null; break; } }
gameCanvas.addEventListener('touchend', releaseLookTouch); gameCanvas.addEventListener('touchcancel', releaseLookTouch);

btnMobileRescue.addEventListener('touchstart', (e) => { e.preventDefault(); sendRescue(); }, { passive: false }); btnMobileRescue.addEventListener('click', sendRescue);
btnMobileInteract.addEventListener('touchstart', (e) => { e.preventDefault(); sendEventInteract(); }, { passive: false }); btnMobileInteract.addEventListener('click', sendEventInteract);
btnMobileCloak.addEventListener('touchstart', (e) => { e.preventDefault(); sendUseCloak(); }, { passive: false }); btnMobileCloak.addEventListener('click', sendUseCloak);
btnMobileFlash.addEventListener('touchstart', (e) => { e.preventDefault(); sendUseFlashlight(); }, { passive: false }); btnMobileFlash.addEventListener('click', sendUseFlashlight);
btnMobileBlaster.addEventListener('touchstart', (e) => { e.preventDefault(); sendUseBlaster(); }, { passive: false });
btnMobileBlaster.addEventListener('click', sendUseBlaster);
btnMobileShade.addEventListener('touchstart', (e) => { e.preventDefault(); sendUseShadeSoul(); }, { passive: false });
btnMobileShade.addEventListener('click', sendUseShadeSoul);
if (btnMobileWeb) { btnMobileWeb.addEventListener('touchstart', (e) => { e.preventDefault(); sendUseWebShot(); }, { passive: false }); btnMobileWeb.addEventListener('click', sendUseWebShot); }
if (btnMobileWebPull) { btnMobileWebPull.addEventListener('touchstart', (e) => { e.preventDefault(); sendUseWebPull(); }, { passive: false }); btnMobileWebPull.addEventListener('click', sendUseWebPull); }
btnMobileBoost.addEventListener('touchstart', (e) => { e.preventDefault(); sendUseSeekerBoost(); }, { passive: false });
btnMobileBoost.addEventListener('click', sendUseSeekerBoost);

// Dirty-check helpers tránh ghi đè DOM 30 lần/giây gây giật khung hình & delay chuột
function setElText(el, val) {
  if (el._lastText !== val) { el._lastText = val; el.textContent = val; }
}
function setElHtml(el, val) {
  if (el._lastHtml !== val) { el._lastHtml = val; el.innerHTML = val; }
}
function setElStyle(el, prop, val) {
  if (el.style[prop] !== val) el.style[prop] = val;
}
function setElClass(el, cls, force) {
  const b = !!force;
  if (el.classList.contains(cls) !== b) el.classList.toggle(cls, b);
}

function updateHUD() {
  const me = renderPlayers.find(p => p.id === myId); if (!me) return;
  setElClass(hudTimer, 'final-min', isFinalMinute);
  setElText(hudTimer, gamePhase === 'prep' ? `CHUẨN BỊ: ${gameTimer}s` : (isFinalMinute ? `👁️ PHÚT CUỐI: ${formatClock(gameTimer)}` : `⏳ ${formatClock(gameTimer)}`));

  if (me.role === 'seeker' && me.blindTimer > 0) {
    setElStyle(blindOverlay, 'opacity', String(me.blindTimer < 1.0 ? me.blindTimer : 1.0));
    setElText(blindCountdown, `Không thể bắt người trong ${me.blindTimer.toFixed(1)}s`);
  } else setElStyle(blindOverlay, 'opacity', '0');

  const showXrayHud = (me.role === 'seeker' && isFinalMinute);
  setElClass(hudXrayBadge, 'hidden', !showXrayHud); setElClass(hudXrayBadge, 'active-pulse', showXrayHud && xrayActive);
  if (showXrayHud) setElText(hudXrayBadge, xrayActive ? `👁️ THẤU THỊ (${xrayCountdown}s)` : `👁️ Hồi ${xrayCountdown}s`);

  const isSeekerSkillXray = (me.role === 'seeker' && gamePhase === 'playing' && (me.seekerXray || 0) > 0);
  setElClass(xrayVignette, 'hidden', !((showXrayHud && xrayActive) || isSeekerSkillXray));
  setElClass(caughtVignette, 'hidden', me.status !== 'jailed');

  const isAliveHider = (me.role === 'hider' && me.status === 'alive');
  const isHiddenChar = !!(me.sansActive || me.knightActive || me.secretChar);
  const isSpidey = isSpidermanActive(me);
  const hasSpecialKit = isHiddenChar || isSpidey;
  const showFlashlightHud = isAliveHider && !hasSpecialKit;
  setElClass(hudItemBadge, 'hidden', !showFlashlightHud); setElClass(hudItemBadge, 'has-item', showFlashlightHud && me.hasItem);
  setElText(hudItemBadge, me.hasItem ? '🔦 ĐÈN (1/1)' : '🔦 Trống');

  const isHiderRole = (me.role === 'hider');
  const myHearts = Math.max(0, Math.min(HIDER_MAX_HEARTS, typeof me.hearts === 'number' ? me.hearts : HIDER_MAX_HEARTS));
  setElClass(hudHearts, 'hidden', !isHiderRole);
  if (isHiderRole) {
    setElText(hudHearts, '❤️'.repeat(myHearts) + '🖤'.repeat(HIDER_MAX_HEARTS - myHearts));
    setElClass(hudHearts, 'low-hearts', me.status !== 'eliminated' && myHearts === 1);
    setElClass(hudHearts, 'no-hearts', myHearts <= 0 || me.status === 'eliminated');
  }

  let roleTxt = '', roleBorder = '', roleColor = '';
  if (me.role === 'seeker') {
    const isSansS = !!me.sansActive, isKnightS = !!me.knightActive;
    roleTxt = me.blindTimer > 0 ? `⚡ CHÓI (${me.blindTimer.toFixed(1)}s)` : (isSansS ? '🔵 NGƯỜI BẮT' : (isKnightS ? '🟣 NGƯỜI BẮT' : '🔴 NGƯỜI BẮT'));
    roleBorder = me.blindTimer > 0 ? '#fde047' : (isSansS ? '#38bdf8' : (isKnightS ? '#a78bfa' : '#ff595e'));
    roleColor = me.blindTimer > 0 ? '#fef08a' : (isSansS ? '#7dd3fc' : (isKnightS ? '#e9d5ff' : '#ff8a8e'));
  }
  else if (me.status === 'alive') {
    if ((me.totemTimer || 0) > 0) { roleTxt = `✨ BẤT TỬ (${me.totemTimer.toFixed(1)}s)`; roleBorder = '#fde047'; roleColor = '#fef08a'; }
    else { roleTxt = me.grace ? '🛡️ MIỄN NHIỄM' : '⚪ NGƯỜI CHẠY'; roleBorder = me.grace ? '#38bdf8' : '#e5e7eb'; roleColor = me.grace ? '#7dd3fc' : '#ffffff'; }
  }
  else if (me.status === 'jailed') { roleTxt = me.lockTimer > 0 ? `🔒 LỒNG (${me.lockTimer}s)` : '🆘 CỨU ĐƯỢC RỒI!'; roleBorder = me.lockTimer > 0 ? '#ff9f1c' : '#4ade80'; roleColor = me.lockTimer > 0 ? '#ffd166' : '#86efac'; }
  else { roleTxt = '💀 KHÁN GIẢ'; roleBorder = '#ff595e'; roleColor = '#fca5a5'; }

  let aliveCount = 0, jailedCount = 0, elimCount = 0;
  for (let i = 0; i < renderPlayers.length; i++) {
    const rp = renderPlayers[i];
    if (rp.role === 'hider') {
      if (rp.status === 'alive') aliveCount++;
      else if (rp.status === 'jailed') jailedCount++;
      else elimCount++;
    }
  }
  setElText(hudStats, `Sống: ${aliveCount} | Giam: ${jailedCount} | Loại: ${elimCount}`);

  // Hiệu ứng & đếm ngược khi bị choáng (Sans / Knight / Đạp trúng Bẫy / Trói Tơ Spider-Man)
  const isStunned = ((me.role === 'seeker' || isAliveHider) && me.stunTimer > 0);
  const isVoidStun = (me.stunSource === 'knight');
  const isTrapStun = (me.stunSource === 'trap');
  const isWebStun = (me.stunSource === 'web');
  setElClass(stunOverlay, 'hidden', !isStunned);
  setElClass(stunOverlay, 'void-stun', isStunned && isVoidStun);
  setElClass(stunOverlay, 'trap-stun', isStunned && isTrapStun);
  setElClass(stunOverlay, 'web-stun', isStunned && isWebStun);
  if (isStunned) {
    if (stunTitle) setElText(stunTitle, isTrapStun ? '🪤 ĐẠP TRÚNG BẪY! 🪤' : (isWebStun ? '🕸️ BỊ TRÓI TƠ NHỆN! 🕸️' : '⚡ BỊ CHOÁNG! ⚡'));
    setElText(stunCountdown, me.role === 'seeker'
      ? (isWebStun ? `Không thể di chuyển: ${me.stunTimer.toFixed(1)}s` : `Đứng im & không thể bắt người: ${me.stunTimer.toFixed(1)}s`)
      : (isTrapStun ? `Đứng im & bị lộ vị trí: ${me.stunTimer.toFixed(1)}s` : (isWebStun ? `Không thể di chuyển: ${me.stunTimer.toFixed(1)}s` : `Đứng im không thể di chuyển: ${me.stunTimer.toFixed(1)}s`)));
    roleTxt = isTrapStun ? `🪤 MẮC BẪY (${me.stunTimer.toFixed(1)}s)` : (isWebStun ? `🕸️ TRÓI TƠ (${me.stunTimer.toFixed(1)}s)` : (isVoidStun ? `🌑 BỊ CHOÁNG (${me.stunTimer.toFixed(1)}s)` : `⚡ BỊ CHOÁNG (${me.stunTimer.toFixed(1)}s)`));
    roleBorder = isTrapStun ? '#fb7185' : (isWebStun ? '#f1f5f9' : (isVoidStun ? '#a78bfa' : '#38bdf8'));
    roleColor = isTrapStun ? '#ffe4e6' : (isWebStun ? '#f8fafc' : (isVoidStun ? '#ddd6fe' : '#7dd3fc'));
  }
  setElText(hudRole, roleTxt);
  setElStyle(hudRole, 'borderColor', roleBorder);
  setElStyle(hudRole, 'color', roleColor);

  // Kỹ năng ẩn Gaster Blaster (Sans — dùng được ở CẢ 2 PHE: Người Bắt và Người Chạy còn sống)
  const canUseSansSkill = (!!me.sansActive && gamePhase === 'playing' && (me.role === 'seeker' || isAliveHider));
  const blasterReady = canUseSansSkill && !isStunned && ((me.blasterCd || 0) <= 0);
  setElClass(hudBlasterBadge, 'hidden', !canUseSansSkill);
  setElClass(hudBlasterBadge, 'ready', blasterReady);
  if (canUseSansSkill) {
    setElText(hudBlasterBadge, blasterReady ? '💀 BLASTER: SẴN SÀNG [F]' : `💀 Blaster: ${me.blasterCd}s`);
  }
  setElClass(btnMobileBlaster, 'hidden', !canUseSansSkill);
  setElClass(btnMobileBlaster, 'as-hider', me.role === 'hider');
  setElClass(btnMobileBlaster, 'ready', blasterReady);
  if (canUseSansSkill) {
    setElHtml(btnMobileBlaster, blasterReady ? '💀<br>BẮN' : `💀<br>${me.blasterCd}s`);
  }

  // Kỹ năng ẩn Shade Soul (The Knight — dùng được ở CẢ 2 PHE: Người Bắt và Người Chạy còn sống)
  const canUseKnightSkill = (!!me.knightActive && gamePhase === 'playing' && (me.role === 'seeker' || isAliveHider));
  const shadeReady = canUseKnightSkill && !isStunned && ((me.shadeCd || 0) <= 0);
  setElClass(hudShadeBadge, 'hidden', !canUseKnightSkill);
  setElClass(hudShadeBadge, 'ready', shadeReady);
  if (canUseKnightSkill) {
    setElText(hudShadeBadge, shadeReady ? '🌑 SHADE SOUL: SẴN SÀNG [F]' : `🌑 Shade Soul: ${me.shadeCd}s`);
  }
  setElClass(btnMobileShade, 'hidden', !canUseKnightSkill);
  setElClass(btnMobileShade, 'as-hider', me.role === 'hider');
  setElClass(btnMobileShade, 'ready', shadeReady);
  if (canUseKnightSkill) {
    setElHtml(btnMobileShade, shadeReady ? '🌑<br>SOUL' : `🌑<br>${me.shadeCd}s`);
  }

  // Kỹ năng Spider-Man: Bắn Tơ Gây Choáng (cả 2 phe) + Kéo Tơ (chỉ Người Bắt)
  const canUseWebShot = (isSpidey && gamePhase === 'playing' && (me.role === 'seeker' || isAliveHider));
  const webShotReady = canUseWebShot && !isStunned && ((me.webCd || 0) <= 0);
  if (hudWebShotBadge) {
    setElClass(hudWebShotBadge, 'hidden', !canUseWebShot);
    setElClass(hudWebShotBadge, 'ready', webShotReady);
    if (canUseWebShot) {
      setElText(hudWebShotBadge, webShotReady ? '🕸️ BẮN TƠ: SẴN SÀNG [CHUỘT TRÁI]' : `🕸️ Hồi ${me.webCd}s`);
    }
  }
  if (btnMobileWeb) {
    setElClass(btnMobileWeb, 'hidden', !canUseWebShot);
    setElClass(btnMobileWeb, 'as-hider', me.role === 'hider');
    setElClass(btnMobileWeb, 'ready', webShotReady);
    if (canUseWebShot) {
      setElHtml(btnMobileWeb, webShotReady ? '🕸️<br>TƠ' : `🕸️<br>${me.webCd}s`);
    }
  }

  const canUseWebPull = (isSpidey && gamePhase === 'playing' && me.role === 'seeker');
  const webPullReady = canUseWebPull && !isStunned && !me.pulling && ((me.pullCd || 0) <= 0);
  if (hudWebPullBadge) {
    setElClass(hudWebPullBadge, 'hidden', !canUseWebPull);
    setElClass(hudWebPullBadge, 'ready', webPullReady);
    if (canUseWebPull) {
      setElText(hudWebPullBadge, webPullReady ? '🪝 KÉO TƠ: SẴN SÀNG [SHIFT / CHUỘT PHẢI]' : `🪝 Hồi ${me.pullCd}s`);
    }
  }
  if (btnMobileWebPull) {
    setElClass(btnMobileWebPull, 'hidden', !canUseWebPull);
    setElClass(btnMobileWebPull, 'ready', webPullReady);
    if (canUseWebPull) {
      setElHtml(btnMobileWebPull, webPullReady ? '🪝<br>KÉO TƠ' : `🪝<br>${me.pullCd}s`);
    }
  }

  // Bảng chọn 1 trong 4 kỹ năng cho Người Bắt thường trong giai đoạn chuẩn bị (Prep)
  const mySeekerSkill = me.seekerSkill || 'boost';
  const showSkillPicker = (me.role === 'seeker' && gamePhase === 'prep' && !isHiddenChar && !isSpidey);
  const prevPickerHidden = seekerSkillPicker.classList.contains('hidden');
  setElClass(seekerSkillPicker, 'hidden', !showSkillPicker);
  if (prevPickerHidden !== !showSkillPicker) updateLockHint();
  if (showSkillPicker) {
    setElText(sspCountdown, `Còn ${gameTimer}s • Bấm chọn hoặc nhấn phím 1-4 trước khi lồng mở`);
    sspCards.forEach(c => setElClass(c, 'selected', c.dataset.skill === mySeekerSkill));
  }

  // Hệ thống 4 Kỹ Năng của Người Bắt thường (chạy nhanh / tàng hình / đặt bẫy / nhìn xuyên thấu)
  const isSeekerPlaying = (me.role === 'seeker' && gamePhase === 'playing');
  const isNormalSeekerPlaying = (isSeekerPlaying && !isHiddenChar && !isSpidey);
  const isBoosting = (isNormalSeekerPlaying && mySeekerSkill === 'boost' && !isFinalMinute && (me.boostTimer || 0) > 0);
  const isSeekerInvisOn = (isNormalSeekerPlaying && (me.seekerInvis || 0) > 0);
  const isSeekerXrayOn = (isNormalSeekerPlaying && (me.seekerXray || 0) > 0);

  let skHasBtn = false, skReady = false, skActive = false, skFinalOnly = false;
  let skBadgeText = '', skPromptText = '', skMobHtml = '';
  if (isNormalSeekerPlaying) {
    if (mySeekerSkill === 'boost') {
      if (isFinalMinute) {
        skFinalOnly = true;
        skBadgeText = '🔥 TỐC ĐỘ PHÚT CUỐI';
      } else {
        skHasBtn = true;
        skActive = isBoosting;
        skReady = (!isStunned && !isBoosting && (me.boostCd || 0) <= 0);
        skBadgeText = isBoosting ? `⚡ TĂNG TỐC: ${me.boostTimer.toFixed(1)}s` : (skReady ? '⚡ TĂNG TỐC: SẴN SÀNG [SHIFT]' : `⚡ Tăng tốc: ${me.boostCd}s`);
        skPromptText = '⚡ Nhấn SHIFT để TĂNG TỐC!';
        skMobHtml = isBoosting ? `⚡<br>${me.boostTimer.toFixed(1)}s` : (skReady ? '⚡<br>TĂNG' : `⚡<br>${me.boostCd}s`);
      }
    } else if (mySeekerSkill === 'invis') {
      skHasBtn = true;
      skActive = isSeekerInvisOn;
      skReady = (!isStunned && !isSeekerInvisOn && (me.seekerInvisCd || 0) <= 0);
      skBadgeText = isSeekerInvisOn ? `👻 TÀNG HÌNH: ${me.seekerInvis.toFixed(1)}s` : (skReady ? '👻 TÀNG HÌNH: SẴN SÀNG [SHIFT]' : `👻 Tàng hình: ${me.seekerInvisCd}s`);
      skPromptText = `👻 Nhấn SHIFT để TÀNG HÌNH (${SEEKER_INVIS_DURATION}s)!`;
      skMobHtml = isSeekerInvisOn ? `👻<br>${me.seekerInvis.toFixed(1)}s` : (skReady ? '👻<br>ẨN' : `👻<br>${me.seekerInvisCd}s`);
    } else if (mySeekerSkill === 'trap') {
      const remTraps = Math.max(0, typeof me.trapCount === 'number' ? me.trapCount : SEEKER_TRAP_MAX_COUNT);
      skHasBtn = true;
      skReady = (!isStunned && remTraps > 0);
      skBadgeText = remTraps > 0 ? `🪤 ĐẶT BẪY: ${remTraps}/${SEEKER_TRAP_MAX_COUNT} [SHIFT]` : `🪤 HẾT BẪY (0/${SEEKER_TRAP_MAX_COUNT})`;
      skPromptText = `🪤 Nhấn SHIFT để ĐẶT BẪY TÀNG HÌNH (còn ${remTraps})!`;
      skMobHtml = `🪤<br>BẪY (${remTraps})`;
    } else if (mySeekerSkill === 'xray') {
      skHasBtn = true;
      skActive = isSeekerXrayOn;
      skReady = (!isStunned && !isSeekerXrayOn && (me.seekerXrayCd || 0) <= 0);
      skBadgeText = isSeekerXrayOn ? `👁️ XUYÊN THẤU: ${me.seekerXray.toFixed(1)}s` : (skReady ? '👁️ XUYÊN THẤU: SẴN SÀNG [SHIFT]' : `👁️ Xuyên thấu: ${me.seekerXrayCd}s`);
      skPromptText = `👁️ Nhấn SHIFT để NHÌN XUYÊN THẤU (${SEEKER_XRAY_DURATION}s)!`;
      skMobHtml = isSeekerXrayOn ? `👁️<br>${me.seekerXray.toFixed(1)}s` : (skReady ? '👁️<br>SOI' : `👁️<br>${me.seekerXrayCd}s`);
    }
  } else if (isSeekerPlaying && isFinalMinute) {
    skFinalOnly = true;
    skBadgeText = '🔥 TỐC ĐỘ PHÚT CUỐI';
  }
  const showSkillBadge = skHasBtn || skFinalOnly;

  setElClass(boostVignette, 'hidden', !isBoosting);
  setElClass(seekerInvisVignette, 'hidden', !isSeekerInvisOn);
  setElClass(hudBoostBadge, 'hidden', !showSkillBadge);
  setElClass(hudBoostBadge, 'ready', skReady);
  setElClass(hudBoostBadge, 'active-boost', skActive);
  setElClass(hudBoostBadge, 'final-speed', skFinalOnly);
  setElClass(hudBoostBadge, 'skill-invis', isNormalSeekerPlaying && mySeekerSkill === 'invis');
  setElClass(hudBoostBadge, 'skill-trap', isNormalSeekerPlaying && mySeekerSkill === 'trap');
  setElClass(hudBoostBadge, 'skill-xray', isNormalSeekerPlaying && mySeekerSkill === 'xray');
  if (showSkillBadge) setElText(hudBoostBadge, skBadgeText);

  setElClass(btnMobileBoost, 'hidden', !skHasBtn);
  setElClass(btnMobileBoost, 'with-secret', false);
  setElClass(btnMobileBoost, 'ready', skReady);
  setElClass(btnMobileBoost, 'active-boost', skActive);
  setElClass(btnMobileBoost, 'skill-invis', isNormalSeekerPlaying && mySeekerSkill === 'invis');
  setElClass(btnMobileBoost, 'skill-trap', isNormalSeekerPlaying && mySeekerSkill === 'trap');
  setElClass(btnMobileBoost, 'skill-xray', isNormalSeekerPlaying && mySeekerSkill === 'xray');
  if (skHasBtn) setElHtml(btnMobileBoost, skMobHtml);

  const curX = localPlayer.initialized ? localPlayer.x : me.x, curY = localPlayer.initialized ? localPlayer.y : me.y;
  const curZ = localPlayer.initialized ? (localPlayer.z || 0) : (me.z || 0);
  const inMystery = !!(me.role === 'hider' && me.inMysteryRoom);
  const evAction = getAvailableEventAction(me, curX, curY, curZ);
  setElClass(btnMobileRescue, 'hidden', !isAliveHider || inMystery);
  setElClass(btnMobileFlash, 'hidden', !(showFlashlightHud && me.hasItem && !inMystery));
  const hasRescuable = renderPlayers.some(p => p.role === 'hider' && p.status === 'jailed' && p.lockTimer <= 0);
  const canRescue = (gamePhase === 'playing' && isAliveHider && !inMystery && !isStunned && isOnSameFloorBand(curZ, 0) && isInRescueZone(curX, curY) && hasRescuable);
  setElClass(btnMobileRescue, 'ready', canRescue);
  setElClass(rescuePrompt, 'hidden', !(canRescue && !evAction && !isTouchDevice));
  setElClass(flashPrompt, 'hidden', !(showFlashlightHud && me.hasItem && !inMystery && !isTouchDevice));
  setElClass(blasterPrompt, 'hidden', !(blasterReady && !inMystery && !isTouchDevice));
  setElClass(shadePrompt, 'hidden', !(shadeReady && !inMystery && !isTouchDevice));
  if (webShotPrompt) setElClass(webShotPrompt, 'hidden', !(webShotReady && !inMystery && !isTouchDevice));
  if (webPullPrompt) setElClass(webPullPrompt, 'hidden', !(webPullReady && !inMystery && !isTouchDevice));
  setElClass(boostPrompt, 'hidden', !(skReady && !isTouchDevice));
  setElClass(boostPrompt, 'skill-invis', isNormalSeekerPlaying && mySeekerSkill === 'invis');
  setElClass(boostPrompt, 'skill-trap', isNormalSeekerPlaying && mySeekerSkill === 'trap');
  setElClass(boostPrompt, 'skill-xray', isNormalSeekerPlaying && mySeekerSkill === 'xray');
  if (skReady) setElText(boostPrompt, skPromptText);

  // Gợi ý tương tác sự kiện (Sửa Máy Phát Điện / Máy Phát Tín Hiệu / Cánh Cửa Bí Ẩn / Cửa Phán Xét)
  setElClass(interactPrompt, 'hidden', !(evAction && !isTouchDevice));
  setElClass(btnMobileInteract, 'hidden', !(evAction && isTouchDevice));
  if (evAction) {
    setElText(interactPrompt, evAction.pcText);
    setElClass(interactPrompt, 'signal-mode', evAction.cls === 'signal-mode');
    setElClass(interactPrompt, 'door-mode', evAction.cls === 'door-mode');
    setElHtml(btnMobileInteract, evAction.mobHtml);
    setElClass(btnMobileInteract, 'signal-mode', evAction.cls === 'signal-mode');
    setElClass(btnMobileInteract, 'door-mode', evAction.cls === 'door-mode');
  }

  // Kỹ năng chủ động Tàng Hình Bất Tử (10s) nhận từ Căn Phòng Bí Ẩn
  const cloakActive = (isAliveHider && (me.cloakTimer || 0) > 0);
  const cloakReady = (isAliveHider && !inMystery && !cloakActive && !!me.hasCloakSkill && gamePhase === 'playing');
  const showCloakHud = cloakActive || cloakReady;
  setElClass(cloakVignette, 'hidden', !cloakActive);
  setElClass(hudCloakBadge, 'hidden', !showCloakHud);
  setElClass(hudCloakBadge, 'ready', cloakReady);
  setElClass(hudCloakBadge, 'active-cloak', cloakActive);
  if (showCloakHud) {
    setElText(hudCloakBadge, cloakActive ? `👻 TÀNG HÌNH BẤT TỬ: ${me.cloakTimer.toFixed(1)}s` : '👻 TÀNG HÌNH BẤT TỬ: SẴN SÀNG [R]');
  }
  setElClass(cloakPrompt, 'hidden', !(cloakReady && !isTouchDevice));
  setElClass(btnMobileCloak, 'hidden', !(showCloakHud && isTouchDevice));
  setElClass(btnMobileCloak, 'active-cloak', cloakActive);
  if (showCloakHud) {
    setElHtml(btnMobileCloak, cloakActive ? `👻<br>${me.cloakTimer.toFixed(1)}s` : '👻<br>TÀNG');
  }

  // Totem Bất Tử (Bị động, nhận từ Hành Lang Phán Xét — KHÔNG cần bấm phím!)
  const totemActive = (isAliveHider && (me.totemTimer || 0) > 0 && gamePhase === 'playing');
  const totemReady = (isAliveHider && !totemActive && !!me.hasTotem && gamePhase === 'playing');
  const showTotemHud = totemActive || totemReady;
  if (totemVignette) setElClass(totemVignette, 'hidden', !totemActive);
  if (hudTotemBadge) {
    setElClass(hudTotemBadge, 'hidden', !showTotemHud);
    setElClass(hudTotemBadge, 'ready', totemReady);
    setElClass(hudTotemBadge, 'active-totem', totemActive);
    if (showTotemHud && hudTotemText) {
      setElText(hudTotemText, totemActive
        ? `TOTEM BẤT TỬ + TỐC: ${me.totemTimer.toFixed(1)}s`
        : 'TOTEM: SẴN SÀNG (BỊ ĐỘNG)');
    }
  }

  // Hiển thị trạng thái Sự Kiện Ngẫu Nhiên đang diễn ra & Vignette
  if (gamePhase !== 'playing') {
    renderActiveEvent = null;
    setElClass(minimapOffline, 'hidden', true);
  }
  const isBlackoutForMe = !!(renderActiveEvent && renderActiveEvent.t === 'blackout' && me.role === 'hider' && me.status !== 'eliminated' && !inMystery && gamePhase === 'playing');
  setElClass(blackoutVignette, 'hidden', !isBlackoutForMe);
  setElClass(mysteryVignette, 'hidden', !(inMystery && gamePhase === 'playing'));

  let evKey = '', evText = '';
  const isAffectedHider = (me.role === 'hider' && me.status !== 'eliminated');
  if (renderActiveEvent && gamePhase === 'playing') {
    if (renderActiveEvent.t === 'blackout') {
      evKey = 'ev-blackout';
      evText = isAffectedHider ? '🌑 CÚP ĐIỆN! Tìm & sửa Máy Phát Điện' : '🌑 CÚP ĐIỆN (Người Chạy bị tối)';
    } else if (renderActiveEvent.t === 'signalLoss') {
      evKey = 'ev-signal';
      evText = isAffectedHider ? '📡 MẤT TÍN HIỆU! Tìm & sửa Máy Phát Sóng' : '📡 MẤT TÍN HIỆU (Người Chạy mất bản đồ)';
    } else if (renderActiveEvent.t === 'mysteryDoor') {
      if (inMystery) {
        evKey = 'ev-hall';
        evText = `🏛️ HÀNH LANG PHÁN XÉT: ${(renderActiveEvent.rem || 0).toFixed(1)}s`;
      } else if (renderActiveEvent.open) {
        evKey = 'ev-door';
        evText = isAffectedHider
          ? `🚪 CÁNH CỬA BÍ ẨN (${renderActiveEvent.wait || 0}s)`
          : `🚪 CỬA BÍ ẨN (${renderActiveEvent.wait || 0}s · Chỉ Người Chạy)`;
      } else {
        evKey = 'ev-hall';
        evText = `🚪 Phòng Bí Ẩn (${Math.ceil(renderActiveEvent.rem || 0)}s)`;
      }
    }
  }
  if (!evKey) {
    hudEventBadge._evKey = '';
    hudEventBadge.classList.remove('ev-blackout', 'ev-signal', 'ev-door', 'ev-hall');
    setElClass(hudEventBadge, 'hidden', true);
  } else {
    if (hudEventBadge._evKey !== evKey) {
      hudEventBadge._evKey = evKey;
      hudEventBadge.classList.remove('ev-blackout', 'ev-signal', 'ev-door', 'ev-hall');
      hudEventBadge.classList.remove('hidden');
      hudEventBadge.classList.add(evKey);
    }
    setElText(hudEventBadge, evText);
  }

  // Hiển thị hiệu ứng Lucky Block hiện tại của riêng người chơi
  let luckyMode = '', luckySec = 0, luckyText = '';
  if ((me.luckySpeed || 0) > 0) { luckyMode = 'lucky-speed'; luckySec = me.luckySpeed; luckyText = `🎲 ⚡ TỐC ĐỘ: ${luckySec.toFixed(1)}s`; }
  else if ((me.luckyVision || 0) > 0) { luckyMode = 'lucky-vision'; luckySec = me.luckyVision; luckyText = `🎲 👁️ NHÌN KHÁC PHE: ${luckySec.toFixed(1)}s`; }
  else if ((me.luckyExposed || 0) > 0) { luckyMode = 'lucky-exposed'; luckySec = me.luckyExposed; luckyText = `🎲 📍 BỊ LỘ VỊ TRÍ: ${luckySec.toFixed(1)}s`; }
  else if ((me.luckyInvis || 0) > 0) { luckyMode = 'lucky-invis'; luckySec = me.luckyInvis; luckyText = `🎲 👻 TÀNG HÌNH: ${luckySec.toFixed(1)}s`; }

  const showLucky = !!(luckyMode && gamePhase === 'playing');
  const activeLuckyKey = showLucky ? luckyMode : '';
  if (!showLucky) {
    hudLuckyBadge._luckyKey = '';
    hudLuckyBadge.classList.remove('lucky-speed', 'lucky-vision', 'lucky-exposed', 'lucky-invis');
    luckyVignette.classList.remove('lucky-speed', 'lucky-vision', 'lucky-exposed', 'lucky-invis');
    setElClass(hudLuckyBadge, 'hidden', true);
    setElClass(luckyVignette, 'hidden', true);
  } else {
    if (hudLuckyBadge._luckyKey !== activeLuckyKey) {
      hudLuckyBadge._luckyKey = activeLuckyKey;
      hudLuckyBadge.classList.remove('lucky-speed', 'lucky-vision', 'lucky-exposed', 'lucky-invis');
      luckyVignette.classList.remove('lucky-speed', 'lucky-vision', 'lucky-exposed', 'lucky-invis');
      hudLuckyBadge.classList.remove('hidden');
      hudLuckyBadge.classList.add(luckyMode);
      luckyVignette.classList.remove('hidden');
      luckyVignette.classList.add(luckyMode);
    }
    setElText(hudLuckyBadge, luckyText);
  }
}

function drawMinimap(mePos, meObj) {
  if (activeMapGrid.length === 0 || !mePos) return;
  const w = minimapCanvas.width, h = minimapCanvas.height;
  const cx = w / 2, cy = h / 2;

  // Sự kiện Mất Tín Hiệu -> Chỉ tắt bản đồ của Người Chạy (Người Bắt miễn nhiễm hoàn toàn mọi sự kiện!)
  const isSignalOff = !!(renderActiveEvent && renderActiveEvent.t === 'signalLoss' && gamePhase === 'playing' && meObj && meObj.role === 'hider' && meObj.status !== 'eliminated' && !meObj.inMysteryRoom);
  setElClass(minimapOffline, 'hidden', !isSignalOff);
  if (isSignalOff) {
    if (minimapFloorPill) setElClass(minimapFloorPill, 'hidden', true);
    mctx.clearRect(0, 0, w, h);
    return;
  }

  // Nếu đang ở trong Hành Lang Phán Xét (Undertale Judgement Hall) -> vẽ sơ đồ hành lang vàng thu nhỏ
  if (meObj && meObj.role === 'hider' && meObj.inMysteryRoom) {
    if (minimapFloorPill) setElClass(minimapFloorPill, 'hidden', true);
    mctx.clearRect(0, 0, w, h);
    mctx.save();
    mctx.beginPath(); mctx.arc(cx, cy, cx - 1, 0, Math.PI * 2); mctx.clip();
    mctx.fillStyle = '#3b1706'; mctx.fillRect(0, 0, w, h);
    // Hành lang vàng dọc
    mctx.fillStyle = '#d98a16'; mctx.fillRect(cx - 18, 16, 36, h - 32);
    mctx.strokeStyle = '#fef08a'; mctx.lineWidth = 2; mctx.strokeRect(cx - 18, 16, 36, h - 32);
    // Cửa Phán Xét cuối hành lang (phía trên)
    mctx.fillStyle = '#fff9c4'; mctx.fillRect(cx - 10, 14, 20, 7);
    // Vị trí hiện tại của người chơi theo chiều dài hành lang
    const prog = Math.max(0, Math.min(1, (MYSTERY_START_Y - mePos.y) / Math.max(1, MYSTERY_START_Y - MYSTERY_END_Y)));
    const pyHall = (h - 24) - prog * (h - 46);
    const pxHall = cx + Math.max(-13, Math.min(13, ((mePos.x - MYSTERY_ORIGIN_X) / MYSTERY_HALF_W) * 14));
    mctx.fillStyle = '#4ade80'; mctx.strokeStyle = '#121007'; mctx.lineWidth = 2;
    mctx.beginPath(); mctx.arc(pxHall, pyHall, 5.5, 0, Math.PI * 2); mctx.fill(); mctx.stroke();
    mctx.restore();
    return;
  }

  const hasMultiFloor = !!(currentMapId === 'level36' && activeMapGridUpper && activeMapGridUpper.length === activeMapGrid.length);
  const myZ = Number(mePos.z) || 0;
  const myFloor = (hasMultiFloor && myZ >= 0.5) ? 1 : 0;
  if (minimapFloorPill) {
    setElClass(minimapFloorPill, 'hidden', !hasMultiFloor);
    if (hasMultiFloor) {
      setElText(minimapFloorPill, myFloor === 1 ? 'TẦNG 2' : 'TẦNG 1');
      setElClass(minimapFloorPill, 'floor-2', myFloor === 1);
    }
  }

  const N = activeMapGrid.length;
  const cell = minimapBaseCanvas.width / N;
  const px = (mePos.x / TILE_SIZE) * cell;
  const py = (mePos.y / TILE_SIZE) * cell;

  const viewRadiusTiles = 7.5;
  const scale = (w * 0.46) / (viewRadiusTiles * cell);

  mctx.clearRect(0, 0, w, h);
  mctx.save();
  mctx.beginPath();
  mctx.arc(cx, cy, cx - 1, 0, Math.PI * 2);
  mctx.clip();

  const mmBg = (currentMapId === 'level37') ? '#091c1e' : ((currentMapId === 'level36') ? (myFloor === 1 ? '#0e1a28' : '#0d1520') : '#121007');
  mctx.fillStyle = mmBg;
  mctx.fillRect(0, 0, w, h);

  mctx.translate(cx, cy);
  mctx.rotate(camYaw);
  mctx.scale(scale, scale);
  mctx.translate(-px, -py);

  mctx.drawImage(myFloor === 1 ? minimapBaseCanvasUpper : minimapBaseCanvas, 0, 0);

  // Draw crisp glowing staircase beacons on Level 36 so players can always locate stairs
  if (hasMultiFloor && activeMapStairs && activeMapStairs.length > 0) {
    const pulse = 0.72 + 0.28 * Math.sin(performance.now() * 0.005);
    for (let si = 0; si < activeMapStairs.length; si++) {
      const st = activeMapStairs[si];
      const scx = ((st.minC + st.maxC + 1) * 0.5) * cell;
      const scy = ((st.minR + st.maxR + 1) * 0.5) * cell;
      mctx.save();
      mctx.translate(scx, scy);
      mctx.rotate(-camYaw);
      mctx.fillStyle = `rgba(251, 191, 36, ${pulse.toFixed(2)})`;
      mctx.strokeStyle = '#0f172a';
      mctx.lineWidth = Math.max(0.35, cell * 0.14);
      const rTri = cell * 0.48;
      mctx.beginPath();
      if (myFloor === 0) {
        // Up arrow ▲ (go up to Floor 2)
        mctx.moveTo(0, -rTri);
        mctx.lineTo(rTri * 0.85, rTri * 0.65);
        mctx.lineTo(-rTri * 0.85, rTri * 0.65);
      } else {
        // Down arrow ▼ (go down to Floor 1)
        mctx.moveTo(0, rTri);
        mctx.lineTo(rTri * 0.85, -rTri * 0.65);
        mctx.lineTo(-rTri * 0.85, -rTri * 0.65);
      }
      mctx.closePath();
      mctx.fill();
      mctx.stroke();
      mctx.restore();
    }
  }

  // Helper to draw small upright ▲/▼ hint next to markers located on the OTHER floor
  const getFloorHint = (objZ) => {
    if (!hasMultiFloor) return 0;
    const oz = Number(objZ) || 0;
    if (Math.abs(oz - myZ) < 0.45) return 0;
    return oz > myZ ? 1 : -1;
  };
  const drawFloorHintWorld = (mx, my, hint, color = '#fef08a') => {
    if (!hint) return;
    mctx.save();
    mctx.translate(mx, my);
    mctx.rotate(-camYaw);
    const rr = cell * 0.36;
    const oy = hint > 0 ? -cell * 0.78 : cell * 0.78;
    mctx.fillStyle = color;
    mctx.strokeStyle = '#0b1018';
    mctx.lineWidth = Math.max(0.3, cell * 0.12);
    mctx.beginPath();
    if (hint > 0) {
      mctx.moveTo(0, oy - rr);
      mctx.lineTo(rr * 0.9, oy + rr * 0.6);
      mctx.lineTo(-rr * 0.9, oy + rr * 0.6);
    } else {
      mctx.moveTo(0, oy + rr);
      mctx.lineTo(rr * 0.9, oy - rr * 0.6);
      mctx.lineTo(-rr * 0.9, oy - rr * 0.6);
    }
    mctx.closePath();
    mctx.fill();
    mctx.stroke();
    mctx.restore();
  };

  if (gamePhase === 'prep' && myFloor === 0) {
    mctx.fillStyle = '#ff4757';
    for (let r = CENTER_TILE - 2; r <= CENTER_TILE + 2; r++) {
      for (let c = CENTER_TILE - 2; c <= CENTER_TILE + 2; c++) {
        if (activeMapGrid[r]?.[c] === 3) mctx.fillRect(c * cell, r * cell, cell, cell);
      }
    }
  }

  if (meObj && meObj.role === 'hider' && meObj.status === 'alive' && !meObj.secretChar && !isSpidermanActive(meObj)) {
    renderItems.forEach(it => {
      const fh = getFloorHint(it.z);
      const ix = (it.x / TILE_SIZE) * cell, iy = (it.y / TILE_SIZE) * cell;
      mctx.save();
      if (fh) mctx.globalAlpha = 0.42;
      mctx.fillStyle = '#fde047';
      mctx.beginPath();
      mctx.arc(ix, iy, cell * (fh ? 0.34 : 0.42), 0, Math.PI * 2);
      mctx.fill();
      mctx.restore();
      if (fh) drawFloorHintWorld(ix, iy, fh, '#fde047');
    });
  }

  const seekerXrayPulse = (meObj && meObj.role === 'seeker' && isFinalMinute && xrayActive);
  const seekerSkillXray = !!(meObj && meObj.role === 'seeker' && (meObj.seekerXray || 0) > 0);
  const myLuckyVision = !!(meObj && (meObj.luckyVision || 0) > 0);
  const edgeMarkers = [];
  const maxRadarPx = (w * 0.46);

  // Hàm tính vị trí màn hình trên radar (nếu ngoài vòng tròn sẽ đẩy vào edgeMarkers để chấm bám viền chỉ hướng)
  const projectToRadar = (wx, wy) => {
    const dx = ((wx / TILE_SIZE) * cell - px) * scale;
    const dy = ((wy / TILE_SIZE) * cell - py) * scale;
    const cosA = Math.cos(camYaw), sinA = Math.sin(camYaw);
    const rx = dx * cosA - dy * sinA;
    const ry = dx * sinA + dy * cosA;
    return { rx, ry, dist: Math.hypot(rx, ry) };
  };

  // Chấm Lucky Block trên bản đồ cho CẢ 2 BÊN đều thấy
  if (renderLuckyBlock && gamePhase === 'playing') {
    const fh = getFloorHint(renderLuckyBlock.z);
    const lx = (renderLuckyBlock.x / TILE_SIZE) * cell;
    const ly = (renderLuckyBlock.y / TILE_SIZE) * cell;
    const proj = projectToRadar(renderLuckyBlock.x, renderLuckyBlock.y);
    if (proj.dist <= maxRadarPx - 3) {
      const sz = cell * (fh ? 0.95 : 1.15);
      mctx.save();
      if (fh) mctx.globalAlpha = 0.48;
      mctx.fillStyle = '#ff8c00';
      mctx.fillRect(lx - sz / 2, ly - sz / 2, sz, sz);
      mctx.strokeStyle = '#fef08a';
      mctx.lineWidth = Math.max(0.6, cell * 0.16);
      mctx.strokeRect(lx - sz / 2, ly - sz / 2, sz, sz);
      mctx.fillStyle = '#ffffff';
      mctx.beginPath();
      mctx.arc(lx, ly, cell * 0.24, 0, Math.PI * 2);
      mctx.fill();
      mctx.restore();
      if (fh) drawFloorHintWorld(lx, ly, fh, '#fef08a');
    } else {
      edgeMarkers.push({ rx: proj.rx, ry: proj.ry, dist: proj.dist, color: '#ff9500', stroke: '#fef08a', shape: 'square', floorHint: fh });
    }
  }

  // Chấm mục tiêu Sự Kiện trên bản đồ (Máy Phát Điện lúc Cúp Điện & Cánh Cửa Bí Ẩn lúc đang mở)
  if (renderActiveEvent && gamePhase === 'playing' && meObj && meObj.role === 'hider' && meObj.status === 'alive') {
    let evColor = null, evStroke = '#ffffff';
    if (renderActiveEvent.t === 'blackout') { evColor = '#f59e0b'; evStroke = '#fef08a'; }
    else if (renderActiveEvent.t === 'mysteryDoor' && renderActiveEvent.open) { evColor = '#a855f7'; evStroke = '#fde047'; }
    if (evColor) {
      const fh = getFloorHint(renderActiveEvent.z);
      const exM = (renderActiveEvent.x / TILE_SIZE) * cell;
      const eyM = (renderActiveEvent.y / TILE_SIZE) * cell;
      const proj = projectToRadar(renderActiveEvent.x, renderActiveEvent.y);
      if (proj.dist <= maxRadarPx - 3) {
        mctx.save();
        if (fh) mctx.globalAlpha = 0.48;
        mctx.fillStyle = evColor;
        mctx.beginPath(); mctx.arc(exM, eyM, cell * 0.72, 0, Math.PI * 2); mctx.fill();
        mctx.strokeStyle = evStroke; mctx.lineWidth = Math.max(0.6, cell * 0.18); mctx.stroke();
        mctx.restore();
        if (fh) drawFloorHintWorld(exM, eyM, fh, evStroke);
      } else {
        edgeMarkers.push({ rx: proj.rx, ry: proj.ry, dist: proj.dist, color: evColor, stroke: evStroke, shape: 'circle', floorHint: fh });
      }
    }
  }

  // Bẫy tàng hình trên bản đồ (CHỈ Người Bắt mới thấy bẫy!)
  if (meObj && meObj.role === 'seeker' && gamePhase === 'playing' && renderTraps.length > 0) {
    renderTraps.forEach(tr => {
      const fh = getFloorHint(tr.z);
      const tx = (tr.x / TILE_SIZE) * cell;
      const ty = (tr.y / TILE_SIZE) * cell;
      const sz = cell * (fh ? 0.42 : 0.52);
      mctx.save();
      if (fh) mctx.globalAlpha = 0.42;
      mctx.fillStyle = '#f43f5e';
      mctx.strokeStyle = '#ffe4e6';
      mctx.lineWidth = Math.max(0.5, cell * 0.14);
      mctx.beginPath();
      mctx.moveTo(tx, ty - sz);
      mctx.lineTo(tx + sz, ty);
      mctx.lineTo(tx, ty + sz);
      mctx.lineTo(tx - sz, ty);
      mctx.closePath();
      mctx.fill();
      mctx.stroke();
      mctx.restore();
      if (fh) drawFloorHintWorld(tx, ty, fh, '#fda4af');
    });
  }

  renderPlayers.forEach(p => {
    if (p.id === myId || p.status === 'eliminated' || p.inMysteryRoom) return;
    const isFellowSeeker = !!(meObj && meObj.role === 'seeker' && p.role === 'seeker');
    const pInvis = ((p.cloakTimer || 0) > 0) || (!isFellowSeeker && (((p.luckyInvis || 0) > 0 && p.status !== 'jailed') || (p.seekerInvis || 0) > 0));
    if (pInvis) return; // Tàng hình ẩn hoàn toàn khỏi bản đồ

    const sp = smoothPlayers[p.id] || p;
    const pz = typeof sp.z === 'number' ? sp.z : (p.z || 0);
    const fh = getFloorHint(pz);
    const sx = (sp.x / TILE_SIZE) * cell;
    const sy = (sp.y / TILE_SIZE) * cell;

    if (isFellowSeeker) {
      mctx.save();
      if (fh) mctx.globalAlpha = 0.45;
      mctx.fillStyle = '#fb7185';
      mctx.strokeStyle = '#ffffff';
      mctx.lineWidth = Math.max(0.5, cell * 0.15);
      mctx.beginPath();
      mctx.arc(sx, sy, cell * 0.56, 0, Math.PI * 2);
      mctx.fill();
      mctx.stroke();
      mctx.restore();
      if (fh) drawFloorHintWorld(sx, sy, fh, '#fb7185');
    }

    if (p.status === 'jailed') {
      mctx.save();
      if (fh) mctx.globalAlpha = 0.45;
      mctx.fillStyle = p.lockTimer > 0 ? '#ff9f1c' : '#4ade80';
      mctx.beginPath();
      mctx.arc(sx, sy, cell * 0.45, 0, Math.PI * 2);
      mctx.fill();
      mctx.restore();
      if (fh) drawFloorHintWorld(sx, sy, fh, p.lockTimer > 0 ? '#ff9f1c' : '#4ade80');
    }

    const isTrapExposed = ((p.trapExposed || 0) > 0 && p.role === 'hider' && p.status === 'alive');
    const isExposed = ((p.luckyExposed || 0) > 0 && (p.role === 'seeker' || p.status === 'alive')) || isTrapExposed;
    const isOppVision = myLuckyVision && (
      (meObj.role === 'seeker' && p.role === 'hider' && p.status === 'alive') ||
      (meObj.role === 'hider' && p.role === 'seeker')
    );
    const isNormalXray = ((seekerXrayPulse || seekerSkillXray) && p.role === 'hider' && p.status === 'alive');

    if (isExposed || isOppVision || isNormalXray) {
      const dotCol = isTrapExposed ? '#ff2a48' : (isExposed ? '#ffb703' : (isOppVision && p.role === 'seeker' ? '#38bdf8' : '#ff2a3c'));
      const proj = projectToRadar(sp.x, sp.y);
      if (proj.dist <= maxRadarPx - 2) {
        mctx.save();
        if (fh) mctx.globalAlpha = 0.48;
        mctx.fillStyle = dotCol;
        mctx.beginPath();
        mctx.arc(sx, sy, cell * 0.56, 0, Math.PI * 2);
        mctx.fill();
        if (isExposed || seekerSkillXray) {
          mctx.strokeStyle = '#ffffff';
          mctx.lineWidth = Math.max(0.45, cell * 0.14);
          mctx.stroke();
        }
        mctx.restore();
        if (fh) drawFloorHintWorld(sx, sy, fh, dotCol);
      } else if (isExposed || isOppVision || seekerSkillXray) {
        edgeMarkers.push({ rx: proj.rx, ry: proj.ry, dist: proj.dist, color: dotCol, stroke: '#ffffff', shape: 'circle', floorHint: fh });
      }
    }
  });

  mctx.restore();

  // Vẽ các chấm chỉ hướng bám viền radar cho Lucky Block hoặc mục tiêu đang bị lộ / nhìn xuyên tường ở xa
  edgeMarkers.forEach(mk => {
    const rEdge = cx - 7;
    const ex = cx + (mk.rx / (mk.dist || 1)) * rEdge;
    const ey = cy + (mk.ry / (mk.dist || 1)) * rEdge;
    mctx.save();
    if (mk.floorHint) mctx.globalAlpha = 0.72;
    mctx.fillStyle = mk.color;
    mctx.strokeStyle = mk.stroke;
    mctx.lineWidth = 1.6;
    if (mk.shape === 'square') {
      mctx.fillRect(ex - 4.5, ey - 4.5, 9, 9);
      mctx.strokeRect(ex - 4.5, ey - 4.5, 9, 9);
    } else {
      mctx.beginPath();
      mctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
      mctx.fill();
      mctx.stroke();
    }
    if (mk.floorHint) {
      mctx.globalAlpha = 1;
      mctx.fillStyle = '#fef08a';
      mctx.strokeStyle = '#0b1018';
      mctx.lineWidth = 1;
      const oy = mk.floorHint > 0 ? -7 : 7;
      mctx.beginPath();
      if (mk.floorHint > 0) {
        mctx.moveTo(ex, ey + oy - 3);
        mctx.lineTo(ex + 3, ey + oy + 2);
        mctx.lineTo(ex - 3, ey + oy + 2);
      } else {
        mctx.moveTo(ex, ey + oy + 3);
        mctx.lineTo(ex + 3, ey + oy - 2);
        mctx.lineTo(ex - 3, ey + oy - 2);
      }
      mctx.closePath();
      mctx.fill();
      mctx.stroke();
    }
    mctx.restore();
  });

  mctx.save();
  mctx.translate(cx, cy);
  mctx.fillStyle = meObj?.role === 'seeker' ? (meObj.sansActive ? '#38bdf8' : (meObj.knightActive ? '#a78bfa' : '#ff4757')) : '#4ade80';
  mctx.strokeStyle = '#0d0c06';
  mctx.lineWidth = 2;
  mctx.beginPath();
  mctx.moveTo(0, -8);
  mctx.lineTo(-6, 6);
  mctx.lineTo(0, 2.5);
  mctx.lineTo(6, 6);
  mctx.closePath();
  mctx.fill();
  mctx.stroke();
  mctx.restore();
}

let baseCameraFov = 74;
function resize3D() {
  const w = window.visualViewport ? window.visualViewport.width : window.innerWidth;
  const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  const aspect = w / Math.max(1, h);
  baseCameraFov = aspect > 1.9 ? 67 : (aspect < 0.8 ? 82 : 74);
  camera.fov = baseCameraFov; camera.aspect = aspect;
  camera.updateProjectionMatrix(); applyGraphicsQuality(); renderer.setSize(w, h, false); detectTouchControls();
}
window.addEventListener('resize', resize3D);
window.addEventListener('orientationchange', () => setTimeout(resize3D, 150));
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize3D);
resize3D(); updateFullscreenButtons();

let lastFrameTime = performance.now();
let lastMinimapDrawMs = 0;
const activeItemIds = new Set();
const activePlayerIds = new Set();
const activeTrapIds = new Set();

function applyVisualMood(targetMood, mapId) {
  const meta = getMapMeta(mapId);
  if (targetMood === 'mystery') {
    scene.background.setHex(0x8c390a);
    scene.fog.color.setHex(0xa84b10);
    scene.fog.density = 0.014;
    ambientLight.color.setHex(0xffd885);
    ambientLight.intensity = 0.56;
    hemiLight.color.setHex(0xffe9a8);
    hemiLight.groundColor.setHex(0x6b2808);
    hemiLight.intensity = 0.46;
    playerFlashLight.color.setHex(0xffdf8e);
    playerFlashLight.intensity = 0;
    playerFlashLight.distance = 22;
    if (typeof sunLight !== 'undefined' && sunLight) sunLight.intensity = 0;
  } else if (targetMood === 'blackout') {
    const isAirport = (meta.id === 'level36');
    const isPool = (meta.id === 'level37');
    scene.background.setHex(meta.blackoutBgHex != null ? meta.blackoutBgHex : 0x070603);
    scene.fog.color.setHex(meta.blackoutFogHex != null ? meta.blackoutFogHex : 0x070603);
    scene.fog.density = meta.blackoutFogDensity != null ? meta.blackoutFogDensity : 0.155;
    ambientLight.color.setHex(isPool ? 0x0c2428 : (isAirport ? 0x1c2636 : 0x322b1a));
    ambientLight.intensity = isPool ? 0.20 : 0.24;
    hemiLight.color.setHex(isPool ? 0x103338 : (isAirport ? 0x223044 : 0x3a321e));
    hemiLight.groundColor.setHex(isPool ? 0x030c0e : (isAirport ? 0x080c12 : 0x0e0c06));
    hemiLight.intensity = isPool ? 0.14 : 0.17;
    playerFlashLight.color.setHex(isPool ? 0xbef8f0 : (isAirport ? 0xcfdff5 : 0xf5df9c));
    playerFlashLight.intensity = 0.32;
    playerFlashLight.distance = 7.5;
    centerLight.distance = isAirport ? 18 : 24;
    centerLight.intensity = 0.22;
    if (typeof sunLight !== 'undefined' && sunLight) sunLight.intensity = 0;
  } else {
    const isAirport = (meta.id === 'level36');
    const isPool = (meta.id === 'level37');
    scene.background.setHex(meta.bgHex != null ? meta.bgHex : 0x1b1809);
    scene.fog.color.setHex(meta.fogHex != null ? meta.fogHex : 0x1b1809);
    scene.fog.density = meta.normalFogDensity != null ? meta.normalFogDensity : 0.038;
    ambientLight.color.setHex(meta.ambientColor != null ? meta.ambientColor : 0xfff1c2);
    ambientLight.intensity = meta.ambientIntensity != null ? meta.ambientIntensity : 0.72;
    hemiLight.color.setHex(meta.hemiSky != null ? meta.hemiSky : 0xfff6d1);
    hemiLight.groundColor.setHex(meta.hemiGround != null ? meta.hemiGround : 0x4d431b);
    hemiLight.intensity = meta.hemiIntensity != null ? meta.hemiIntensity : 0.45;
    playerFlashLight.color.setHex(isPool ? 0xd9fbf5 : (isAirport ? 0xe0f2fe : 0xfff2c6));
    playerFlashLight.intensity = 0;
    playerFlashLight.distance = 18;
    centerLight.color.setHex(meta.centerLightColor != null ? meta.centerLightColor : 0xffdf6b);
    centerLight.distance = isAirport ? 18 : 24;
    centerLight.intensity = meta.centerLightIntensity != null ? meta.centerLightIntensity : 1.4;
    if (typeof sunLight !== 'undefined' && sunLight) {
      sunLight.intensity = isPool ? (userSettings.lowLatency ? 1.15 : 2.50) : 0;
    }
  }
}

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000)); lastFrameTime = now;
  const t = now / 1000;

  const activeBox = menuScreen.classList.contains('active') ? menuPreview : (lobbyScreen.classList.contains('active') ? lobbyPreview : null);
  if (activeBox && activeBox.char) {
    const prevAngle = (typeof activeBox.prevAngle === 'number') ? activeBox.prevAngle : activeBox.angle;
    if (!activeBox.dragging) activeBox.angle += dt * 0.48;
    const previewYawVel = dt > 0.0001 ? Math.max(-8, Math.min(8, (activeBox.angle - prevAngle) / dt)) : 0;
    activeBox.prevAngle = activeBox.angle;
    activeBox.char.rotation.y = activeBox.angle;
    const activeUd = activeBox.char.userData;
    const isPreviewHutao = !!(activeUd && activeUd.isHutao3D && typeof BRHutao3D === 'object' && typeof BRHutao3D.updateInstance === 'function');
    const isPreviewNahida = !!(activeUd && activeUd.isNahida3D && typeof BRNahida3D === 'object' && typeof BRNahida3D.updateInstance === 'function');
    const isPreviewSpiderman = !!(activeUd && activeUd.isSpiderman3D && typeof BRSpiderman3D === 'object' && typeof BRSpiderman3D.updateInstance === 'function');
    if (isPreviewHutao || isPreviewNahida || isPreviewSpiderman) {
      activeBox.char.position.y = 0;
      const modelApi = isPreviewSpiderman ? BRSpiderman3D : (isPreviewNahida ? BRNahida3D : BRHutao3D);
      modelApi.updateInstance(activeBox.char, dt, t, {
        moving: false,
        speed: 0,
        yaw: activeBox.angle,
        yawVel: activeBox.dragging ? previewYawVel : 0.48,
        holdItem: false,
        isPreview: true,
        lowGraphics: !!userSettings.lowLatency
      });
    } else {
      activeBox.char.position.y = Math.sin(t * 2.5) * 0.04;
      if (activeBox.char.userData.spinWheel) activeBox.char.userData.spinWheel.rotation.z += dt * 1.1;
      if (activeBox.char.userData.sansEyeGlow) {
        const s = 0.22 + Math.sin(t * 5.0) * 0.03;
        activeBox.char.userData.sansEyeGlow.scale.set(s, s, 1);
      }
      if (activeBox.char.userData.knightSoulGroup) {
        activeBox.char.userData.knightSoulGroup.children.forEach(sp => {
          const d = sp.userData;
          const a = d.baseAng + t * 0.9;
          sp.position.set(Math.cos(a) * d.rad, d.baseY + Math.sin(t * 2.2 + d.phase) * 0.09, Math.sin(a) * d.rad);
        });
      }
    }
    activeBox.ren.render(activeBox.sc, activeBox.cam);
    return;
  }

  if (!gameScreen.classList.contains('active')) return;

  // Áp dụng toàn bộ góc xoay chuột tích lũy ngay đầu frame để độ trễ = 0 frame
  applyPendingMouseLook();
  if (hudDirty) { hudDirty = false; updateHUD(); }

  const meObj = renderPlayers.find(p => p.id === myId);
  const meInMystery = !!(meObj && meObj.role === 'hider' && meObj.inMysteryRoom && gamePhase === 'playing');
  const meBlackout = !!(renderActiveEvent && renderActiveEvent.t === 'blackout' && gamePhase === 'playing' && meObj && meObj.role === 'hider' && meObj.status !== 'eliminated' && !meInMystery);
  const curViewerZ = localPlayer.initialized ? (localPlayer.z || 0) : (meObj ? (meObj.z || 0) : 0);

  // Chuyển đổi không khí 3D theo từng bản đồ: Bình thường / Cúp điện (chỉ Người Chạy bị tối) / Hành Lang Phán Xét
  const targetMood = meInMystery ? 'mystery' : (meBlackout ? 'blackout' : 'normal');
  const moodKey = `${targetMood}:${currentMapId}`;
  if (currentVisualMoodKey !== moodKey) {
    currentVisualMoodKey = moodKey;
    currentVisualMood = targetMood;
    applyVisualMood(targetMood, currentMapId);
  }
  if (targetMood === 'normal') {
    const baseAmb = getMapMeta(currentMapId).ambientIntensity || 0.72;
    if (currentMapId === 'level37') {
      ambientLight.intensity = baseAmb;
    } else if (Math.random() < 0.025) {
      ambientLight.intensity = baseAmb * (0.76 + Math.random() * 0.18);
    } else {
      ambientLight.intensity += (baseAmb - ambientLight.intensity) * 0.18;
    }
  } else if (targetMood === 'mystery' && judgementHallGroup) {
    // Hoạt ảnh bụi vàng lững lờ, tia nắng thở nhẹ & cửa Phán Xét rực sáng trong Hành Lang Undertale
    const jud = judgementHallGroup.userData;
    const posAttr = jud.dustPoints.geometry.attributes.position;
    for (let i = 0; i < jud.dustBase.length; i++) {
      const db = jud.dustBase[i];
      posAttr.setXYZ(
        i,
        db.bx + Math.sin(t * db.spd + db.phase) * 0.28,
        db.by + Math.cos(t * (db.spd * 0.8) + db.phase) * 0.22,
        db.bz + Math.sin(t * 0.45 + db.phase) * 0.25
      );
    }
    posAttr.needsUpdate = true;
    const endPulse = 1 + Math.sin(t * 3.8) * 0.10;
    jud.endFloorRing.scale.set(endPulse, endPulse, 1);
    jud.endFloorRing.rotation.z = t * 0.75;
    jud.endPortalGlowMat.opacity = 0.24 + Math.sin(t * 4.2) * 0.08;
    jud.sunsetGlow.material.opacity = 0.22 + Math.sin(t * 2.2) * 0.05;
    eventAccentLight.color.setHex(0xf59e0b);
    eventAccentLight.distance = 24;
    eventAccentLight.position.set(MYSTERY_ORIGIN_X * WORLD_SCALE, 3.4, MYSTERY_END_Y * WORLD_SCALE + 2.5);
    eventAccentLight.intensity = 1.15 + Math.sin(t * 3.6) * 0.22;
  }

  if (!meInMystery && worldGroup && typeof BRMaps !== 'undefined' && typeof BRMaps.updateMapVisuals === 'function') {
    lastMapVisualDebug = BRMaps.updateMapVisuals(dt, t, meBlackout, {
      camera,
      players: renderPlayers,
      localPlayer,
      myId,
      seekerLights: seekerRedLights,
      sunLight,
      fogColor: scene.fog.color,
      fogDensity: scene.fog.density,
      inMystery: meInMystery
    });
  }

  // Hiển thị & hoạt ảnh vật thể 3D của Sự Kiện Ngẫu Nhiên trong mê cung Backrooms
  const showGen = !!(renderActiveEvent && renderActiveEvent.t === 'blackout' && gamePhase === 'playing');
  const showSig = !!(renderActiveEvent && renderActiveEvent.t === 'signalLoss' && gamePhase === 'playing');
  const showDoor = !!(renderActiveEvent && renderActiveEvent.t === 'mysteryDoor' && renderActiveEvent.open && gamePhase === 'playing');

  const isPool37 = (currentMapId === 'level37' && typeof BRMaps !== 'undefined' && typeof BRMaps.getItemHeightAt === 'function');
  const evFloorY = renderActiveEvent
    ? (isPool37 ? BRMaps.getItemHeightAt(renderActiveEvent.x * WORLD_SCALE, renderActiveEvent.y * WORLD_SCALE, 'level37') : getFloorHeight3D(renderActiveEvent.z || 0, currentMapId))
    : 0;
  const evFloorScale = renderActiveEvent ? getSameFloorLightScale(renderActiveEvent.z || 0, curViewerZ) : 0;
  let eventLightActive = meInMystery;
  if (showGen) {
    if (!powerGeneratorMesh) { powerGeneratorMesh = createPowerGeneratorMesh(); scene.add(powerGeneratorMesh); }
    powerGeneratorMesh.visible = true;
    const gx = renderActiveEvent.x * WORLD_SCALE, gz = renderActiveEvent.y * WORLD_SCALE;
    powerGeneratorMesh.position.set(gx, evFloorY, gz);
    const pulse = 0.5 + 0.5 * Math.sin(t * 7.5);
    powerGeneratorMesh.userData.beaconMat.color.setHex(pulse > 0.5 ? 0xff3b30 : 0xfacc15);
    powerGeneratorMesh.userData.beaconHalo.scale.setScalar(0.85 + pulse * 0.45);
    powerGeneratorMesh.userData.floorRing.scale.set(1 + pulse * 0.12, 1 + pulse * 0.12, 1);
    if (!meInMystery && evFloorScale > 0) {
      eventAccentLight.color.setHex(0xf59e0b);
      eventAccentLight.distance = 16;
      eventAccentLight.position.set(gx, evFloorY + 1.9, gz);
      eventAccentLight.intensity = (1.8 + pulse * 1.1) * evFloorScale;
      eventLightActive = true;
    }
  } else if (powerGeneratorMesh) powerGeneratorMesh.visible = false;

  if (showSig) {
    if (!signalTowerMesh) { signalTowerMesh = createSignalTowerMesh(); scene.add(signalTowerMesh); }
    signalTowerMesh.visible = true;
    const sx = renderActiveEvent.x * WORLD_SCALE, sz = renderActiveEvent.y * WORLD_SCALE;
    signalTowerMesh.position.set(sx, evFloorY, sz);
    signalTowerMesh.userData.dishGroup.rotation.y = t * 1.8;
    const w1 = (t * 0.85) % 1, w2 = (t * 0.85 + 0.5) % 1;
    signalTowerMesh.userData.waveRing1.scale.setScalar(0.7 + w1 * 2.6);
    signalTowerMesh.userData.waveRing1.material.opacity = (1 - w1) * 0.78;
    signalTowerMesh.userData.waveRing2.scale.setScalar(0.7 + w2 * 2.6);
    signalTowerMesh.userData.waveRing2.material.opacity = (1 - w2) * 0.78;
    if (!meInMystery && evFloorScale > 0) {
      eventAccentLight.color.setHex(0x38bdf8);
      eventAccentLight.distance = 18;
      eventAccentLight.position.set(sx, evFloorY + 2.6, sz);
      eventAccentLight.intensity = (2.0 + Math.sin(t * 6) * 0.6) * evFloorScale;
      eventLightActive = true;
    }
  } else if (signalTowerMesh) signalTowerMesh.visible = false;

  if (showDoor) {
    if (!mysteryDoorMesh) { mysteryDoorMesh = createMysteryDoorMesh(); scene.add(mysteryDoorMesh); }
    mysteryDoorMesh.visible = true;
    const dx = renderActiveEvent.x * WORLD_SCALE, dz = renderActiveEvent.y * WORLD_SCALE;
    mysteryDoorMesh.position.set(dx, evFloorY, dz);
    const dp = 1 + Math.sin(t * 3.8) * 0.10;
    mysteryDoorMesh.userData.floorRing.scale.set(dp, dp, 1);
    mysteryDoorMesh.userData.floorRing.rotation.z = t * 0.8;
    mysteryDoorMesh.userData.auraMat.opacity = 0.28 + Math.sin(t * 4.5) * 0.14;
    if (!meInMystery && evFloorScale > 0) {
      eventAccentLight.color.setHex(0xfde047);
      eventAccentLight.distance = 20;
      eventAccentLight.position.set(dx, evFloorY + 2.2, dz);
      eventAccentLight.intensity = (2.3 + Math.sin(t * 4.2) * 0.55) * evFloorScale;
      eventLightActive = true;
    }
  } else if (mysteryDoorMesh) mysteryDoorMesh.visible = false;

  if (!eventLightActive && eventAccentLight.intensity !== 0) {
    eventAccentLight.intensity = 0;
    eventAccentLight.position.set(0, -100, 0);
  }

  const anyoneJailed = renderPlayers.some(p => p.status === 'jailed');
  if (cageBarsGroup && cageBarMat) {
    if (gamePhase === 'prep') { cageBarsGroup.visible = true; cageBarMat.color.setHex(0xff4757); cageBarMat.opacity = 0.82; }
    else if (anyoneJailed) { cageBarsGroup.visible = true; const anyReady = renderPlayers.some(p => p.status === 'jailed' && p.lockTimer <= 0); cageBarMat.color.setHex(anyReady ? 0x4ade80 : 0xff9f1c); cageBarMat.opacity = 0.38; }
    else cageBarsGroup.visible = false;
  }
  if (jailRing) jailRing.rotation.z = t * 0.8;

  activeItemIds.clear();
  renderItems.forEach(it => {
    activeItemIds.add(it.id);
    let mesh = groundItemMeshes[it.id];
    if (!mesh) { mesh = createGroundItemMesh(); scene.add(mesh); groundItemMeshes[it.id] = mesh; }
    const itemFloorY = isPool37 ? BRMaps.getItemHeightAt(it.x * WORLD_SCALE, it.y * WORLD_SCALE, 'level37') : getFloorHeight3D(it.z || 0, currentMapId);
    mesh.position.set(it.x * WORLD_SCALE, itemFloorY, it.y * WORLD_SCALE);
    mesh.userData.fl.rotation.y = t * 2.2; mesh.userData.fl.position.y = 0.65 + Math.sin(t * 3.5) * 0.12;
  });
  for (const id in groundItemMeshes) if (!activeItemIds.has(id)) { scene.remove(groundItemMeshes[id]); delete groundItemMeshes[id]; }

  // Hiển thị bẫy 3D tàng hình (CHỈ Người Bắt mới nhìn thấy bẫy; Người Chạy hoàn toàn không thấy!)
  activeTrapIds.clear();
  const showTrapsToMe = !!(meObj && meObj.role === 'seeker' && gamePhase === 'playing');
  if (showTrapsToMe && renderTraps.length > 0) {
    renderTraps.forEach(tr => {
      activeTrapIds.add(tr.id);
      let mesh = trapMeshes[tr.id];
      if (!mesh) {
        mesh = createSeekerTrapMesh();
        if (typeof applyTrapQuality === 'function') applyTrapQuality(mesh, !!userSettings.lowLatency);
        scene.add(mesh);
        trapMeshes[tr.id] = mesh;
      }
      mesh.visible = true;
      const trapFloorY = isPool37 ? BRMaps.getItemHeightAt(tr.x * WORLD_SCALE, tr.y * WORLD_SCALE, 'level37') : getFloorHeight3D(tr.z || 0, currentMapId);
      mesh.position.set(tr.x * WORLD_SCALE, trapFloorY, tr.y * WORLD_SCALE);
      const ud = mesh.userData;
      if (!userSettings.lowLatency) {
        const pulse = 1 + Math.sin(t * 5.2) * 0.12;
        ud.floorRing.scale.set(pulse, pulse, 1);
        ud.floorRing.rotation.z = t * 1.1;
        ud.coreMat.opacity = 0.65 + Math.sin(t * 6.5) * 0.25;
      }
    });
  }
  for (const id in trapMeshes) {
    if (!activeTrapIds.has(id)) {
      scene.remove(trapMeshes[id]);
      disposeObject3D(trapMeshes[id]);
      delete trapMeshes[id];
    }
  }

  // Hiển thị & xoay khối Lucky Block 3D trên bản đồ (dùng luckyBlockLight cố định -> không khựng shader)
  if (renderLuckyBlock && gamePhase === 'playing') {
    if (!luckyBlockMesh) {
      luckyBlockMesh = createLuckyBlockMesh();
      scene.add(luckyBlockMesh);
    }
    luckyBlockMesh.visible = true;
    const lwx = renderLuckyBlock.x * WORLD_SCALE, lwz = renderLuckyBlock.y * WORLD_SCALE;
    const lbFloorY = isPool37 ? BRMaps.getItemHeightAt(lwx, lwz, 'level37') : getFloorHeight3D(renderLuckyBlock.z || 0, currentMapId);
    luckyBlockMesh.position.set(lwx, lbFloorY, lwz);
    luckyBlockMesh.userData.cube.rotation.y = t * 1.45;
    luckyBlockMesh.userData.cube.rotation.x = Math.sin(t * 1.8) * 0.14;
    luckyBlockMesh.userData.cube.position.y = 1.05 + Math.sin(t * 3.0) * 0.14;
    const rgPulse = 1 + Math.sin(t * 4.5) * 0.14;
    luckyBlockMesh.userData.glowRing.scale.set(rgPulse, rgPulse, 1);
    const lbFloorScale = meInMystery ? 0 : getSameFloorLightScale(renderLuckyBlock.z || 0, curViewerZ);
    if (lbFloorScale > 0) {
      luckyBlockLight.position.set(lwx, lbFloorY + 1.25, lwz);
      luckyBlockLight.intensity = (1.65 + Math.sin(t * 4.5) * 0.45) * lbFloorScale;
    } else if (luckyBlockLight.intensity !== 0) {
      luckyBlockLight.intensity = 0;
      luckyBlockLight.position.set(0, -100, 0);
    }
  } else {
    if (luckyBlockMesh) luckyBlockMesh.visible = false;
    if (luckyBlockLight.intensity !== 0) { luckyBlockLight.intensity = 0; luckyBlockLight.position.set(0, -100, 0); }
  }

  for (let i = activeFlashBeams.length - 1; i >= 0; i--) {
    const b = activeFlashBeams[i]; b.life -= dt; const ratio = Math.max(0, b.life / b.maxLife);
    b.mesh.material.opacity = ratio * 0.58;
    const flScale = meInMystery ? 0 : getSameFloorLightScale(b.z || 0, curViewerZ);
    if (b.lightSlot) b.lightSlot.light.intensity = ratio * 3.6 * flScale;
    if (b.life <= 0) { scene.remove(b.mesh); releaseFxLight(b.lightSlot); b.mesh.geometry.dispose(); b.mesh.material.dispose(); activeFlashBeams.splice(i, 1); }
  }

  // Hoạt ảnh 3D Gaster Blaster của Sans
  for (let i = activeBlasters3D.length - 1; i >= 0; i--) {
    const b = activeBlasters3D[i];
    b.elapsed += dt;
    const ud = b.mesh.userData;
    const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
    const blFloorScale = meInMystery ? 0 : getSameFloorLightScale(b.z || 0, curViewerZ);

    if (b.elapsed < b.chargeSec) {
      // Giai đoạn 1: Xuất hiện + há hàm + tụ cầu năng lượng trắng xanh
      const p = b.elapsed / b.chargeSec;
      const easeOut = 1 - Math.pow(1 - p, 3);
      const sc = 0.15 + easeOut * 0.90;
      b.mesh.scale.set(sc, sc, sc);
      b.mesh.position.set(b.baseX, b.baseY + (1 - easeOut) * 0.55, b.baseZ);
      ud.skullGroup.rotation.z = (1 - easeOut) * 0.55;
      ud.jawGroup.rotation.x = -0.05 - easeOut * 0.68;
      const orbSc = 0.25 + p * 0.95;
      ud.chargeGroup.scale.set(orbSc, orbSc, orbSc);
      ud.orbRing1.rotation.z += dt * 9;
      ud.orbRing2.rotation.x += dt * 11;
      if (b.lightSlot) {
        b.lightSlot.light.position.set(b.baseX + fx * 1.2, b.baseY, b.baseZ + fz * 1.2);
        b.lightSlot.light.intensity = (1.5 + p * 3.0) * blFloorScale;
      }
    } else if (b.elapsed < b.chargeSec + b.beamSec) {
      // Giai đoạn 2: Phóng tia sáng trắng-xanh cực mạnh + giật lùi + sóng xung kích
      if (!b.beamShown) {
        b.beamShown = true;
        ud.beamGroup.visible = true;
      }
      const bp = (b.elapsed - b.chargeSec) / b.beamSec;
      const recoil = Math.sin(Math.min(1, bp * 3.5) * Math.PI) * 0.24;
      const jitterX = (Math.random() - 0.5) * 0.045;
      const jitterY = (Math.random() - 0.5) * 0.045;
      b.mesh.scale.set(1.05, 1.05, 1.05);
      b.mesh.position.set(b.baseX - fx * recoil + jitterX, b.baseY + jitterY, b.baseZ - fz * recoil);
      ud.skullGroup.rotation.z = 0;
      ud.jawGroup.rotation.x = -0.78 - Math.sin(t * 36) * 0.04;
      ud.chargeGroup.scale.set(1.25, 1.25, 1.25);
      ud.orbRing1.rotation.z += dt * 15;
      ud.orbRing2.rotation.x += dt * 16;

      const fadeOut = bp > 0.72 ? Math.max(0.05, (1 - bp) / 0.28) : 1.0;
      const pulse = (0.92 + Math.sin(t * 48) * 0.14) * fadeOut;
      ud.beamGroup.scale.set(pulse, pulse, 1);
      ud.beamCore.material.opacity = 0.98 * fadeOut;
      ud.beamMid.material.opacity = 0.74 * fadeOut;
      ud.beamAura.material.opacity = 0.36 * fadeOut;
      if (ud.beamPierceGlow) ud.beamPierceGlow.material.opacity = 0.24 * fadeOut;
      ud.muzzleBurst.scale.setScalar(pulse * 1.15);
      if (b.lightSlot) b.lightSlot.light.intensity = 5.2 * fadeOut * blFloorScale;

      ud.beamRings.forEach(rm => {
        rm.position.z -= dt * 26;
        if (rm.position.z < -ud.beamLength) rm.position.z += ud.beamLength;
        rm.rotation.z += dt * 7;
        rm.material.opacity = 0.85 * fadeOut;
      });
    } else {
      // Giai đoạn 3: Đóng hàm và tan biến gọn gàng
      const ep = (b.elapsed - (b.chargeSec + b.beamSec)) / 0.35;
      ud.beamGroup.visible = false;
      ud.chargeGroup.visible = false;
      const sc = Math.max(0.01, (1 - ep) * 1.05);
      b.mesh.scale.set(sc, sc, sc);
      b.mesh.position.set(b.baseX, b.baseY + ep * 0.55, b.baseZ);
      ud.jawGroup.rotation.x = -0.78 * (1 - ep);
      if (b.lightSlot) b.lightSlot.light.intensity = Math.max(0, (1 - ep) * 2.0) * blFloorScale;
      if (ep >= 1) {
        scene.remove(b.mesh);
        disposeObject3D(b.mesh);
        releaseFxLight(b.lightSlot);
        activeBlasters3D.splice(i, 1);
      }
    }
  }

  // Hoạt ảnh vòng nổ Hư Không tại điểm phóng Shade Soul
  for (let i = activeVoidBursts3D.length - 1; i >= 0; i--) {
    const vb = activeVoidBursts3D[i];
    vb.elapsed += dt;
    const p = Math.min(1, vb.elapsed / vb.duration);
    const easeOut = 1 - Math.pow(1 - p, 3);
    const sc = 0.35 + easeOut * 1.95;
    vb.mesh.scale.set(sc, sc, 1);
    vb.mesh.rotation.z += dt * 4.5;
    const ud = vb.mesh.userData;
    const fade = Math.max(0, 1 - p);
    ud.darkRingMat.opacity = 0.92 * fade;
    ud.violetRingMat.opacity = 0.88 * fade;
    ud.soulWave.scale.setScalar(1 + p * 0.45);
    const vbFloorScale = meInMystery ? 0 : getSameFloorLightScale(vb.z || 0, curViewerZ);
    if (vb.lightSlot) vb.lightSlot.light.intensity = 3.6 * fade * vbFloorScale;
    if (p >= 1) {
      scene.remove(vb.mesh);
      disposeObject3D(vb.mesh);
      releaseFxLight(vb.lightSlot);
      activeVoidBursts3D.splice(i, 1);
    }
  }

  // Hoạt ảnh 3D Shade Soul của The Knight (bay xuyên tường + tua Hư Không uốn lượn + giọt mực)
  for (let i = activeShadeSouls3D.length - 1; i >= 0; i--) {
    const s = activeShadeSouls3D[i];
    s.elapsed += dt;
    s.traveled += s.speed * dt;
    const fx = -Math.sin(s.yaw), fy = -Math.cos(s.yaw);
    const curX = s.startX + fx * s.traveled;
    const curY = s.startY + fy * s.traveled;
    const ud = s.mesh.userData;

    const growIn = Math.min(1, s.elapsed / 0.14);
    const remainRatio = Math.max(0, 1 - s.traveled / s.range);
    const fadeOut = remainRatio < 0.14 ? Math.max(0.01, remainRatio / 0.14) : 1.0;
    const sc = (0.45 + (1 - Math.pow(1 - growIn, 3)) * 0.72) * fadeOut;

    const swx = curX * WORLD_SCALE, swy = (typeof s.baseY === 'number' ? s.baseY : 1.48) + Math.sin(t * 14 + i) * 0.045, swz = curY * WORLD_SCALE;
    s.mesh.position.set(swx, swy, swz);
    s.mesh.scale.set(sc, sc, sc * (1.0 + (1 - growIn) * 0.35));

    // Uốn lượn 7 tua râu Hư Không sống động
    ud.tendrils.forEach(th => {
      const ph = th.userData.phase;
      th.rotation.x = Math.sin(t * 16 + ph) * 0.13;
      th.rotation.y = Math.cos(t * 14 + ph) * 0.14;
      th.rotation.z = Math.sin(t * 11 + ph) * 0.10;
    });

    // Chuyển động hạt mực đen & đốm linh hồn kéo đuôi
    ud.particles.forEach(sp => {
      const d = sp.userData;
      const cycle = ((d.zOff + s.elapsed * d.speed) % 3.4) + 0.45;
      sp.position.set(
        d.baseX + Math.sin(t * 9 + d.phase) * 0.09,
        d.baseY + Math.cos(t * 8 + d.phase) * 0.09,
        cycle
      );
    });

    ud.auraRing.rotation.z += dt * 9;
    ud.rimGlowMat.opacity = 0.36 * fadeOut;
    ud.pierceBodyMat.opacity = 0.30 * fadeOut;
    ud.pierceEyeMat.opacity = 0.82 * fadeOut;
    if (s.lightSlot) {
      const ssFloorScale = meInMystery ? 0 : getSameFloorLightScale(s.z || 0, curViewerZ);
      s.lightSlot.light.position.set(swx, swy, swz);
      s.lightSlot.light.intensity = 3.2 * fadeOut * ssFloorScale;
    }

    if (s.traveled >= s.range) {
      scene.remove(s.mesh);
      disposeObject3D(s.mesh);
      releaseFxLight(s.lightSlot);
      activeShadeSouls3D.splice(i, 1);
    }
  }

  // Hoạt ảnh đạn Tơ Nhện 3D Spider-Man (xoay tròn, 0 PointLight)
  for (let i = activeWebShots3D.length - 1; i >= 0; i--) {
    const ws = activeWebShots3D[i];
    ws.elapsed += dt;
    const step = Math.min(ws.speed * dt, ws.range - ws.traveled);
    const fx = -Math.sin(ws.yaw), fy = -Math.cos(ws.yaw);
    ws.x += fx * step;
    ws.y += fy * step;
    ws.traveled += step;
    ws.mesh.position.set(ws.x * WORLD_SCALE, ws.baseY, ws.y * WORLD_SCALE);
    if (ws.mesh.userData && ws.mesh.userData.spinGroup) {
      ws.mesh.userData.spinGroup.rotation.z += dt * 16;
    }
    if (ws.traveled >= ws.range || ws.elapsed > 2.2) {
      scene.remove(ws.mesh);
      disposeObject3D(ws.mesh);
      activeWebShots3D.splice(i, 1);
    }
  }

  // Hoạt ảnh vết tơ nhện dính tường / mục tiêu (~1.15s, 0 PointLight)
  for (let i = activeWebSplats3D.length - 1; i >= 0; i--) {
    const sp = activeWebSplats3D[i];
    sp.elapsed += dt;
    const p = Math.min(1, sp.elapsed / sp.duration);
    const fade = p > 0.65 ? Math.max(0, 1 - (p - 0.65) / 0.35) : 1;
    if (sp.mesh.userData) {
      sp.mesh.userData.silkMat.opacity = 0.92 * fade;
      sp.mesh.userData.outerMat.opacity = 0.78 * fade;
    }
    if (p >= 1) {
      scene.remove(sp.mesh);
      disposeObject3D(sp.mesh);
      activeWebSplats3D.splice(i, 1);
    }
  }

  // Hoạt ảnh sợi dây tơ kéo 3D (Spider-Man -> tường hoặc -> Người Chạy đang bị kéo, 0 PointLight)
  const webTmpFrom = new THREE.Vector3(), webTmpTo = new THREE.Vector3();
  for (let i = activeWebTethers3D.length - 1; i >= 0; i--) {
    const wt = activeWebTethers3D[i];
    wt.elapsed += dt;
    const fromP = renderPlayers.find(rp => rp.id === wt.fromId);
    if (fromP) {
      const spFrom = (wt.fromId === myId && localPlayer.initialized) ? localPlayer : (smoothPlayers[wt.fromId] || fromP);
      const fy3 = getFloorHeight3D(spFrom.z || wt.z || 0, currentMapId);
      const fYaw = (wt.fromId === myId) ? camYaw : (spFrom.yaw || fromP.yaw || 0);
      // Xuất phát từ cổ tay/ngực phải Spider-Man
      webTmpFrom.set(
        spFrom.x * WORLD_SCALE + Math.cos(fYaw) * 0.24,
        1.15 + fy3,
        spFrom.y * WORLD_SCALE - Math.sin(fYaw) * 0.24
      );
    } else {
      wt.elapsed = wt.duration;
    }

    if (wt.mode === 'pullHider' && wt.targetId) {
      const tgtP = renderPlayers.find(rp => rp.id === wt.targetId);
      if (tgtP) {
        const spTgt = (wt.targetId === myId && localPlayer.initialized) ? localPlayer : (smoothPlayers[wt.targetId] || tgtP);
        const ty3 = getFloorHeight3D(spTgt.z || wt.z || 0, currentMapId);
        webTmpTo.set(spTgt.x * WORLD_SCALE, 1.05 + ty3, spTgt.y * WORLD_SCALE);
      } else {
        webTmpTo.set(wt.anchorX * WORLD_SCALE, 1.05 + wt.floorY, wt.anchorY * WORLD_SCALE);
      }
    } else {
      webTmpTo.set(wt.anchorX * WORLD_SCALE, 1.25 + wt.floorY, wt.anchorY * WORLD_SCALE);
    }

    const len = webTmpFrom.distanceTo(webTmpTo);
    if (len > 0.05) {
      wt.mesh.position.copy(webTmpFrom).add(webTmpTo).multiplyScalar(0.5);
      wt.mesh.lookAt(webTmpTo);
      wt.mesh.scale.set(1, 1, len);
    }
    const p = Math.min(1, wt.elapsed / wt.duration);
    const fade = p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 1;
    if (wt.mesh.userData) {
      wt.mesh.userData.coreMat.opacity = 0.96 * fade;
      wt.mesh.userData.sheenMat.opacity = 0.42 * fade;
    }
    if (wt.splat) {
      wt.splat.lookAt(camera.position);
      if (wt.splat.userData) {
        wt.splat.userData.silkMat.opacity = 0.92 * fade;
        wt.splat.userData.outerMat.opacity = 0.78 * fade;
      }
    }
    if (wt.elapsed >= wt.duration) {
      scene.remove(wt.mesh);
      disposeObject3D(wt.mesh);
      if (wt.splat) {
        scene.remove(wt.splat);
        disposeObject3D(wt.splat);
      }
      activeWebTethers3D.splice(i, 1);
    }
  }

  // Hoạt ảnh vụ nổ hạt vàng-ngọc 3D khi Totem Bất Tử kích hoạt (0 PointLight)
  for (let i = activeTotemBursts3D.length - 1; i >= 0; i--) {
    const tb = activeTotemBursts3D[i];
    tb.elapsed += dt;
    const p = Math.min(1, tb.elapsed / tb.duration);
    const easeOut = 1 - Math.pow(1 - p, 3);
    const fade = Math.max(0, 1 - p);
    const rScale = 0.7 + easeOut * 3.2;
    tb.ring.scale.set(rScale, rScale, 1);
    tb.ring.rotation.z += dt * 4.5;
    tb.ringMat.opacity = 0.90 * fade;
    tb.emRing.scale.set(0.6 + easeOut * 2.5, 0.6 + easeOut * 2.5, 1);
    tb.emRing.rotation.z -= dt * 5.2;
    tb.emRingMat.opacity = 0.82 * fade;
    for (let pi = 0; pi < tb.particles.length; pi++) {
      const m = tb.particles[pi];
      const d = m.userData;
      m.position.x += d.vx * dt;
      m.position.y += d.vy * dt;
      m.position.z += d.vz * dt;
      d.vy -= 1.8 * dt;
      m.rotation.x += dt * 6;
      m.rotation.y += dt * 7;
      m.material.opacity = 0.95 * fade;
    }
    if (p >= 1) {
      scene.remove(tb.grp);
      disposeObject3D(tb.grp);
      activeTotemBursts3D.splice(i, 1);
    }
  }

  if (meObj && localPlayer.initialized && gamePhase !== 'ended') {
    const keyTurnSpeed = 2.25 * userSettings.mouseSens;
    if (keys['arrowleft']) camYaw += keyTurnSpeed * dt;
    if (keys['arrowright']) camYaw -= keyTurnSpeed * dt;

    let forward = -joystickVec.dy, strafe = joystickVec.dx;
    if (Math.abs(forward) < 0.05 && Math.abs(strafe) < 0.05) {
      if (keys['w'] || keys['arrowup']) forward += 1; if (keys['s'] || keys['arrowdown']) forward -= 1;
      if (keys['d']) strafe += 1; if (keys['a']) strafe -= 1;
    }

    let wDx = 0, wDy = 0, mag = Math.hypot(forward, strafe);
    if (mag > 0.05) {
      const c = Math.min(1, mag), nf = (forward / mag) * c, ns = (strafe / mag) * c;
      wDx = (-Math.sin(camYaw)) * nf + Math.cos(camYaw) * ns;
      wDy = (-Math.cos(camYaw)) * nf + (-Math.sin(camYaw)) * ns;
    }

    const prevX = localPlayer.x, prevY = localPlayer.y;
    let spd = getPlayerMoveSpeed(meObj, isFinalMinute), physPhase = gamePhase;
    if (meObj.status === 'jailed') spd = HIDER_SPEED * 0.75;
    else if (meObj.status === 'eliminated') { spd = HIDER_SPEED * 1.15; physPhase = 'playing'; }

    const keyMask = ((keys['w'] || keys['arrowup']) ? 1 : 0) | ((keys['s'] || keys['arrowdown']) ? 2 : 0) | (keys['a'] ? 4 : 0) | (keys['d'] ? 8 : 0);
    const wasMoving = localPlayer.moving;
    const hostMyPull = (isHost && hostRoom && hostRoom.players[myId] && hostRoom.players[myId].webPullState) ? hostRoom.players[myId] : null;
    if (hostMyPull) {
      localPlayer.x = hostMyPull.x; localPlayer.y = hostMyPull.y; localPlayer.z = hostMyPull.z || 0;
      localPlayer.vx = hostMyPull.vx || 0; localPlayer.vy = hostMyPull.vy || 0;
      localPlayer.moving = !!hostMyPull.moving;
    } else if (!isHost && meObj.pulling) {
      const pullLerp = Math.min(1, dt * 22);
      localPlayer.x += (meObj.x - localPlayer.x) * pullLerp;
      localPlayer.y += (meObj.y - localPlayer.y) * pullLerp;
      localPlayer.z = meObj.z || 0;
      localPlayer.vx = meObj.vx || 0; localPlayer.vy = meObj.vy || 0;
      localPlayer.moving = true;
    } else if (meObj.stunTimer > 0 && (meObj.role === 'seeker' || (meObj.role === 'hider' && meObj.status === 'alive'))) {
      localPlayer.moving = false;
      localPlayer.vx = 0; localPlayer.vy = 0;
    } else {
      const proxy = { x: localPlayer.x, y: localPlayer.y, z: localPlayer.z || 0, status: meObj.status, inMysteryRoom: !!meObj.inMysteryRoom };
      moveWithCollision(proxy, wDx * spd, wDy * spd, dt, physPhase);
      localPlayer.x = proxy.x; localPlayer.y = proxy.y; localPlayer.z = proxy.z;
      const movedDist = Math.hypot(localPlayer.x - prevX, localPlayer.y - prevY);
      localPlayer.moving = movedDist > 0.15;
      if (localPlayer.moving && dt > 0.001) {
        let rvx = (localPlayer.x - prevX) / dt;
        let rvy = (localPlayer.y - prevY) / dt;
        const rSpd = Math.hypot(rvx, rvy);
        if (rSpd > 380) { rvx = (rvx / rSpd) * 380; rvy = (rvy / rSpd) * 380; }
        localPlayer.vx = Math.round(rvx);
        localPlayer.vy = Math.round(rvy);
      } else {
        localPlayer.vx = 0; localPlayer.vy = 0;
      }
    }
    if (wasMoving && !localPlayer.moving) localPlayer.stoppedAtMs = now;

    // Detect immediate input edges (start/stop, key flip, or direction turn > 25 deg)
    let curDirX = 0, curDirY = 0;
    const curSpd = Math.hypot(localPlayer.vx, localPlayer.vy);
    if (localPlayer.moving && curSpd > 5) {
      curDirX = localPlayer.vx / curSpd;
      curDirY = localPlayer.vy / curSpd;
    }
    const movingToggled = (localPlayer.moving !== localPlayer.lastSentMoving);
    const keyFlipped = (keyMask !== (localPlayer.lastKeyMask || 0));
    let dirTurned = false;
    if (localPlayer.moving && localPlayer.lastSentMoving && curSpd > 5) {
      const prevDirLen = Math.hypot(localPlayer.lastSentDirX || 0, localPlayer.lastSentDirY || 0);
      if (prevDirLen > 0.5) {
        const dot = curDirX * localPlayer.lastSentDirX + curDirY * localPlayer.lastSentDirY;
        if (dot < 0.9063) dirTurned = true; // > 25 deg
      }
    }
    const isInputEdge = movingToggled || dirTurned || keyFlipped;
    localPlayer.lastKeyMask = keyMask;

    if (isHost && hostRoom && hostRoom.players[myId] && hostRoom.players[myId].tpSeq === localPlayer.tpSeq) {
      const hp = hostRoom.players[myId];
      if (!hp.webPullState) {
        hp.x = localPlayer.x; hp.y = localPlayer.y; hp.z = localPlayer.z || 0; hp.moving = localPlayer.moving;
        hp.vx = localPlayer.moving ? localPlayer.vx : 0;
        hp.vy = localPlayer.moving ? localPlayer.vy : 0;
      }
      hp.yaw = camYaw;
      if (isInputEdge) {
        localPlayer.lastSentMoving = localPlayer.moving;
        localPlayer.lastSentDirX = curDirX;
        localPlayer.lastSentDirY = curDirY;
        localPlayer.lastSentVx = localPlayer.vx;
        localPlayer.lastSentVy = localPlayer.vy;
        hostScheduleEdgeSync();
      }
    } else if (!isHost && guestNetSession && guestNetSession.isOpen()) {
      let nearPickup = false;
      if (now - (localPlayer.lastPickupCheckMs || 0) >= 140) {
        if (meObj.role === 'hider' && meObj.status === 'alive' && !meObj.hasItem && !meObj.secretChar && !isSpidermanActive(meObj) && !meObj.inMysteryRoom) {
          for (let ii = 0; ii < renderItems.length; ii++) {
            if (isOnSameFloorBand(localPlayer.z, renderItems[ii].z) && Math.hypot(localPlayer.x - renderItems[ii].x, localPlayer.y - renderItems[ii].y) < 50) { nearPickup = true; break; }
          }
        }
        if (!nearPickup && renderLuckyBlock && gamePhase === 'playing' && !meObj.inMysteryRoom && (meObj.role === 'seeker' || (meObj.role === 'hider' && meObj.status === 'alive'))) {
          if (isOnSameFloorBand(localPlayer.z, renderLuckyBlock.z) && Math.hypot(localPlayer.x - renderLuckyBlock.x, localPlayer.y - renderLuckyBlock.y) < 52) nearPickup = true;
        }
      }
      // Lightweight Guest-Seeker catchCheck when local Seeker visually touches an alive Hider in LOS
      let catchTargetId = null;
      if (gamePhase === 'playing' && meObj.role === 'seeker' && (meObj.blindTimer || 0) <= 0 && (meObj.stunTimer || 0) <= 0 && (now - (localPlayer.lastCatchCheckMs || 0) >= 120)) {
        const touchR = PLAYER_RADIUS * 2.55;
        for (let hi = 0; hi < renderPlayers.length; hi++) {
          const hp = renderPlayers[hi];
          if (hp.id === myId || hp.role !== 'hider' || hp.status !== 'alive' || hp.inMysteryRoom || hp.grace || (hp.cloakTimer || 0) > 0 || (hp.totemTimer || 0) > 0) continue;
          const spH = smoothPlayers[hp.id] || hp;
          const hz = typeof spH.z === 'number' ? spH.z : (hp.z || 0);
          if (isOnSameFloorBand(localPlayer.z, hz) && Math.hypot(localPlayer.x - spH.x, localPlayer.y - spH.y) < touchR && hasLineOfSight(localPlayer.x, localPlayer.y, spH.x, spH.y, localPlayer.z || 0, hz)) {
            catchTargetId = hp.id;
            break;
          }
        }
      }

      const gMode = guestNetSession.getMode ? guestNetSession.getMode() : 'relay';
      const steadyInterval = (gMode === 'p2p' || gMode === 'peerjs') ? 16 : 33;

      if (catchTargetId) {
        localPlayer.lastCatchCheckMs = now;
        lastPosSendMs = now;
        localPlayer.lastSentMoving = localPlayer.moving;
        localPlayer.lastSentDirX = curDirX;
        localPlayer.lastSentDirY = curDirY;
        localPlayer.lastSentVx = localPlayer.vx;
        localPlayer.lastSentVy = localPlayer.vy;
        guestNetSession.send({ type: 'catchCheck', targetId: catchTargetId, ...buildActionSnapshot(), _edge: true });
      } else if (nearPickup) {
        localPlayer.lastPickupCheckMs = now;
        lastPosSendMs = now;
        localPlayer.lastSentMoving = localPlayer.moving;
        localPlayer.lastSentDirX = curDirX;
        localPlayer.lastSentDirY = curDirY;
        localPlayer.lastSentVx = localPlayer.vx;
        localPlayer.lastSentVy = localPlayer.vy;
        guestNetSession.send({ type: 'pickupCheck', ...buildActionSnapshot() });
      } else if (isInputEdge && (now - (localPlayer.lastEdgeSendMs || 0) >= 12)) {
        localPlayer.lastEdgeSendMs = now;
        lastPosSendMs = now;
        localPlayer.lastSentMoving = localPlayer.moving;
        localPlayer.lastSentDirX = curDirX;
        localPlayer.lastSentDirY = curDirY;
        localPlayer.lastSentVx = localPlayer.vx;
        localPlayer.lastSentVy = localPlayer.vy;
        guestNetSession.send({ type: 'pos', ...buildActionSnapshot(), _edge: true });
      } else if (now - lastPosSendMs >= steadyInterval) {
        lastPosSendMs = now;
        localPlayer.lastSentMoving = localPlayer.moving;
        localPlayer.lastSentDirX = curDirX;
        localPlayer.lastSentDirY = curDirY;
        localPlayer.lastSentVx = localPlayer.vx;
        localPlayer.lastSentVy = localPlayer.vy;
        guestNetSession.send({ type: 'pos', ...buildActionSnapshot() });
      }
    }
  }

  const seekerXrayPulseOn = !!(meObj && meObj.role === 'seeker' && isFinalMinute && xrayActive);
  const mySeekerXrayOn = !!(meObj && meObj.role === 'seeker' && (meObj.seekerXray || 0) > 0);
  const myLuckyVisionOn = !!(meObj && (meObj.luckyVision || 0) > 0);
  xraySilhouetteMat.opacity = 0.42 + Math.sin(t * 10) * 0.14;
  exposedSilhouetteMat.opacity = 0.50 + Math.sin(t * 12) * 0.16;
  if (typeof xraySkinnedSilhouetteMat !== 'undefined') xraySkinnedSilhouetteMat.opacity = 0.28 + Math.sin(t * 10) * 0.10;
  if (typeof exposedSkinnedSilhouetteMat !== 'undefined') exposedSkinnedSilhouetteMat.opacity = 0.36 + Math.sin(t * 12) * 0.12;

  fpFlashlight.visible = !!(meObj && meObj.role === 'hider' && meObj.status === 'alive' && meObj.hasItem);
  if (fpFlashlight.visible) fpFlashlight.position.y = -0.30 + (localPlayer.moving ? Math.sin(t * 12) * 0.015 : Math.sin(t * 2.2) * 0.005);

  const renderServerT = advanceInterpClock(now, dt * 1000);
  activePlayerIds.clear();
  const viewerX = localPlayer.initialized ? localPlayer.x : (meObj ? meObj.x : 0);
  const viewerY = localPlayer.initialized ? localPlayer.y : (meObj ? meObj.y : 0);
  const viewerZ = localPlayer.initialized ? (localPlayer.z || 0) : (meObj ? (meObj.z || 0) : 0);
  const seekerLightList = [];

  renderPlayers.forEach(p => {
    activePlayerIds.add(p.id);
    const isFellowSeeker = !!(meObj && meObj.role === 'seeker' && p.role === 'seeker');
    const pHideLight = ((p.seekerInvis || 0) > 0) || ((p.luckyInvis || 0) > 0 && p.status !== 'eliminated' && p.status !== 'jailed');
    const pInvisToMe = !!p.inMysteryRoom || ((p.cloakTimer || 0) > 0) || (!isFellowSeeker && pHideLight);
    if (p.id === myId) {
      if (playerMeshes[p.id]) playerMeshes[p.id].mesh.visible = false;
      // Nếu Người Bắt đang tàng hình -> giấu luôn ánh sáng!
      if (p.role === 'seeker' && localPlayer.initialized && !pHideLight) {
        seekerLightList.push({ x: localPlayer.x, y: localPlayer.y, z: localPlayer.z || 0, theme: p.sansActive ? 'sans' : (p.knightActive ? 'knight' : 'normal') });
      }
      return;
    }
    let sp = smoothPlayers[p.id];
    if (!sp) {
      const pz = p.z || 0;
      sp = {
        x: p.x, y: p.y, z: pz, yaw: p.yaw, tx: p.x, ty: p.y, tz: pz,
        vx: p.vx || 0, vy: p.vy || 0, rxMs: now, lastMovedMs: now,
        tpSeq: p.tpSeq, errX: 0, errY: 0, lastExtrapolating: false,
        snapshots: [{ st: renderServerT, x: p.x, y: p.y, z: pz, yaw: p.yaw, vx: p.vx || 0, vy: p.vy || 0, moving: !!p.moving, tpSeq: p.tpSeq }]
      };
      smoothPlayers[p.id] = sp;
    }
    sampleRemotePlayerInterp(p, sp, renderServerT, dt);
    const spZ = typeof sp.z === 'number' ? sp.z : (p.z || 0);
    if (p.role === 'seeker' && !pHideLight) {
      seekerLightList.push({ x: sp.x, y: sp.y, z: spZ, theme: p.sansActive ? 'sans' : (p.knightActive ? 'knight' : 'normal') });
    }

    const entry = syncPlayerMesh3D(p);
    const visibleInWorld = (p.status !== 'eliminated' && !pInvisToMe);
    entry.mesh.visible = visibleInWorld;
    if (visibleInWorld) {
      const pFloorY = p.inMysteryRoom ? 0 : (isPool37 ? BRMaps.getSurfaceHeightAt(sp.x * WORLD_SCALE, sp.y * WORLD_SCALE, 'level37') : getFloorHeight3D(spZ, currentMapId));
      entry.mesh.position.set(sp.x * WORLD_SCALE, pFloorY, sp.y * WORLD_SCALE); entry.mesh.rotation.y = sp.yaw;
      const ud = entry.mesh.userData;
      if (ud.spinWheel) ud.spinWheel.rotation.z += dt * 1.1;
      if (ud.sansEyeGlow) {
        const s = (p.role === 'seeker' ? 0.34 : 0.20) + Math.sin(t * 8.0) * 0.04;
        ud.sansEyeGlow.scale.set(s, s, 1);
      }
      if (ud.knightSoulGroup) {
        const speed = p.role === 'seeker' ? 1.55 : 0.9;
        ud.knightSoulGroup.children.forEach(sp => {
          const d = sp.userData;
          const a = d.baseAng + t * speed;
          sp.position.set(Math.cos(a) * d.rad, d.baseY + Math.sin(t * 2.6 + d.phase) * 0.11, Math.sin(a) * d.rad);
        });
      }
      if (ud.seekerAuraRing) {
        if (userSettings.lowLatency) {
          ud.seekerAuraRing.scale.set(1, 1, 1);
          ud.seekerAuraRing.material.opacity = 0.55;
        } else {
          const pulse = 1 + Math.sin(t * 6) * 0.14;
          ud.seekerAuraRing.scale.set(pulse, pulse, 1);
          ud.seekerAuraRing.material.opacity = 0.5 + Math.sin(t * 6) * 0.22;
        }
      }
      if (ud.stunEffectGroup) {
        const showStun = ((p.role === 'seeker' || (p.role === 'hider' && p.status === 'alive')) && p.stunTimer > 0);
        ud.stunEffectGroup.visible = showStun;
        if (showStun) {
          const src = p.stunSource || 'sans';
          if (ud.stunEffectGroup.userData.lastSource !== src) {
            ud.stunEffectGroup.userData.lastSource = src;
            ud.stunEffectGroup.userData.rMat1.color.setHex(src === 'knight' ? 0xa78bfa : (src === 'trap' ? 0xf43f5e : (src === 'web' ? 0xe2e8f0 : 0x38bdf8)));
            ud.stunEffectGroup.userData.rMat2.color.setHex(src === 'knight' ? 0xf5f3ff : (src === 'trap' ? 0xffe4e6 : (src === 'web' ? 0xf8fafc : 0xe0f2fe)));
            if (ud.stunEffectGroup.userData.webWrap) ud.stunEffectGroup.userData.webWrap.visible = (src === 'web');
          }
          ud.stunEffectGroup.userData.ring1.rotation.z += dt * 5.2;
          ud.stunEffectGroup.userData.ring2.rotation.z -= dt * 6.4;
        }
      }

      // Hào quang vàng-ngọc 3D cho Người Chạy đang kích hoạt Totem Bất Tử (0 PointLight)
      const showTotemAura = (p.role === 'hider' && p.status === 'alive' && (p.totemTimer || 0) > 0);
      if (showTotemAura && !ud.totemAuraGroup) {
        ud.totemAuraGroup = createTotemAuraGroup();
        entry.mesh.add(ud.totemAuraGroup);
      }
      if (ud.totemAuraGroup) {
        ud.totemAuraGroup.visible = showTotemAura;
        if (showTotemAura) {
          const td = ud.totemAuraGroup.userData;
          const tp = 1 + Math.sin(t * 7.5) * 0.14;
          td.outerRing.scale.set(tp, tp, 1);
          td.outerRing.rotation.z = t * 2.4;
          td.outerMat.opacity = 0.62 + Math.sin(t * 8.0) * 0.22;
          td.innerRing.rotation.z = -t * 3.1;
          td.innerMat.opacity = 0.55 + Math.cos(t * 8.0) * 0.22;
          for (let si = 0; si < td.sparks.length; si++) {
            const spk = td.sparks[si];
            const sd = spk.userData;
            const ang = sd.baseAng + t * 3.4;
            const cycY = ((sd.baseY + t * 0.85) % 1.65) + 0.18;
            spk.position.set(Math.cos(ang) * sd.rad, cycY, Math.sin(ang) * sd.rad);
            spk.rotation.y = t * 5 + sd.phase;
            spk.rotation.x = t * 4;
          }
        }
      }

      const isTrapExposed = ((p.trapExposed || 0) > 0 && p.role === 'hider' && p.status === 'alive');
      const isExposedToAll = ((p.luckyExposed || 0) > 0 && (p.role === 'seeker' || p.status === 'alive')) || isTrapExposed;
      const isLuckyEnemySeen = myLuckyVisionOn && (
        (meObj.role === 'seeker' && p.role === 'hider' && p.status === 'alive') ||
        (meObj.role === 'hider' && p.role === 'seeker')
      );
      const showXrayForThis = isExposedToAll || isLuckyEnemySeen || ((seekerXrayPulseOn || mySeekerXrayOn) && p.role === 'hider' && p.status === 'alive');
      if (ud.xrayGroup) {
        ud.xrayGroup.visible = showXrayForThis;
        if (showXrayForThis) setXrayGroupMaterial(ud.xrayGroup, isExposedToAll ? exposedSilhouetteMat : xraySilhouetteMat);
      }
      if (entry.nameTag) {
        if (showXrayForThis) {
          entry.nameTag.visible = true; entry.nameTag.material.depthTest = false;
          entry.nameTag.renderOrder = 1000;
        } else {
          entry.nameTag.visible = Math.hypot(sp.x - viewerX, sp.y - viewerY) < 310 && hasLineOfSight(viewerX, viewerY, sp.x, sp.y, viewerZ, spZ);
          entry.nameTag.material.depthTest = true;
          entry.nameTag.renderOrder = 0;
        }
      }

      const isModelHutao = !!(ud.isHutao3D && typeof BRHutao3D === 'object' && typeof BRHutao3D.updateInstance === 'function');
      const isModelNahida = !!(ud.isNahida3D && typeof BRNahida3D === 'object' && typeof BRNahida3D.updateInstance === 'function');
      const isModelSpiderman = !!(ud.isSpiderman3D && typeof BRSpiderman3D === 'object' && typeof BRSpiderman3D.updateInstance === 'function');
      if (isModelHutao || isModelNahida || isModelSpiderman) {
        let animSpeed = 0;
        let animYawVel = 0;
        if (typeof sp._prevAnimX === 'number' && typeof sp._prevAnimY === 'number' && typeof sp._prevAnimYaw === 'number' && sp._prevAnimTpSeq === p.tpSeq) {
          const dx = sp.x - sp._prevAnimX;
          const dy = sp.y - sp._prevAnimY;
          const dist = Math.hypot(dx, dy);
          if (dist < 180 && dt > 0.0001) {
            animSpeed = dist / dt;
            let dYaw = sp.yaw - sp._prevAnimYaw;
            while (dYaw > Math.PI) dYaw -= Math.PI * 2;
            while (dYaw < -Math.PI) dYaw += Math.PI * 2;
            animYawVel = Math.max(-10, Math.min(10, dYaw / dt));
          }
        } else if (p.moving) {
          animSpeed = Math.hypot(sp.vx || p.vx || 0, sp.vy || p.vy || 0);
        }
        sp._prevAnimX = sp.x;
        sp._prevAnimY = sp.y;
        sp._prevAnimYaw = sp.yaw;
        sp._prevAnimTpSeq = p.tpSeq;
        const fallbackSpeed = Math.hypot(sp.vx || p.vx || 0, sp.vy || p.vy || 0);
        const effSpeed = Math.max(animSpeed, p.moving ? fallbackSpeed : 0);
        const modelApi = isModelSpiderman ? BRSpiderman3D : (isModelNahida ? BRNahida3D : BRHutao3D);
        modelApi.updateInstance(entry.mesh, dt, t, {
          moving: !!(p.moving || effSpeed > 18),
          speed: effSpeed,
          yaw: sp.yaw,
          yawVel: animYawVel,
          holdItem: !!(ud.handItem && ud.handItem.visible),
          isPreview: false,
          isSeeker: p.role === 'seeker',
          lowGraphics: !!userSettings.lowLatency
        });
      } else if (p.moving) {
        ud.bodyGroup.position.y = Math.abs(Math.sin(t * 13)) * 0.12; ud.bodyGroup.rotation.z = Math.sin(t * 13) * 0.08;
        ud.leftLeg.rotation.x = Math.sin(t * 13) * 0.45; ud.rightLeg.rotation.x = -Math.sin(t * 13) * 0.45;
      } else { ud.bodyGroup.position.y = 0; ud.bodyGroup.rotation.z = 0; ud.leftLeg.rotation.x = 0; ud.rightLeg.rotation.x = 0; }
      if (ud.xrayGroup && ud.xrayGroup.visible) {
        if (ud.xrayLeftLeg && ud.leftLeg) ud.xrayLeftLeg.rotation.x = ud.leftLeg.rotation.x;
        if (ud.xrayRightLeg && ud.rightLeg) ud.xrayRightLeg.rotation.x = ud.rightLeg.rotation.x;
        if (ud.xraySpinWheel && ud.spinWheel) ud.xraySpinWheel.rotation.z = ud.spinWheel.rotation.z;
      }
    }
  });

  const isLowFx = !!userSettings.lowLatency;
  for (let li = 0; li < seekerRedLights.length; li++) {
    const sl = seekerRedLights[li];
    const info = (gamePhase !== 'ended') ? seekerLightList[li] : null;
    if (info) {
      const floorScale = meInMystery ? 0 : getSameFloorLightScale(info.z || 0, viewerZ);
      if (floorScale > 0) {
        const lightHex = info.theme === 'sans' ? 0x1e9eff : (info.theme === 'knight' ? 0x8b6dff : 0xff1a24);
        sl.color.setHex(lightHex);
        sl.position.set(info.x * WORLD_SCALE, getFloorHeight3D(info.z || 0, currentMapId) + 1.85, info.y * WORLD_SCALE);
        sl.distance = isLowFx ? (SEEKER_LIGHT_RANGE * 0.72) : SEEKER_LIGHT_RANGE;
        const isSpecial = (info.theme !== 'normal');
        const baseInt = (meObj && meObj.role === 'seeker') ? (isSpecial ? 1.78 : 1.45) : (isSpecial ? 4.1 : 3.4);
        sl.intensity = isLowFx ? (baseInt * floorScale) : ((baseInt + Math.sin(t * 5.5 + li * 1.4) * 0.5) * floorScale);
      } else {
        sl.intensity = 0;
        sl.position.set(0, -100, 0);
      }
    } else if (sl.intensity !== 0) {
      sl.intensity = 0;
      sl.position.set(0, -100, 0);
    }
  }

  for (const id in playerMeshes) if (!activePlayerIds.has(id)) {
    disposeCharacterMesh(playerMeshes[id].mesh);
    disposeNameTag(playerMeshes[id].nameTag); scene.remove(playerMeshes[id].mesh); delete playerMeshes[id];
  }

  if (localPlayer.initialized && meObj) {
    const isSpec = (meObj.status === 'eliminated');
    const bob = (localPlayer.moving && !isSpec) ? Math.sin(t * 12) * 0.075 : 0;
    const rawFloorY = meObj.inMysteryRoom ? 0 : (isPool37 ? BRMaps.getSurfaceHeightAt(localPlayer.x * WORLD_SCALE, localPlayer.y * WORLD_SCALE, 'level37') : getFloorHeight3D(localPlayer.z || 0, currentMapId));
    if (isPool37 && !meObj.inMysteryRoom) {
      smoothCamSurfaceY += (rawFloorY - smoothCamSurfaceY) * Math.min(1, dt * 12);
    } else {
      smoothCamSurfaceY = rawFloorY;
    }
    const camFloorY = smoothCamSurfaceY;
    camera.position.set(localPlayer.x * WORLD_SCALE, (isSpec ? 2.55 : (1.62 + bob)) + camFloorY, localPlayer.y * WORLD_SCALE);
    camera.rotation.y = camYaw; camera.rotation.x = camPitch; playerFlashLight.position.copy(camera.position);

    const meIsHidden = !!(meObj.sansActive || meObj.knightActive || meObj.secretChar);
    let fovBonus = 0;
    if (gamePhase === 'playing') {
      if (meObj.role === 'seeker') {
        fovBonus = isFinalMinute ? 3.5 : ((!meIsHidden && (meObj.boostTimer || 0) > 0) ? 8.0 : 0);
      }
      if ((meObj.luckySpeed || 0) > 0) fovBonus = Math.max(fovBonus, 7.5);
      if ((meObj.totemTimer || 0) > 0) fovBonus = Math.max(fovBonus, 8.5);
    }
    const targetFov = baseCameraFov + fovBonus;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 8);
      camera.updateProjectionMatrix();
    }
  }

  if (!meInMystery && typeof BRMaps !== 'undefined' && typeof BRMaps.renderMapPrePass === 'function') {
    BRMaps.renderMapPrePass(renderer, scene, camera, fpFlashlight);
  }
  renderer.render(scene, camera);
  if (now - lastMinimapDrawMs >= (userSettings.lowLatency ? 120 : 50)) {
    lastMinimapDrawMs = now;
    drawMinimap(localPlayer.initialized ? localPlayer : null, meObj);
  }
}

requestAnimationFrame(animate);
