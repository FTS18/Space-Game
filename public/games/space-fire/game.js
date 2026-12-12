import {
    ASSETS,
    HIGHSCORE_STORAGE_KEY,
    NOVA_MAX_CHARGE,
    WEAPON_TIERS,
    WAVES_PER_LEVEL,
    getSectorTitle
} from './constants.js';
import {
    getWaveQuota,
    spawnPowerupDrop,
    spawnSectorBoss,
    spawnWaveGroup,
    updateEnemyBehavior
} from './entities.js';
import {
    boxesOverlap,
    fireWeaponForTier,
    getHitbox,
    registerKillCombo,
    upgradeWeaponTier
} from './combat.js';

const imgs = {};
Object.keys(ASSETS).forEach(key => {
    const img = new Image();
    img.src = ASSETS[key];
    imgs[key] = img;
});

let canvas = null;
let ctx = null;
let cw = 0;
let ch = 0;
let isVertical = false;
let rafId = null;
let lastFrameMs = 0;
let listenersBound = false;
let audioCtx = null;
let lastLaserSfxMs = 0;

const keys = {};
let pointerActive = false;
let targetX = 0;
let targetY = 0;

let stars = [[], [], []];
let playerBullets = [];
let enemyBullets = [];
let enemies = [];
let particles = [];
let powerups = [];
let floatingTexts = [];
let novaWaves = [];

const ship = {
    x: 0, y: 0, w: 80, h: 48,
    vx: 0, vy: 0,
    accel: 0.92, friction: 0.88, maxSpeed: 11.5,
    health: 5, maxHealth: 5,
    hasShield: false,
    invulnTimer: 0,
    weaponTier: 1,
    weaponTimer: 0,
    shotCooldownTimer: 0,
    hitboxInset: 0.22
};

const state = {
    started: false,
    paused: false,
    gameOver: false,
    level: 1,
    wave: 1,
    waveSpawned: 0,
    waveQuota: 8,
    spawnCooldown: 30,
    bossActive: false,
    bannerText: '',
    bannerSubText: '',
    bannerTimer: 0,
    score: 0,
    bestScore: loadBestScore(),
    kills: 0,
    comboCount: 0,
    comboMultiplier: 1,
    comboTimer: 0,
    novaCharge: NOVA_MAX_CHARGE,
    shakeTimer: 0,
    frameTick: 0
};

function loadBestScore() {
    try {
        return Math.max(0, parseInt(window.localStorage.getItem(HIGHSCORE_STORAGE_KEY) || '0', 10) || 0);
    } catch {
        return 0;
    }
}

function saveBestScore(val) {
    try {
        window.localStorage.setItem(HIGHSCORE_STORAGE_KEY, String(val));
    } catch {
        // Ignore storage quota restrictions
    }
}

// ==========================================================================
// Audio Synth (Respects parent Finixx mute toggle)
// ==========================================================================

function playExternalSound(fn) {
    if (window._finixxMuted || typeof fn !== 'function') return;
    try { fn(); } catch { /* Ignore */ }
}

function playSynthTone(freqStart, freqEnd, duration, type = 'triangle', vol = 0.06) {
    if (window._finixxMuted) return;
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtx) audioCtx = new AudioCtx();
        if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
        }
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freqStart, now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
        gain.gain.setValueAtTime(vol, now);
        gain.gain.linearRampToValueAtTime(0.002, now + duration);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + duration + 0.01);
    } catch {
        // Ignore autoplay lock before user gesture
    }
}

function playSoftShotSound() {
    const now = performance.now();
    if (now - lastLaserSfxMs < 95) return;
    lastLaserSfxMs = now;
    playSynthTone(680, 220, 0.065, 'triangle', 0.045);
}

function playNovaSound() {
    playSynthTone(420, 55, 0.42, 'sawtooth', 0.12);
}

function playSectorFanfare() {
    playSynthTone(523, 784, 0.18, 'sine', 0.08);
    setTimeout(() => playSynthTone(659, 1046, 0.24, 'sine', 0.08), 110);
}

// ==========================================================================
// Canvas, Starfield & Banner Helpers
// ==========================================================================

