import {
    AUTO_MOVE_DELAY_MS,
    CENTER_HOMES,
    COLORS_ORDER,
    COLOR_HEX,
    DICE_ROLL_MS,
    HOME_GOAL_STEP,
    HOME_PATHS,
    HOME_RUN_START_STEP,
    JOIN_COLOR_ORDER,
    MAX_CONSECUTIVE_SIXES,
    SAFE_TRACK_INDICES,
    STEP_ANIM_MS,
    TRACK_END_STEP,
    TURN_PAUSE_MS,
    YARD_SPOTS,
    cloneTokensMap,
    createInitialTokensMap
} from './constants.js';
import {
    computeMoveOutcome,
    findCapturableOpponents,
    getCoordinates,
    getEffectiveHostUid,
    getMovableTokenIds,
    getNextActiveColor,
    getTargetStep,
    getTrackIndexForStep,
    isSafeTrackCell,
    isValidRoomSnapshot,
    playersListToMap
} from './rules.js';
import { selectBestAIMove } from './ai.js';
import {
    clearSavedRoomSession,
    commitOnlineMoveRecord,
    commitOnlineRollRecord,
    createOnlineRoomRecord,
    ensureClientIdentity,
    getSavedRoomSession,
    joinOnlineRoomRecord,
    leaveOnlineRoomRecord,
    sanitizeNickname,
    skipExpiredTurnRecord,
    startOnlineMatchRecord,
    toggleOnlineBotSeat
} from './online.js';

// Firebase & identity state
let db = null;
let myUid = ensureClientIdentity();

// Core match state (encapsulated inside ES module scope)
let gameMode = 'local'; // 'local', 'ai', or 'online'
let currentTurn = 'green';
let players = {
    green:  { name: 'Player 1', isAI: false, active: true, uid: '' },
    yellow: { name: 'Player 2', isAI: false, active: true, uid: '' },
    blue:   { name: 'Player 3', isAI: false, active: true, uid: '' },
    red:    { name: 'Player 4', isAI: false, active: true, uid: '' }
};
let tokens = createInitialTokensMap();

let diceValue = 1;
let hasRolled = false;
let consecutiveSixes = 0;
let turnForfeited = false;
let isRolling = false;
let isMovingToken = false;
let isSubmittingOnlineMove = false;
let isAnimatingOnlineEvent = false;
let gameStarted = false;
let gameFinished = false;
let matchGen = 0;

let numLocalPlayers = 4;
let numAIPlayers = 1;

// Timer tracking
const pendingTimers = new Set();
let countdownInterval = null;

// Online session state
let roomCode = '';
let myPlayerName = '';
let myColorRole = '';
let unsubscribeRoom = null;
let roomDocRef = null;
let isLobbyLeader = false;
let lastAppliedEventSeq = null;
let queuedOnlineSnapshot = null;
let onlineTurnDeadline = 0;
let skipLocalRollSeq = -1;
let stepAudioCtx = null;

function scheduleTimer(fn, delayMs) {
    const gen = matchGen;
    const id = setTimeout(() => {
        pendingTimers.delete(id);
        if (gen !== matchGen) return;
        fn();
    }, delayMs);
    pendingTimers.add(id);
    return id;
}

function clearPendingTimers() {
    for (const id of pendingTimers) {
        clearTimeout(id);
    }
    pendingTimers.clear();
    if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
    }
}

// ==========================================================================
// Firebase Initialization
// ==========================================================================

function initLudoFirebase(config) {
    if (db || !config || !config.apiKey) return;
    try {
        if (typeof firebase !== 'undefined') {
            if (!firebase.apps.length) {
                firebase.initializeApp(config);
            }
            db = firebase.firestore();
            myUid = ensureClientIdentity();
        }
    } catch (e) {
        console.error('[Ludo] Firebase init failed:', e);
    }
}

const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('apiKey')) {
    initLudoFirebase({
        apiKey: urlParams.get('apiKey'),
        authDomain: urlParams.get('authDomain'),
        projectId: urlParams.get('projectId'),
        storageBucket: urlParams.get('storageBucket'),
        messagingSenderId: urlParams.get('messagingSenderId'),
        appId: urlParams.get('appId')
    });
} else {
    window.addEventListener('message', event => {
        if (event.origin !== window.location.origin || event.source !== window.parent) return;
        if (event.data && event.data.type === 'FINIXX_FIREBASE_CONFIG') {
            initLudoFirebase(event.data.config);
        }
    });
    if (window.parent && window.parent !== window) {
        const requestConfig = () => {
            if (db) return;
            window.parent.postMessage({ type: 'FINIXX_REQUEST_FIREBASE_CONFIG' }, window.location.origin);
        };
        requestConfig();
        let retries = 0;
        const retryId = setInterval(() => {
            if (db || retries >= 8) {
                clearInterval(retryId);
                return;
            }
            retries++;
            requestConfig();
        }, 250);
    }
}

// ==========================================================================
// Audio Helpers (Respecting global window._finixxMuted)
// ==========================================================================

function playRollSound() {
    if (window._finixxMuted) return;
    if (typeof window.playLaserSound === 'function') {
        window.playLaserSound();
    }
}

function playCaptureSound() {
    if (window._finixxMuted) return;
    if (typeof window.playExplosionSound === 'function') {
        window.playExplosionSound();
    }
}

function playVictorySound() {
    if (window._finixxMuted) return;
    if (typeof window.playCoinSound === 'function') {
        window.playCoinSound();
    }
}

function playStepSound() {
    if (window._finixxMuted) return;
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!stepAudioCtx) {
            stepAudioCtx = new AudioCtx();
        }
        if (stepAudioCtx.state === 'suspended') {
            stepAudioCtx.resume().catch(() => {});
        }
        const now = stepAudioCtx.currentTime;
        const osc = stepAudioCtx.createOscillator();
        const gain = stepAudioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(300, now + 0.045);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.linearRampToValueAtTime(0.005, now + 0.05);
        osc.connect(gain);
        gain.connect(stepAudioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.055);
    } catch {
        // Ignore audio context autoplay limits
    }
}

