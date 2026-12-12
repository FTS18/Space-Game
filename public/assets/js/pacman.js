// PACMAN CANVAS ENGINE - AUTHENTIC ARCADE EDITION

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const bestScoreEl = document.getElementById('best-score');
const levelEl = document.getElementById('level-display');
const livesEl = document.getElementById('lives-display');
const modal = document.getElementById('game-modal');
const modalScore = document.getElementById('modal-score');
const modalTitle = document.getElementById('modal-title');

let isVertical = false;
let TILE_SIZE = 20;

// Inputs
let keys = {};
const INPUT_BUFFER_FRAMES = 18;
const DIR_BY_KEY = {
    37: { vx: -1, vy: 0 }, 65: { vx: -1, vy: 0 },
    38: { vx: 0, vy: -1 }, 87: { vx: 0, vy: -1 },
    39: { vx: 1, vy: 0 }, 68: { vx: 1, vy: 0 },
    40: { vx: 0, vy: 1 }, 83: { vx: 0, vy: 1 }
};

function queueDirection(dir) {
    if (!pacman || gameOver || gameWon || deathTimer > 0) return;
    pacman.nextDir = { vx: dir.vx, vy: dir.vy };
    pacman.nextDirTimer = INPUT_BUFFER_FRAMES;
}

window.addEventListener('keydown', e => {
    keys[e.keyCode] = true;
    if ([32, 37, 38, 39, 40].indexOf(e.keyCode) > -1) {
        e.preventDefault();
    }
    if ((e.keyCode === 80 || e.keyCode === 27) && !e.repeat) {
        togglePause();
        return;
    }
    if (DIR_BY_KEY[e.keyCode]) {
        queueDirection(DIR_BY_KEY[e.keyCode]);
    }
}, { passive: false });

window.addEventListener('keyup', e => {
    keys[e.keyCode] = false;
});

// Touch swipe logic for mobile (queues direction directly without key timers)
let touchStartX = null;
let touchStartY = null;
canvas.addEventListener('touchstart', e => {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
}, { passive: false });

canvas.addEventListener('touchmove', e => {
    e.preventDefault();
}, { passive: false });

canvas.addEventListener('touchend', e => {
    if (touchStartX === null || touchStartY === null) return;
    let dx = e.changedTouches[0].clientX - touchStartX;
    let dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 25) {
        if (Math.abs(dx) > Math.abs(dy)) {
            queueDirection(dx > 0 ? { vx: 1, vy: 0 } : { vx: -1, vy: 0 });
        } else {
            queueDirection(dy > 0 ? { vx: 0, vy: 1 } : { vx: 0, vy: -1 });
        }
    }
    touchStartX = null;
    touchStartY = null;
});

// Game State
let frameNo = 0;
let lastFrameTime = performance.now();
let score = 0;
let bestScore = parseInt(localStorage.getItem('highscore_pacman') || '0', 10) || 0;
let lives = 3;
let bonusLifeAwarded = false;
let level = 1;
let gameOver = false;
let gameWon = false;
let gameStarted = false;
let isPaused = false;
let readyTimer = 0;
let deathTimer = 0;
let screenShake = 0;
let combo = 0;
let floatingTexts = [];
let particles = [];
let ghosts = [];
let powerups = [];
let bonusFruit = null;
let totalLevelPellets = 0;
let eatenPellets = 0;
let fruitSpawnThresholds = [];
let isBossRound = false;
let boss = null;

// Wave Schedule (60fps-equivalent frames): Scatter 7s, Chase 20s, Scatter 7s, Chase 20s, Scatter 5s, Chase 20s, Scatter 5s, Chase forever
const WAVE_SCHEDULE = [
    { mode: 'scatter', duration: 420 },
    { mode: 'chase', duration: 1200 },
    { mode: 'scatter', duration: 420 },
    { mode: 'chase', duration: 1200 },
    { mode: 'scatter', duration: 300 },
    { mode: 'chase', duration: 1200 },
    { mode: 'scatter', duration: 300 },
    { mode: 'chase', duration: Infinity }
];
let waveIndex = 0;
let waveTimer = 0;

let pacmanSpeedTimer = 0;
let pacmanPhase = 0;
let ghostFreeze = 0;
let modalTimer = null;

let map = [];
let mapCols = 0;
let mapRows = 0;
let reachableEmptyTiles = [];
let pSpawn = { c: 14, r: 23 };
let ghostPenBounds = null;
let ghostGateExit = null;
let ghostPenCenter = null;

// MAP DATA
// 0: Pellet, 1: Wall, 2: Empty, 3: Power Pellet, 4: Ghost Gate
const mapDesktop = [
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,1,1,1,1,0,1,1,1,1,1,0,1,1,0,1,1,1,1,1,0,1,1,1,1,0,1],
  [1,3,1,1,1,1,0,1,1,1,1,1,0,1,1,0,1,1,1,1,1,0,1,1,1,1,3,1],
  [1,0,1,1,1,1,0,1,1,1,1,1,0,1,1,0,1,1,1,1,1,0,1,1,1,1,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,1,1,1,1,0,1,1,0,1,1,1,1,1,1,1,1,0,1,1,0,1,1,1,1,0,1],
  [1,0,1,1,1,1,0,1,1,0,1,1,1,1,1,1,1,1,0,1,1,0,1,1,1,1,0,1],
  [1,0,0,0,0,0,0,1,1,0,0,0,0,1,1,0,0,0,0,1,1,0,0,0,0,0,0,1],
  [1,1,1,1,1,1,0,1,1,1,1,1,2,1,1,2,1,1,1,1,1,0,1,1,1,1,1,1],
  [2,2,2,2,2,1,0,1,1,2,2,2,2,2,2,2,2,2,2,1,1,0,1,2,2,2,2,2],
  [2,2,2,2,2,1,0,1,1,2,1,1,1,4,4,1,1,1,2,1,1,0,1,2,2,2,2,2],
  [1,1,1,1,1,1,0,1,1,2,1,2,2,2,2,2,2,1,2,1,1,0,1,1,1,1,1,1],
  [2,2,2,2,2,2,0,2,2,2,1,2,2,2,2,2,2,1,2,2,2,0,2,2,2,2,2,2],
  [1,1,1,1,1,1,0,1,1,2,1,1,1,1,1,1,1,1,2,1,1,0,1,1,1,1,1,1],
  [2,2,2,2,2,1,0,1,1,2,2,2,2,2,2,2,2,2,2,1,1,0,1,2,2,2,2,2],
  [1,1,1,1,1,1,0,1,1,2,1,1,1,1,1,1,1,1,2,1,1,0,1,1,1,1,1,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,1,1,1,1,0,1,1,1,1,1,0,1,1,0,1,1,1,1,1,0,1,1,1,1,0,1],
  [1,3,0,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,0,0,3,1],
  [1,1,1,0,1,1,0,1,1,0,1,1,1,1,1,1,1,1,0,1,1,0,1,1,0,1,1,1],
  [1,0,0,0,0,0,0,1,1,0,0,0,0,1,1,0,0,0,0,1,1,0,0,0,0,0,0,1],
  [1,0,1,1,1,1,1,1,1,1,1,1,0,1,1,0,1,1,1,1,1,1,1,1,1,1,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]
];