function initCanvas() {
    const container = document.getElementById('canvas-container');
    container.innerHTML = '';
    canvas = document.createElement('canvas');
    ctx = canvas.getContext('2d');
    container.appendChild(canvas);
    resizeCanvas();
}

function resizeCanvas() {
    if (!canvas) return;
    cw = Math.max(240, window.innerWidth);
    ch = Math.max(240, window.innerHeight);
    canvas.width = cw;
    canvas.height = ch;
    isVertical = ch > cw;

    if (isVertical) {
        ship.w = 52;
        ship.h = 84;
    } else {
        ship.w = 84;
        ship.h = 52;
    }

    ship.x = Math.max(0, Math.min(cw - ship.w, ship.x));
    ship.y = Math.max(0, Math.min(ch - ship.h, ship.y));
    initStars();
}

function initStars() {
    stars = [[], [], []];
    const counts = [65, 45, 30];
    for (let layer = 0; layer < 3; layer++) {
        for (let i = 0; i < counts[layer]; i++) {
            stars[layer].push({
                x: Math.random() * cw,
                y: Math.random() * ch,
                size: (3 - layer) * 0.9 + 0.6,
                alpha: Math.random() * 0.45 + 0.25
            });
        }
    }
}

function showBanner(title, subTitle = '', duration = 120) {
    state.bannerText = title;
    state.bannerSubText = subTitle;
    state.bannerTimer = duration;
}

function spawnFloatingText(x, y, text, color = '#dfc06f') {
    floatingTexts.push({
        x, y, text, color,
        life: 1.0,
        vy: -0.9
    });
}

function createExplosion(x, y, color, amount) {
    for (let i = 0; i < amount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 4.5 + 1.5;
        particles.push({
            x, y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: Math.random() * 4.5 + 2.5,
            life: 1.0,
            decay: 0.028,
            color,
            angle: Math.random() * 360,
            angularVel: (Math.random() - 0.5) * 9
        });
    }
}

// ==========================================================================
// Game Lifecycle (In-Place Start, Pause, Nova, Game Over)
// ==========================================================================

function resetAndStartMission() {
    document.getElementById('start-modal').style.display = 'none';
    document.getElementById('game-modal').style.display = 'none';
    document.getElementById('pause-modal').style.display = 'none';

    if (!canvas) {
        initCanvas();
    } else {
        resizeCanvas();
    }
    bindCanvasPointerEvents();

    playerBullets = [];
    enemyBullets = [];
    enemies = [];
    particles = [];
    powerups = [];
    floatingTexts = [];
    novaWaves = [];

    ship.health = ship.maxHealth;
    ship.hasShield = false;
    ship.invulnTimer = 0;
    ship.weaponTier = 1;
    ship.weaponTimer = 0;
    ship.shotCooldownTimer = 0;
    ship.vx = 0;
    ship.vy = 0;

    if (isVertical) {
        ship.x = cw / 2 - ship.w / 2;
        ship.y = Math.max(80, ch - 135);
    } else {
        ship.x = Math.min(90, cw * 0.14);
        ship.y = ch / 2 - ship.h / 2;
    }

    state.started = true;
    state.paused = false;
    state.gameOver = false;
    state.level = 1;
    state.wave = 1;
    state.waveSpawned = 0;
    state.waveQuota = getWaveQuota(1, 1);
    state.spawnCooldown = 30;
    state.bossActive = false;
    state.score = 0;
    state.kills = 0;
    state.comboCount = 0;
    state.comboMultiplier = 1;
    state.comboTimer = 0;
    state.novaCharge = NOVA_MAX_CHARGE;
    state.shakeTimer = 0;
    state.frameTick = 0;

    showBanner(getSectorTitle(1), 'WAVE 1 OF 3', 110);
    document.getElementById('hud-overlay').style.display = 'flex';
    syncHUD();

    if (rafId) cancelAnimationFrame(rafId);
    lastFrameMs = performance.now();
    rafId = requestAnimationFrame(loop);
}

function togglePause(forceState = null) {
    if (!state.started || state.gameOver) return;
    state.paused = forceState !== null ? forceState : !state.paused;
    document.getElementById('pause-modal').style.display = state.paused ? 'flex' : 'none';
    if (!state.paused) {
        lastFrameMs = performance.now();
    }
}