// ==========================================================================
// DOM Board Builder & Token Renderer
// ==========================================================================

function buildLudoBoard() {
    const board = document.getElementById('board');
    if (!board) return;
    board.innerHTML = '';

    for (let r = 0; r < 15; r++) {
        for (let c = 0; c < 15; c++) {
            if (r < 6 && c < 6) continue;
            if (r < 6 && c >= 9) continue;
            if (r >= 9 && c >= 9) continue;
            if (r >= 9 && c < 6) continue;
            if (r >= 6 && r < 9 && c >= 6 && c < 9) continue;

            const cell = document.createElement('div');
            cell.className = 'cell';
            cell.dataset.row = r;
            cell.dataset.col = c;
            cell.style.gridRowStart = r + 1;
            cell.style.gridColumnStart = c + 1;

            if (isSafeTrackCell(r, c)) {
                cell.classList.add('safe-star');
            }
            applyCellColors(cell, r, c);
            board.appendChild(cell);
        }
    }

    appendYard(board, 'green', 1, 1);
    appendYard(board, 'yellow', 1, 10);
    appendYard(board, 'blue', 10, 10);
    appendYard(board, 'red', 10, 1);

    const center = document.createElement('div');
    center.className = 'center-home';
    center.style.gridRowStart = 7;
    center.style.gridColumnStart = 7;
    center.style.gridRowEnd = 'span 3';
    center.style.gridColumnEnd = 'span 3';
    center.innerHTML = `
        <div class="home-triangle tri-green"></div>
        <div class="home-triangle tri-yellow"></div>
        <div class="home-triangle tri-blue"></div>
        <div class="home-triangle tri-red"></div>
        <div class="center-goal-slot goal-green" data-color="green"></div>
        <div class="center-goal-slot goal-yellow" data-color="yellow"></div>
        <div class="center-goal-slot goal-blue" data-color="blue"></div>
        <div class="center-goal-slot goal-red" data-color="red"></div>
    `;
    board.appendChild(center);
}

function appendYard(board, color, row, col) {
    const yard = document.createElement('div');
    yard.className = `yard yard-${color}`;
    yard.style.gridRowStart = row;
    yard.style.gridColumnStart = col;
    yard.style.gridRowEnd = 'span 6';
    yard.style.gridColumnEnd = 'span 6';

    for (let i = 0; i < 4; i++) {
        const spot = document.createElement('div');
        spot.className = 'home-spot';
        spot.dataset.color = color;
        spot.dataset.spotId = i;
        yard.appendChild(spot);
    }
    board.appendChild(yard);
}

function applyCellColors(cell, r, c) {
    if (r === 7 && c >= 1 && c <= 5) cell.classList.add('bg-green');
    if (c === 7 && r >= 1 && r <= 5) cell.classList.add('bg-yellow');
    if (r === 7 && c >= 9 && c <= 13) cell.classList.add('bg-blue');
    if (c === 7 && r >= 9 && r <= 13) cell.classList.add('bg-red');

    if (r === 6 && c === 1) cell.classList.add('safe-green');
    if (r === 1 && c === 8) cell.classList.add('safe-yellow');
    if (r === 8 && c === 13) cell.classList.add('safe-blue');
    if (r === 13 && c === 6) cell.classList.add('safe-red');
}

function getCellElement(r, c) {
    const pockets = document.querySelectorAll('.home-spot');
    for (const p of pockets) {
        const spotCoord = YARD_SPOTS[p.dataset.color]?.[p.dataset.spotId];
        if (spotCoord && spotCoord.r === r && spotCoord.c === c) {
            return p;
        }
    }

    const goalSlots = document.querySelectorAll('.center-goal-slot');
    for (const slot of goalSlots) {
        const goalCoord = CENTER_HOMES[slot.dataset.color];
        if (goalCoord && goalCoord.r === r && goalCoord.c === c) {
            return slot;
        }
    }

    return document.querySelector(`.cell[data-row="${r}"][data-col="${c}"]`);
}

function clearMovePreview() {
    document.querySelectorAll('.target-preview, .target-capture').forEach(el => {
        el.classList.remove('target-preview', 'target-capture');
    });
}

function showMovePreview(color, tokenId) {
    clearMovePreview();
    if (!canLocalHumanMove(color)) return;
    const step = tokens[color][tokenId];
    const targetStep = getTargetStep(step, diceValue);
    if (targetStep < 1 || targetStep > HOME_GOAL_STEP) return;

    const coord = getCoordinates(color, targetStep, tokenId);
    const cellEl = getCellElement(coord.r, coord.c);
    if (!cellEl) return;

    const trackIdx = getTrackIndexForStep(color, targetStep);
    const captures = findCapturableOpponents(tokens, players, color, trackIdx);
    cellEl.classList.add(captures.length > 0 ? 'target-capture' : 'target-preview');
}

function renderBoardTokens() {
    clearMovePreview();
    document.querySelectorAll('.token, .token-stack, .stack-count-badge').forEach(el => el.remove());

    const cellGroups = {};
    const shieldCounts = {};

    for (const color of COLORS_ORDER) {
        if (!players[color]?.active) continue;
        tokens[color].forEach((step, id) => {
            if (step >= 1 && step <= TRACK_END_STEP) {
                const tIdx = getTrackIndexForStep(color, step);
                if (tIdx !== -1 && !SAFE_TRACK_INDICES.has(tIdx)) {
                    const sKey = `${color}_${tIdx}`;
                    shieldCounts[sKey] = (shieldCounts[sKey] || 0) + 1;
                }
            }
            const coord = getCoordinates(color, step, id);
            const key = `${coord.r}_${coord.c}`;
            if (!cellGroups[key]) cellGroups[key] = [];
            cellGroups[key].push({ color, id, step });
        });
    }

    for (const key of Object.keys(cellGroups)) {
        const list = cellGroups[key];
        const [r, c] = key.split('_').map(Number);
        const cellEl = getCellElement(r, c);
        if (!cellEl) continue;

        const makeTokenEl = item => {
            const trackIdx = getTrackIndexForStep(item.color, item.step);
            const isShielded = trackIdx !== -1 && (shieldCounts[`${item.color}_${trackIdx}`] || 0) >= 2;
            return createTokenDOMElement(item.color, item.id, isShielded);
        };

        if (list.length === 1) {
            cellEl.appendChild(makeTokenEl(list[0]));
        } else {
            const stack = document.createElement('div');
            stack.className = list.length > 4 ? 'token-stack token-stack-dense' : 'token-stack';
            list.forEach(item => stack.appendChild(makeTokenEl(item)));
            cellEl.appendChild(stack);
            if (list.length >= 3) {
                const badge = document.createElement('span');
                badge.className = 'stack-count-badge';
                badge.textContent = String(list.length);
                cellEl.appendChild(badge);
            }
        }
    }

    if (!isMovingToken && !isAnimatingOnlineEvent) {
        updateMovableHighlightsOnly();
    }
}

