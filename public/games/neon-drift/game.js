import * as THREE from './vendor/three.module.js';
import {
    CAR_SPECS,
    HIGHSCORE_STORAGE_KEY,
    MAX_NITRO,
    ROAD_HALF_WIDTH,
    getSectorConfig
} from './constants.js';
import { createPlayerCarMesh, createRivalCarMesh } from './models.js';
import {
    createTrackManager,
    getRoadCenterX,
    getRoadElevationY,
    getRoadPitch,
    getRoadYaw
} from './track.js';

let renderer = null;
let scene = null;
let camera = null;
let trackMgr = null;
let playerCar = null;
let playerCarSpec = CAR_SPECS.viper;

let ambientLight = null;
let dirLight = null;
let carSpotLight = null;

const boostPads = [];
const nitroOrbs = [];
const jumpRamps = [];
const rivals = [];
const sparks = [];
const speedStreaks = [];

const input = {
    left: false,
    right: false,
    accel: false,
    brake: false,
    drift: false,
    nitro: false,
    autoGas: true
};

const state = {
    mode: 'championship',
    carKey: 'viper',
    running: false,
    paused: false,
    gameOver: false,
    cameraMode: 'chase',
    sector: 1,
    sectorCfg: getSectorConfig(1),
    playerZ: 0,
    laneOffset: 0,
    lateralVel: 0,
    speed: 0,
    airHeight: 0,
    airVel: 0,
    pitchOffset: 0,
    nitro: 65,
    armor: 3,
    maxArmor: 3,
    timeLeft: 48,
    score: 0,
    bestScore: loadBestScore(),
    combo: 1,
    comboTimer: 0,
    crashInvuln: 0,
    calloutText: '',
    calloutTimer: 0,
    rafId: null,
    lastMs: 0
};

let audioCtx = null;
let engineOsc = null;
let engineGain = null;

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
    } catch { /* Ignore */ }
}

function ensureEngineAudio() {
    if (window._finixxMuted) return;
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtx) audioCtx = new AudioCtx();
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
        if (!engineOsc) {
            engineOsc = audioCtx.createOscillator();
            engineGain = audioCtx.createGain();
            engineOsc.type = 'sawtooth';
            engineOsc.frequency.value = 55;
            engineGain.gain.value = 0;
            engineOsc.connect(engineGain);
            engineGain.connect(audioCtx.destination);
            engineOsc.start();
        }
    } catch { /* Ignore */ }
}

function updateEngineSound() {
    if (!engineOsc || !engineGain || !audioCtx) return;
    if (window._finixxMuted || !state.running || state.paused || state.gameOver) {
        engineGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.05);
        return;
    }
    const norm = Math.min(1.4, state.speed / playerCarSpec.topSpeed);
    const freq = 52 + norm * 125 + (input.nitro && state.nitro > 1 ? 38 : 0) + (state.airHeight > 0.2 ? 22 : 0);
    engineOsc.frequency.setTargetAtTime(freq, audioCtx.currentTime, 0.06);
    engineGain.gain.setTargetAtTime(0.025 + Math.min(0.025, norm * 0.02), audioCtx.currentTime, 0.08);
}

function playExternalSfx(fn) {
    if (window._finixxMuted || typeof fn !== 'function') return;
    try { fn(); } catch { /* Ignore */ }
}

// ==========================================================================
// 3D Scene Setup & Pooled World Objects
// ==========================================================================