function triggerNovaPulse() {
    if (!state.started || state.paused || state.gameOver) return;
    if (state.novaCharge < NOVA_MAX_CHARGE) return;

    state.novaCharge = 0;
    ship.invulnTimer = Math.max(ship.invulnTimer, 36);
    state.shakeTimer = 14;
    playNovaSound();

    const originX = ship.x + ship.w / 2;
    const originY = ship.y + ship.h / 2;
    novaWaves.push({
        x: originX,
        y: originY,
        radius: 18,
        maxRadius: Math.hypot(cw, ch) * 0.65,
        alpha: 1.0
    });

    // Clear all enemy projectiles and deal pulse damage to enemies on screen
    enemyBullets.forEach(b => createExplosion(b.x + b.w / 2, b.y + b.h / 2, '#00ccff', 4));
    enemyBullets = [];

    for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        e.hp -= 15;
        createExplosion(e.x + e.w / 2, e.y + e.h / 2, '#00ccff', 10);
        if (e.hp <= 0) {
            handleEnemyDestroyed(i, false);
        }
    }
    spawnFloatingText(originX, originY - 24, 'NOVA PULSE!', '#00ccff');
    syncHUD();
}

function triggerGameOver() {
    if (state.gameOver) return;
    state.gameOver = true;
    state.started = false;
    pointerActive = false;
    if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
    }
    playExternalSound(window.playGameOverSound);

    const finalScore = Math.floor(state.score);
    const persistedBest = loadBestScore();
    state.bestScore = Math.max(persistedBest, state.bestScore, finalScore);
    if (state.bestScore > persistedBest) {
        saveBestScore(state.bestScore);
    }

    document.getElementById('modal-sector-reached').textContent = `SECTOR ${state.level}`;
    document.getElementById('modal-ufo-score').textContent = String(state.kills);
    document.getElementById('modal-score').textContent = String(finalScore);
    document.getElementById('modal-best-score').textContent = String(state.bestScore);
    document.getElementById('game-modal').style.display = 'flex';
    syncHUD();

    if (window.parent && window.parent !== window) {
        window.parent.postMessage({
            type: 'FINIXX_GAME_OVER',
            game: 'space-fire',
            score: finalScore
        }, window.location.origin);
    }
}

// ==========================================================================
// Progression, Damage & Collisions
// ==========================================================================

function advanceWaveOrBoss(dt) {
    if (state.bossActive) return;

    if (state.waveSpawned < state.waveQuota) {
        state.spawnCooldown -= dt;
        if (state.spawnCooldown <= 0) {
            const spawned = spawnWaveGroup(enemies, imgs, state.level, state.wave, cw, ch, isVertical);
            state.waveSpawned += spawned;
            const minGap = Math.max(28, (isVertical ? 76 : 62) - (state.level - 1) * 5 - (state.wave - 1) * 6);
            state.spawnCooldown = minGap;
        }
        return;
    }

    // Current wave cleared once spawned enemies exit or die
    if (enemies.length === 0) {
        if (state.wave < WAVES_PER_LEVEL) {
            state.wave++;
            state.waveSpawned = 0;
            state.waveQuota = getWaveQuota(state.level, state.wave);
            state.spawnCooldown = 70;
            showBanner(`WAVE ${state.wave} OF ${WAVES_PER_LEVEL}`, getSectorTitle(state.level), 95);
            syncHUD();
        } else {
            state.bossActive = true;
            spawnSectorBoss(enemies, imgs, state.level, cw, ch, isVertical);
            showBanner('WARNING: MOTHERSHIP', `SECTOR ${state.level} BOSS`, 125);
            playExternalSound(window.playExplosionSound);
            syncHUD();
        }
    }
}

