// =============================================
//  さぼてん剣士 - リズムゲーム
//  game.js
// =============================================

// ===== CONFIG =====
const MODES = {
  easy:   { lives: 15, speed: 280, label: 'かんたん', badgeClass: 'badge-easy',   bpm: 120, density: 0.5 },
  normal: { lives: 10, speed: 340, label: 'ふつう',   badgeClass: 'badge-normal', bpm: 120, density: 0.72 },
  hard:   { lives: 5,  speed: 430, label: 'むずかしい', badgeClass: 'badge-hard', bpm: 120, density: 1.0 }
};

const HIT_ZONE_RATIO   = 0.20;  // 左端から20%
const HIT_TOLERANCE    = 85;    // px (当たり判定幅)
const PERFECT_DIST     = 28;
const GOOD_DIST        = 58;

// モンスター絵文字ノーツ
const MONSTERS = ['👻', '🎃', '👹', '👺', '🦇', '🕷️', '💀', '🧟', '🧛', '🦑'];
const MONSTER_STRONG = ['👿', '🐉', '🔥👹', '☠️'];

// ===== STATE =====
let gs       = null;   // game state
let animFrame = null;
let lastTime  = 0;
let currentMode = 'normal';

// ===== DOM REFS =====
const bgCanvas     = document.getElementById('bgCanvas');
const bgCtx        = bgCanvas.getContext('2d');
const gameCanvas   = document.getElementById('gameCanvas');
const ctx          = gameCanvas.getContext('2d');
const bgm          = document.getElementById('bgm');
const titleScreen  = document.getElementById('titleScreen');
const gameScreen   = document.getElementById('gameScreen');
const resultScreen = document.getElementById('resultScreen');
const hudScore     = document.getElementById('scoreDisplay');
const hudCombo     = document.getElementById('comboDisplay');
const hudLives     = document.getElementById('livesDisplay');
const judgementEl  = document.getElementById('judgement');
const flashEl      = document.getElementById('flashOverlay');
const tapHint      = document.getElementById('tapHint');
const modeBadge    = document.getElementById('modeBadge');

// キャラ画像
const cactusImg  = new Image();
cactusImg.src    = 'cactus.png';

// ===== BACKGROUND STARS =====
let stars = [];

function initBgCanvas() {
  bgCanvas.width  = window.innerWidth;
  bgCanvas.height = window.innerHeight;
  stars = Array.from({ length: 130 }, () => ({
    x:     Math.random() * bgCanvas.width,
    y:     Math.random() * bgCanvas.height,
    r:     Math.random() * 1.6 + 0.3,
    alpha: Math.random() * 0.6 + 0.1,
    da:    (Math.random() - 0.5) * 0.012
  }));
}

function tickBg() {
  bgCtx.clearRect(0, 0, bgCanvas.width, bgCanvas.height);
  for (const s of stars) {
    s.alpha = Math.max(0.05, Math.min(0.85, s.alpha + s.da));
    if (Math.random() < 0.005) s.da *= -1;
    bgCtx.beginPath();
    bgCtx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    bgCtx.fillStyle = `rgba(140,255,140,${s.alpha})`;
    bgCtx.fill();
  }
  requestAnimationFrame(tickBg);
}

initBgCanvas();
tickBg();

window.addEventListener('resize', () => {
  initBgCanvas();
  resizeGame();
});

function resizeGame() {
  gameCanvas.width  = window.innerWidth;
  gameCanvas.height = window.innerHeight;
}