function createTokenDOMElement(color, id, isShielded) {
    const tokenEl = document.createElement('span');
    tokenEl.className = isShielded ? `token ${color} token-shield` : `token ${color}`;
    tokenEl.dataset.color = color;
    tokenEl.dataset.tokenId = String(id);

    tokenEl.addEventListener('click', () => {
        if (!canLocalHumanMove(color)) return;
        selectTokenToMove(id);
    });
    tokenEl.addEventListener('mouseenter', () => showMovePreview(color, id));
    tokenEl.addEventListener('mouseleave', clearMovePreview);
    return tokenEl;
}

// ==========================================================================
// HUD, Turn UI & Setup Modals
// ==========================================================================

function canLocalHumanMove(color) {
    if (!gameStarted || gameFinished || !hasRolled || turnForfeited) return false;
    if (isRolling || isMovingToken || isSubmittingOnlineMove || isAnimatingOnlineEvent) return false;
    if (color !== currentTurn || players[color]?.isAI) return false;
    if (gameMode === 'online' && currentTurn !== myColorRole) return false;
    return true;
}

function canLocalHumanRoll() {
    if (!gameStarted || gameFinished || hasRolled || turnForfeited) return false;
    if (isRolling || isMovingToken || isSubmittingOnlineMove || isAnimatingOnlineEvent) return false;
    if (players[currentTurn]?.isAI) return false;
    if (gameMode === 'online' && currentTurn !== myColorRole) return false;
    return true;
}

function updateDiceUI(val) {
    const dice3d = document.getElementById('dice-3d');
    if (!dice3d) return;
    for (let i = 1; i <= 6; i++) {
        dice3d.classList.remove(`show-${i}`);
    }
    dice3d.classList.add(`show-${val}`);
}

function setupPlayersUI() {
    COLORS_ORDER.forEach(color => {
        const row = document.querySelector(`.player-row[data-color="${color}"]`);
        if (!row) return;
        if (players[color]?.active) {
            row.style.display = 'flex';
            const nameEl = row.querySelector('.name');
            if (nameEl) nameEl.textContent = players[color].name;
        } else {
            row.style.display = 'none';
        }
    });
    highlightActiveTurnUI();
}

function highlightActiveTurnUI() {
    document.querySelectorAll('.player-row').forEach(r => r.classList.remove('active'));
    const activeRow = document.querySelector(`.player-row[data-color="${currentTurn}"]`);
    if (activeRow) activeRow.classList.add('active');

    COLORS_ORDER.forEach(color => {
        if (!players[color]?.active) return;
        const statusEl = document.querySelector(`.player-row[data-color="${color}"] .status`);
        if (!statusEl) return;
        if (gameFinished) {
            statusEl.textContent = color === currentTurn ? 'WINNER!' : 'FINISHED';
        } else if (color === currentTurn) {
            if (turnForfeited) {
                statusEl.textContent = 'FORFEIT!';
            } else if (hasRolled) {
                statusEl.textContent = players[color].isAI ? 'THINKING...' : 'MOVING...';
            } else {
                statusEl.textContent = 'ROLLING...';
            }
        } else {
            statusEl.textContent = 'WAITING';
        }
    });

    const banner = document.getElementById('dice-banner-color');
    if (banner) {
        banner.textContent = `${currentTurn.toUpperCase()}'S TURN`;
        banner.style.color = COLOR_HEX[currentTurn] || '#dfc06f';
    }

    const rollBtn = document.getElementById('roll-btn');
    const diceContainer = document.getElementById('dice-container');
    const isDisabled = !canLocalHumanRoll();
    if (rollBtn) rollBtn.disabled = isDisabled;
    if (diceContainer) diceContainer.classList.toggle('dice-disabled', isDisabled);
}

function updateMovableHighlightsOnly() {
    document.querySelectorAll('.token').forEach(el => el.classList.remove('movable'));
    if (!canLocalHumanMove(currentTurn)) return [];

    const movable = getMovableTokenIds(tokens, currentTurn, diceValue);
    movable.forEach(id => {
        const el = document.querySelector(`.token[data-color="${currentTurn}"][data-token-id="${id}"]`);
        if (el) el.classList.add('movable');
    });
    return movable;
}

function scheduleSingleChoiceAutoMove(movable) {
    if (!Array.isArray(movable) || movable.length === 0) return;
    if (!canLocalHumanMove(currentTurn)) return;

    const steps = movable.map(id => tokens[currentTurn][id]);
    const allSameStep = steps.every(s => s === steps[0]);
    if (movable.length === 1 || allSameStep) {
        const chosenId = movable[0];
        scheduleTimer(() => {
            if (!canLocalHumanMove(currentTurn)) return;
            const currentMovable = getMovableTokenIds(tokens, currentTurn, diceValue);
            if (currentMovable.includes(chosenId)) {
                selectTokenToMove(chosenId);
            }
        }, AUTO_MOVE_DELAY_MS);
    }
}