const mapBossDesktop = [
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  [1,3,0,0,0,0,0,0,0,0,0,0,0,1,1,0,0,0,0,0,0,0,0,0,0,0,3,1],
  [1,0,1,1,1,1,0,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,1,1,1,1,0,1],
  [1,0,1,1,1,1,0,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,1,1,1,1,0,1],
  [1,0,0,0,0,0,0,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,0,0,0,0,0,1],
  [1,0,1,1,1,1,0,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,1,1,1,1,0,1],
  [1,0,1,1,1,1,0,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,1,1,1,1,0,1],
  [1,0,0,0,0,0,0,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,0,0,0,0,0,1],
  [1,1,1,1,1,1,0,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,1,1,1,1,1,1],
  [2,2,2,2,2,1,0,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,1,2,2,2,2,2],
  [1,1,1,1,1,1,0,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,1,1,1,1,1,1],
  [1,0,0,0,0,0,0,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,0,0,0,0,0,1],
  [1,0,1,1,1,1,0,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,1,1,1,1,0,1],
  [1,0,1,1,1,1,0,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,1,1,1,1,0,1],
  [1,0,0,0,0,0,0,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,0,0,0,0,0,1],
  [1,0,1,1,1,1,0,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,1,1,1,1,0,1],
  [1,0,1,1,1,1,0,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,1,1,1,1,0,1],
  [1,3,0,0,0,0,0,2,2,2,2,2,2,1,1,2,2,2,2,2,2,0,0,0,0,0,3,1],
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]
];

const mapMobile = [
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  [1,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,1],
  [1,3,0,0,0,1,1,1,0,1,0,1,1,1,0,0,0,3,1],
  [1,0,0,0,0,1,1,1,0,1,0,1,1,1,0,0,0,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,0,0,0,0,0,0,1,1,2,1,1,0,0,0,0,0,0,1],
  [1,0,0,0,0,1,0,0,0,2,0,0,0,1,0,0,0,0,1],
  [1,1,1,1,0,1,1,1,2,1,2,1,1,1,0,1,1,1,1],
  [2,2,2,1,0,1,2,2,2,2,2,2,2,1,0,1,2,2,2],
  [1,1,1,1,0,1,2,1,1,4,1,1,2,1,0,1,1,1,1],
  [2,2,2,2,0,2,2,1,2,2,2,1,2,2,0,2,2,2,2],
  [1,1,1,1,0,1,2,1,1,1,1,1,2,1,0,1,1,1,1],
  [2,2,2,1,0,1,2,2,2,2,2,2,2,1,0,1,2,2,2],
  [1,1,1,1,0,1,2,1,1,1,1,1,2,1,0,1,1,1,1],
  [1,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,1],
  [1,0,0,0,0,1,1,1,0,1,0,1,1,1,0,0,0,0,1],
  [1,3,0,1,0,0,0,0,0,0,0,0,0,0,0,1,0,3,1],
  [1,0,0,0,0,1,0,1,1,1,1,1,0,1,0,0,0,0,1],
  [1,0,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0,0,1],
  [1,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]
];

const mapBossMobile = [
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  [1,3,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,3,1],
  [1,0,1,1,0,2,2,2,2,2,2,2,2,2,0,1,1,0,1],
  [1,0,1,1,0,2,2,2,2,2,2,2,2,2,0,1,1,0,1],
  [1,0,0,0,0,2,2,2,2,2,2,2,2,2,0,0,0,0,1],
  [1,0,1,1,0,2,2,2,2,2,2,2,2,2,0,1,1,0,1],
  [1,0,1,1,0,2,2,2,2,2,2,2,2,2,0,1,1,0,1],
  [1,0,0,0,0,2,2,2,2,2,2,2,2,2,0,0,0,0,1],
  [1,0,1,1,0,2,2,2,2,2,2,2,2,2,0,1,1,0,1],
  [1,0,1,1,0,2,2,2,2,2,2,2,2,2,0,1,1,0,1],
  [1,0,0,0,0,2,2,2,2,2,2,2,2,2,0,0,0,0,1],
  [1,0,1,1,0,2,2,2,2,2,2,2,2,2,0,1,1,0,1],
  [1,0,1,1,0,2,2,2,2,2,2,2,2,2,0,1,1,0,1],
  [1,0,0,0,0,2,2,2,2,2,2,2,2,2,0,0,0,0,1],
  [1,0,1,1,0,2,2,2,2,2,2,2,2,2,0,1,1,0,1],
  [1,0,1,1,0,2,2,2,2,2,2,2,2,2,0,1,1,0,1],
  [1,3,0,0,0,2,2,2,2,2,2,2,2,2,0,0,0,3,1],
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]
];

// Lazy Audio (avoids autoplay warnings before first user gesture)
var pacmanAudioCtx = null;
function getPacmanAudioCtx() {
    if (window._finixxMuted) return null;
    if (!pacmanAudioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) pacmanAudioCtx = new AudioCtx();
    }
    if (pacmanAudioCtx && pacmanAudioCtx.state === 'suspended') {
        pacmanAudioCtx.resume().catch(() => {});
    }
    return pacmanAudioCtx;
}

function playTone(freq, type, duration, vol) {
    const actx = getPacmanAudioCtx();
    if (!actx) return;
    try {
        let osc = actx.createOscillator();
        let gain = actx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, actx.currentTime);
        gain.gain.setValueAtTime(vol, actx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.005, actx.currentTime + duration);
        osc.connect(gain);
        gain.connect(actx.destination);
        osc.start();
        osc.stop(actx.currentTime + duration);
    } catch (e) {}
}

let eatToneToggle = false;
function playEat() {
    eatToneToggle = !eatToneToggle;
    playTone(eatToneToggle ? 440 : 580, 'triangle', 0.08, 0.045);
}
function playGhostEat() { playTone(820, 'square', 0.25, 0.09); }
function playPower() { playTone(320, 'sine', 0.4, 0.09); }
function playFruitSound() { playTone(740, 'sine', 0.2, 0.09); }
function playDie() { playTone(160, 'sawtooth', 0.8, 0.16); }
function playBossHit() { playTone(210, 'sawtooth', 0.35, 0.16); }
function playBossDie() { playTone(110, 'sawtooth', 1.4, 0.22); }

function getBaseTileSpeed() {
    return TILE_SIZE * 0.115;
}

function isHorizontalTunnelRow(r) {
    return map[r] && map[r][0] !== 1 && map[r][mapCols - 1] !== 1 &&
           map[r][1] !== 1 && map[r][mapCols - 2] !== 1;
}

function isInsideInnerMaze(c, r) {
    return c >= 1 && c <= mapCols - 2 && r >= 1 && r <= mapRows - 2;
}

// Classes
class Entity {
    constructor(c, r, speed) {
        this.x = c * TILE_SIZE + TILE_SIZE / 2;
        this.y = r * TILE_SIZE + TILE_SIZE / 2;
        this.vx = 0;
        this.vy = 0;
        this.speed = speed;
        this.nextDir = null;
        this.nextDirTimer = 0;
        this.radius = Math.max(3, TILE_SIZE / 2 - 2);
    }

    getGridPos() {
        return {
            c: Math.max(0, Math.min(mapCols - 1, Math.floor(this.x / TILE_SIZE))),
            r: Math.max(0, Math.min(mapRows - 1, Math.floor(this.y / TILE_SIZE)))
        };
    }