function initScene() {
    if (renderer) return true;
    const container = document.getElementById('canvas-wrap');
    try {
        renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch (err) {
        console.error('[NeonDrift] WebGL unavailable:', err);
        const errEl = document.getElementById('webgl-error');
        if (errEl) errEl.style.display = 'flex';
        return false;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(state.sectorCfg.skyHex);
    scene.fog = new THREE.FogExp2(state.sectorCfg.fogHex, 0.0048);

    camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.2, 420);

    ambientLight = new THREE.AmbientLight(0xd8d2f0, 0.9);
    scene.add(ambientLight);

    dirLight = new THREE.DirectionalLight(0xfff2d6, 1.35);
    dirLight.position.set(18, 36, -15);
    scene.add(dirLight);

    carSpotLight = new THREE.PointLight(0x00ffcc, 2.4, 24);
    scene.add(carSpotLight);

    trackMgr = createTrackManager(scene);
    initPooledObjects();
    rebuildPlayerCar();
    return true;
}

function rebuildPlayerCar() {
    if (!scene) return;
    if (playerCar?.group) scene.remove(playerCar.group);
    playerCarSpec = CAR_SPECS[state.carKey] || CAR_SPECS.viper;
    playerCar = createPlayerCarMesh(playerCarSpec.bodyColor, playerCarSpec.accentColor);
    scene.add(playerCar.group);
}

function initPooledObjects() {
    const padGeo = new THREE.PlaneGeometry(2.6, 5.2);
    padGeo.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, side: THREE.DoubleSide });
    for (let i = 0; i < 6; i++) {
        const m = new THREE.Mesh(padGeo, padMat);
        scene.add(m);
        boostPads.push({ mesh: m, z: 0, lane: 0, collected: false });
    }

    const orbGeo = new THREE.OctahedronGeometry(0.74, 0);
    const orbMat = new THREE.MeshStandardMaterial({
        color: 0xdfc06f,
        emissive: 0xdfc06f,
        emissiveIntensity: 0.95,
        roughness: 0.2
    });
    for (let i = 0; i < 8; i++) {
        const m = new THREE.Mesh(orbGeo, orbMat);
        scene.add(m);
        nitroOrbs.push({ mesh: m, z: 0, lane: 0, collected: false });
    }

    // Sloped wedge Jump Ramps
    const rampGeo = new THREE.BoxGeometry(2.8, 0.45, 5.6);
    const rampMat = new THREE.MeshBasicMaterial({ color: 0x00ff88 });
    for (let i = 0; i < 3; i++) {
        const g = new THREE.Group();
        const wedge = new THREE.Mesh(rampGeo, rampMat);
        wedge.rotation.x = -0.18;
        wedge.position.y = 0.42;
        g.add(wedge);
        scene.add(g);
        jumpRamps.push({ mesh: g, z: 0, lane: 0, triggered: false });
    }

    // Drift spark & smoke pool
    const sparkGeo = new THREE.BoxGeometry(0.16, 0.16, 0.4);
    for (let i = 0; i < 30; i++) {
        const mat = new THREE.MeshBasicMaterial({
            color: i % 3 === 0 ? 0x00e5ff : 0xdfc06f,
            transparent: true,
            opacity: 0
        });
        const m = new THREE.Mesh(sparkGeo, mat);
        m.visible = false;
        scene.add(m);
        sparks.push({ mesh: m, mat, vx: 0, vy: 0, vz: 0, life: 0 });
    }

    // High-speed streak lines
    const streakGeo = new THREE.BoxGeometry(0.05, 0.05, 4.5);
    const streakMat = new THREE.MeshBasicMaterial({ color: 0xaef6ff, transparent: true, opacity: 0.35 });
    for (let i = 0; i < 16; i++) {
        const m = new THREE.Mesh(streakGeo, streakMat);
        m.visible = false;
        scene.add(m);
        speedStreaks.push({
            mesh: m,
            dx: (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 6),
            dy: 1.5 + Math.random() * 4.5,
            dzOffset: (i / 16) * 26
        });
    }
}

function clearRivals() {
    for (const r of rivals) {
        if (r.mesh && scene) scene.remove(r.mesh);
    }
    rivals.length = 0;
}

function spawnSectorEntities(cfg) {
    clearRivals();

    boostPads.forEach((pad, idx) => {
        pad.z = 95 + idx * 155;
        pad.lane = ((idx % 3) - 1) * 3.4;
        pad.collected = false;
        pad.mesh.visible = pad.z < cfg.length - 40;
    });

    nitroOrbs.forEach((orb, idx) => {
        orb.z = 65 + idx * 112;
        orb.lane = (((idx + 1) % 3) - 1) * 3.6;
        orb.collected = false;
        orb.mesh.visible = orb.z < cfg.length - 30;
    });

    jumpRamps.forEach((ramp, idx) => {
        ramp.z = 210 + idx * 290;
        ramp.lane = (idx % 2 === 0 ? 1 : -1) * 2.1;
        ramp.triggered = false;
        ramp.mesh.visible = ramp.z < cfg.length - 50;
    });

    const rivalPalette = [
        [0x8f2232, 0xff0146],
        [0x243b6b, 0x00ccff],
        [0x2f5233, 0x00ff66],
        [0x4c2a6b, 0xbd00ff]
    ];

    for (let i = 0; i < cfg.rivalCount; i++) {
        const [bodyCol, accCol] = rivalPalette[i % rivalPalette.length];
        // Leftmost lane (+4.5) hosts oncoming express traffic starting Sector 1+
        const isOncoming = i % 4 === 3;
        const mesh = createRivalCarMesh(bodyCol, accCol, isOncoming);
        scene.add(mesh);

        const forwardLanes = [-4.5, -1.5, 1.5];
        const lane = isOncoming ? 4.6 : forwardLanes[i % forwardLanes.length];
        const span = Math.max(250, cfg.length - 120);
        const z = 80 + (i * (span / cfg.rivalCount)) + Math.random() * 22;
        const spd = isOncoming
            ? -(34 + Math.random() * 14)
            : cfg.rivalSpeedMin + Math.random() * (cfg.rivalSpeedMax - cfg.rivalSpeedMin);

        rivals.push({
            mesh,
            oncoming: isOncoming,
            z,
            lane,
            targetLane: lane,
            speed: spd,
            passed: false,
            nearMissDone: false,
            laneTimer: 1.5 + Math.random() * 2.5
        });
    }
}