function setPlayMode(mode) {
    document.querySelectorAll('.setup-subpanel').forEach(p => { p.style.display = 'none'; });
    document.querySelectorAll('.mode-select-btn').forEach(btn => {
        btn.classList.toggle('selected', btn.dataset.mode === mode);
    });
    const errBox = document.getElementById('online-setup-error');
    if (errBox) errBox.style.display = 'none';

    const panelId = mode === 'ai' ? 'ai-setup-panel' : mode === 'local' ? 'local-setup-panel' : 'online-setup-panel';
    const panel = document.getElementById(panelId);
    if (panel) panel.style.display = 'block';

    if (mode === 'online') {
        refreshReconnectBanner();
    }
}

function refreshReconnectBanner() {
    const saved = getSavedRoomSession();
    const banner = document.getElementById('reconnect-banner');
    const label = document.getElementById('reconnect-label');
    const nameInput = document.getElementById('player-name-input');
    if (nameInput && !nameInput.value && saved.name) {
        nameInput.value = saved.name;
    }
    if (banner && label) {
        if (saved.code && /^[A-Z]{4}$/.test(saved.code)) {
            label.textContent = `Resume room ${saved.code}`;
            banner.style.display = 'flex';
        } else {
            banner.style.display = 'none';
        }
    }
}

function showOnlineFormError(msg) {
    const errBox = document.getElementById('online-setup-error');
    if (errBox) {
        errBox.textContent = msg;
        errBox.style.display = 'block';
    } else {
        logToHUD(msg);
    }
}

function resetHUDForMenu() {
    matchGen++;
    clearPendingTimers();
    if (unsubscribeRoom) {
        unsubscribeRoom();
        unsubscribeRoom = null;
    }
    roomDocRef = null;
    roomCode = '';
    myColorRole = '';
    isLobbyLeader = false;
    lastAppliedEventSeq = null;
    queuedOnlineSnapshot = null;

    gameStarted = false;
    gameFinished = false;
    isRolling = false;
    isMovingToken = false;
    isSubmittingOnlineMove = false;
    isAnimatingOnlineEvent = false;
    hasRolled = false;
    turnForfeited = false;
    consecutiveSixes = 0;

    tokens = createInitialTokensMap();
    renderBoardTokens();
    updateDiceUI(1);

    const quitBtn = document.getElementById('quit-match-btn');
    if (quitBtn) quitBtn.style.display = 'none';
    const timerPill = document.getElementById('turn-timer-pill');
    if (timerPill) timerPill.style.display = 'none';
    const skipBtn = document.getElementById('skip-afk-btn');
    if (skipBtn) skipBtn.style.display = 'none';
    const modeBadge = document.getElementById('mode-badge');
    if (modeBadge) modeBadge.textContent = 'SELECT MODE';

    document.getElementById('lobby-modal').style.display = 'none';
    document.getElementById('end-modal').style.display = 'none';
    document.getElementById('setup-modal').style.display = 'flex';
    refreshReconnectBanner();
}

// ==========================================================================
// Local & AI Game Flow
// ==========================================================================

function startLocalOrAIMatch(mode) {
    matchGen++;
    clearPendingTimers();
    gameMode = mode;

    // 2-player matches use opposite corners (Green & Blue) for symmetric distance
    if (mode === 'ai') {
        players = {
            green:  { name: 'Player 1', isAI: false, active: true, uid: myUid },
            yellow: { name: 'CPU 1', isAI: true, active: numAIPlayers >= 2, uid: 'cpu_yellow' },
            blue:   { name: numAIPlayers >= 2 ? 'CPU 2' : 'CPU 1', isAI: true, active: true, uid: 'cpu_blue' },
            red:    { name: 'CPU 3', isAI: true, active: numAIPlayers >= 3, uid: 'cpu_red' }
        };
    } else {
        players = {
            green:  { name: 'Player 1 (Green)', isAI: false, active: true, uid: 'local_green' },
            yellow: { name: numLocalPlayers >= 3 ? 'Player 2 (Yellow)' : 'Empty', isAI: false, active: numLocalPlayers >= 3, uid: 'local_yellow' },
            blue:   { name: numLocalPlayers === 2 ? 'Player 2 (Blue)' : 'Player 3 (Blue)', isAI: false, active: true, uid: 'local_blue' },
            red:    { name: 'Player 4 (Red)', isAI: false, active: numLocalPlayers >= 4, uid: 'local_red' }
        };
    }

    tokens = createInitialTokensMap();
    currentTurn = 'green';
    diceValue = 1;
    hasRolled = false;
    consecutiveSixes = 0;
    turnForfeited = false;
    isRolling = false;
    isMovingToken = false;
    isSubmittingOnlineMove = false;
    isAnimatingOnlineEvent = false;
    gameStarted = true;
    gameFinished = false;

    document.getElementById('setup-modal').style.display = 'none';
    document.getElementById('mode-badge').textContent = mode === 'ai' ? 'VS COMPUTER' : 'LOCAL PASS & PLAY';
    const quitBtn = document.getElementById('quit-match-btn');
    if (quitBtn) {
        quitBtn.textContent = 'MENU';
        quitBtn.style.display = 'inline-block';
    }
    updateDiceUI(1);
    clearGameLogs();
    logToHUD('Ludo match started! Green rolls first.');
    setupPlayersUI();
    renderBoardTokens();
}