// ===== NOTE PATTERN GENERATOR =====
function generateNotes(mode, durationSec) {
  const cfg   = MODES[mode];
  const beat  = 60000 / cfg.bpm;          // ms per beat
  const step  = beat * 0.5;               // 8th note
  const start = 2800;                     // ms before first note
  const end   = durationSec * 1000 - 2000;
  const notes = [];

  // Rhythmic pattern grids (1=note, 0=rest) per mode
  const PATTERNS = {
    easy:   [1,0,0,0, 1,0,0,0, 1,0,1,0, 1,0,0,0],
    normal: [1,0,1,0, 0,1,0,1, 1,0,1,0, 0,1,1,0],
    hard:   [1,0,1,1, 0,1,1,0, 1,1,0,1, 1,0,1,1]
  };
  const pat = PATTERNS[mode];
  let pi = 0, idx = 0;

  for (let t = start; t < end; t += step) {
    if (pat[pi % pat.length] === 1) {
      const strong = (idx % 9 === 0);
      const emoji  = strong
        ? MONSTER_STRONG[Math.floor(Math.random() * MONSTER_STRONG.length)]
        : MONSTERS[idx % MONSTERS.length];
      notes.push({ time: t, type: strong ? 'strong' : 'normal', emoji, hit: false, missed: false });
      idx++;
    }
    pi++;
  }
  return notes;
}

// ===== START GAME =====
function startGame(mode) {
  currentMode = mode;
  const cfg = MODES[mode];

  // switch screens
  titleScreen.classList.remove('active');
  resultScreen.classList.remove('active');
  gameScreen.classList.add('active');

  resizeGame();

  modeBadge.textContent = cfg.label;
  modeBadge.className   = 'badge ' + cfg.badgeClass;

  gs = {
    mode,
    score:      0,
    combo:      0,
    maxCombo:   0,
    lives:      cfg.lives,
    maxLives:   cfg.lives,
    notes:      [],
    slashFx:    [],
    particleFx: [],
    startTime:  null,
    running:    false,
    perfect:    0,
    good:       0,
    miss:       0,
    // char anim
    charBob:    0,
    slashAmt:   0,
    hitGlow:    0,
    shakeAmt:   0,
    shakeX:     0,
    shakeY:     0,
  };

  setLivesDisplay(cfg.lives, cfg.lives);
  hudScore.textContent = '0';
  hudCombo.textContent = '';

  bgm.currentTime = 0;
  bgm.volume      = 0.88;

  const doStart = () => {
    const dur      = isFinite(bgm.duration) ? bgm.duration : 90;
    gs.notes       = generateNotes(mode, dur);
    gs.startTime   = performance.now();
    gs.running     = true;
    tapHint.style.display = 'block';
    setTimeout(() => { tapHint.style.display = 'none'; }, 3200);
    if (animFrame) cancelAnimationFrame(animFrame);
    lastTime  = performance.now();
    animFrame = requestAnimationFrame(gameLoop);
  };

  bgm.play()
    .then(doStart)
    .catch(() => { doStart(); }); // autoplay blocked → start anyway

  bgm.onended = () => endGame();
}

// ===== TAP / INPUT =====
function handleTap() {
  if (!gs || !gs.running) return;

  const now      = performance.now() - gs.startTime;
  const hitZoneX = gameCanvas.width * HIT_ZONE_RATIO;

  let closest = null;
  let closestDist = Infinity;

  for (const note of gs.notes) {
    if (note.hit || note.missed) continue;
    const noteX = calcNoteX(note.time, now);
    const dist  = Math.abs(noteX - hitZoneX);
    if (dist < HIT_TOLERANCE && dist < closestDist) {
      closest     = note;
      closestDist = dist;
    }
  }

  if (closest) {
    let label, scoreAdd, color;

    if (closestDist < PERFECT_DIST) {
      label    = 'PERFECT!';
      scoreAdd = 100 + gs.combo * 10;
      color    = '#ffd700';
      gs.perfect++;
    } else if (closestDist < GOOD_DIST) {
      label    = 'GOOD!';
      scoreAdd = 60 + gs.combo * 5;
      color    = '#7fff7f';
      gs.good++;
    } else {
      label    = 'OK';
      scoreAdd = 30;
      color    = '#88ddff';
      gs.good++;
    }

    closest.hit  = true;
    gs.score    += scoreAdd;
    gs.combo++;
    if (gs.combo > gs.maxCombo) gs.maxCombo = gs.combo;

    gs.slashAmt = 1.0;
    gs.hitGlow  = 1.0;

    showJudgement(label, color);
    spawnSlash(hitZoneX, gameCanvas.height * 0.5, color, closest.type === 'strong');
    spawnParticles(hitZoneX, gameCanvas.height * 0.5, color);
    hudScore.textContent = gs.score.toLocaleString();
    updateComboDisplay();
  } else {
    gs.slashAmt = 0.45;
    spawnSlash(hitZoneX, gameCanvas.height * 0.5, '#666', false);
  }
}