function applySectorTheme(sectorNum) {
    state.sector = sectorNum;
    state.sectorCfg = getSectorConfig(sectorNum);
    if (scene) {
        scene.background.setHex(state.sectorCfg.skyHex);
        scene.fog.color.setHex(state.sectorCfg.fogHex);
    }
    trackMgr?.updateThemeColors(state.sectorCfg);
    spawnSectorEntities(state.sectorCfg);
}

// ==========================================================================
// Race Lifecycle & UI Controls
// ==========================================================================

function setCallout(text, seconds = 1.6) {
    state.calloutText = text;
    state.calloutTimer = seconds;
    const el = document.getElementById('hud-callout');
    if (el) {
        el.textContent = text;
        el.style.display = text ? 'block' : 'none';
    }
}

function startRace() {
    if (!initScene()) return;
    ensureEngineAudio();

    playerCarSpec = CAR_SPECS[state.carKey] || CAR_SPECS.viper;
    rebuildPlayerCar();

    state.running = true;
    state.paused = false;
    state.gameOver = false;
    state.playerZ = 0;
    state.laneOffset = -1.5;
    state.lateralVel = 0;
    state.speed = 26;
    state.airHeight = 0;
    state.airVel = 0;
    state.pitchOffset = 0;
    state.nitro = 65;
    state.maxArmor = playerCarSpec.maxArmor;
    state.armor = playerCarSpec.maxArmor;
    state.timeLeft = state.mode === 'championship' ? 48 : 50;
    state.score = 0;
    state.combo = 1;
    state.comboTimer = 0;
    state.crashInvuln = 0;

    applySectorTheme(1);

    document.getElementById('setup-modal').style.display = 'none';
    document.getElementById('pause-modal').style.display = 'none';
    document.getElementById('end-modal').style.display = 'none';
    document.getElementById('hud-overlay').style.display = 'flex';
    document.getElementById('gauge-hud').style.display = 'flex';
    document.getElementById('touch-controls').style.display = isTouchLayout() ? 'flex' : 'none';

    setCallout(`${state.sectorCfg.name}`, 2.4);
    syncHUD();

    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.lastMs = performance.now();
    state.rafId = requestAnimationFrame(loop);
}

function isTouchLayout() {
    return window.innerWidth <= 900 || ('ontouchstart' in window && window.navigator.maxTouchPoints > 0);
}

function togglePause(force) {
    if (!state.running || state.gameOver) return;
    state.paused = force !== undefined ? force : !state.paused;
    document.getElementById('pause-modal').style.display = state.paused ? 'flex' : 'none';
    updateEngineSound();
    if (!state.paused) state.lastMs = performance.now();
}

function openSetupMenu() {
    state.running = false;
    state.paused = false;
    if (state.rafId) {
        cancelAnimationFrame(state.rafId);
        state.rafId = null;
    }
    updateEngineSound();
    document.getElementById('hud-overlay').style.display = 'none';
    document.getElementById('gauge-hud').style.display = 'none';
    document.getElementById('touch-controls').style.display = 'none';
    document.getElementById('pause-modal').style.display = 'none';
    document.getElementById('end-modal').style.display = 'none';
    document.getElementById('setup-modal').style.display = 'flex';
}