function triggerDiceRoll(isAuto = false) {
    if (!gameStarted || hasRolled || turnForfeited || isRolling || isMovingToken || isSubmittingOnlineMove || isAnimatingOnlineEvent || gameFinished) return;
    if (!isAuto && players[currentTurn]?.isAI) return;

    if (gameMode === 'online') {
        const canHostRollAI = isLobbyLeader && players[currentTurn]?.isAI;
        if (currentTurn !== myColorRole && !canHostRollAI) return;
    }

    isRolling = true;
    hasRolled = false;
    highlightActiveTurnUI();

    const diceEl = document.getElementById('dice-container');
    if (diceEl) diceEl.classList.add('dice-rolling');
    playRollSound();

    const rollGen = matchGen;
    scheduleTimer(() => {
        if (rollGen !== matchGen || !gameStarted || gameFinished) {
            isRolling = false;
            if (diceEl) diceEl.classList.remove('dice-rolling');
            return;
        }
        if (diceEl) diceEl.classList.remove('dice-rolling');

        const rolled = Math.floor(Math.random() * 6) + 1;
        diceValue = rolled;
        updateDiceUI(rolled);
        isRolling = false;

        if (gameMode === 'online') {
            submitOnlineRoll(rolled);
        } else {
            hasRolled = true;
            highlightActiveTurnUI();
            logToHUD(`${currentTurn.toUpperCase()} rolled a ${rolled}!`);
            processOfflineDiceResult();
        }
    }, DICE_ROLL_MS);
}

function processOfflineDiceResult() {
    if (diceValue === 6) {
        consecutiveSixes++;
        if (consecutiveSixes >= MAX_CONSECUTIVE_SIXES) {
            turnForfeited = true;
            consecutiveSixes = 0;
            highlightActiveTurnUI();
            logToHUD('Three 6s rolled in a row! Turn forfeited.');
            scheduleTimer(switchOfflineTurn, TURN_PAUSE_MS);
            return;
        }
    } else {
        consecutiveSixes = 0;
    }

    const movable = getMovableTokenIds(tokens, currentTurn, diceValue);
    if (movable.length === 0) {
        turnForfeited = true;
        highlightActiveTurnUI();
        logToHUD('No valid moves possible.');
        scheduleTimer(switchOfflineTurn, TURN_PAUSE_MS);
        return;
    }

    if (players[currentTurn]?.isAI) {
        scheduleTimer(() => {
            const aiChoice = selectBestAIMove(tokens, players, currentTurn, movable, diceValue);
            if (aiChoice !== null) {
                executeOfflineTokenMove(currentTurn, aiChoice);
            }
        }, 720);
    } else {
        const renderedMovable = updateMovableHighlightsOnly();
        scheduleSingleChoiceAutoMove(renderedMovable);
    }
}

function selectTokenToMove(id) {
    if (!canLocalHumanMove(currentTurn)) return;
    const movable = getMovableTokenIds(tokens, currentTurn, diceValue);
    if (!movable.includes(id)) return;

    if (gameMode === 'online') {
        submitOnlineMove(id);
    } else {
        executeOfflineTokenMove(currentTurn, id);
    }
}

function animateTokenPath(color, tokenId, fromStep, toStep, onDone) {
    let step = fromStep;
    const gen = matchGen;

    function tick() {
        if (gen !== matchGen) return;
        if (step >= toStep) {
            onDone();
            return;
        }
        step = step === 0 ? 1 : step + 1;
        tokens[color][tokenId] = step;
        renderBoardTokens();
        playStepSound();
        scheduleTimer(tick, STEP_ANIM_MS);
    }
    tick();
}

function executeOfflineTokenMove(color, tokenId) {
    const outcome = computeMoveOutcome(tokens, players, color, tokenId, diceValue);
    if (!outcome) return;

    isMovingToken = true;
    clearMovePreview();
    highlightActiveTurnUI();
    document.querySelectorAll('.token').forEach(el => el.classList.remove('movable'));

    animateTokenPath(color, tokenId, outcome.fromStep, outcome.toStep, () => {
        tokens = outcome.nextTokens;
        isMovingToken = false;

        if (outcome.capturedList.length > 0) {
            playCaptureSound();
            outcome.capturedList.forEach(cap => {
                logToHUD(`${players[color].name} captured ${players[cap.color].name}'s token!`);
            });
        }
        renderBoardTokens();

        if (outcome.won) {
            announceVictory(color);
            return;
        }

        if (outcome.rollAgain) {
            logToHUD(`${players[color].name} earns an extra roll!`);
            hasRolled = false;
            turnForfeited = false;
            highlightActiveTurnUI();
            if (players[color]?.isAI) {
                scheduleTimer(() => triggerDiceRoll(true), 800);
            }
        } else {
            switchOfflineTurn();
        }
    });
}

function switchOfflineTurn() {
    clearPendingTimers();
    if (gameFinished) return;
    currentTurn = getNextActiveColor(players, currentTurn);
    hasRolled = false;
    turnForfeited = false;
    consecutiveSixes = 0;

    logToHUD(`${players[currentTurn].name}'s turn.`);
    highlightActiveTurnUI();

    if (players[currentTurn]?.isAI) {
        scheduleTimer(() => triggerDiceRoll(true), 800);
    }
}

function announceVictory(color) {
    if (gameFinished) return;
    matchGen++;
    clearPendingTimers();
    gameFinished = true;
    isRolling = false;
    isMovingToken = false;
    isAnimatingOnlineEvent = false;
    highlightActiveTurnUI();
    playVictorySound();

    if (gameMode === 'online') {
        clearSavedRoomSession();
    }

    const titleEl = document.getElementById('end-modal-title');
    const msgEl = document.getElementById('end-modal-message');
    if (titleEl) titleEl.textContent = `${color.toUpperCase()} VICTORIOUS!`;
    if (msgEl) msgEl.textContent = `${players[color]?.name || color} has won the match!`;
    document.getElementById('end-modal').style.display = 'flex';

    // Only ranked modes (AI or Online) submit leaderboard results; Local Pass & Play stays unranked
    if (gameMode !== 'local') {
        const wonByHuman = gameMode === 'online' ? (color === myColorRole) : !players[color]?.isAI;
        if (window.parent && window.parent !== window) {
            window.parent.postMessage({
                type: 'FINIXX_GAME_OVER',
                game: 'ludo',
                score: wonByHuman ? 1000 : 0
            }, window.location.origin);
        }
    }
}

// ==========================================================================
// Online Multiplayer Sync (Transactional & Minimal Reads/Writes)
// ==========================================================================

