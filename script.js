
'use strict';

const CONFIG = {
  // pictures
  images: [
    'images/IMG_2247.jpg',
    'images/IMG_3727.jpg',
    'images/IMG_6923.jpg',
    'images/IMG_7272.jpg',
    'images/IMG_7342.jpg',
    'images/IMG_7831.jpg',
    'images/IMG_9248.jpg',
    'images/IMG_9512.jpg',
  ],

  //captions
  captions: [
    'so beautiful',
    'lol',
    'first pic in japan',
    'hakone <3',
    'such a good picture',
    'drunk japan',
    'so fun',
    'best oracler',
  ],

  gravity:        0.28,
  projectileRadius: 13,
  targetRadius:   36,
  hitRadiusBonus: 22,     // extra forgiveness on hit detection
  maxDragDist:    120,    // max slingshot pull distance 
  launchMult:     0.19,   // how fast projectile launches
  photoShowMs:    2800,   // how long photo is shown before fading out
  confettiCount:  90,
};

let state = {
  phase: 'landing',       // 'landing' | 'game' | 'photo' | 'end'
  imageQueue: [],
  currentImageIndex: 0,
  projectile: null,
  target: null,
  dragging: false,
  dragStart: { x: 0, y: 0 },
  dragCurrent: { x: 0, y: 0 },
  slingshotOrigin: { x: 0, y: 0 },
  animFrame: null,
  confettiParticles: [],
  confettiActive: false,
  musicPlaying: false,
  hitCount: 0,
};

const landingScreen  = document.getElementById('landing-screen');
const gameScreen     = document.getElementById('game-screen');
const endScreen      = document.getElementById('end-screen');
const startBtn       = document.getElementById('startBtn');
const replayBtn      = document.getElementById('replayBtn');
const musicBtn       = document.getElementById('musicBtn');
const musicBtnGame   = document.getElementById('musicBtnGame');
const bgMusic        = document.getElementById('bgMusic');
const photoOverlay   = document.getElementById('photo-overlay');
const photoFrame     = document.getElementById('photoFrame');
const revealImg      = document.getElementById('revealImg');
const photoCaption   = document.getElementById('photoCaption');
const memoryCount    = document.getElementById('memoryCount');
const memoryTotal    = document.getElementById('memoryTotal');
const gameCanvas     = document.getElementById('gameCanvas');
const confettiCanvas = document.getElementById('confettiCanvas');
const ctx            = gameCanvas.getContext('2d');
const cctx           = confettiCanvas.getContext('2d');

function init() {
  buildFloatingHearts('floatingHearts');
  buildFloatingHearts('floatingHeartsEnd');
  resizeCanvases();
  window.addEventListener('resize', () => { resizeCanvases(); resetSlingshotOrigin(); });

  startBtn.addEventListener('click', startGame);
  replayBtn.addEventListener('click', restartGame);
  musicBtn.addEventListener('click', toggleMusic);
  musicBtnGame.addEventListener('click', toggleMusic);

  gameCanvas.addEventListener('pointerdown',  onPointerDown);
  gameCanvas.addEventListener('pointermove',  onPointerMove);
  gameCanvas.addEventListener('pointerup',    onPointerUp);
  gameCanvas.addEventListener('pointercancel',onPointerUp);
  gameCanvas.setPointerCapture; // allow moves outside canvas
}

function buildFloatingHearts(containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const emojis = ['❤️','💕','💗','💖','🌸','✨','💝'];
  for (let i = 0; i < 18; i++) {
    const h = document.createElement('span');
    h.className = 'fheart';
    h.textContent = emojis[Math.floor(Math.random() * emojis.length)];
    h.style.left = Math.random() * 100 + 'vw';
    h.style.fontSize = (0.9 + Math.random() * 1.4) + 'rem';
    h.style.animationDuration = (7 + Math.random() * 10) + 's';
    h.style.animationDelay    = (Math.random() * 12) + 's';
    container.appendChild(h);
  }
}

function resizeCanvases() {
  gameCanvas.width     = window.innerWidth;
  gameCanvas.height    = window.innerHeight;
  confettiCanvas.width = window.innerWidth;
  confettiCanvas.height= window.innerHeight;
}