function calcNoteX(noteTime, now) {
  const cfg   = MODES[gs.mode];
  const speed = cfg.speed;       // px/sec
  // note spawns at right edge, travels left at `speed` px/s
  const elapsed = now - noteTime; // positive = note is past its "hit time"
  return gameCanvas.width * HIT_ZONE_RATIO - elapsed * (speed / 1000);
}

// ===== GAME LOOP =====
function gameLoop(ts) {
  if (!gs || !gs.running) return;

  const dt  = Math.min(ts - lastTime, 50);
  lastTime  = ts;
  const now = ts - gs.startTime;

  const hitZoneX = gameCanvas.width * HIT_ZONE_RATIO;

  // Miss detection
  for (const note of gs.notes) {
    if (note.hit || note.missed) continue;
    const noteX = calcNoteX(note.time, now);
    if (noteX < hitZoneX - HIT_TOLERANCE) {
      note.missed  = true;
      gs.miss++;
      gs.combo     = 0;
      gs.lives--;
      gs.shakeAmt  = 0.6;
      showJudgement('MISS...', '#ff4455');
      updateComboDisplay();
      setLivesDisplay(gs.lives, gs.maxLives);
      triggerFlash('rgba(255,0,0,0.3)');

      if (gs.lives <= 0) {
        gs.running = false;
        bgm.pause();
        setTimeout(endGame, 600);
        return;
      }
    }
  }

  // Animate
  gs.charBob  += dt * 0.0022;
  gs.slashAmt  = Math.max(0, gs.slashAmt - dt / 190);
  gs.hitGlow   = Math.max(0, gs.hitGlow  - dt / 280);
  gs.shakeAmt  = Math.max(0, gs.shakeAmt - dt / 380);

  if (gs.shakeAmt > 0) {
    gs.shakeX = (Math.random() - 0.5) * 14 * gs.shakeAmt;
    gs.shakeY = (Math.random() - 0.5) *  7 * gs.shakeAmt;
  } else {
    gs.shakeX = gs.shakeY = 0;
  }

  // Update slash / particle effects
  gs.slashFx    = gs.slashFx.filter(e => e.life > 0);
  gs.particleFx = gs.particleFx.filter(p => p.life > 0);

  for (const e of gs.slashFx) {
    e.life  -= dt;
    e.alpha  = e.life / e.maxLife;
    e.scale += dt * 0.0025;
  }
  for (const p of gs.particleFx) {
    p.life -= dt;
    p.x    += p.vx * dt * 0.06;
    p.y    += p.vy * dt * 0.06;
    p.alpha = p.life / p.maxLife;
  }

  drawGame(now, hitZoneX);
  animFrame = requestAnimationFrame(gameLoop);
}