async function handleCreateRoom() {
    if (!db) {
        showOnlineFormError('Firestore backend unavailable!');
        return;
    }
    myUid = ensureClientIdentity();
    const name = sanitizeNickname(document.getElementById('player-name-input')?.value);
    const btn = document.getElementById('create-room-btn');
    if (btn) btn.disabled = true;
    try {
        const res = await createOnlineRoomRecord(db, name, myUid);
        myPlayerName = res.name;
        roomCode = res.code;
        roomDocRef = res.ref;
        myColorRole = res.role;
        isLobbyLeader = res.isHost;
        openOnlineRoomListener();
    } catch (err) {
        showOnlineFormError(err?.message || 'Failed to create room.');
    } finally {
        if (btn) btn.disabled = false;
    }
}

async function handleJoinRoom(overrideCode) {
    if (!db) {
        showOnlineFormError('Firestore backend unavailable!');
        return;
    }
    myUid = ensureClientIdentity();
    const rawName = document.getElementById('player-name-input')?.value || getSavedRoomSession().name || 'Player';
    const rawCode = overrideCode || document.getElementById('room-code-input')?.value;
    const btn = document.getElementById('join-room-btn');
    if (btn) btn.disabled = true;
    try {
        const res = await joinOnlineRoomRecord(db, rawName, rawCode, myUid);
        myPlayerName = res.name;
        roomCode = res.code;
        roomDocRef = res.ref;
        myColorRole = res.role;
        isLobbyLeader = res.isHost;
        openOnlineRoomListener();
    } catch (err) {
        if (overrideCode) clearSavedRoomSession();
        refreshReconnectBanner();
        showOnlineFormError(err?.message || 'Could not join room.');
    } finally {
        if (btn) btn.disabled = false;
    }
}

function openOnlineRoomListener() {
    matchGen++;
    clearPendingTimers();
    if (unsubscribeRoom) {
        unsubscribeRoom();
        unsubscribeRoom = null;
    }
    lastAppliedEventSeq = null;
    queuedOnlineSnapshot = null;

    document.getElementById('setup-modal').style.display = 'none';
    document.getElementById('lobby-code').textContent = roomCode;

    unsubscribeRoom = roomDocRef.onSnapshot(doc => {
        if (!doc.exists) {
            clearSavedRoomSession();
            if (unsubscribeRoom) {
                unsubscribeRoom();
                unsubscribeRoom = null;
            }
            resetHUDForMenu();
            logToHUD('Online room was closed.');
            return;
        }
        const data = doc.data();
        if (!isValidRoomSnapshot(data)) {
            console.warn('[Ludo] Ignoring malformed online room snapshot.');
            return;
        }
        handleOnlineSnapshot(data);
    }, err => {
        console.error('[Ludo] Room listener error:', err);
        showOnlineFormError('Connection lost: ' + err.message);
    });
}

function updateLobbyPlayersUI(list, hostUid) {
    const listEl = document.getElementById('lobby-players-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    list.forEach(p => {
        const row = document.createElement('div');
        row.className = 'lobby-player-row';

        const leftSpan = document.createElement('span');
        const dot = document.createElement('span');
        dot.style.cssText = `background:${COLOR_HEX[p.color] || '#dfc06f'}; width:10px; height:10px; display:inline-block; border-radius:50%; margin-right:10px;`;
        leftSpan.appendChild(dot);
        const tag = p.uid === hostUid ? ' [HOST]' : p.isAI ? ' [CPU]' : '';
        leftSpan.appendChild(document.createTextNode(`${p.name}${tag}`));

        const rightSpan = document.createElement('span');
        rightSpan.style.cssText = 'color:#9692a8; font-size:14px;';
        rightSpan.textContent = p.color.toUpperCase();

        row.appendChild(leftSpan);
        row.appendChild(rightSpan);
        listEl.appendChild(row);
    });
}

function handleOnlineSnapshot(data) {
    const effectiveHostUid = getEffectiveHostUid(data.playersList);
    isLobbyLeader = effectiveHostUid === myUid;

    if (data.status === 'waiting') {
        document.getElementById('lobby-modal').style.display = 'flex';
        updateLobbyPlayersUI(data.playersList, effectiveHostUid);
        const startBtn = document.getElementById('start-online-btn');
        const botControls = document.getElementById('lobby-bot-controls');
        if (startBtn) {
            startBtn.style.display = isLobbyLeader ? 'block' : 'none';
            startBtn.disabled = data.playersList.length < 2;
        }
        if (botControls) {
            botControls.style.display = isLobbyLeader ? 'flex' : 'none';
            const addBtn = document.getElementById('add-bot-btn');
            const remBtn = document.getElementById('remove-bot-btn');
            if (addBtn) addBtn.disabled = data.playersList.length >= 4;
            if (remBtn) remBtn.disabled = !data.playersList.some(p => p.isAI);
        }
        return;
    }

    // Entered active or finished match
    if (gameMode !== 'online' || !gameStarted) {
        document.getElementById('lobby-modal').style.display = 'none';
        gameMode = 'online';
        gameStarted = true;
        clearGameLogs();
        logToHUD(`Joined Online Match (${roomCode}) as ${myColorRole.toUpperCase()}.`);
        const quitBtn = document.getElementById('quit-match-btn');
        if (quitBtn) {
            quitBtn.textContent = 'LEAVE';
            quitBtn.style.display = 'inline-block';
        }
        document.getElementById('mode-badge').textContent = `ONLINE: ${roomCode}`;
        startCountdownTimerUI();
    }

    if (isAnimatingOnlineEvent) {
        queuedOnlineSnapshot = data;
        return;
    }

    processOnlineRoomState(data);
}