    centerDist() {
        let gp = this.getGridPos();
        let cx = gp.c * TILE_SIZE + TILE_SIZE / 2;
        let cy = gp.r * TILE_SIZE + TILE_SIZE / 2;
        return Math.abs(this.x - cx) + Math.abs(this.y - cy);
    }

    canMove(vx, vy, isPhasing, allowGate = false) {
        let gp = this.getGridPos();
        let nc = gp.c + vx;
        let nr = gp.r + vy;

        // Horizontal wrap strictly on open tunnel rows
        if (nc < 0 || nc >= mapCols) {
            if (vy === 0 && isHorizontalTunnelRow(gp.r)) {
                return true;
            }
            return false;
        }
        if (nr < 0 || nr >= mapRows) return false;

        if (isPhasing) {
            return isInsideInnerMaze(nc, nr);
        }

        const tile = map[nr][nc];
        if (tile === 4) {
            if (allowGate) return true;
            if (this !== pacman) {
                return isInsideGhostPen(gp.c, gp.r) || vy < 0 || this.state === 'eaten';
            }
            return false;
        }
        return tile !== 1;
    }

    move(dt, isPhasing = false, allowGate = false) {
        const step = Math.min(this.speed * dt, TILE_SIZE * 0.42);
        const turnWindow = Math.max(step * 1.15, 1.5);

        if (this.nextDir) {
            if (this.nextDir.vx === this.vx && this.nextDir.vy === this.vy) {
                this.nextDir = null;
                this.nextDirTimer = 0;
            } else if (
                (this.vx !== 0 || this.vy !== 0) &&
                this.nextDir.vx === -this.vx &&
                this.nextDir.vy === -this.vy &&
                this.canMove(this.nextDir.vx, this.nextDir.vy, isPhasing, allowGate)
            ) {
                // Instant 180-degree mid-corridor reversal
                this.vx = this.nextDir.vx;
                this.vy = this.nextDir.vy;
                this.nextDir = null;
                this.nextDirTimer = 0;
            } else if (this.centerDist() <= turnWindow || (this.vx === 0 && this.vy === 0)) {
                if (this.canMove(this.nextDir.vx, this.nextDir.vy, isPhasing, allowGate)) {
                    let gp = this.getGridPos();
                    this.x = gp.c * TILE_SIZE + TILE_SIZE / 2;
                    this.y = gp.r * TILE_SIZE + TILE_SIZE / 2;
                    this.vx = this.nextDir.vx;
                    this.vy = this.nextDir.vy;
                    this.nextDir = null;
                    this.nextDirTimer = 0;
                }
            }
        }

        // Stop cleanly at walls when reaching tile center
        if (this.centerDist() <= turnWindow && (this.vx !== 0 || this.vy !== 0)) {
            if (!this.canMove(this.vx, this.vy, isPhasing, allowGate)) {
                let gp = this.getGridPos();
                this.x = gp.c * TILE_SIZE + TILE_SIZE / 2;
                this.y = gp.r * TILE_SIZE + TILE_SIZE / 2;
                this.vx = 0;
                this.vy = 0;
            }
        }

        this.x += this.vx * step;
        this.y += this.vy * step;

        // Horizontal side tunnel wrap
        const gp = this.getGridPos();
        if (isHorizontalTunnelRow(gp.r)) {
            if (this.x < 0) this.x += mapCols * TILE_SIZE;
            else if (this.x >= mapCols * TILE_SIZE) this.x -= mapCols * TILE_SIZE;
        } else {
            this.x = Math.max(TILE_SIZE / 2, Math.min(mapCols * TILE_SIZE - TILE_SIZE / 2, this.x));
        }
        this.y = Math.max(TILE_SIZE / 2, Math.min(mapRows * TILE_SIZE - TILE_SIZE / 2, this.y));
    }
}

class BossGhost {
    constructor(c, r) {
        this.x = c * TILE_SIZE + TILE_SIZE / 2;
        this.y = r * TILE_SIZE + TILE_SIZE / 2;
        this.vx = 1;
        this.vy = 0.6;
        this.speed = getBaseTileSpeed() * 0.55;
        this.health = 4;
        this.radius = TILE_SIZE * 1.8;
        this.color = '#aa00ff';
        this.frightened = 0;
    }

    move(dt) {
        this.speed = getBaseTileSpeed() * 0.55;
        this.x += this.vx * this.speed * dt;
        this.y += this.vy * this.speed * dt;

        const minX = TILE_SIZE * 6;
        const maxX = canvas.width - TILE_SIZE * 6;
        const minY = TILE_SIZE * 2;
        const maxY = canvas.height - TILE_SIZE * 4;
        if (this.x < minX) { this.x = minX; this.vx = Math.abs(this.vx); }
        if (this.x > maxX) { this.x = maxX; this.vx = -Math.abs(this.vx); }
        if (this.y < minY) { this.y = minY; this.vy = Math.abs(this.vy); }
        if (this.y > maxY) { this.y = maxY; this.vy = -Math.abs(this.vy); }

        if (Math.random() < 0.015 * dt) {
            this.vx += (Math.random() - 0.5);
            this.vy += (Math.random() - 0.5);
            let mag = Math.hypot(this.vx, this.vy) || 1;
            this.vx /= mag;
            this.vy /= mag;
        }
    }
}

let pacman;

function computeGhostPenInfo() {
    let gateCells = [];
    for (let r = 0; r < mapRows; r++) {
        for (let c = 0; c < mapCols; c++) {
            if (map[r][c] === 4) gateCells.push({ r, c });
        }
    }
    if (gateCells.length === 0) {
        ghostPenBounds = null;
        ghostGateExit = null;
        ghostPenCenter = null;
        return;
    }
    const gateRow = gateCells[0].r;
    const gateCol = gateCells[Math.floor(gateCells.length / 2)].c;
    ghostGateExit = { c: gateCol, r: Math.max(1, gateRow - 1) };
    ghostPenCenter = { c: gateCol, r: Math.min(mapRows - 2, gateRow + 1) };
    ghostPenBounds = {
        minR: gateRow,
        maxR: gateRow + 2,
        minC: Math.min(...gateCells.map(g => g.c)) - 2,
        maxC: Math.max(...gateCells.map(g => g.c)) + 2
    };
}

function isInsideGhostPen(c, r) {
    if (!ghostPenBounds) return false;
    return r >= ghostPenBounds.minR && r <= ghostPenBounds.maxR &&
           c >= ghostPenBounds.minC && c <= ghostPenBounds.maxC;
}

function findOpenSpawn(preferredC, preferredR) {
    if (map[preferredR] && (map[preferredR][preferredC] === 0 || map[preferredR][preferredC] === 2)) {
        return { c: preferredC, r: preferredR };
    }
    for (let radius = 1; radius < Math.max(mapRows, mapCols); radius++) {
        for (let dr = -radius; dr <= radius; dr++) {
            for (let dc = -radius; dc <= radius; dc++) {
                let nr = preferredR + dr;
                let nc = preferredC + dc;
                if (nr > 0 && nr < mapRows - 1 && nc > 0 && nc < mapCols - 1) {
                    if (map[nr][nc] === 0 || map[nr][nc] === 2) {
                        return { c: nc, r: nr };
                    }
                }
            }
        }
    }
    return { c: 1, r: 1 };
}