function handleEnemyDestroyed(index, allowPowerupDrop = true) {
    const e = enemies[index];
    if (!e) return;
    const cx = e.x + e.w / 2;
    const cy = e.y + e.h / 2;

    state.kills++;
    const earned = registerKillCombo(state, e.scoreValue);
    state.score += earned;
    if (state.score > state.bestScore) {
        state.bestScore = Math.floor(state.score);
    }

    spawnFloatingText(cx, cy, `+${earned}`, state.comboMultiplier > 1 ? '#00ffcc' : '#dfc06f');
    createExplosion(cx, cy, e.type === 'boss' ? '#ff9900' : '#ffffff', e.type === 'boss' ? 85 : 18);
    playExternalSound(window.playExplosionSound);

    if (e.type === 'boss') {
        state.bossActive = false;
        state.novaCharge = NOVA_MAX_CHARGE;
        ship.health = Math.min(ship.maxHealth, ship.health + 1);
        playSectorFanfare();

        // Guaranteed sector-clear reward drops
        spawnPowerupDrop(powerups, imgs, cx, cy - 22, isVertical, 'weapon');
        spawnPowerupDrop(powerups, imgs, cx, cy + 22, isVertical, ship.hasShield ? 'health' : 'shield');

        state.level++;
        state.wave = 1;
        state.waveSpawned = 0;
        state.waveQuota = getWaveQuota(state.level, 1);
        state.spawnCooldown = 110;
        showBanner(getSectorTitle(state.level), `SECTOR ${state.level - 1} CLEARED! +1 HP`, 135);
    } else if (allowPowerupDrop) {
        const dropChance = e.type === 'cruiser' || e.type === 'heavyAsteroid' ? 0.35 : 0.14;
        if (Math.random() < dropChance) {
            spawnPowerupDrop(powerups, imgs, cx, cy, isVertical);
        }
    }

    enemies.splice(index, 1);
}

function takePlayerDamage() {
    if (state.gameOver || ship.invulnTimer > 0) return;

    const cx = ship.x + ship.w / 2;
    const cy = ship.y + ship.h / 2;

    if (ship.hasShield) {
        ship.hasShield = false;
        ship.invulnTimer = 36;
        state.shakeTimer = 10;
        createExplosion(cx, cy, '#00ffff', 22);
        spawnFloatingText(cx, cy - 16, 'SHIELD BROKEN!', '#00ffff');
        playExternalSound(window.playExplosionSound);
        syncHUD();
        return;
    }

    ship.health--;
    ship.invulnTimer = 50;
    state.shakeTimer = 18;
    state.comboCount = 0;
    state.comboMultiplier = 1;
    state.comboTimer = 0;

    if (ship.weaponTier > 1) {
        ship.weaponTier--;
        ship.weaponTimer = ship.weaponTier > 1 ? WEAPON_TIERS[ship.weaponTier].durationFrames : 0;
    }

    createExplosion(cx, cy, '#ff3344', 28);
    playExternalSound(window.playExplosionSound);
    syncHUD();

    if (ship.health <= 0) {
        triggerGameOver();
    }
}

// ==========================================================================
// Main Frame Update & Render
// ==========================================================================