function processOnlineRoomState(data) {
    players = playersListToMap(data.playersList);
    const evt = data.lastMove || null;
    onlineTurnDeadline = typeof evt?.turnDeadline === 'number' ? evt.turnDeadline : 0;
    const incomingSeq = typeof evt?.seq === 'number' ? evt.seq : 0;

    // Initial connect or reconnect mid-game: sync board directly without replaying old events
    if (lastAppliedEventSeq === null || incomingSeq <= lastAppliedEventSeq) {
        lastAppliedEventSeq = incomingSeq;
        applyImmediateOnlineState(data);
        return;
    }

    lastAppliedEventSeq = incomingSeq;

    if (!evt || evt.type === 'start') {
        applyImmediateOnlineState(data);
        logToHUD(`Match started! ${players[currentTurn]?.name}'s turn.`);
        return;
    }

    if (evt.type === 'roll') {
        const shouldAnimateSpin = skipLocalRollSeq !== incomingSeq;
        skipLocalRollSeq = -1;
        if (shouldAnimateSpin) {
            isAnimatingOnlineEvent = true;
            const diceEl = document.getElementById('dice-container');
            if (diceEl) diceEl.classList.add('dice-rolling');
            playRollSound();
            scheduleTimer(() => {
                if (diceEl) diceEl.classList.remove('dice-rolling');
                isAnimatingOnlineEvent = false;
                applyImmediateOnlineState(data);
                logToHUD(`${evt.color.toUpperCase()} rolled a ${evt.rollValue}!`);
                flushQueuedOnlineSnapshot();
            }, 340);
        } else {
            applyImmediateOnlineState(data);
            logToHUD(`${evt.color.toUpperCase()} rolled a ${evt.rollValue}!`);
        }
        return;
    }

    if (evt.type === 'roll_skip') {
        isAnimatingOnlineEvent = true;
        updateDiceUI(evt.rollValue);
        diceValue = evt.rollValue;
        logToHUD(`${evt.color.toUpperCase()} rolled a ${evt.rollValue}!`);
        logToHUD(evt.reason === 'three_sixes'
            ? 'Three 6s rolled in a row! Turn forfeited.'
            : `No valid moves for ${evt.color.toUpperCase()}.`);
        highlightActiveTurnUI();

        scheduleTimer(() => {
            isAnimatingOnlineEvent = false;
            applyImmediateOnlineState(data);
            flushQueuedOnlineSnapshot();
        }, TURN_PAUSE_MS);
        return;
    }

    if (evt.type === 'move') {
        isAnimatingOnlineEvent = true;
        isMovingToken = true;
        highlightActiveTurnUI();
        animateTokenPath(evt.color, evt.tokenId, evt.fromStep, evt.toStep, () => {
            isMovingToken = false;
            isAnimatingOnlineEvent = false;
            if (Array.isArray(evt.captured) && evt.captured.length > 0) {
                playCaptureSound();
                evt.captured.forEach(cap => {
                    logToHUD(`${evt.color.toUpperCase()} captured ${cap.color.toUpperCase()}'s token!`);
                });
            }
            if (evt.extraRoll && !evt.won) {
                logToHUD(`${evt.color.toUpperCase()} earns an extra roll!`);
            }
            applyImmediateOnlineState(data);
            flushQueuedOnlineSnapshot();
        });
        return;
    }

    if (evt.type === 'timeout') {
        logToHUD(`${evt.color.toUpperCase()} timed out — turn skipped.`);
        applyImmediateOnlineState(data);
        return;
    }

    if (evt.type === 'player_left' || evt.type === 'forfeit_win') {
        logToHUD(`${String(evt.color || '').toUpperCase()} left the match.`);
        applyImmediateOnlineState(data);
        return;
    }

    applyImmediateOnlineState(data);
}

function flushQueuedOnlineSnapshot() {
    if (!queuedOnlineSnapshot || isAnimatingOnlineEvent) return;
    const nextSnap = queuedOnlineSnapshot;
    queuedOnlineSnapshot = null;
    processOnlineRoomState(nextSnap);
}

function applyImmediateOnlineState(data) {
    tokens = cloneTokensMap(data.tokens);
    currentTurn = data.currentTurn;
    diceValue = data.diceValue;
    hasRolled = data.hasRolled;
    consecutiveSixes = data.consecutiveSixes || 0;
    turnForfeited = false;
    isSubmittingOnlineMove = false;

    setupPlayersUI();
    renderBoardTokens();
    updateDiceUI(diceValue);
    highlightActiveTurnUI();

    if (data.status === 'finished') {
        const winner = data.lastMove?.winner || COLORS_ORDER.find(c => players[c]?.active && tokens[c].every(s => s === HOME_GOAL_STEP)) || currentTurn;
        announceVictory(winner);
        return;
    }

    if (hasRolled && currentTurn === myColorRole && !players[currentTurn]?.isAI) {
        const movable = updateMovableHighlightsOnly();
        scheduleSingleChoiceAutoMove(movable);
    }

    if (isLobbyLeader && players[currentTurn]?.isAI && !isRolling && !isMovingToken) {
        scheduleTimer(() => {
            if (!gameStarted || gameFinished || isAnimatingOnlineEvent) return;
            if (!hasRolled) {
                triggerDiceRoll(true);
            } else {
                const movable = getMovableTokenIds(tokens, currentTurn, diceValue);
                if (movable.length > 0) {
                    const choice = selectBestAIMove(tokens, players, currentTurn, movable, diceValue);
                    if (choice !== null) submitOnlineMove(choice);
                }
            }
        }, 720);
    }
}

async function submitOnlineRoll(rollVal) {
    if (!roomDocRef || isSubmittingOnlineMove) return;
    isSubmittingOnlineMove = true;
    highlightActiveTurnUI();
    try {
        skipLocalRollSeq = (lastAppliedEventSeq || 0) + 1;
        await commitOnlineRollRecord(db, roomDocRef, myUid, rollVal);
    } catch (err) {
        skipLocalRollSeq = -1;
        console.error('[Ludo] Online roll failed:', err);
        logToHUD(err?.message || 'Roll rejected.');
    } finally {
        isSubmittingOnlineMove = false;
        highlightActiveTurnUI();
    }
}