function computeReachableTiles(startC, startR) {
    const visited = Array.from({ length: mapRows }, () => Array(mapCols).fill(false));
    const queue = [{ c: startC, r: startR }];
    visited[startR][startC] = true;
    const emptyTiles = [];

    while (queue.length > 0) {
        const cur = queue.shift();
        if (map[cur.r][cur.c] === 2 && !isInsideGhostPen(cur.c, cur.r)) {
            emptyTiles.push({ c: cur.c, r: cur.r });
        }
        const dirs = [{ dc: 1, dr: 0 }, { dc: -1, dr: 0 }, { dc: 0, dr: 1 }, { dc: 0, dr: -1 }];
        for (let d of dirs) {
            let nc = cur.c + d.dc;
            let nr = cur.r + d.dr;
            if (nc < 0 || nc >= mapCols) {
                if (d.dr === 0 && isHorizontalTunnelRow(cur.r)) {
                    nc = nc < 0 ? mapCols - 1 : 0;
                } else {
                    continue;
                }
            }
            if (nr < 0 || nr >= mapRows) continue;
            if (!visited[nr][nc] && map[nr][nc] !== 1 && map[nr][nc] !== 4) {
                visited[nr][nc] = true;
                queue.push({ c: nc, r: nr });
            }
        }
    }
    return emptyTiles;
}

function computeTileSize() {
    let hudEl = document.querySelector('.pacman-hud');
    let padEl = document.getElementById('pacman-touch-pad');
    let hudH = hudEl ? hudEl.offsetHeight + 24 : 70;
    let padH = (padEl && padEl.offsetHeight > 0) ? padEl.offsetHeight + 14 : 0;
    let screenW = Math.max(200, window.innerWidth - 20);
    let screenH = Math.max(200, window.innerHeight - hudH - padH);
    let tileW = Math.floor(screenW / mapCols);
    let tileH = Math.floor(screenH / mapRows);
    let size = Math.min(tileW, tileH);
    return Math.max(10, Math.min(30, size));
}

function updateHUD() {
    if (score > bestScore) {
        bestScore = score;
        localStorage.setItem('highscore_pacman', String(bestScore));
    }
    if (scoreEl) scoreEl.innerText = score;
    if (bestScoreEl) bestScoreEl.innerText = bestScore;
    if (levelEl) levelEl.innerText = level;
    if (livesEl) {
        livesEl.innerHTML = '';
        for (let i = 0; i < Math.max(0, lives); i++) {
            const icon = document.createElement('span');
            icon.className = 'life-icon';
            livesEl.appendChild(icon);
        }
    }
}

function spawnGhostsForRound() {
    ghosts = [];
    if (isBossRound) {
        boss = new BossGhost(Math.floor(mapCols / 2), Math.floor(mapRows / 2));
        return;
    }
    boss = null;

    const specs = [
        { color: '#ff0000', type: 'chaser', corner: { c: mapCols - 2, r: 1 }, delay: 0, offsetC: 0, offsetR: -1 },
        { color: '#ffb8ff', type: 'ambusher', corner: { c: 1, r: 1 }, delay: 90, offsetC: 0, offsetR: 0 },
        { color: '#00ffff', type: 'flanker', corner: { c: mapCols - 2, r: mapRows - 2 }, delay: 180, offsetC: -1, offsetR: 0 },
        { color: '#ffb852', type: 'wanderer', corner: { c: 1, r: mapRows - 2 }, delay: 270, offsetC: 1, offsetR: 0 },
        { color: '#00ff66', type: 'glitch', corner: { c: Math.floor(mapCols / 2), r: 1 }, delay: 360, offsetC: 0, offsetR: 0 }
    ];
    const centerC = ghostPenCenter ? ghostPenCenter.c : Math.floor(mapCols / 2);
    const centerR = ghostPenCenter ? ghostPenCenter.r : Math.floor(mapRows / 2) - 1;
    const baseGhostSpeed = getBaseTileSpeed() * (0.9 + Math.min(0.25, (level - 1) * 0.04));

    specs.forEach((s, idx) => {
        const sc = idx === 0 && ghostGateExit ? ghostGateExit.c : Math.max(1, Math.min(mapCols - 2, centerC + s.offsetC));
        const sr = idx === 0 && ghostGateExit ? ghostGateExit.r : Math.max(1, Math.min(mapRows - 2, centerR + s.offsetR));
        let g = new Entity(sc, sr, baseGhostSpeed);
        g.color = s.color;
        g.type = s.type;
        g.scatterCorner = s.corner;
        g.baseSpeed = baseGhostSpeed;
        g.frightened = 0;
        g.state = idx === 0 ? 'active' : 'pen';
        g.penTimer = s.delay;
        g.lastDecisionTile = null;
        if (idx === 0) g.vx = -1;
        ghosts.push(g);
    });
}

function resetPositionsAfterDeath() {
    pacman = new Entity(pSpawn.c, pSpawn.r, getBaseTileSpeed());
    pacmanSpeedTimer = 0;
    pacmanPhase = 0;
    ghostFreeze = 0;
    combo = 0;
    waveIndex = 0;
    waveTimer = 0;
    powerups = [];
    bonusFruit = null;
    spawnGhostsForRound();
    readyTimer = 75;
    deathTimer = 0;
}

function initGame() {
    if (modalTimer) {
        clearTimeout(modalTimer);
        modalTimer = null;
    }
    isVertical = window.innerHeight > window.innerWidth;
    isBossRound = (level % 3 === 0);

    let baseMap = isBossRound
        ? (isVertical ? mapBossMobile : mapBossDesktop)
        : (isVertical ? mapMobile : mapDesktop);

    map = baseMap.map(row => [...row]);
    mapRows = map.length;
    mapCols = map[0].length;
    computeGhostPenInfo();

    TILE_SIZE = computeTileSize();
    canvas.width = mapCols * TILE_SIZE;
    canvas.height = mapRows * TILE_SIZE;

    pSpawn = findOpenSpawn(Math.floor(mapCols / 2), isBossRound ? mapRows - 3 : mapRows - 2);
    if (map[pSpawn.r][pSpawn.c] === 0) {
        map[pSpawn.r][pSpawn.c] = 2;
    }

    // Count pellets and discover reachable tiles for safe powerup spawning
    totalLevelPellets = 0;
    for (let r = 0; r < mapRows; r++) {
        for (let c = 0; c < mapCols; c++) {
            if (map[r][c] === 0 || map[r][c] === 3) totalLevelPellets++;
        }
    }
    eatenPellets = 0;
    fruitSpawnThresholds = isBossRound ? [] : [Math.floor(totalLevelPellets * 0.35), Math.floor(totalLevelPellets * 0.72)];
    reachableEmptyTiles = computeReachableTiles(pSpawn.c, pSpawn.r);

    pacman = new Entity(pSpawn.c, pSpawn.r, getBaseTileSpeed());
    pacmanSpeedTimer = 0;
    pacmanPhase = 0;
    ghostFreeze = 0;
    combo = 0;
    waveIndex = 0;
    waveTimer = 0;

    powerups = [];
    bonusFruit = null;
    particles = [];
    floatingTexts = [];
    gameOver = false;
    gameWon = false;
    deathTimer = 0;
    readyTimer = 75;

    spawnGhostsForRound();
    if (isBossRound) {
        floatingTexts.push({ x: canvas.width / 2, y: canvas.height / 2 + TILE_SIZE * 2, text: "BOSS ROUND! EAT 4 POWER PELLETS!", life: 160, color: '#ff0000' });
    }
    updateHUD();
}