function endRace(reason) {
    if (state.gameOver) return;
    state.gameOver = true;
    state.running = false;
    updateEngineSound();
    if (state.rafId) {
        cancelAnimationFrame(state.rafId);
        state.rafId = null;
    }

    const finalScore = Math.floor(state.score);
    const persisted = loadBestScore();
    state.bestScore = Math.max(persisted, state.bestScore, finalScore);
    if (state.bestScore > persisted) saveBestScore(state.bestScore);

    document.getElementById('end-title').textContent = reason === 'wrecked' ? 'CAR WRECKED' : 'TIME UP!';
    document.getElementById('end-sector').textContent = `SECTOR ${state.sector}`;
    document.getElementById('end-score').textContent = String(finalScore);
    document.getElementById('end-best').textContent = String(state.bestScore);
    document.getElementById('touch-controls').style.display = 'none';
    document.getElementById('gauge-hud').style.display = 'none';
    document.getElementById('end-modal').style.display = 'flex';

    playExternalSfx(window.playGameOverSound);

    if (window.parent && window.parent !== window && finalScore > 0) {
        window.parent.postMessage({
            type: 'FINIXX_GAME_OVER',
            game: 'neon-drift',
            score: finalScore
        }, window.location.origin);
    }
}

function emitSpark(wx, wy, wz, vx, vy, vz) {
    for (const sp of sparks) {
        if (sp.life <= 0) {
            sp.life = 0.45 + Math.random() * 0.25;
            sp.vx = vx + (Math.random() - 0.5) * 3.5;
            sp.vy = vy + 1.5 + Math.random() * 3.0;
            sp.vz = vz;
            sp.mesh.position.set(wx, wy, wz);
            sp.mesh.visible = true;
            sp.mat.opacity = 1;
            return;
        }
    }
}

// ==========================================================================
// Physics, Jumps, Rivals & Camera Update
// ==========================================================================