async function submitOnlineMove(tokenId) {
    if (!roomDocRef || isSubmittingOnlineMove) return;
    isSubmittingOnlineMove = true;
    clearMovePreview();
    highlightActiveTurnUI();
    try {
        await commitOnlineMoveRecord(db, roomDocRef, myUid, tokenId);
    } catch (err) {
        console.error('[Ludo] Online move failed:', err);
        logToHUD(err?.message || 'Move rejected.');
    } finally {
        isSubmittingOnlineMove = false;
        highlightActiveTurnUI();
    }
}

function startCountdownTimerUI() {
    if (countdownInterval) clearInterval(countdownInterval);
    const pill = document.getElementById('turn-timer-pill');
    const skipBtn = document.getElementById('skip-afk-btn');
    if (pill) pill.style.display = 'inline-block';

    countdownInterval = setInterval(() => {
        if (gameMode !== 'online' || !gameStarted || gameFinished) {
            if (pill) pill.style.display = 'none';
            if (skipBtn) skipBtn.style.display = 'none';
            return;
        }
        const remMs = Math.max(0, onlineTurnDeadline - Date.now());
        const secs = Math.ceil(remMs / 1000);
        if (pill) {
            pill.textContent = `${secs}s`;
            pill.classList.toggle('timer-urgent', secs <= 8);
        }
        if (skipBtn) {
            const canSkip = remMs === 0 && currentTurn !== myColorRole && players[myColorRole]?.active;
            skipBtn.style.display = canSkip ? 'inline-block' : 'none';
        }
    }, 500);
}

// ==========================================================================
// Logs & DOM Event Wiring
// ==========================================================================

function clearGameLogs() {
    const logs = document.getElementById('game-logs');
    if (logs) logs.innerHTML = '';
}

function logToHUD(msg) {
    const logs = document.getElementById('game-logs');
    if (!logs) return;
    const entry = document.createElement('div');
    entry.className = 'log-entry';
    entry.textContent = `> ${msg}`;
    logs.insertBefore(entry, logs.firstChild);
    while (logs.children.length > 40) {
        logs.removeChild(logs.lastChild);
    }
}

function bindUIListeners() {
    document.querySelectorAll('.mode-select-btn').forEach(btn => {
        btn.addEventListener('click', () => setPlayMode(btn.dataset.mode));
    });

    document.querySelectorAll('[data-ai-count]').forEach(btn => {
        btn.addEventListener('click', () => {
            numAIPlayers = Number(btn.dataset.aiCount) || 1;
            document.querySelectorAll('[data-ai-count]').forEach(b => b.classList.toggle('selected', b === btn));
        });
    });

    document.querySelectorAll('[data-local-count]').forEach(btn => {
        btn.addEventListener('click', () => {
            numLocalPlayers = Number(btn.dataset.localCount) || 4;
            document.querySelectorAll('[data-local-count]').forEach(b => b.classList.toggle('selected', b === btn));
        });
    });

    document.getElementById('start-ai-btn')?.addEventListener('click', () => startLocalOrAIMatch('ai'));
    document.getElementById('start-local-btn')?.addEventListener('click', () => startLocalOrAIMatch('local'));

    document.getElementById('create-room-btn')?.addEventListener('click', handleCreateRoom);
    document.getElementById('join-room-btn')?.addEventListener('click', () => handleJoinRoom());
    document.getElementById('rejoin-room-btn')?.addEventListener('click', () => {
        const saved = getSavedRoomSession();
        if (saved.code) handleJoinRoom(saved.code);
    });

    document.getElementById('add-bot-btn')?.addEventListener('click', async () => {
        if (db && roomDocRef) {
            try { await toggleOnlineBotSeat(db, roomDocRef, myUid, true); } catch (e) { logToHUD(e.message); }
        }
    });
    document.getElementById('remove-bot-btn')?.addEventListener('click', async () => {
        if (db && roomDocRef) {
            try { await toggleOnlineBotSeat(db, roomDocRef, myUid, false); } catch (e) { logToHUD(e.message); }
        }
    });

    document.getElementById('start-online-btn')?.addEventListener('click', async () => {
        if (db && roomDocRef && isLobbyLeader) {
            try { await startOnlineMatchRecord(db, roomDocRef, myUid); } catch (e) { logToHUD(e.message); }
        }
    });

    const leaveOnlineHandler = async () => {
        const refToLeave = roomDocRef;
        clearPendingTimers();
        if (unsubscribeRoom) {
            unsubscribeRoom();
            unsubscribeRoom = null;
        }
        try {
            if (db && refToLeave) await leaveOnlineRoomRecord(db, refToLeave, myUid);
        } catch (err) {
            console.error('[Ludo] Leave error:', err);
        }
        resetHUDForMenu();
    };

    document.getElementById('leave-lobby-btn')?.addEventListener('click', leaveOnlineHandler);
    document.getElementById('quit-match-btn')?.addEventListener('click', async () => {
        if (gameMode === 'online' && roomDocRef) {
            await leaveOnlineHandler();
        } else {
            resetHUDForMenu();
        }
    });

    document.getElementById('skip-afk-btn')?.addEventListener('click', async () => {
        if (db && roomDocRef) {
            try { await skipExpiredTurnRecord(db, roomDocRef, myUid); } catch (e) { logToHUD(e.message); }
        }
    });

    const diceContainer = document.getElementById('dice-container');
    diceContainer?.addEventListener('click', () => triggerDiceRoll(false));
    diceContainer?.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            triggerDiceRoll(false);
        }
    });
    document.getElementById('roll-btn')?.addEventListener('click', () => triggerDiceRoll(false));

    document.getElementById('rules-btn')?.addEventListener('click', () => {
        document.getElementById('rules-modal').style.display = 'flex';
    });
    document.getElementById('close-rules-btn')?.addEventListener('click', () => {
        document.getElementById('rules-modal').style.display = 'none';
    });
    document.getElementById('end-lobby-btn')?.addEventListener('click', resetHUDForMenu);
}

function bootstrap() {
    buildLudoBoard();
    updateDiceUI(1);
    bindUIListeners();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
} else {
    bootstrap();
}