function showScreen(el) {
  el.classList.add('active');
  el.classList.remove('fade-out');
}
function hideScreen(el) {
  el.classList.add('fade-out');
  el.classList.remove('active');
}

function startGame() {
  hideScreen(landingScreen);
  setTimeout(() => {
    showScreen(gameScreen);
    initGame();
  }, 700);
}

function restartGame() {
  hideScreen(endScreen);
  setTimeout(() => {
    showScreen(gameScreen);
    initGame();
  }, 700);
}

function initGame() {
  state.imageQueue = [...CONFIG.images];
  state.currentImageIndex = 0;
  state.hitCount = 0;
  state.phase = 'game';

  memoryTotal.textContent  = state.imageQueue.length;
  memoryCount.textContent  = 0;

  resetSlingshotOrigin();
  spawnTarget();
  spawnProjectile();

  if (state.animFrame) cancelAnimationFrame(state.animFrame);
  gameLoop();
}

function resetSlingshotOrigin() {
  state.slingshotOrigin = {
    x: gameCanvas.width  * 0.5,
    y: gameCanvas.height * 0.78,
  };
}

function spawnProjectile() {
  state.projectile = {
    x: state.slingshotOrigin.x,
    y: state.slingshotOrigin.y,
    vx: 0, vy: 0,
    flying: false,
    trail: [],
  };
  state.dragging = false;
}

function spawnTarget() {
  const pad    = CONFIG.targetRadius + 20;
  const xRange = [pad, gameCanvas.width  - pad];
  const yRange = [pad, gameCanvas.height * 0.62];

  let x, y;
  do {
    x = xRange[0] + Math.random() * (xRange[1] - xRange[0]);
    y = yRange[0] + Math.random() * (yRange[1] - yRange[0]);
  } while (Math.hypot(x - state.slingshotOrigin.x, y - state.slingshotOrigin.y) < 130);

  state.target = {
    x, y,
    r:     CONFIG.targetRadius,
    pulse: 0,
    hit:   false,
  };
}

function getCanvasPos(e) {
  const rect = gameCanvas.getBoundingClientRect();
  const scaleX = gameCanvas.width  / rect.width;
  const scaleY = gameCanvas.height / rect.height;
  return {
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top)  * scaleY,
  };
}

function onPointerDown(e) {
  if (state.phase !== 'game') return;
  if (state.projectile?.flying) return;

  // if u read this ily<3
  const pos = getCanvasPos(e);
  const dist = Math.hypot(pos.x - state.slingshotOrigin.x, pos.y - state.slingshotOrigin.y);
  if (dist > CONFIG.maxDragDist + 40) return; 

  state.dragging = true;
  state.dragStart   = { ...state.slingshotOrigin };
  state.dragCurrent = { x: pos.x, y: pos.y };
  gameCanvas.setPointerCapture(e.pointerId);
}

function onPointerMove(e) {
  if (!state.dragging || state.phase !== 'game') return;
  const pos = getCanvasPos(e);
  const dx   = pos.x - state.slingshotOrigin.x;
  const dy   = pos.y - state.slingshotOrigin.y;
  const dist = Math.hypot(dx, dy);
  const clamp = Math.min(dist, CONFIG.maxDragDist);
  state.dragCurrent = {
    x: state.slingshotOrigin.x + (dx / dist || 0) * clamp,
    y: state.slingshotOrigin.y + (dy / dist || 0) * clamp,
  };
  // OH HELLLLLL
  state.projectile.x = state.dragCurrent.x;
  state.projectile.y = state.dragCurrent.y;
}

function onPointerUp(e) {
  if (!state.dragging || state.phase !== 'game') return;
  state.dragging = false;

  const dx = state.slingshotOrigin.x - state.dragCurrent.x;
  const dy = state.slingshotOrigin.y - state.dragCurrent.y;

  state.projectile.vx = dx * CONFIG.launchMult;
  state.projectile.vy = dy * CONFIG.launchMult;
  state.projectile.flying = true;
}


// L fucking game loop
function gameLoop() {
  state.animFrame = requestAnimationFrame(gameLoop);

  updatePhysics();
  drawGame();
  if (state.confettiActive) drawConfetti();
}