function updateSimulation(dtSec) {
    const cfg = state.sectorCfg;

    if (state.crashInvuln > 0) state.crashInvuln = Math.max(0, state.crashInvuln - dtSec);
    if (state.calloutTimer > 0) {
        state.calloutTimer = Math.max(0, state.calloutTimer - dtSec);
        if (state.calloutTimer === 0) setCallout('', 0);
    }
    if (state.comboTimer > 0) {
        state.comboTimer = Math.max(0, state.comboTimer - dtSec);
        if (state.comboTimer === 0) state.combo = 1;
    }

    state.timeLeft -= dtSec;
    if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        syncHUD();
        endRace('timeout');
        return;
    }

    const usingNitro = input.nitro && state.nitro > 1 && state.speed > 18;
    const maxSpd = usingNitro ? playerCarSpec.nitroSpeed : playerCarSpec.topSpeed;
    const offRoad = state.airHeight <= 0.05 && Math.abs(state.laneOffset) > ROAD_HALF_WIDTH - 0.85;
    const effectiveCap = offRoad ? maxSpd * 0.62 : maxSpd;

    let targetPitch = 0;
    if (input.brake) {
        state.speed -= 75 * dtSec;
        targetPitch = -0.05;
    } else if (input.accel || usingNitro || (input.autoGas && isTouchLayout())) {
        const boostAccel = usingNitro ? playerCarSpec.accel * 1.85 : playerCarSpec.accel;
        state.speed += boostAccel * dtSec;
        targetPitch = usingNitro ? 0.05 : 0.02;
    } else {
        const cruiseTarget = playerCarSpec.topSpeed * 0.72;
        if (state.speed < cruiseTarget) state.speed += 28 * dtSec;
        else state.speed -= 16 * dtSec;
    }

    if (state.speed > effectiveCap) state.speed -= 42 * dtSec;
    state.speed = Math.max(12, Math.min(playerCarSpec.nitroSpeed + 12, state.speed));
    state.pitchOffset += (targetPitch - state.pitchOffset) * Math.min(1, 8 * dtSec);

    if (usingNitro) state.nitro = Math.max(0, state.nitro - 25 * dtSec);
    else state.nitro = Math.min(MAX_NITRO, state.nitro + 3.2 * playerCarSpec.nitroGainRate * dtSec);

    const steerAxis = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const isDrifting = (input.drift || Math.abs(state.lateralVel) > 8.5) && state.speed > 42 && state.airHeight <= 0.1;
    const driftMult = input.drift && state.speed > 40 ? 1.38 : 1.0;
    const targetLatVel = steerAxis * playerCarSpec.steerSpeed * driftMult * (0.55 + Math.min(0.65, state.speed / 100));
    state.lateralVel += (targetLatVel - state.lateralVel) * Math.min(1, 10 * dtSec);
    state.laneOffset += state.lateralVel * dtSec;

    if (input.drift && Math.abs(steerAxis) > 0 && !offRoad && state.speed > 45) {
        state.nitro = Math.min(MAX_NITRO, state.nitro + 12 * playerCarSpec.nitroGainRate * dtSec);
    }

    const barrierLim = ROAD_HALF_WIDTH + 1.6;
    if (state.laneOffset > barrierLim) {
        state.laneOffset = barrierLim;
        state.lateralVel *= -0.35;
        state.speed *= 0.94;
    } else if (state.laneOffset < -barrierLim) {
        state.laneOffset = -barrierLim;
        state.lateralVel *= -0.35;
        state.speed *= 0.94;
    }

    // Airborne jump arc
    if (state.airHeight > 0 || state.airVel > 0) {
        state.airHeight += state.airVel * dtSec;
        state.airVel -= 26 * dtSec;
        if (state.airHeight <= 0) {
            state.airHeight = 0;
            if (state.airVel < -6) state.pitchOffset = -0.07;
            state.airVel = 0;
        }
    }

    const prevZ = state.playerZ;
    state.playerZ += state.speed * dtSec;
    state.score += (state.playerZ - prevZ) * 1.4 * state.combo;
    if (state.score > state.bestScore) state.bestScore = Math.floor(state.score);

    const roadX = getRoadCenterX(state.playerZ, cfg);
    const roadY = getRoadElevationY(state.playerZ, cfg);
    const roadYaw = getRoadYaw(state.playerZ, cfg);
    const roadPitch = getRoadPitch(state.playerZ, cfg);

    const carWorldX = roadX + state.laneOffset;
    const carWorldY = roadY + state.airHeight;

    playerCar.group.visible = state.cameraMode === 'chase' && (state.crashInvuln <= 0 || Math.floor(state.crashInvuln * 16) % 2 === 0);
    playerCar.group.position.set(carWorldX, carWorldY, state.playerZ);
    playerCar.group.rotation.y = roadYaw + state.lateralVel * 0.032;
    playerCar.group.rotation.x = -roadPitch - state.pitchOffset - (state.airVel * 0.012);
    playerCar.group.rotation.z = -state.lateralVel * 0.016;

    if (isDrifting && Math.abs(steerAxis) > 0) {
        emitSpark(carWorldX - 0.9, roadY + 0.12, state.playerZ - 1.4, -state.lateralVel * 0.3, 0.5, state.speed * 0.35);
        emitSpark(carWorldX + 0.9, roadY + 0.12, state.playerZ - 1.4, -state.lateralVel * 0.3, 0.5, state.speed * 0.35);
    }

    for (const sp of sparks) {
        if (sp.life <= 0) continue;
        sp.life -= dtSec;
        if (sp.life <= 0) {
            sp.mesh.visible = false;
            continue;
        }
        sp.mesh.position.x += sp.vx * dtSec;
        sp.mesh.position.y += sp.vy * dtSec;
        sp.mesh.position.z += sp.vz * dtSec;
        sp.vy -= 14 * dtSec;
        sp.mat.opacity = Math.min(1, sp.life * 2);
    }

    if (playerCar.tailMat) {
        playerCar.tailMat.emissiveIntensity = input.brake ? 2.0 : 0.8;
    }
    playerCar.flames.forEach(fl => {
        fl.visible = usingNitro;
        if (usingNitro) {
            const jitter = 0.85 + Math.random() * 0.45;
            fl.scale.set(jitter, 0.9 + Math.random() * 0.5, jitter);
        }
    });

    const wheelSpin = state.speed * dtSec * 0.65;
    playerCar.wheels.forEach((w, idx) => {
        w.children.forEach(mesh => { mesh.rotation.x += wheelSpin; });
        if (idx < 2) w.rotation.y = steerAxis * 0.38;
    });

    carSpotLight.position.set(carWorldX, carWorldY + 2.2, state.playerZ + 1.5);
    carSpotLight.color.setHex(usingNitro ? 0x00ccff : cfg.neonHex);

    // Jump ramps
    for (const ramp of jumpRamps) {
        if (!ramp.mesh.visible) continue;
        const rx = getRoadCenterX(ramp.z, cfg) + ramp.lane;
        const ry = getRoadElevationY(ramp.z, cfg);
        ramp.mesh.position.set(rx, ry, ramp.z);
        ramp.mesh.rotation.y = getRoadYaw(ramp.z, cfg);

        if (!ramp.triggered && state.airHeight < 0.5 && Math.abs(state.playerZ - ramp.z) < 3.2 && Math.abs(state.laneOffset - ramp.lane) < 2.1) {
            ramp.triggered = true;
            state.airVel = Math.max(9.5, state.speed * 0.14);
            state.nitro = Math.min(MAX_NITRO, state.nitro + 18);
            const jumpPts = 220 * state.combo;
            state.score += jumpPts;
            setCallout(`AIR BOOST +${jumpPts}!`, 1.2);
            playExternalSfx(window.playCoinSound);
        }
    }

    // Boost Pads & Orbs
    for (const pad of boostPads) {
        if (!pad.mesh.visible || pad.collected) continue;
        const px = getRoadCenterX(pad.z, cfg) + pad.lane;
        const py = getRoadElevationY(pad.z, cfg) + 0.06;
        pad.mesh.position.set(px, py, pad.z);
        pad.mesh.rotation.y = getRoadYaw(pad.z, cfg);

        if (state.airHeight < 1.2 && Math.abs(state.playerZ - pad.z) < 3.4 && Math.abs(state.laneOffset - pad.lane) < 2.2) {
            pad.collected = true;
            pad.mesh.visible = false;
            state.speed = Math.min(playerCarSpec.nitroSpeed + 10, state.speed + 28);
            state.nitro = Math.min(MAX_NITRO, state.nitro + 25);
            state.score += 150 * state.combo;
            setCallout('BOOST PAD +25 NITRO', 1.2);
            playExternalSfx(window.playCoinSound);
        }
    }

    for (const orb of nitroOrbs) {
        if (!orb.mesh.visible || orb.collected) continue;
        const ox = getRoadCenterX(orb.z, cfg) + orb.lane;
        const oy = getRoadElevationY(orb.z, cfg) + 1.1;
        orb.mesh.position.set(ox, oy, orb.z);
        orb.mesh.rotation.y += 2.6 * dtSec;

        if (Math.abs(state.playerZ - orb.z) < 2.8 && Math.abs(state.laneOffset - orb.lane) < 1.9 && state.airHeight < 2.2) {
            orb.collected = true;
            orb.mesh.visible = false;
            state.nitro = Math.min(MAX_NITRO, state.nitro + 22);
            state.timeLeft += 2.5;
            state.score += 120 * state.combo;
            setCallout('+2.5s & +22 NITRO', 1.1);
            playExternalSfx(window.playCoinSound);
        }
    }

    // Rivals (including oncoming express lane)
    for (const r of rivals) {
        r.z += r.speed * dtSec;
        if (!r.oncoming) {
            r.laneTimer -= dtSec;
            if (r.laneTimer <= 0) {
                r.laneTimer = 2.0 + Math.random() * 2.5;
                const lanes = [-4.5, -1.5, 1.5];
                r.targetLane = lanes[Math.floor(Math.random() * lanes.length)];
            }
            r.lane += (r.targetLane - r.lane) * Math.min(1, 2.2 * dtSec);
        }

        if ((state.mode === 'endless' || r.oncoming) && r.z < state.playerZ - 26) {
            r.z = state.playerZ + 175 + Math.random() * 140;
            r.passed = false;
            r.nearMissDone = false;
        }

        const rx = getRoadCenterX(r.z, cfg) + r.lane;
        const ry = getRoadElevationY(r.z, cfg);
        r.mesh.position.set(rx, ry, r.z);
        r.mesh.rotation.y = getRoadYaw(r.z, cfg) + (r.oncoming ? Math.PI : 0);
        r.mesh.rotation.x = (r.oncoming ? 1 : -1) * getRoadPitch(r.z, cfg);

        const dz = Math.abs(state.playerZ - r.z);
        const dx = Math.abs(state.laneOffset - r.lane);

        if (state.airHeight < 1.35 && dz < 3.9 && dx < 1.9 && state.crashInvuln <= 0) {
            state.crashInvuln = 1.6;
            state.speed *= 0.45;
            state.armor--;
            state.combo = 1;
            state.comboTimer = 0;
            playExternalSfx(window.playExplosionSound);
            setCallout('CRASH! ARMOR DAMAGED', 1.5);
            if (state.armor <= 0) {
                syncHUD();
                endRace('wrecked');
                return;
            }
        } else if (state.playerZ > r.z + 3.2 && !r.passed) {
            r.passed = true;
            if (dx < 3.5 && !r.nearMissDone) {
                r.nearMissDone = true;
                state.combo = Math.min(5, state.combo + 1);
                state.comboTimer = 4.2;
                const nitroAdd = r.oncoming ? 24 : 16;
                const basePts = r.oncoming ? 450 : 250;
                state.nitro = Math.min(MAX_NITRO, state.nitro + nitroAdd);
                const bonus = basePts * state.combo;
                state.score += bonus;
                setCallout(r.oncoming ? `ONCOMING DODGE! x${state.combo} +${bonus}` : `NEAR MISS! x${state.combo} +${bonus}`, 1.3);
                playExternalSfx(window.playLaserSound);
            }
        }
    }

    // Sector finish gate
    if (state.playerZ >= cfg.length) {
        const nextSec = state.sector + 1;
        const timeScore = Math.round(state.timeLeft * 25);
        const clearBonus = 1000 * state.sector + timeScore;
        state.score += clearBonus;
        state.timeLeft += state.sectorCfg.timeBonus;
        state.armor = Math.min(state.maxArmor, state.armor + 1);
        state.nitro = Math.min(MAX_NITRO, state.nitro + 35);
        state.playerZ = 0;

        applySectorTheme(nextSec);
        setCallout(`SECTOR CLEARED +${clearBonus}! NEXT: ${state.sectorCfg.name}`, 2.5);
        playExternalSfx(window.playCoinSound);
    }

    trackMgr.update(state.playerZ, state.sectorCfg);

    // High-speed streaks
    const showStreaks = usingNitro || state.speed > 102;
    for (const st of speedStreaks) {
        st.mesh.visible = showStreaks;
        if (showStreaks) {
            st.dzOffset -= state.speed * dtSec * 0.7;
            if (st.dzOffset < -6) st.dzOffset += 30;
            const sz = state.playerZ + st.dzOffset;
            st.mesh.position.set(getRoadCenterX(sz, cfg) + st.dx, getRoadElevationY(sz, cfg) + st.dy, sz);
        }
    }

    const targetFov = usingNitro ? 78 : 63 + (state.speed / playerCarSpec.topSpeed) * 6;
    camera.fov += (targetFov - camera.fov) * Math.min(1, 6 * dtSec);
    camera.updateProjectionMatrix();

    if (state.cameraMode === 'hood') {
        const camY = carWorldY + 1.55;
        const lookZ = state.playerZ + 32;
        camera.position.set(carWorldX, camY, state.playerZ + 1.2);
        camera.lookAt(getRoadCenterX(lookZ, cfg) + state.laneOffset * 0.75, getRoadElevationY(lookZ, cfg) + 1.2, lookZ);
    } else {
        const driftSwing = -state.lateralVel * 0.08;
        const camZ = state.playerZ - 9.2;
        const camX = roadX + state.laneOffset * 0.82 + driftSwing;
        const camY = carWorldY + 4.05;
        const lookZ = state.playerZ + 21;
        const shake = usingNitro ? (Math.random() - 0.5) * 0.08 : 0;
        camera.position.set(camX + shake, camY + shake, camZ);
        camera.lookAt(getRoadCenterX(lookZ, cfg) + state.laneOffset * 0.45, getRoadElevationY(lookZ, cfg) + state.airHeight * 0.4 + 1.35, lookZ);
    }

    updateEngineSound();
    syncHUD();
}