// ===== DRAW =====
function drawGame(now, hitZoneX) {
  const W = gameCanvas.width;
  const H = gameCanvas.height;

  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(gs.shakeX, gs.shakeY);

  // BG gradient
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0,   '#030310');
  bgGrad.addColorStop(0.5, '#061006');
  bgGrad.addColorStop(1,   '#080804');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const groundY = H * 0.76;

  // Ground glow
  const gGrad = ctx.createLinearGradient(0, groundY - 4, 0, groundY + 14);
  gGrad.addColorStop(0, 'rgba(80,255,80,0.85)');
  gGrad.addColorStop(1, 'rgba(80,255,80,0)');
  ctx.fillStyle = gGrad;
  ctx.fillRect(0, groundY - 4, W, 18);

  // Hit zone beam
  const pulse  = 0.07 + Math.sin(now * 0.005) * 0.035;
  const hGrad  = ctx.createLinearGradient(hitZoneX - 50, 0, hitZoneX + 50, 0);
  hGrad.addColorStop(0,   'rgba(80,255,80,0)');
  hGrad.addColorStop(0.5, `rgba(80,255,80,${pulse})`);
  hGrad.addColorStop(1,   'rgba(80,255,80,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(hitZoneX - 50, 0, 100, H);

  // Hit zone dashed line
  ctx.save();
  ctx.strokeStyle = `rgba(140,255,140,${0.35 + Math.sin(now * 0.005) * 0.15})`;
  ctx.lineWidth   = 1.8;
  ctx.setLineDash([9, 5]);
  ctx.beginPath();
  ctx.moveTo(hitZoneX, 60);
  ctx.lineTo(hitZoneX, H);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Note lane ticks (subtle rhythm guide)
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth   = 1;
  const tickInterval = (MODES[gs.mode].speed / (MODES[gs.mode].bpm / 60)) / 2;
  const offset       = (now * MODES[gs.mode].speed / 1000) % tickInterval;
  for (let x = W - offset; x > 0; x -= tickInterval) {
    ctx.beginPath();
    ctx.moveTo(x, groundY - 80);
    ctx.lineTo(x, groundY);
    ctx.stroke();
  }
  ctx.restore();

  // Notes
  drawNotes(now, hitZoneX, groundY);

  // Slash effects
  drawSlashFx();

  // Particles
  drawParticleFx();

  // Character
  drawCharacter(hitZoneX, groundY);

  // Hit glow overlay
  if (gs.hitGlow > 0) {
    const rGrad = ctx.createRadialGradient(hitZoneX, groundY - 90, 0, hitZoneX, groundY - 90, 160);
    rGrad.addColorStop(0, `rgba(255,255,180,${gs.hitGlow * 0.38})`);
    rGrad.addColorStop(1, 'rgba(255,255,180,0)');
    ctx.fillStyle = rGrad;
    ctx.fillRect(0, 0, W, H);
  }

  ctx.restore();
}

// ===== DRAW NOTES =====
function drawNotes(now, hitZoneX, groundY) {
  const W      = gameCanvas.width;
  const noteY  = groundY - 52;
  const cfg    = MODES[gs.mode];

  for (const note of gs.notes) {
    if (note.hit || note.missed) continue;
    const noteX = calcNoteX(note.time, now);
    if (noteX < -100 || noteX > W + 120) continue;

    const isStrong = note.type === 'strong';
    const radius   = isStrong ? 32 : 24;
    const emoji    = note.emoji;

    ctx.save();
    ctx.translate(noteX, noteY);

    // Trailing glow ribbon
    const trailGrad = ctx.createLinearGradient(radius, 0, radius + 70, 0);
    trailGrad.addColorStop(0, isStrong ? 'rgba(255,120,0,0.45)' : 'rgba(0,220,100,0.45)');
    trailGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = trailGrad;
    ctx.fillRect(radius, -5, 70, 10);

    // Circle BG
    ctx.shadowBlur  = isStrong ? 30 : 18;
    ctx.shadowColor = isStrong ? '#ff7700' : '#00ff88';

    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    const cGrad = ctx.createRadialGradient(-radius * 0.3, -radius * 0.3, 2, 0, 0, radius);
    if (isStrong) {
      cGrad.addColorStop(0, '#ff9944');
      cGrad.addColorStop(1, '#882200');
    } else {
      cGrad.addColorStop(0, '#33ee88');
      cGrad.addColorStop(1, '#005533');
    }
    ctx.fillStyle = cGrad;
    ctx.fill();

    // Ring
    ctx.strokeStyle = isStrong ? 'rgba(255,200,80,0.9)' : 'rgba(80,255,160,0.9)';
    ctx.lineWidth   = 2.5;
    ctx.stroke();

    // Emoji
    ctx.shadowBlur  = 0;
    ctx.font        = `${radius * 1.15}px serif`;
    ctx.textAlign   = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle   = '#fff';
    ctx.fillText(emoji, 0, 2);

    ctx.restore();
  }
}