function handleHeldInput() {
    for (let code in DIR_BY_KEY) {
        if (keys[code]) {
            queueDirection(DIR_BY_KEY[code]);
        }
    }
}

function spawnRandomPowerup() {
    if (isBossRound || Math.random() > 0.005 || powerups.length >= 2) return;
    if (reachableEmptyTiles.length === 0) return;

    const candidates = reachableEmptyTiles.filter(t =>
        map[t.r][t.c] === 2 &&
        !powerups.some(p => p.c === t.c && p.r === t.r) &&
        !(bonusFruit && bonusFruit.c === t.c && bonusFruit.r === t.r)
    );
    if (candidates.length === 0) return;

    const spot = candidates[Math.floor(Math.random() * candidates.length)];
    const types = ['freeze', 'speed', 'phase'];
    const type = types[Math.floor(Math.random() * types.length)];
    powerups.push({ c: spot.c, r: spot.r, type: type, life: 600 });
}

function maybeSpawnBonusFruit() {
    if (isBossRound || bonusFruit || fruitSpawnThresholds.length === 0) return;
    if (eatenPellets >= fruitSpawnThresholds[0]) {
        fruitSpawnThresholds.shift();
        const fruitTable = [
            { label: 'CHERRY', color: '#ff0146', pts: 100 },
            { label: 'BERRY', color: '#ff55aa', pts: 300 },
            { label: 'PEACH', color: '#ffb852', pts: 500 },
            { label: 'APPLE', color: '#00ff66', pts: 700 }
        ];
        const f = fruitTable[Math.min(level - 1, fruitTable.length - 1)];
        bonusFruit = { c: pSpawn.c, r: pSpawn.r, life: 540, ...f };
    }
}

function wrappedDistSq(c1, r1, c2, r2) {
    let dc = Math.abs(c1 - c2);
    if (isHorizontalTunnelRow(r1) || isHorizontalTunnelRow(r2)) {
        dc = Math.min(dc, mapCols - dc);
    }
    let dr = r1 - r2;
    return dc * dc + dr * dr;
}

function getGhostTargetTile(g) {
    if (g.state === 'eaten') {
        return ghostPenCenter || { c: Math.floor(mapCols / 2), r: Math.floor(mapRows / 2) - 1 };
    }
    if (g.state === 'pen' || isInsideGhostPen(g.getGridPos().c, g.getGridPos().r)) {
        return ghostGateExit || { c: Math.floor(mapCols / 2), r: Math.floor(mapRows / 2) - 2 };
    }

    const pPos = pacman.getGridPos();
    const currentWave = WAVE_SCHEDULE[waveIndex];
    if (currentWave.mode === 'scatter') {
        return g.scatterCorner;
    }

    if (g.type === 'ambusher') {
        return {
            c: Math.max(1, Math.min(mapCols - 2, pPos.c + pacman.vx * 4)),
            r: Math.max(1, Math.min(mapRows - 2, pPos.r + pacman.vy * 4))
        };
    }
    if (g.type === 'flanker' && ghosts[0]) {
        const aheadC = pPos.c + pacman.vx * 2;
        const aheadR = pPos.r + pacman.vy * 2;
        const bPos = ghosts[0].getGridPos();
        return {
            c: Math.max(1, Math.min(mapCols - 2, 2 * aheadC - bPos.c)),
            r: Math.max(1, Math.min(mapRows - 2, 2 * aheadR - bPos.r))
        };
    }
    if (g.type === 'wanderer') {
        const gPos = g.getGridPos();
        if (wrappedDistSq(gPos.c, gPos.r, pPos.c, pPos.r) <= 64) {
            return g.scatterCorner;
        }
    }
    return pPos;
}

function triggerPacmanDeath() {
    playDie();
    deathTimer = 55;
    screenShake = 18;
    lives--;
    updateHUD();
}

function checkBonusLife() {
    if (!bonusLifeAwarded && score >= 10000) {
        bonusLifeAwarded = true;
        lives = Math.min(5, lives + 1);
        playFruitSound();
        floatingTexts.push({ x: pacman.x, y: pacman.y - 12, text: "+1UP!", life: 90, color: '#00ff66' });
        updateHUD();
    }
}

function togglePause(force) {
    if (!gameStarted || gameOver || gameWon) return;
    isPaused = force !== undefined ? force : !isPaused;
    const pm = document.getElementById('pause-modal');
    if (pm) pm.style.display = isPaused ? 'flex' : 'none';
}