function loop(now) {
    if (!state.running || state.gameOver) return;
    if (!state.paused) {
        const dtSec = Math.min(0.05, Math.max(0.004, (now - state.lastMs) / 1000));
        updateSimulation(dtSec);
        renderer.render(scene, camera);
    }
    state.lastMs = now;
    state.rafId = requestAnimationFrame(loop);
}

function syncHUD() {
    const kmh = Math.round(state.speed * 2.2);
    document.getElementById('hud-speed').textContent = `${kmh}`;
    document.getElementById('hud-score').textContent = String(Math.floor(state.score));
    document.getElementById('hud-best').textContent = String(state.bestScore);
    document.getElementById('hud-timer').textContent = `${Math.ceil(state.timeLeft)}s`;
    document.getElementById('hud-sector').textContent = `SEC ${state.sector}`;

    const forwardRivals = rivals.filter(r => !r.oncoming);
    const aheadCount = forwardRivals.filter(r => r.z > state.playerZ).length;
    document.getElementById('hud-pos').textContent = `P${aheadCount + 1}/${Math.max(1, forwardRivals.length + 1)}`;

    const pct = Math.min(100, Math.max(0, Math.round((state.playerZ / state.sectorCfg.length) * 100)));
    document.getElementById('hud-dist-fill').style.width = `${pct}%`;
    document.getElementById('hud-nitro-fill').style.width = `${Math.round(state.nitro)}%`;

    const comboEl = document.getElementById('hud-combo');
    if (comboEl) {
        comboEl.style.display = state.combo > 1 ? 'inline-block' : 'none';
        comboEl.textContent = `COMBO x${state.combo}`;
    }

    const pipsEl = document.getElementById('hud-armor-pips');
    if (pipsEl) {
        const children = pipsEl.children;
        for (let i = 0; i < children.length; i++) {
            children[i].style.display = i < state.maxArmor ? 'inline-block' : 'none';
            children[i].classList.toggle('filled', i < state.armor);
        }
    }

    const alertEl = document.getElementById('rear-alert');
    if (alertEl) {
        const hazard = rivals.find(r => {
            const dz = r.z - state.playerZ;
            return Math.abs(r.lane - state.laneOffset) < 2.15 && dz > 3 && dz < (r.oncoming ? 95 : 52);
        });
        if (hazard) {
            alertEl.textContent = hazard.oncoming ? 'ONCOMING EXPRESS IN LANE!' : 'TRAFFIC AHEAD IN LANE!';
            alertEl.style.display = 'block';
        } else {
            alertEl.style.display = 'none';
        }
    }
}