// ===== SLASH FX =====
function spawnSlash(x, y, color, big) {
  gs.slashFx.push({
    x, y, color, big,
    angle:   (Math.random() - 0.5) * 0.6,
    scale:   big ? 0.75 : 0.5,
    alpha:   1,
    life:    big ? 420 : 280,
    maxLife: big ? 420 : 280
  });
}

function drawSlashFx() {
  for (const e of gs.slashFx) {
    ctx.save();
    ctx.globalAlpha = e.alpha;
    ctx.translate(e.x, e.y);
    ctx.rotate(e.angle);
    ctx.scale(e.scale, e.scale);
    ctx.strokeStyle = e.color;
    ctx.shadowBlur  = 18;
    ctx.shadowColor = e.color;

    if (e.big) {
      ctx.lineWidth = 5;
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.rotate(i * Math.PI / 5 + 0.2);
        ctx.beginPath();
        ctx.moveTo(-70, 0);
        ctx.lineTo(70, 0);
        ctx.stroke();
        ctx.restore();
      }
      // spark circle
      ctx.strokeStyle = 'rgba(255,255,200,0.6)';
      ctx.lineWidth   = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 55 * e.scale, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-55, -12);
      ctx.lineTo(45, 14);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-35, -32);
      ctx.lineTo(55, 18);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// ===== PARTICLE FX =====
function spawnParticles(x, y, color) {
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI * 2 * i) / 10 + Math.random() * 0.4;
    gs.particleFx.push({
      x, y,
      vx:      Math.cos(angle) * (2 + Math.random() * 3),
      vy:      Math.sin(angle) * (2 + Math.random() * 3),
      r:       3 + Math.random() * 4,
      color,
      alpha:   1,
      life:    350 + Math.random() * 150,
      maxLife: 500
    });
  }
}