function updateGame(dt) {
    state.frameTick += dt;

    advanceWaveOrBoss(dt);

    if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);
    if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);
    if (ship.invulnTimer > 0) ship.invulnTimer = Math.max(0, ship.invulnTimer - dt);

    if (ship.weaponTier > 1) {
        ship.weaponTimer -= dt;
        if (ship.weaponTimer <= 0) {
            ship.weaponTier = 1;
            ship.weaponTimer = 0;
        }
    }

    if (state.comboTimer > 0) {
        state.comboTimer -= dt;
        if (state.comboTimer <= 0) {
            state.comboCount = 0;
            state.comboMultiplier = 1;
        }
    }

    // Ship Movement (Keyboard + Mouse/Touch drag)
    if (pointerActive) {
        const dx = targetX - (ship.x + ship.w / 2);
        const dy = targetY - (ship.y + ship.h / 2);
        ship.vx += dx * 0.045 * dt;
        ship.vy += dy * 0.045 * dt;
    } else {
        if (keys.ArrowLeft || keys.KeyA) ship.vx -= ship.accel * dt;
        if (keys.ArrowRight || keys.KeyD) ship.vx += ship.accel * dt;
        if (keys.ArrowUp || keys.KeyW) ship.vy -= ship.accel * dt;
        if (keys.ArrowDown || keys.KeyS) ship.vy += ship.accel * dt;
    }

    const damping = Math.pow(ship.friction, dt);
    ship.vx *= damping;
    ship.vy *= damping;
    ship.vx = Math.max(-ship.maxSpeed, Math.min(ship.maxSpeed, ship.vx));
    ship.vy = Math.max(-ship.maxSpeed, Math.min(ship.maxSpeed, ship.vy));

    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;

    if (ship.x < 0) { ship.x = 0; ship.vx = 0; }
    if (ship.x > cw - ship.w) { ship.x = cw - ship.w; ship.vx = 0; }
    if (ship.y < 0) { ship.y = 0; ship.vy = 0; }
    if (ship.y > ch - ship.h) { ship.y = ch - ship.h; ship.vy = 0; }

    // Auto-fire (no backward recoil)
    ship.shotCooldownTimer -= dt;
    if (ship.shotCooldownTimer <= 0) {
        fireWeaponForTier(ship, playerBullets, isVertical);
        playSoftShotSound();
        ship.shotCooldownTimer = WEAPON_TIERS[ship.weaponTier].cooldownFrames;
    }

    // Engine Thruster trail
    if (Math.random() < 0.6 * dt) {
        const tx = isVertical ? ship.x + ship.w / 2 : ship.x + 4;
        const ty = isVertical ? ship.y + ship.h - 4 : ship.y + ship.h / 2;
        particles.push({
            x: tx + (Math.random() - 0.5) * 8,
            y: ty + (Math.random() - 0.5) * 8,
            vx: isVertical ? 0 : -(Math.random() * 2 + 2),
            vy: isVertical ? Math.random() * 2 + 2 : 0,
            size: Math.random() * 3.5 + 2,
            life: 1.0,
            decay: 0.06,
            color: ship.weaponTier >= 3 ? '#00ccff' : '#ff7722',
            angle: 0,
            angularVel: 0
        });
    }

    // Projectiles, powerups, enemies, nova waves
    for (let i = playerBullets.length - 1; i >= 0; i--) {
        const b = playerBullets[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.x < -50 || b.x > cw + 50 || b.y < -50 || b.y > ch + 50) {
            playerBullets.splice(i, 1);
        }
    }

    for (let i = enemyBullets.length - 1; i >= 0; i--) {
        const b = enemyBullets[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.x < -50 || b.x > cw + 50 || b.y < -50 || b.y > ch + 50) {
            enemyBullets.splice(i, 1);
        }
    }

    for (let i = powerups.length - 1; i >= 0; i--) {
        const p = powerups[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.bobPhase += 0.08 * dt;
        if (p.x < -80 || p.x > cw + 80 || p.y < -80 || p.y > ch + 80) {
            powerups.splice(i, 1);
        }
    }

    for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        updateEnemyBehavior(e, ship, enemyBullets, enemies, imgs, state.level, cw, ch, isVertical, dt);
        if (e.type !== 'boss' && (e.x < -200 || e.x > cw + 200 || e.y < -200 || e.y > ch + 200)) {
            enemies.splice(i, 1);
        }
    }

    for (let i = novaWaves.length - 1; i >= 0; i--) {
        const w = novaWaves[i];
        w.radius += 18 * dt;
        w.alpha = Math.max(0, 1 - w.radius / w.maxRadius);
        if (w.radius >= w.maxRadius) novaWaves.splice(i, 1);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.angle += p.angularVel * dt;
        p.life -= p.decay * dt;
        if (p.life <= 0) particles.splice(i, 1);
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const ft = floatingTexts[i];
        ft.y += ft.vy * dt;
        ft.life -= 0.02 * dt;
        if (ft.life <= 0) floatingTexts.splice(i, 1);
    }

    // Parallax stars wrapped strictly to current viewport bounds
    const sVx = isVertical ? 0 : -1.0;
    const sVy = isVertical ? 1.0 : 0;
    for (let layer = 0; layer < 3; layer++) {
        const mult = (3 - layer) * dt;
        stars[layer].forEach(s => {
            s.x = (s.x + sVx * mult + cw) % cw;
            s.y = (s.y + sVy * mult + ch) % ch;
        });
    }

    checkCollisions();
    syncHUD();
}