function bindEvents() {
    window.addEventListener('resize', () => {
        if (!renderer || !camera) return;
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
        if (state.running) {
            document.getElementById('touch-controls').style.display = isTouchLayout() ? 'flex' : 'none';
        }
    });

    window.addEventListener('keydown', e => {
        if (['Space', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(e.code)) {
            e.preventDefault();
        }
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = true;
        if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = true;
        if (e.code === 'ArrowUp' || e.code === 'KeyW') input.accel = true;
        if (e.code === 'ArrowDown' || e.code === 'KeyS') input.brake = true;
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.drift = true;
        if (e.code === 'Space') input.nitro = true;
        if ((e.code === 'KeyC') && !e.repeat && state.running) {
            state.cameraMode = state.cameraMode === 'chase' ? 'hood' : 'chase';
            document.getElementById('cam-btn').textContent = state.cameraMode === 'chase' ? 'CAM: CHASE' : 'CAM: HOOD';
        }
        if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) togglePause();
    }, { passive: false });

    window.addEventListener('keyup', e => {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = false;
        if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = false;
        if (e.code === 'ArrowUp' || e.code === 'KeyW') input.accel = false;
        if (e.code === 'ArrowDown' || e.code === 'KeyS') input.brake = false;
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.drift = false;
        if (e.code === 'Space') input.nitro = false;
    });

    const bindTouchHold = (id, key) => {
        const el = document.getElementById(id);
        if (!el) return;
        const on = e => { e.preventDefault(); input[key] = true; el.classList.add('active'); };
        const off = e => { e.preventDefault(); input[key] = false; el.classList.remove('active'); };
        el.addEventListener('touchstart', on, { passive: false });
        el.addEventListener('touchend', off, { passive: false });
        el.addEventListener('touchcancel', off, { passive: false });
        el.addEventListener('mousedown', on);
        el.addEventListener('mouseup', off);
        el.addEventListener('mouseleave', () => { input[key] = false; el.classList.remove('active'); });
    };
    bindTouchHold('touch-left-btn', 'left');
    bindTouchHold('touch-right-btn', 'right');
    bindTouchHold('touch-nitro-btn', 'nitro');
    bindTouchHold('touch-brake-btn', 'brake');

    const autoGasBtn = document.getElementById('touch-autogas-btn');
    if (autoGasBtn) {
        autoGasBtn.classList.toggle('active', input.autoGas);
        autoGasBtn.addEventListener('click', () => {
            input.autoGas = !input.autoGas;
            autoGasBtn.textContent = input.autoGas ? 'AUTO: ON' : 'AUTO: OFF';
            autoGasBtn.classList.toggle('active', input.autoGas);
        });
    }

    document.querySelectorAll('.car-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            state.carKey = btn.dataset.car || 'viper';
            document.querySelectorAll('.car-btn').forEach(b => b.classList.toggle('selected', b === btn));
        });
    });

    document.querySelectorAll('.mode-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            state.mode = btn.dataset.mode || 'championship';
            document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('selected', b === btn));
        });
    });

    document.getElementById('start-race-btn')?.addEventListener('click', startRace);
    document.getElementById('retry-race-btn')?.addEventListener('click', startRace);
    document.getElementById('end-menu-btn')?.addEventListener('click', openSetupMenu);
    document.getElementById('pause-btn')?.addEventListener('click', () => togglePause());
    document.getElementById('resume-btn')?.addEventListener('click', () => togglePause(false));
    document.getElementById('pause-menu-btn')?.addEventListener('click', openSetupMenu);
    document.getElementById('cam-btn')?.addEventListener('click', () => {
        if (!state.running) return;
        state.cameraMode = state.cameraMode === 'chase' ? 'hood' : 'chase';
        document.getElementById('cam-btn').textContent = state.cameraMode === 'chase' ? 'CAM: CHASE' : 'CAM: HOOD';
    });

    document.getElementById('setup-best-score').textContent = String(state.bestScore);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindEvents);
} else {
    bindEvents();
}