function drawParticleFx() {
  for (const p of gs.particleFx) {
    ctx.save();
    ctx.globalAlpha  = p.alpha;
    ctx.fillStyle    = p.color;
    ctx.shadowBlur   = 8;
    ctx.shadowColor  = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * p.alpha, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// ===== DRAW CHARACTER =====
function drawCharacter(hitZoneX, groundY) {
  if (!cactusImg.complete || cactusImg.naturalWidth === 0) return;

  const charH = Math.min(gameCanvas.height * 0.46, 290);
  const charW = charH;
  const bob   = Math.sin(gs.charBob * 2) * 5;
  const slash = gs.slashAmt;

  const cx = hitZoneX;
  const cy = groundY - charH * 0.5 + bob;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-slash * 0.22);

  // Mirror horizontally (ノーツは右→左なので剣が右向きに)
  ctx.scale(-1, 1);

  // Glow
  ctx.shadowBlur  = 18 + slash * 35;
  ctx.shadowColor = slash > 0.25 ? '#ffee44' : '#44ff88';

  ctx.drawImage(cactusImg, -charW * 0.5, -charH * 0.5, charW, charH);

  // Sword flash on slash
  if (slash > 0.08) {
    ctx.globalAlpha = slash * 0.55;
    ctx.shadowBlur  = 0;
    const sGrad = ctx.createLinearGradient(-charW * 0.25, -charH * 0.5, charW * 0.45, 0);
    sGrad.addColorStop(0, 'rgba(255,255,220,0.95)');
    sGrad.addColorStop(1, 'rgba(255,255,220,0)');
    ctx.fillStyle = sGrad;
    ctx.beginPath();
    ctx.moveTo(-charW * 0.05, -charH * 0.52);
    ctx.lineTo(charW * 0.42,  -charH * 0.08);
    ctx.lineTo(charW * 0.22,   charH * 0.10);
    ctx.lineTo(-charW * 0.28, -charH * 0.28);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();

  // Shadow ellipse on ground
  ctx.save();
  ctx.globalAlpha = 0.28;
  ctx.fillStyle   = '#000';
  ctx.beginPath();
  ctx.ellipse(hitZoneX, groundY + 6, charW * 0.32, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ===== UI HELPERS =====
let judgeTimer = null;
function showJudgement(text, color) {
  judgementEl.textContent  = text;
  judgementEl.style.color  = color;
  judgementEl.style.textShadow = `0 0 22px ${color}, 0 0 44px ${color}`;
  judgementEl.style.opacity = '1';
  judgementEl.style.fontSize = text === 'PERFECT!'
    ? 'clamp(2rem, 6.5vw, 4rem)' : 'clamp(1.5rem, 4.5vw, 3rem)';
  if (judgeTimer) clearTimeout(judgeTimer);
  judgeTimer = setTimeout(() => { judgementEl.style.opacity = '0'; }, 750);
}

function setLivesDisplay(lives, max) {
  hudLives.innerHTML = '';
  for (let i = 0; i < max; i++) {
    const h = document.createElement('span');
    h.className  = 'heart' + (i >= lives ? ' lost' : '');
    h.textContent = '❤️';
    hudLives.appendChild(h);
  }
}

function updateComboDisplay() {
  if (gs.combo >= 3) {
    hudCombo.textContent = `${gs.combo} COMBO!`;
    if (gs.combo >= 30) {
      hudCombo.style.color = '#ff4455';
    } else if (gs.combo >= 15) {
      hudCombo.style.color = '#ffd700';
    } else {
      hudCombo.style.color = '#ff9f43';
    }
  } else {
    hudCombo.textContent = '';
  }
}

function triggerFlash(color) {
  flashEl.style.background = color;
  flashEl.style.opacity    = '1';
  setTimeout(() => { flashEl.style.opacity = '0'; }, 160);
}

// ===== END GAME =====
function endGame() {
  if (!gs) return;
  gs.running = false;
  bgm.pause();
  cancelAnimationFrame(animFrame);

  const total    = gs.perfect + gs.good + gs.miss;
  const accuracy = total > 0 ? Math.round((gs.perfect + gs.good) / total * 100) : 0;
  const cleared  = gs.lives > 0;

  gameScreen.classList.remove('active');
  resultScreen.classList.add('active');

  const titleEl = document.getElementById('resultTitle');
  if (cleared) {
    titleEl.textContent  = 'CLEAR! 🌵';
    titleEl.style.color  = '#7fff7f';
    titleEl.style.textShadow = '0 0 30px #00ff44, 0 0 60px #00aa22';
  } else {
    titleEl.textContent  = 'GAME OVER 💀';
    titleEl.style.color  = '#ff4455';
    titleEl.style.textShadow = '0 0 30px #ff0000';
  }

  document.getElementById('resultScore').textContent = `SCORE: ${gs.score.toLocaleString()}`;
  document.getElementById('resultStats').innerHTML =
    `MAX COMBO: ${gs.maxCombo}<br>` +
    `PERFECT: ${gs.perfect} &nbsp;|&nbsp; GOOD: ${gs.good} &nbsp;|&nbsp; MISS: ${gs.miss}<br>` +
    `精度: ${accuracy}%<br>` +
    `モード: ${MODES[gs.mode].label}`;
}

// ===== RETRY / MENU =====
function retryGame() {
  resultScreen.classList.remove('active');
  startGame(currentMode);
}

function goToMenu() {
  resultScreen.classList.remove('active');
  gameScreen.classList.remove('active');
  titleScreen.classList.add('active');
  gs = null;
}

// ===== INPUT BINDING =====
gameCanvas.addEventListener('click',      handleTap);
gameCanvas.addEventListener('touchstart', (e) => { e.preventDefault(); handleTap(); }, { passive: false });

document.addEventListener('keydown', (e) => {
  if (['Space', 'KeyZ', 'KeyX', 'ArrowUp'].includes(e.code)) {
    e.preventDefault();
    handleTap();
  }
});