function checkCollisions() {
    const shipBox = getHitbox(ship);

    for (let i = playerBullets.length - 1; i >= 0; i--) {
        const b = playerBullets[i];
        let hit = false;
        for (let j = enemies.length - 1; j >= 0; j--) {
            const e = enemies[j];
            if (boxesOverlap(b, getHitbox(e))) {
                e.hp -= b.damage;
                hit = !b.piercing;
                createExplosion(b.x + b.w / 2, b.y + b.h / 2, b.color, 4);
                if (e.hp <= 0) {
                    handleEnemyDestroyed(j, true);
                }
                if (hit) break;
            }
        }
        if (hit) playerBullets.splice(i, 1);
    }

    for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        if (boxesOverlap(shipBox, getHitbox(e))) {
            takePlayerDamage();
            if (e.type !== 'boss') {
                handleEnemyDestroyed(i, false);
            }
        }
    }

    for (let i = enemyBullets.length - 1; i >= 0; i--) {
        const b = enemyBullets[i];
        if (boxesOverlap(shipBox, getHitbox(b, 0.1))) {
            enemyBullets.splice(i, 1);
            takePlayerDamage();
        }
    }

    for (let i = powerups.length - 1; i >= 0; i--) {
        const p = powerups[i];
        if (boxesOverlap(shipBox, p)) {
            if (p.type === 'shield') {
                ship.hasShield = true;
                spawnFloatingText(p.x + 18, p.y, 'SHIELD READY', '#00ffff');
            } else if (p.type === 'weapon') {
                upgradeWeaponTier(ship);
                spawnFloatingText(p.x + 18, p.y, WEAPON_TIERS[ship.weaponTier].label, '#dfc06f');
            } else if (p.type === 'health') {
                ship.health = Math.min(ship.maxHealth, ship.health + 2);
                spawnFloatingText(p.x + 18, p.y, '+2 HEALTH', '#00ff88');
            }
            playExternalSound(window.playCoinSound);
            powerups.splice(i, 1);
        }
    }
}