function updatePhysics() {
  if (!state.projectile?.flying) return;

  const p = state.projectile;

  p.trail.push({ x: p.x, y: p.y });
  if (p.trail.length > 18) p.trail.shift();

  p.vy += CONFIG.gravity;
  p.x  += p.vx;
  p.y  += p.vy;

  // manage hits
  const t = state.target;
  if (t && !t.hit) {
    const dist = Math.hypot(p.x - t.x, p.y - t.y);
    if (dist < t.r + CONFIG.projectileRadius + CONFIG.hitRadiusBonus) {
      onHit();
      return;
    }
  }

  // out of bounds
  if (
    p.x < -80 || p.x > gameCanvas.width  + 80 ||
    p.y < -200 || p.y > gameCanvas.height + 80
  ) {
    spawnProjectile();
  }
}

// hit func
function onHit() {
  if (state.phase !== 'game') return;
  state.phase = 'photo';

  // marker
  state.target.hit = true;
  state.projectile.flying = false;

  // shake screen
  screenShake();

  // confetti
  launchConfetti(state.target.x, state.target.y);

  // increase count
  state.hitCount++;
  memoryCount.textContent = state.hitCount;

  // show photo after delay (let confetti pop first)
  setTimeout(() => showPhoto(), 300);
}

function showPhoto() {
  if (state.currentImageIndex >= state.imageQueue.length) {
    showEndScreen();
    return;
  }

  const imgSrc = state.imageQueue[state.currentImageIndex];
  const cap    = CONFIG.captions[state.currentImageIndex] || '';
  state.currentImageIndex++;

  revealImg.src          = imgSrc;
  photoCaption.textContent = cap;

  // 
  photoFrame.classList.remove('fly-in', 'fly-out');
  photoOverlay.classList.remove('hidden');
  // test
  void photoOverlay.offsetWidth;
  photoOverlay.classList.add('visible');
  photoFrame.classList.add('fly-in');

  setTimeout(() => {
    // retest
    photoFrame.classList.remove('fly-in');
    photoFrame.classList.add('fly-out');
    photoOverlay.classList.remove('visible');

    setTimeout(() => {
      photoOverlay.classList.add('hidden');
      photoFrame.classList.remove('fly-out');

      if (state.currentImageIndex >= state.imageQueue.length) {
        setTimeout(showEndScreen, 600);
      } else {
        // continute to next target
        spawnTarget();
        spawnProjectile();
        state.phase = 'game';
      }
    }, 480);
  }, CONFIG.photoShowMs);
}

// end screen
function showEndScreen() {
  state.phase = 'end';
  hideScreen(gameScreen);
  setTimeout(() => {
    showScreen(endScreen);
    // Burst confetti all over
    for (let i = 0; i < 5; i++) {
      setTimeout(() => {
        launchConfetti(
          Math.random() * window.innerWidth,
          Math.random() * window.innerHeight * 0.5
        );
      }, i * 350);
    }
  }, 600);
}