function update(dt) {
    if (!gameStarted || isPaused || gameOver || gameWon) return;
    frameNo++;

    // Particle and floating text updates even during pauses
    particles.forEach(p => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
    });
    particles = particles.filter(p => p.life > 0);

    floatingTexts.forEach(ft => {
        ft.y -= 0.5 * dt;
        ft.life -= dt;
    });
    floatingTexts = floatingTexts.filter(ft => ft.life > 0);
    if (screenShake > 0) screenShake = Math.max(0, screenShake - dt);

    if (readyTimer > 0) {
        readyTimer = Math.max(0, readyTimer - dt);
        return;
    }

    if (deathTimer > 0) {
        deathTimer = Math.max(0, deathTimer - dt);
        if (deathTimer <= 0) {
            if (lives <= 0) {
                gameOver = true;
                showModal();
            } else {
                resetPositionsAfterDeath();
            }
        }
        return;
    }

    handleHeldInput();
    if (pacman.nextDir && pacman.nextDirTimer > 0) {
        pacman.nextDirTimer -= dt;
        if (pacman.nextDirTimer <= 0) {
            pacman.nextDir = null;
        }
    }

    // Powerup & Scatter/Chase timers
    if (ghostFreeze > 0) ghostFreeze = Math.max(0, ghostFreeze - dt);
    if (pacmanSpeedTimer > 0) {
        pacmanSpeedTimer = Math.max(0, pacmanSpeedTimer - dt);
        pacman.speed = getBaseTileSpeed() * 1.65;
    } else {
        pacman.speed = getBaseTileSpeed();
    }

    let gpBeforeMove = pacman.getGridPos();
    let inSolidTile = map[gpBeforeMove.r] && (map[gpBeforeMove.r][gpBeforeMove.c] === 1 || map[gpBeforeMove.r][gpBeforeMove.c] === 4);
    if (pacmanPhase > 1 || (pacmanPhase === 1 && !inSolidTile)) {
        pacmanPhase = Math.max(0, pacmanPhase - dt);
    }

    pacman.move(dt, pacmanPhase > 0, false);

    // Scatter / Chase wave progression (paused while ghosts are frightened)
    const anyFrightened = ghosts.some(g => g.frightened > 0);
    if (!isBossRound && !anyFrightened && WAVE_SCHEDULE[waveIndex].duration !== Infinity) {
        waveTimer += dt;
        if (waveTimer >= WAVE_SCHEDULE[waveIndex].duration) {
            waveTimer = 0;
            waveIndex = Math.min(WAVE_SCHEDULE.length - 1, waveIndex + 1);
            ghosts.forEach(g => {
                if (g.state === 'active' && g.frightened <= 0 && !isInsideGhostPen(g.getGridPos().c, g.getGridPos().r)) {
                    g.vx *= -1;
                    g.vy *= -1;
                    g.lastDecisionTile = null;
                }
            });
        }
    }
    if (!anyFrightened) {
        combo = 0;
    }

    spawnRandomPowerup();
    powerups.forEach(p => p.life -= dt);
    powerups = powerups.filter(p => p.life > 0);

    if (bonusFruit) {
        bonusFruit.life -= dt;
        if (bonusFruit.life <= 0) bonusFruit = null;
    }

    // Eat pellet / Power pellet
    let gp = pacman.getGridPos();
    if (map[gp.r] && map[gp.r][gp.c] === 0) {
        map[gp.r][gp.c] = 2;
        score += 10;
        eatenPellets++;
        if (!reachableEmptyTiles.some(t => t.c === gp.c && t.r === gp.r) && !isInsideGhostPen(gp.c, gp.r)) {
            reachableEmptyTiles.push({ c: gp.c, r: gp.r });
        }
        playEat();
        maybeSpawnBonusFruit();
        checkBonusLife();
    } else if (map[gp.r] && map[gp.r][gp.c] === 3) {
        map[gp.r][gp.c] = 2;
        score += 50;
        eatenPellets++;
        playPower();
        checkBonusLife();
        if (isBossRound && boss) {
            boss.health--;
            boss.frightened = 120;
            playBossHit();
            screenShake = 25;
            if (boss.health <= 0) {
                score += 5000;
                checkBonusLife();
                playBossDie();
                for (let i = 0; i < 80; i++) {
                    particles.push({
                        x: boss.x, y: boss.y,
                        vx: (Math.random() - 0.5) * 16, vy: (Math.random() - 0.5) * 16,
                        life: 50 + Math.random() * 30,
                        color: boss.color
                    });
                }
                floatingTexts.push({ x: boss.x, y: boss.y, text: "BOSS DEFEATED!", life: 120, color: '#00ff66' });
                boss = null;
            }
        } else {
            const frightFrames = Math.max(180, 420 - (level - 1) * 35);
            ghosts.forEach(g => {
                if (g.state !== 'eaten') {
                    g.frightened = frightFrames;
                    if (g.state === 'active' && !isInsideGhostPen(g.getGridPos().c, g.getGridPos().r)) {
                        // Reverse immediately if opposing direction is open
                        if (g.canMove(-g.vx, -g.vy, false)) {
                            g.vx = -g.vx;
                            g.vy = -g.vy;
                            g.lastDecisionTile = null;
                        }
                    }
                }
            });
        }
        combo = 0;
    }

    // Collect Bonus Fruit
    if (bonusFruit && gp.c === bonusFruit.c && gp.r === bonusFruit.r) {
        score += bonusFruit.pts;
        checkBonusLife();
        playFruitSound();
        floatingTexts.push({ x: pacman.x, y: pacman.y - 8, text: `+${bonusFruit.pts}`, life: 70, color: bonusFruit.color });
        bonusFruit = null;
    }

    // Collect Powerups
    for (let i = powerups.length - 1; i >= 0; i--) {
        let p = powerups[i];
        if (gp.c === p.c && gp.r === p.r) {
            playPower();
            if (p.type === 'freeze') {
                ghostFreeze = 300;
                floatingTexts.push({ x: pacman.x, y: pacman.y, text: "FREEZE!", life: 60, color: '#00ffff' });
            } else if (p.type === 'speed') {
                pacmanSpeedTimer = 300;
                floatingTexts.push({ x: pacman.x, y: pacman.y, text: "SPEED!", life: 60, color: '#ff0146' });
            } else if (p.type === 'phase') {
                pacmanPhase = 300;
                floatingTexts.push({ x: pacman.x, y: pacman.y, text: "QUANTUM PHASE!", life: 60, color: '#ffb8ff' });
            }
            powerups.splice(i, 1);
        }
    }

    // Boss Round Logic
    if (isBossRound && boss) {
        if (boss.frightened > 0) boss.frightened = Math.max(0, boss.frightened - dt);
        else boss.move(dt);

        let dist = Math.hypot(pacman.x - boss.x, pacman.y - boss.y);
        if (dist < (pacman.radius + boss.radius * 0.85) && pacmanPhase <= 0) {
            triggerPacmanDeath();
            return;
        }
    }

    // Ghost Logic
    if (!isBossRound) {
        ghosts.forEach(g => {
            if (g.state === 'pen') {
                g.penTimer -= dt;
                if (g.penTimer <= 0) {
                    g.state = 'active';
                    g.lastDecisionTile = null;
                } else {
                    return;
                }
            }

            if (ghostFreeze > 0 && g.state !== 'eaten') return;

            if (g.frightened > 0) {
                g.frightened = Math.max(0, g.frightened - dt);
            }

            const gPos = g.getGridPos();
            const inPen = isInsideGhostPen(gPos.c, gPos.r);
            if (g.state === 'eaten' && inPen && ghostPenCenter && gPos.c === ghostPenCenter.c && gPos.r === ghostPenCenter.r) {
                g.state = 'pen';
                g.penTimer = 25;
                g.frightened = 0;
                g.vx = 0;
                g.vy = 0;
                g.lastDecisionTile = null;
                return;
            }

            // Speed tuning: eaten eyes race back; tunnel slows ghosts; frightened slows ghosts
            if (g.state === 'eaten') {
                g.speed = g.baseSpeed * 1.85;
            } else if (g.frightened > 0) {
                g.speed = g.baseSpeed * 0.58;
            } else if (isHorizontalTunnelRow(gPos.r) && (gPos.c <= 4 || gPos.c >= mapCols - 5)) {
                g.speed = g.baseSpeed * 0.6;
            } else {
                g.speed = g.baseSpeed;
            }

            const tileKey = `${gPos.c}_${gPos.r}`;
            const decisionWindow = Math.max(g.speed * dt * 1.15, 1.5);
            if (g.lastDecisionTile !== tileKey && g.centerDist() <= decisionWindow) {
                g.lastDecisionTile = tileKey;
                let possibleDirs = [];
                const dirs = [{ vx: 0, vy: -1 }, { vx: 1, vy: 0 }, { vx: 0, vy: 1 }, { vx: -1, vy: 0 }];
                const allowGlitchPhase = g.type === 'glitch' && g.state === 'active' && g.frightened <= 0 && !inPen && Math.random() < 0.06;

                dirs.forEach(d => {
                    if (d.vx === -g.vx && d.vy === -g.vy && (g.vx !== 0 || g.vy !== 0)) return;
                    if (g.canMove(d.vx, d.vy, allowGlitchPhase, g.state === 'eaten')) {
                        possibleDirs.push(d);
                    }
                });

                // Dead-end fallback allows reversing
                if (possibleDirs.length === 0 && (g.vx !== 0 || g.vy !== 0)) {
                    if (g.canMove(-g.vx, -g.vy, false, g.state === 'eaten')) {
                        possibleDirs.push({ vx: -g.vx, vy: -g.vy });
                    }
                }

                if (possibleDirs.length > 0) {
                    let chosen = possibleDirs[Math.floor(Math.random() * possibleDirs.length)];

                    if (g.frightened > 0 && g.state === 'active' && !inPen) {
                        // Frightened ghosts actively flee from Pac-Man
                        const pPos = pacman.getGridPos();
                        let bestFleeDist = -1;
                        possibleDirs.forEach(d => {
                            let nc = (gPos.c + d.vx + mapCols) % mapCols;
                            let nr = gPos.r + d.vy;
                            let dist = wrappedDistSq(nc, nr, pPos.c, pPos.r);
                            if (dist > bestFleeDist) {
                                bestFleeDist = dist;
                                chosen = d;
                            }
                        });
                    } else {
                        const target = getGhostTargetTile(g);
                        let bestDist = Infinity;
                        possibleDirs.forEach(d => {
                            let nc = (gPos.c + d.vx + mapCols) % mapCols;
                            let nr = gPos.r + d.vy;
                            let dist = wrappedDistSq(nc, nr, target.c, target.r);
                            if (dist < bestDist) {
                                bestDist = dist;
                                chosen = d;
                            }
                        });
                    }
                    g.nextDir = chosen;
                }
            }

            const gInWall = map[gPos.r] && map[gPos.r][gPos.c] === 1;
            g.move(dt, g.type === 'glitch' && gInWall, g.state === 'eaten');

            // Collision with Pac-Man (fair sprite-touching radius)
            if (g.state === 'active') {
                let dist = Math.hypot(pacman.x - g.x, pacman.y - g.y);
                if (dist < TILE_SIZE * 0.65) {
                    if (g.frightened > 0) {
                        combo++;
                        let pts = 100 * Math.pow(2, combo);
                        score += pts;
                        checkBonusLife();
                        playGhostEat();
                        screenShake = 8;
                        floatingTexts.push({ x: g.x, y: g.y, text: `+${pts}`, life: 60, color: '#00ffff' });
                        if (combo > 1) {
                            floatingTexts.push({ x: g.x, y: g.y - 18, text: `${combo}X CHOMP!`, life: 60, color: '#ffb8ff' });
                        }
                        for (let i = 0; i < 16; i++) {
                            particles.push({
                                x: g.x, y: g.y,
                                vx: (Math.random() - 0.5) * 8, vy: (Math.random() - 0.5) * 8,
                                life: 25 + Math.random() * 15,
                                color: g.color
                            });
                        }
                        g.state = 'eaten';
                        g.frightened = 0;
                        g.lastDecisionTile = null;
                    } else if (pacmanPhase <= 0) {
                        triggerPacmanDeath();
                    }
                }
            }
        });
    }

    updateHUD();

    // Check win condition
    let left = 0;
    for (let r = 0; r < mapRows; r++) {
        for (let c = 0; c < mapCols; c++) {
            if (map[r][c] === 0 || map[r][c] === 3) left++;
        }
    }

    if ((isBossRound && !boss) || (!isBossRound && left === 0)) {
        gameWon = true;
        modalTimer = setTimeout(showModal, 900);
    }
}