function render() {
    ctx.fillStyle = '#050510';
    ctx.fillRect(0, 0, cw, ch);

    ctx.save();
    if (state.shakeTimer > 0) {
        ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
    }

    // Stars
    ctx.fillStyle = '#ffffff';
    for (let layer = 0; layer < 3; layer++) {
        stars[layer].forEach(s => {
            ctx.globalAlpha = s.alpha;
            ctx.fillRect(s.x, s.y, s.size, s.size);
        });
    }
    ctx.globalAlpha = 1.0;

    // Nova rings
    novaWaves.forEach(w => {
        ctx.save();
        ctx.globalAlpha = w.alpha;
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
        ctx.strokeStyle = '#00ccff';
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.restore();
    });

    // Ship
    if (ship.invulnTimer === 0 || Math.floor(ship.invulnTimer / 4) % 2 === 0) {
        ctx.save();
        ctx.translate(ship.x + ship.w / 2, ship.y + ship.h / 2);
        if (isVertical) {
            ctx.rotate(-Math.PI / 2);
            ctx.drawImage(imgs.ship, -ship.h / 2, -ship.w / 2, ship.h, ship.w);
        } else {
            ctx.drawImage(imgs.ship, -ship.w / 2, -ship.h / 2, ship.w, ship.h);
        }
        ctx.restore();
    }

    if (ship.hasShield) {
        ctx.beginPath();
        ctx.arc(ship.x + ship.w / 2, ship.y + ship.h / 2, Math.max(ship.w, ship.h) * 0.68, 0, Math.PI * 2);
        ctx.strokeStyle = '#00ffff';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = 'rgba(0, 255, 255, 0.14)';
        ctx.fill();
    }

    // Enemies
    enemies.forEach(e => {
        ctx.save();
        ctx.translate(e.x + e.w / 2, e.y + e.h / 2);

        if (e.type === 'boss') {
            if (isVertical) ctx.rotate(-Math.PI / 2);
            if (e.hp <= e.maxHp * 0.5) {
                ctx.shadowColor = '#ff0146';
                ctx.shadowBlur = 18;
            }
            ctx.drawImage(e.img, -e.w / 2, -e.h / 2, e.w, e.h);
            ctx.restore();

            // Upright Boss HP bar always above boss bounds
            const barW = e.w;
            const barX = e.x;
            const barY = Math.max(8, e.y - 14);
            ctx.fillStyle = 'rgba(14, 12, 21, 0.85)';
            ctx.fillRect(barX, barY, barW, 8);
            ctx.fillStyle = e.hp <= e.maxHp * 0.5 ? '#ff0146' : '#ff6622';
            ctx.fillRect(barX, barY, Math.max(0, barW * (e.hp / e.maxHp)), 8);
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1;
            ctx.strokeRect(barX, barY, barW, 8);
            return;
        }

        if (isVertical && e.canRotate) ctx.rotate(Math.PI / 2);
        const dw = isVertical && e.canRotate ? e.h : e.w;
        const dh = isVertical && e.canRotate ? e.w : e.h;

        if (e.type === 'asteroid' || e.type === 'heavyAsteroid') {
            ctx.rotate(state.frameTick * 0.04);
        }
        ctx.drawImage(e.img, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
    });

    // Powerups
    powerups.forEach(p => {
        const bobY = Math.sin(p.bobPhase) * 3;
        ctx.drawImage(p.img, p.x, p.y + bobY, p.w, p.h);
    });

    // Bullets
    playerBullets.forEach(b => {
        ctx.fillStyle = b.color || '#dfc06f';
        ctx.fillRect(b.x, b.y, b.w, b.h);
    });
    ctx.fillStyle = '#ff3344';
    enemyBullets.forEach(b => {
        ctx.beginPath();
        ctx.arc(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, 0, Math.PI * 2);
        ctx.fill();
    });

    // Particles
    particles.forEach(p => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.translate(p.x, p.y);
        ctx.rotate((p.angle * Math.PI) / 180);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
    });

    // Floating combat feedback text
    ctx.textAlign = 'center';
    ctx.font = 'bold 18px "Jersey 10", sans-serif';
    floatingTexts.forEach(ft => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, ft.life);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
    });

    ctx.restore();

    // Sector / Wave announcement banner
    if (state.bannerTimer > 0 && state.bannerText) {
        ctx.save();
        const fade = Math.min(1, state.bannerTimer / 25);
        ctx.globalAlpha = fade;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#dfc06f';
        ctx.font = `bold ${isVertical ? 32 : 42}px "Jersey 10", sans-serif`;
        ctx.fillText(state.bannerText, cw / 2, ch * 0.28);
        if (state.bannerSubText) {
            ctx.fillStyle = '#00ffcc';
            ctx.font = `bold ${isVertical ? 20 : 24}px "Jersey 10", sans-serif`;
            ctx.fillText(state.bannerSubText, cw / 2, ch * 0.28 + 32);
        }
        ctx.restore();
    }
}

function syncHUD() {
    const scoreEl = document.getElementById('hud-score');
    const bestEl = document.getElementById('hud-best');
    const stageEl = document.getElementById('hud-stage');
    const comboEl = document.getElementById('hud-combo');
    const shieldEl = document.getElementById('hud-shield');
    const weaponEl = document.getElementById('hud-weapon');
    const healthBar = document.getElementById('hud-health-pips');
    const novaBtn = document.getElementById('nova-btn');

    if (scoreEl) scoreEl.textContent = String(Math.floor(state.score));
    if (bestEl) bestEl.textContent = String(state.bestScore);
    if (stageEl) {
        stageEl.textContent = state.bossActive
            ? `LVL ${state.level} · BOSS`
            : `LVL ${state.level} · W${state.wave}/${WAVES_PER_LEVEL}`;
    }

    if (comboEl) {
        if (state.comboMultiplier > 1) {
            comboEl.textContent = `x${state.comboMultiplier}`;
            comboEl.style.display = 'inline-block';
        } else {
            comboEl.style.display = 'none';
        }
    }

    if (shieldEl) {
        shieldEl.style.display = ship.hasShield ? 'inline-block' : 'none';
    }

    if (weaponEl) {
        const label = WEAPON_TIERS[ship.weaponTier].label;
        if (ship.weaponTier > 1) {
            const secs = Math.ceil(ship.weaponTimer / 60);
            weaponEl.textContent = `${label} (${secs}s)`;
            weaponEl.classList.add('tier-upgraded');
        } else {
            weaponEl.textContent = label;
            weaponEl.classList.remove('tier-upgraded');
        }
    }

    if (healthBar) {
        const pips = healthBar.children;
        for (let i = 0; i < pips.length; i++) {
            pips[i].classList.toggle('filled', i < ship.health);
        }
    }

    if (novaBtn) {
        const pct = Math.floor(state.novaCharge);
        const ready = pct >= NOVA_MAX_CHARGE;
        novaBtn.textContent = ready ? 'NOVA READY [SPACE]' : `NOVA ${pct}%`;
        novaBtn.disabled = !ready;
        novaBtn.classList.toggle('nova-ready', ready);
    }
}