// draw 
function drawGameBackground() {
  const grad = ctx.createLinearGradient(0, 0, gameCanvas.width, gameCanvas.height);
  grad.addColorStop(0,   '#fce4ec');
  grad.addColorStop(0.4, '#f8bbd0');
  grad.addColorStop(0.7, '#e1bee7');
  grad.addColorStop(1,   '#ffd4b8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, gameCanvas.width, gameCanvas.height);
}

function drawGame() {
  ctx.clearRect(0, 0, gameCanvas.width, gameCanvas.height);
  drawGameBackground();
  drawSlingshot();
  drawAimLine();
  drawProjectileTrail();
  drawProjectile();
  drawTarget();
}

// slingshot 
function drawSlingshot() {
  const s   = state.slingshotOrigin;
  const forkW = 28;
  const forkH = 55;

  ctx.save();
  ctx.strokeStyle = '#a0785a';
  ctx.lineWidth   = 7;
  ctx.lineCap     = 'round';
  ctx.lineJoin    = 'round';

  // Handle
  ctx.beginPath();
  ctx.moveTo(s.x, s.y + forkH * 0.6);
  ctx.lineTo(s.x, s.y + forkH + 30);
  ctx.stroke();

  // Left 
  ctx.beginPath();
  ctx.moveTo(s.x, s.y + forkH * 0.6);
  ctx.lineTo(s.x - forkW, s.y);
  ctx.stroke();

  // Right 
  ctx.beginPath();
  ctx.moveTo(s.x, s.y + forkH * 0.6);
  ctx.lineTo(s.x + forkW, s.y);
  ctx.stroke();

  // Fork tip
  ctx.fillStyle = '#7a5a3a';
  [[s.x - forkW, s.y],[s.x + forkW, s.y]].forEach(([px,py]) => {
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, Math.PI * 2);
    ctx.fill();
  });

  // rubber band
  if (state.dragging || (state.projectile && !state.projectile.flying)) {
    const px = state.projectile?.x ?? s.x;
    const py = state.projectile?.y ?? s.y;
    ctx.strokeStyle = 'rgba(180,100,80,0.75)';
    ctx.lineWidth   = 3;

    ctx.beginPath();
    ctx.moveTo(s.x - forkW, s.y);
    ctx.lineTo(px, py);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(s.x + forkW, s.y);
    ctx.lineTo(px, py);
    ctx.stroke();
  }
  ctx.restore();
}

// aim arc
function drawAimLine() {
  if (!state.dragging) return;

  const dx = state.slingshotOrigin.x - state.dragCurrent.x;
  const dy = state.slingshotOrigin.y - state.dragCurrent.y;
  let vx = dx * CONFIG.launchMult;
  let vy = dy * CONFIG.launchMult;
  let x  = state.slingshotOrigin.x;
  let y  = state.slingshotOrigin.y;

  ctx.save();
  ctx.setLineDash([7, 9]);
  ctx.strokeStyle = 'rgba(200,80,120,0.45)';
  ctx.lineWidth   = 2.5;
  ctx.lineCap     = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);

  for (let i = 0; i < 28; i++) {
    vy += CONFIG.gravity;
    x  += vx;
    y  += vy;
    ctx.lineTo(x, y);
    if (y > gameCanvas.height + 10) break;
  }
  ctx.stroke();
  ctx.restore();
}