function draw() {
    ctx.save();

    if (screenShake > 0) {
        let dx = (Math.random() - 0.5) * screenShake;
        let dy = (Math.random() - 0.5) * screenShake;
        ctx.translate(dx, dy);
    }

    ctx.fillStyle = '#0e0c15';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw Map
    for (let r = 0; r < mapRows; r++) {
        for (let c = 0; c < mapCols; c++) {
            let x = c * TILE_SIZE;
            let y = r * TILE_SIZE;
            if (map[r][c] === 1) {
                ctx.fillStyle = '#282335';
                ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
                ctx.strokeStyle = '#3e3752';
                ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
            } else if (map[r][c] === 4) {
                ctx.fillStyle = '#dfc06f';
                ctx.fillRect(x, y + TILE_SIZE / 2 - 2, TILE_SIZE, 4);
            } else if (map[r][c] === 0) {
                ctx.fillStyle = '#dfc06f';
                ctx.beginPath();
                ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2, Math.max(2, TILE_SIZE * 0.14), 0, Math.PI * 2);
                ctx.fill();
            } else if (map[r][c] === 3) {
                ctx.fillStyle = '#dfc06f';
                ctx.beginPath();
                ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2, Math.max(4, TILE_SIZE * 0.3 + Math.sin(frameNo * 0.12) * 1.5), 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }

    // Draw Bonus Fruit
    if (bonusFruit) {
        let fx = bonusFruit.c * TILE_SIZE + TILE_SIZE / 2;
        let fy = bonusFruit.r * TILE_SIZE + TILE_SIZE / 2;
        ctx.fillStyle = bonusFruit.color;
        ctx.beginPath();
        ctx.arc(fx, fy + 2, TILE_SIZE * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#00ff66';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(fx, fy - 2);
        ctx.lineTo(fx + 3, fy - TILE_SIZE * 0.3);
        ctx.stroke();
    }

    // Draw Powerups
    powerups.forEach(p => {
        let x = p.c * TILE_SIZE + TILE_SIZE / 2;
        let y = p.r * TILE_SIZE + TILE_SIZE / 2;
        ctx.fillStyle = p.type === 'freeze' ? '#00ffff' : (p.type === 'speed' ? '#ff0146' : '#ffb8ff');
        const r = Math.max(5, TILE_SIZE * 0.35);
        ctx.beginPath();
        ctx.moveTo(x, y - r);
        ctx.lineTo(x + r, y);
        ctx.lineTo(x, y + r);
        ctx.lineTo(x - r, y);
        ctx.closePath();
        ctx.fill();
    });

    // Draw Particles
    particles.forEach(p => {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, 4, 4);
    });

    // Draw Pac-Man
    ctx.save();
    ctx.translate(pacman.x, pacman.y);
    if (deathTimer > 0) {
        const progress = 1 - deathTimer / 55;
        const shrinkAngle = Math.min(Math.PI - 0.05, progress * Math.PI);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = '#dfc06f';
        ctx.beginPath();
        ctx.arc(0, 0, pacman.radius * Math.max(0.15, 1 - progress * 0.6), shrinkAngle, Math.PI * 2 - shrinkAngle);
        ctx.lineTo(0, 0);
        ctx.fill();
    } else {
        let angle = 0;
        if (pacman.vx === 1) angle = 0;
        if (pacman.vx === -1) angle = Math.PI;
        if (pacman.vy === 1) angle = Math.PI / 2;
        if (pacman.vy === -1) angle = -Math.PI / 2;
        ctx.rotate(angle);

        let mouth = (pacman.vx === 0 && pacman.vy === 0) ? 0.25 : Math.abs(Math.sin(frameNo * 0.25)) * 0.6;
        ctx.fillStyle = '#dfc06f';
        if (pacmanPhase > 0) ctx.globalAlpha = 0.5;
        if (pacmanSpeedTimer > 0) {
            ctx.shadowBlur = 10;
            ctx.shadowColor = '#dfc06f';
        }
        ctx.beginPath();
        ctx.arc(0, 0, pacman.radius, mouth, Math.PI * 2 - mouth);
        ctx.lineTo(0, 0);
        ctx.fill();
    }
    ctx.restore();

    // Draw Boss
    if (isBossRound && boss) {
        ctx.save();
        ctx.translate(boss.x, boss.y);
        ctx.fillStyle = boss.frightened > 0 ? '#ff0146' : boss.color;

        ctx.beginPath();
        ctx.arc(0, -boss.radius / 2, boss.radius, Math.PI, 0);
        ctx.lineTo(boss.radius, boss.radius);
        ctx.lineTo(boss.radius / 3, boss.radius - 10);
        ctx.lineTo(-boss.radius / 3, boss.radius);
        ctx.lineTo(-boss.radius, boss.radius - 10);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(-10, -10, 8, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(10, -10, 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#000';
        ctx.beginPath(); ctx.arc(-10 + boss.vx * 3, -10 + boss.vy * 3, 4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(10 + boss.vx * 3, -10 + boss.vy * 3, 4, 0, Math.PI * 2); ctx.fill();
        ctx.restore();

        ctx.fillStyle = '#fff';
        ctx.fillRect(canvas.width / 2 - 50, 10, 100, 10);
        ctx.fillStyle = '#ff0146';
        ctx.fillRect(canvas.width / 2 - 50, 10, (boss.health / 4) * 100, 10);
    }

    // Draw Ghosts
    if (!isBossRound) {
        ghosts.forEach(g => {
            ctx.save();
            ctx.translate(g.x, g.y);

            if (g.state !== 'eaten') {
                if (g.frightened > 0) {
                    ctx.fillStyle = (g.frightened < 90 && Math.floor(frameNo / 8) % 2 === 0) ? '#ffffff' : '#0033ff';
                } else if (ghostFreeze > 0) {
                    ctx.fillStyle = '#00ffff';
                } else {
                    ctx.fillStyle = g.color;
                    if (g.type === 'glitch') {
                        ctx.globalAlpha = 0.75 + Math.sin(frameNo * 0.4) * 0.25;
                    }
                }

                ctx.beginPath();
                ctx.arc(0, -g.radius / 2, g.radius, Math.PI, 0);
                ctx.lineTo(g.radius, g.radius);
                ctx.lineTo(g.radius / 3, g.radius - 3);
                ctx.lineTo(-g.radius / 3, g.radius);
                ctx.lineTo(-g.radius, g.radius - 3);
                ctx.closePath();
                ctx.fill();
            }

            if (g.frightened <= 0 && ghostFreeze <= 0) {
                const eyeR = Math.max(2, g.radius * 0.34);
                const pupilR = Math.max(1, eyeR * 0.5);
                ctx.fillStyle = '#fff';
                ctx.beginPath(); ctx.arc(-eyeR, -2, eyeR, 0, Math.PI * 2); ctx.fill();
                ctx.beginPath(); ctx.arc(eyeR, -2, eyeR, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = g.state === 'eaten' ? '#0033ff' : '#000';
                ctx.beginPath(); ctx.arc(-eyeR + g.vx * 1.5, -2 + g.vy * 1.5, pupilR, 0, Math.PI * 2); ctx.fill();
                ctx.beginPath(); ctx.arc(eyeR + g.vx * 1.5, -2 + g.vy * 1.5, pupilR, 0, Math.PI * 2); ctx.fill();
            } else {
                ctx.fillStyle = '#ffb8ff';
                ctx.fillRect(-4, -2, 2, 2);
                ctx.fillRect(2, -2, 2, 2);
            }

            ctx.restore();
        });
    }

    // READY! Banner
    if (readyTimer > 0) {
        ctx.fillStyle = 'rgba(14, 12, 21, 0.75)';
        ctx.fillRect(canvas.width / 2 - 70, canvas.height / 2 - 20, 140, 36);
        ctx.fillStyle = '#dfc06f';
        ctx.font = `bold ${Math.max(16, Math.floor(TILE_SIZE * 1.05))}px "Jersey 10", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('READY!', canvas.width / 2, canvas.height / 2);
    }

    // Floating Texts
    ctx.font = 'bold 16px Poppins, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    floatingTexts.forEach(ft => {
        ctx.fillStyle = ft.color || '#fff';
        ctx.globalAlpha = Math.max(0, Math.min(1, ft.life / 60));
        ctx.fillText(ft.text, ft.x, ft.y);
    });
    ctx.globalAlpha = 1.0;

    ctx.restore();
}

function loop(now) {
    const dt = Math.min(2.0, Math.max(0.2, ((now || performance.now()) - lastFrameTime) / (1000 / 60)));
    lastFrameTime = now || performance.now();
    update(dt);
    draw();
    requestAnimationFrame(loop);
}

function showModal() {
    modalTimer = null;
    const btn = modal.querySelector('.modal-btn');
    if (gameWon) {
        if (btn) btn.innerText = "NEXT LEVEL";
        if (window.showGameModal) {
            window.showGameModal("YOU WIN! LEVEL CLEARED!", score);
        } else {
            modal.style.display = 'flex';
            modalTitle.innerText = "YOU WIN! LEVEL CLEARED!";
            modalScore.innerText = score;
        }
        modalTitle.style.color = '#00ff66';
    } else {
        if (btn) btn.innerText = "RESTART";
        if (window.showGameModal) {
            window.showGameModal("GAME OVER", score);
        } else {
            modal.style.display = 'flex';
            modalTitle.innerText = "GAME OVER";
            modalScore.innerText = score;
        }
        modalTitle.style.color = '#ff0146';
    }
}

window.restartGame = function() {
    modal.style.display = 'none';
    if (gameWon) {
        level++;
    } else {
        level = 1;
        score = 0;
        lives = 3;
        bonusLifeAwarded = false;
    }
    initGame();
};

// Proportionally rescale active board without wiping level progress on same-layout resize
window.addEventListener('resize', () => {
    const newVertical = window.innerHeight > window.innerWidth;
    if (newVertical !== isVertical) {
        initGame();
        return;
    }
    const oldTile = TILE_SIZE;
    const newTile = computeTileSize();
    if (newTile !== oldTile) {
        const scale = newTile / oldTile;
        TILE_SIZE = newTile;
        canvas.width = mapCols * TILE_SIZE;
        canvas.height = mapRows * TILE_SIZE;
        if (pacman) {
            pacman.x *= scale;
            pacman.y *= scale;
            pacman.radius = Math.max(3, TILE_SIZE / 2 - 2);
        }
        ghosts.forEach(g => {
            g.x *= scale;
            g.y *= scale;
            g.baseSpeed *= scale;
            g.radius = Math.max(3, TILE_SIZE / 2 - 2);
        });
        if (boss) {
            boss.x *= scale;
            boss.y *= scale;
            boss.radius = TILE_SIZE * 1.8;
        }
    }
});

// START
initGame();
const startModal = document.getElementById('start-modal');
document.getElementById('start-game-btn')?.addEventListener('click', () => {
    gameStarted = true;
    isPaused = false;
    if (startModal) startModal.style.display = 'none';
    lastFrameTime = performance.now();
});
document.getElementById('pause-btn')?.addEventListener('click', () => togglePause());
document.getElementById('resume-game-btn')?.addEventListener('click', () => togglePause(false));

const TOUCH_DIRS = {
    up: { vx: 0, vy: -1 },
    down: { vx: 0, vy: 1 },
    left: { vx: -1, vy: 0 },
    right: { vx: 1, vy: 0 }
};
document.querySelectorAll('#pacman-touch-pad .dpad-btn').forEach(btn => {
    const dir = TOUCH_DIRS[btn.getAttribute('data-dir')];
    if (!dir) return;
    const trigger = e => {
        e.preventDefault();
        queueDirection(dir);
    };
    btn.addEventListener('touchstart', trigger, { passive: false });
    btn.addEventListener('click', trigger);
});

lastFrameTime = performance.now();
requestAnimationFrame(loop);