function loop(now) {
    if (!state.started || state.gameOver) return;
    if (!state.paused) {
        const rawDt = (now - lastFrameMs) / 16.6667;
        const dt = Math.min(Math.max(rawDt, 0.2), 2.5);
        updateGame(dt);
        render();
    }
    lastFrameMs = now;
    rafId = requestAnimationFrame(loop);
}

// ==========================================================================
// Input & Modal Wiring
// ==========================================================================

function updatePointerCoords(clientX, clientY) {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    targetX = clientX - rect.left;
    targetY = clientY - rect.top;
}

function bindCanvasPointerEvents() {
    if (!canvas || canvas.dataset.pointerBound === '1') return;
    canvas.dataset.pointerBound = '1';

    canvas.addEventListener('mousedown', e => {
        if (e.button !== 0 || state.paused || state.gameOver) return;
        pointerActive = true;
        updatePointerCoords(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', e => {
        if (!pointerActive || state.paused || state.gameOver) return;
        updatePointerCoords(e.clientX, e.clientY);
    });
    window.addEventListener('mouseup', () => {
        pointerActive = false;
    });
    canvas.addEventListener('mouseleave', () => {
        pointerActive = false;
    });

    canvas.addEventListener('touchstart', e => {
        if (e.touches.length > 0 && !state.paused && !state.gameOver) {
            pointerActive = true;
            updatePointerCoords(e.touches[0].clientX, e.touches[0].clientY);
        }
    }, { passive: false });
    canvas.addEventListener('touchmove', e => {
        e.preventDefault();
        if (e.touches.length > 0 && !state.paused && !state.gameOver) {
            updatePointerCoords(e.touches[0].clientX, e.touches[0].clientY);
        }
    }, { passive: false });
    canvas.addEventListener('touchend', () => { pointerActive = false; });
    canvas.addEventListener('touchcancel', () => { pointerActive = false; });
}

function bindGlobalEvents() {
    if (listenersBound) return;
    listenersBound = true;

    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('keydown', e => {
        keys[e.code] = true;
        if (['Space', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(e.code)) {
            e.preventDefault();
        }
        if (e.code === 'Space' && !e.repeat) {
            triggerNovaPulse();
        }
        if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) {
            togglePause();
        }
    }, { passive: false });

    window.addEventListener('keyup', e => {
        keys[e.code] = false;
    });

    document.getElementById('start-mission-btn')?.addEventListener('click', resetAndStartMission);
    document.getElementById('retry-mission-btn')?.addEventListener('click', resetAndStartMission);
    document.getElementById('resume-mission-btn')?.addEventListener('click', () => togglePause(false));
    document.getElementById('restart-from-pause-btn')?.addEventListener('click', resetAndStartMission);
    document.getElementById('pause-btn')?.addEventListener('click', () => togglePause());
    document.getElementById('nova-btn')?.addEventListener('click', triggerNovaPulse);
}

function bootstrap() {
    bindGlobalEvents();
    const bestEl = document.getElementById('start-best-score');
    if (bestEl) bestEl.textContent = String(state.bestScore);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
} else {
    bootstrap();
}