// trail projectile
function drawProjectileTrail() {
  const p = state.projectile;
  if (!p?.flying || p.trail.length < 2) return;

  ctx.save();
  for (let i = 1; i < p.trail.length; i++) {
    const alpha  = i / p.trail.length;
    const radius = CONFIG.projectileRadius * 0.5 * alpha;
    ctx.beginPath();
    ctx.arc(p.trail[i].x, p.trail[i].y, radius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(232,114,138,${alpha * 0.45})`;
    ctx.fill();
  }
  ctx.restore();
}

// heart projectile
function drawProjectile() {
  const p = state.projectile;
  if (!p) return;
  drawHeart(ctx, p.x, p.y, CONFIG.projectileRadius, '#e8728a', 'rgba(255,200,220,0.5)');
}

// target func , todo# make it look better nugga
function drawTarget() {
  const t = state.target;
  if (!t || t.hit) return;

  t.pulse = (t.pulse + 0.05) % (Math.PI * 2);
  const glowR = t.r + 10 + Math.sin(t.pulse) * 5;

  ctx.save();

  // glow
  const glow = ctx.createRadialGradient(t.x, t.y, t.r * 0.4, t.x, t.y, glowR + 14);
  glow.addColorStop(0,   'rgba(240,100,150,0.35)');
  glow.addColorStop(0.6, 'rgba(240,100,150,0.12)');
  glow.addColorStop(1,   'rgba(240,100,150,0)');
  ctx.beginPath();
  ctx.arc(t.x, t.y, glowR + 14, 0, Math.PI * 2);
  ctx.fillStyle = glow;
  ctx.fill();

  //gradient
  const grad = ctx.createRadialGradient(t.x - t.r * 0.3, t.y - t.r * 0.3, 2, t.x, t.y, t.r);
  grad.addColorStop(0,   '#ffe0ee');
  grad.addColorStop(0.55, '#f48fb1');
  grad.addColorStop(1,   '#c2527a');
  ctx.beginPath();
  ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // ring
  ctx.beginPath();
  ctx.arc(t.x, t.y, glowR, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(240,100,150,${0.55 + Math.sin(t.pulse) * 0.25})`;
  ctx.lineWidth   = 2.5;
  ctx.stroke();

  drawHeart(ctx, t.x, t.y, t.r * 0.55, '#fff', null);

  ctx.restore();
}

//heart
function drawHeart(ctx, cx, cy, size, fillColor, glowColor) {
  ctx.save();
  ctx.translate(cx, cy - size * 0.1);

  if (glowColor) {
    ctx.shadowColor = glowColor;
    ctx.shadowBlur  = 14;
  }

  ctx.beginPath();
  ctx.moveTo(0, size * 0.4);
  ctx.bezierCurveTo(-size, -size * 0.2, -size, -size * 0.9, 0, -size * 0.3);
  ctx.bezierCurveTo( size, -size * 0.9,  size, -size * 0.2, 0,  size * 0.4);
  ctx.closePath();
  ctx.fillStyle = fillColor;
  ctx.fill();
  ctx.restore();
}

//screen shake

function screenShake() {
  const body = document.body;
  body.style.transition = 'none';
  let shakes = 0;
  const doShake = () => {
    if (shakes >= 8) { body.style.transform = ''; return; }
    const dx = (Math.random() - 0.5) * 10;
    const dy = (Math.random() - 0.5) * 10;
    body.style.transform = `translate(${dx}px,${dy}px)`;
    shakes++;
    setTimeout(doShake, 40);
  };
  doShake();
}

//confetti
const CONFETTI_COLORS = [
  '#f48fb1','#f06292','#ce93d8','#80deea','#fff59d','#ffcc80','#a5d6a7','#ffd54f',
];

function launchConfetti(originX, originY) {
  for (let i = 0; i < CONFIG.confettiCount; i++) {
    const angle = (Math.random() * Math.PI * 2);
    const speed = 3 + Math.random() * 7;
    state.confettiParticles.push({
      x:     originX,
      y:     originY,
      vx:    Math.cos(angle) * speed,
      vy:    Math.sin(angle) * speed - 4,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      rot:   Math.random() * 360,
      rotV:  (Math.random() - 0.5) * 12,
      size:  5 + Math.random() * 7,
      life:  1,
      decay: 0.012 + Math.random() * 0.012,
      shape: Math.random() > 0.5 ? 'rect' : 'heart',
    });
  }
  state.confettiActive = true;
}

function drawConfetti() {
  cctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  let alive = false;

  for (const p of state.confettiParticles) {
    if (p.life <= 0) continue;
    alive = true;

    p.vy  += 0.22;
    p.x   += p.vx;
    p.y   += p.vy;
    p.rot += p.rotV;
    p.life -= p.decay;

    cctx.save();
    cctx.globalAlpha = Math.max(0, p.life);
    cctx.translate(p.x, p.y);
    cctx.rotate((p.rot * Math.PI) / 180);

    if (p.shape === 'rect') {
      cctx.fillStyle = p.color;
      cctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.5);
    } else {
      const s = p.size * 0.55;
      cctx.fillStyle = p.color;
      cctx.beginPath();
      cctx.moveTo(0, s * 0.4);
      cctx.bezierCurveTo(-s, -s * 0.2, -s, -s * 0.9, 0, -s * 0.3);
      cctx.bezierCurveTo(s,  -s * 0.9,  s, -s * 0.2, 0,  s * 0.4);
      cctx.closePath();
      cctx.fill();
    }
    cctx.restore();
  }

  if (!alive) {
    state.confettiActive  = false;
    state.confettiParticles = [];
    cctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  }
}

//music loop
function toggleMusic() {
  if (state.musicPlaying) {
    bgMusic.pause();
    state.musicPlaying = false;
    musicBtn.classList.add('muted');
    musicBtnGame.classList.add('muted');
  } else {
    bgMusic.play().catch(() => {}); // graceful if no file
    state.musicPlaying = true;
    musicBtn.classList.remove('muted');
    musicBtnGame.classList.remove('muted');
  }
}

window.addEventListener('DOMContentLoaded', init);
