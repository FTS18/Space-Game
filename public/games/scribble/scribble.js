// Finixx Scribble Engine - Transactional Multiplayer & Low-Write Timer Sync

let db = null;

function ensureClientIdentity() {
    try {
        if (typeof firebase !== 'undefined' && Array.isArray(firebase.apps) && firebase.apps.length > 0 && firebase.auth) {
            const current = firebase.auth().currentUser;
            if (current && current.uid) return current.uid;
        }
    } catch {
        // Ignore uninitialized Firebase before FINIXX_FIREBASE_CONFIG arrives
    }
    try {
        const existing = window.sessionStorage.getItem('finixx_scribble_uid');
        if (existing) return existing;
        const created = (window.crypto && window.crypto.randomUUID)
            ? window.crypto.randomUUID()
            : 'guest_' + Math.random().toString(36).slice(2, 12);
        window.sessionStorage.setItem('finixx_scribble_uid', created);
        return created;
    } catch {
        if (!window._scribbleUid) window._scribbleUid = 'guest_' + Math.random().toString(36).slice(2, 12);
        return window._scribbleUid;
    }
}

let myUid = ensureClientIdentity();

function saveRoomSession(code, name) {
    try {
        if (code) window.sessionStorage.setItem('finixx_scribble_room', code);
        if (name) window.sessionStorage.setItem('finixx_scribble_name', name);
    } catch { /* Ignore */ }
}

function getRoomSession() {
    try {
        return {
            code: window.sessionStorage.getItem('finixx_scribble_room') || '',
            name: window.sessionStorage.getItem('finixx_scribble_name') || ''
        };
    } catch {
        return { code: '', name: '' };
    }
}

function clearRoomSession() {
    try {
        window.sessionStorage.removeItem('finixx_scribble_room');
    } catch { /* Ignore */ }
}

function initScribbleFirebase(config) {
    if (db || !config || !config.apiKey) return;
    try {
        if (typeof firebase !== 'undefined') {
            if (!firebase.apps.length) firebase.initializeApp(config);
            db = firebase.firestore();
            myUid = ensureClientIdentity();
        }
    } catch (e) {
        console.error('[Scribble] Firebase init failed:', e);
    }
}

const params = new URLSearchParams(window.location.search);
if (params.get('apiKey')) {
    initScribbleFirebase({
        apiKey: params.get('apiKey'),
        authDomain: params.get('authDomain'),
        projectId: params.get('projectId'),
        storageBucket: params.get('storageBucket'),
        messagingSenderId: params.get('messagingSenderId'),
        appId: params.get('appId')
    });
} else {
    window.addEventListener('message', event => {
        if (event.origin !== window.location.origin || event.source !== window.parent) return;
        if (event.data && event.data.type === 'FINIXX_FIREBASE_CONFIG') {
            initScribbleFirebase(event.data.config);
        }
    });
    if (window.parent && window.parent !== window) {
        const reqCfg = () => {
            if (db) return;
            window.parent.postMessage({ type: 'FINIXX_REQUEST_FIREBASE_CONFIG' }, window.location.origin);
        };
        reqCfg();
        let tries = 0;
        const id = setInterval(() => {
            if (db || tries >= 8) {
                clearInterval(id);
                return;
            }
            tries++;
            reqCfg();
        }, 250);
    }
}

function showToast(msg) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = msg;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 500);
    }, 2800);
}

const WORD_LIST = [
    'apple', 'banana', 'cat', 'dog', 'house', 'car', 'plane', 'ship', 'cloud', 'rain',
    'sun', 'moon', 'star', 'tree', 'flower', 'grass', 'sword', 'shield', 'dragon', 'alien',
    'robot', 'pizza', 'burger', 'cake', 'clock', 'shoe', 'shirt', 'book', 'pencil', 'guitar',
    'phone', 'bottle', 'window', 'door', 'table', 'chair', 'bed', 'lamp', 'key', 'coin',
    'duck', 'fish', 'frog', 'bird', 'lion', 'tiger', 'bear', 'snake', 'mouse', 'elephant',
    'rocket', 'planet', 'castle', 'bridge', 'train', 'bicycle', 'camera', 'crown', 'diamond', 'anchor',
    'compass', 'balloon', 'umbrella', 'glasses', 'hat', 'watch', 'candle', 'trophy', 'drum', 'violin',
    'volcano', 'island', 'mountain', 'waterfall', 'rainbow', 'tornado', 'snowman', 'campfire', 'tent', 'lighthouse',
    'whale', 'shark', 'octopus', 'dolphin', 'butterfly', 'spider', 'turtle', 'penguin', 'cactus', 'mushroom',
    'sandwich', 'icecream', 'donut', 'coffee', 'popcorn', 'cherry', 'watermelon', 'pineapple', 'helmet', 'backpack',
    'submarine', 'helicopter', 'skateboard', 'basketball', 'soccer', 'feather', 'magnet', 'telescope', 'microscope', 'battery'
];

const TURN_DURATION_SEC = 80;
const MAX_ROUNDS = 3;
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let roomCode = '';
let playerName = '';
let isHost = false;
let myPlayerIndex = -1;
let localRoomState = null;
let unsubscribeRoom = null;
let localCountdownId = null;
let turnAdvanceTimer = null;
let isEndingTurn = false;
let lastSelectionTurnKey = '';
let lastDrawingTurnKey = '';
let turnStartMs = 0;
let renderedGuessesCount = -1;
let hasSentGameOver = false;
const usedWords = new Set();

const canvas = document.getElementById('drawing-canvas');
const ctx = canvas.getContext('2d');
const canvasContainer = document.getElementById('canvas-container');

let isDrawing = false;
let drawingPoints = [];
let currentColor = '#000000';
let currentSize = 4;
let currentTool = 'pen';
let localStrokesRenderedCount = 0;

function hexToRgba(hex) {
    const clean = String(hex || '#000000').replace('#', '');
    if (clean.length !== 6) return [0, 0, 0, 255];
    return [
        parseInt(clean.slice(0, 2), 16) || 0,
        parseInt(clean.slice(2, 4), 16) || 0,
        parseInt(clean.slice(4, 6), 16) || 0,
        255
    ];
}

function floodFillCanvas(normX, normY, fillHex) {
    if (!ctx || !canvas.width || !canvas.height) return;
    const w = canvas.width;
    const h = canvas.height;
    const startX = Math.max(0, Math.min(w - 1, Math.floor(normX * w)));
    const startY = Math.max(0, Math.min(h - 1, Math.floor(normY * h)));
    const img = ctx.getImageData(0, 0, w, h);
    const data = img.data;
    const baseIdx = (startY * w + startX) * 4;
    const tr = data[baseIdx], tg = data[baseIdx + 1], tb = data[baseIdx + 2];
    const [fr, fg, fb, fa] = hexToRgba(fillHex);
    if (Math.abs(tr - fr) < 10 && Math.abs(tg - fg) < 10 && Math.abs(tb - fb) < 10) return;

    const tol = 28;
    const visited = new Uint8Array(w * h);
    const stack = [startX, startY];
    while (stack.length > 0) {
        const y = stack.pop();
        const x = stack.pop();
        if (x < 0 || x >= w || y < 0 || y >= h) continue;
        const pIdx = y * w + x;
        if (visited[pIdx]) continue;
        const i = pIdx * 4;
        if (
            Math.abs(data[i] - tr) > tol ||
            Math.abs(data[i + 1] - tg) > tol ||
            Math.abs(data[i + 2] - tb) > tol
        ) {
            continue;
        }
        visited[pIdx] = 1;
        data[i] = fr;
        data[i + 1] = fg;
        data[i + 2] = fb;
        data[i + 3] = fa;
        stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
    }
    ctx.putImageData(img, 0, 0);
}

function clearTimers() {
    if (localCountdownId) {
        clearInterval(localCountdownId);
        localCountdownId = null;
    }
    if (turnAdvanceTimer) {
        clearTimeout(turnAdvanceTimer);
        turnAdvanceTimer = null;
    }
}

function resizeCanvas() {
    if (!canvasContainer || !canvas) return;
    canvas.width = Math.max(100, canvasContainer.clientWidth);
    canvas.height = Math.max(100, canvasContainer.clientHeight);
    localStrokesRenderedCount = 0;
    redrawCanvas();
}
window.addEventListener('resize', resizeCanvas);
setTimeout(resizeCanvas, 80);

// Drawing input handlers
canvas.addEventListener('mousedown', startDrawing);
canvas.addEventListener('mousemove', draw);
canvas.addEventListener('mouseup', stopDrawing);
canvas.addEventListener('mouseleave', stopDrawing);

canvas.addEventListener('touchstart', e => {
    const touch = e.touches[0];
    canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: touch.clientX, clientY: touch.clientY }));
    e.preventDefault();
}, { passive: false });
canvas.addEventListener('touchmove', e => {
    const touch = e.touches[0];
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: touch.clientX, clientY: touch.clientY }));
    e.preventDefault();
}, { passive: false });
canvas.addEventListener('touchend', e => {
    canvas.dispatchEvent(new MouseEvent('mouseup', {}));
    e.preventDefault();
}, { passive: false });

function isActiveDrawer() {
    if (!localRoomState || localRoomState.status !== 'drawing') return false;
    const drawer = (localRoomState.players || [])[localRoomState.currentDrawerIndex];
    return Boolean(drawer && drawer.uid === myUid);
}

function getMousePos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
        x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
        y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)))
    };
}

function startDrawing(e) {
    if (!isActiveDrawer()) return;
    const pos = getMousePos(e);
    if (currentTool === 'fill') {
        floodFillCanvas(pos.x, pos.y, currentColor);
        if (db && roomCode) {
            db.collection('scribble_rooms').doc(roomCode).update({
                strokes: firebase.firestore.FieldValue.arrayUnion({
                    type: 'fill',
                    x: pos.x,
                    y: pos.y,
                    color: currentColor
                })
            }).catch(err => console.log('Upload fill error:', err));
        }
        return;
    }
    isDrawing = true;
    drawingPoints = [pos];
}

function draw(e) {
    if (!isDrawing) return;
    const pos = getMousePos(e);
    ctx.strokeStyle = currentColor;
    ctx.lineWidth = currentSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const lastPos = drawingPoints[drawingPoints.length - 1];
    if (lastPos) {
        const dx = (pos.x - lastPos.x) * canvas.width;
        const dy = (pos.y - lastPos.y) * canvas.height;
        if (Math.hypot(dx, dy) >= 3) {
            drawingPoints.push(pos);
        }
        ctx.beginPath();
        ctx.moveTo(lastPos.x * canvas.width, lastPos.y * canvas.height);
        ctx.lineTo(pos.x * canvas.width, pos.y * canvas.height);
        ctx.stroke();
    }
}

function stopDrawing() {
    if (!isDrawing) return;
    isDrawing = false;
    if (!isActiveDrawer() || drawingPoints.length === 0 || !db || !roomCode) return;

    if (drawingPoints.length === 1) {
        ctx.fillStyle = currentColor;
        ctx.beginPath();
        ctx.arc(drawingPoints[0].x * canvas.width, drawingPoints[0].y * canvas.height, currentSize / 2, 0, Math.PI * 2);
        ctx.fill();
    }

    const completedStroke = {
        points: drawingPoints,
        color: currentColor,
        size: currentSize,
        sizeRatio: Number((currentSize / Math.max(1, canvas.width)).toFixed(5))
    };

    db.collection('scribble_rooms').doc(roomCode).update({
        strokes: firebase.firestore.FieldValue.arrayUnion(completedStroke)
    }).catch(err => console.log('Upload stroke error:', err));
}

function redrawCanvas() {
    if (!localRoomState || !ctx) return;
    ctx.fillStyle = '#f7f6f9';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const strokes = localRoomState.strokes || [];
    strokes.forEach(stroke => {
        if (stroke.type === 'fill') {
            floodFillCanvas(Number(stroke.x) || 0, Number(stroke.y) || 0, stroke.color);
            return;
        }
        if (!stroke.points || stroke.points.length === 0) return;
        const lineW = typeof stroke.sizeRatio === 'number'
            ? Math.max(2, stroke.sizeRatio * canvas.width)
            : (stroke.size || 4);

        if (stroke.points.length === 1) {
            ctx.fillStyle = stroke.color;
            ctx.beginPath();
            ctx.arc(stroke.points[0].x * canvas.width, stroke.points[0].y * canvas.height, lineW / 2, 0, Math.PI * 2);
            ctx.fill();
            return;
        }
        ctx.strokeStyle = stroke.color;
        ctx.lineWidth = lineW;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(stroke.points[0].x * canvas.width, stroke.points[0].y * canvas.height);
        for (let i = 1; i < stroke.points.length; i++) {
            ctx.lineTo(stroke.points[i].x * canvas.width, stroke.points[i].y * canvas.height);
        }
        ctx.stroke();
    });
    localStrokesRenderedCount = strokes.length;
}

// Brush controls
document.querySelectorAll('.color-dot').forEach(dot => {
    dot.addEventListener('click', () => {
        document.querySelectorAll('.color-dot').forEach(d => d.classList.remove('active'));
        dot.classList.add('active');
        currentColor = dot.getAttribute('data-color');
    });
});

document.querySelectorAll('.size-btn[data-size]').forEach(btn => {
    btn.addEventListener('click', () => {
        currentTool = 'pen';
        document.getElementById('btn-fill-tool')?.classList.remove('active');
        document.querySelectorAll('.brush-sizes .size-btn[data-size]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentSize = parseInt(btn.getAttribute('data-size'), 10) || 4;
    });
});

document.getElementById('btn-fill-tool')?.addEventListener('click', () => {
    currentTool = currentTool === 'fill' ? 'pen' : 'fill';
    document.getElementById('btn-fill-tool')?.classList.toggle('active', currentTool === 'fill');
});

document.querySelectorAll('.mobile-panel-tab').forEach(tabBtn => {
    tabBtn.addEventListener('click', () => {
        const mode = tabBtn.getAttribute('data-tab');
        document.querySelectorAll('.mobile-panel-tab').forEach(b => b.classList.toggle('active', b === tabBtn));
        const layout = document.querySelector('.game-layout');
        if (!layout) return;
        layout.classList.toggle('mobile-hide-scores', mode !== 'players');
        layout.classList.toggle('mobile-hide-chat', mode === 'players');
        resizeCanvas();
    });
});
document.querySelector('.game-layout')?.classList.add('mobile-hide-scores');

document.getElementById('btn-undo-stroke')?.addEventListener('click', () => {
    if (!isActiveDrawer() || !db || !roomCode) return;
    const roomRef = db.collection('scribble_rooms').doc(roomCode);
    db.runTransaction(async tx => {
        const snap = await tx.get(roomRef);
        if (!snap.exists) return;
        const data = snap.data();
        const drawer = (data.players || [])[data.currentDrawerIndex];
        if (!drawer || drawer.uid !== myUid || data.status !== 'drawing') return;
        const strokes = Array.isArray(data.strokes) ? [...data.strokes] : [];
        if (strokes.length === 0) return;
        strokes.pop();
        tx.update(roomRef, { strokes });
    }).catch(err => showToast('Undo failed: ' + err.message));
});

document.getElementById('btn-clear-canvas')?.addEventListener('click', () => {
    if (!isActiveDrawer() || !db || !roomCode) return;
    const roomRef = db.collection('scribble_rooms').doc(roomCode);
    db.runTransaction(async tx => {
        const snap = await tx.get(roomRef);
        if (!snap.exists) return;
        const data = snap.data();
        const drawer = (data.players || [])[data.currentDrawerIndex];
        if (!drawer || drawer.uid !== myUid || data.status !== 'drawing') return;
        tx.update(roomRef, { strokes: [] });
    }).catch(err => showToast('Clear failed: ' + err.message));
});

function refreshReconnectBanner() {
    const saved = getRoomSession();
    const banner = document.getElementById('reconnect-banner');
    const label = document.getElementById('reconnect-label');
    const nameInput = document.getElementById('player-name-input');
    if (nameInput && !nameInput.value && saved.name) nameInput.value = saved.name;
    if (banner && label) {
        if (saved.code && /^[A-Z0-9]{4}$/.test(saved.code)) {
            label.textContent = `Resume room ${saved.code}`;
            banner.style.display = 'flex';
        } else {
            banner.style.display = 'none';
        }
    }
}

document.getElementById('btn-create-room')?.addEventListener('click', createRoom);
document.getElementById('btn-join-room')?.addEventListener('click', () => joinRoom());
document.getElementById('btn-rejoin-room')?.addEventListener('click', () => {
    const saved = getRoomSession();
    if (saved.code) joinRoom(saved.code);
});
document.getElementById('btn-start-game')?.addEventListener('click', startGame);
document.getElementById('btn-leave-lobby')?.addEventListener('click', leaveLobby);
document.getElementById('btn-quit-game')?.addEventListener('click', leaveLobby);
document.getElementById('btn-play-again')?.addEventListener('click', leaveLobby);
document.getElementById('btn-send-chat')?.addEventListener('click', submitChatGuess);
document.getElementById('btn-show-rules')?.addEventListener('click', () => {
    showToast('DRAW, GUESS FAST FOR BONUS POINTS, 3 ROUNDS!');
});
document.getElementById('chat-input')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') submitChatGuess();
});

function generateRoomCode() {
    let code = '';
    for (let i = 0; i < 4; i++) {
        code += ROOM_ALPHABET.charAt(Math.floor(Math.random() * ROOM_ALPHABET.length));
    }
    return code;
}

function sanitizeNickname(raw) {
    return String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 16);
}

async function createRoom() {
    if (!db) {
        showToast('Connecting to server, please try again...');
        return;
    }
    myUid = ensureClientIdentity();
    let desired = sanitizeNickname(document.getElementById('player-name-input')?.value);
    if (!desired) desired = 'Player' + Math.floor(Math.random() * 9000 + 1000);

    for (let attempt = 0; attempt < 5; attempt++) {
        const candidateCode = generateRoomCode();
        const roomRef = db.collection('scribble_rooms').doc(candidateCode);
        try {
            await db.runTransaction(async tx => {
                const snap = await tx.get(roomRef);
                if (snap.exists) throw new Error('ROOM_EXISTS');
                tx.set(roomRef, {
                    roomCode: candidateCode,
                    status: 'waiting',
                    players: [{ name: desired, score: 0, isHost: true, isCorrect: false, active: true, uid: myUid }],
                    currentDrawerIndex: 0,
                    currentWord: '',
                    round: 0,
                    timer: 0,
                    strokes: [],
                    guesses: [],
                    createdAt: firebase.firestore.FieldValue.serverTimestamp()
                });
            });
            roomCode = candidateCode;
            playerName = desired;
            isHost = true;
            usedWords.clear();
            saveRoomSession(roomCode, playerName);
            enterLobby();
            return;
        } catch (err) {
            if (err && err.message === 'ROOM_EXISTS') continue;
            showToast('Error creating cabinet: ' + (err?.message || err));
            return;
        }
    }
    showToast('Could not allocate room code. Please try again.');
}

async function joinRoom(overrideCode) {
    if (!db) {
        showToast('Connecting to server, please try again...');
        return;
    }
    myUid = ensureClientIdentity();
    let desiredName = sanitizeNickname(document.getElementById('player-name-input')?.value || getRoomSession().name);
    if (!desiredName) desiredName = 'Player' + Math.floor(Math.random() * 9000 + 1000);

    const targetCode = String(overrideCode || document.getElementById('room-code-input')?.value || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(targetCode)) {
        showToast('Please enter a valid 4-letter room code!');
        return;
    }

    const roomRef = db.collection('scribble_rooms').doc(targetCode);
    let finalName = desiredName;
    let reconnectedHost = false;

    try {
        await db.runTransaction(async tx => {
            const doc = await tx.get(roomRef);
            if (!doc.exists) throw new Error('Room not found!');
            const data = doc.data();
            const playersList = Array.isArray(data.players) ? [...data.players] : [];
            const existing = playersList.find(p => p.uid === myUid);

            if (existing) {
                if (data.status === 'gameover') throw new Error('That game has already ended.');
                finalName = existing.name;
                reconnectedHost = Boolean(existing.isHost);
                return;
            }

            if (data.status !== 'waiting') throw new Error('Game is already in progress!');
            if (playersList.length >= 12) throw new Error('Cabinet is full!');

            finalName = desiredName;
            if (playersList.some(p => String(p.name || '').toLowerCase() === finalName.toLowerCase())) {
                finalName = `${desiredName.slice(0, 12)}#${Math.floor(Math.random() * 90 + 10)}`;
            }

            playersList.push({
                name: finalName,
                score: 0,
                isHost: false,
                isCorrect: false,
                active: true,
                uid: myUid
            });
            tx.update(roomRef, { players: playersList });
        });

        playerName = finalName;
        roomCode = targetCode;
        isHost = reconnectedHost;
        saveRoomSession(roomCode, playerName);
        enterLobby();
    } catch (err) {
        if (overrideCode) clearRoomSession();
        refreshReconnectBanner();
        showToast(err?.message || 'Error joining room.');
    }
}

function enterLobby() {
    document.getElementById('lobby-setup-view').style.display = 'none';
    document.getElementById('lobby-gameover-view').style.display = 'none';
    document.getElementById('lobby-waiting-view').style.display = 'block';
    document.getElementById('lobby-code-display').textContent = roomCode;
    document.getElementById('btn-quit-game').style.display = 'block';
    lastSelectionTurnKey = '';
    lastDrawingTurnKey = '';
    renderedGuessesCount = -1;
    hasSentGameOver = false;
    isEndingTurn = false;

    if (unsubscribeRoom) unsubscribeRoom();
    unsubscribeRoom = db.collection('scribble_rooms').doc(roomCode).onSnapshot(doc => {
        if (!doc.exists) {
            showToast('Room closed.');
            resetLocalLobbyState();
            return;
        }
        handleRoomStateUpdate(doc.data());
    }, err => {
        showToast('Room connection error: ' + err.message);
    });

    if (window.parent && window.parent.playLaserSound) window.parent.playLaserSound();
}

function resetLocalLobbyState() {
    clearTimers();
    if (unsubscribeRoom) {
        unsubscribeRoom();
        unsubscribeRoom = null;
    }
    clearRoomSession();
    roomCode = '';
    playerName = '';
    isHost = false;
    myPlayerIndex = -1;
    localRoomState = null;
    isEndingTurn = false;
    lastSelectionTurnKey = '';
    lastDrawingTurnKey = '';
    renderedGuessesCount = -1;
    hasSentGameOver = false;

    document.getElementById('lobby-overlay').style.display = 'flex';
    document.getElementById('lobby-setup-view').style.display = 'flex';
    document.getElementById('lobby-waiting-view').style.display = 'none';
    document.getElementById('lobby-gameover-view').style.display = 'none';
    document.getElementById('choice-dialog-overlay').style.display = 'none';
    document.getElementById('drawer-toolbar').style.display = 'none';
    document.getElementById('chat-input').disabled = true;
    document.getElementById('btn-send-chat').disabled = true;
    document.getElementById('btn-quit-game').style.display = 'none';
    document.getElementById('word-display').textContent = 'CHOOSE / JOIN ROOM';
    document.getElementById('hud-round').textContent = 'Waiting';
    document.getElementById('hud-timer').textContent = '--';
    refreshReconnectBanner();
}

async function leaveLobby() {
    const codeToLeave = roomCode;
    const uidToLeave = myUid;
    if (unsubscribeRoom) {
        unsubscribeRoom();
        unsubscribeRoom = null;
    }
    clearTimers();

    if (db && codeToLeave && uidToLeave) {
        const roomRef = db.collection('scribble_rooms').doc(codeToLeave);
        try {
            await db.runTransaction(async tx => {
                const doc = await tx.get(roomRef);
                if (!doc.exists) return;
                const data = doc.data();
                const list = Array.isArray(data.players) ? [...data.players] : [];
                const leavingIdx = list.findIndex(p => p.uid === uidToLeave);
                if (leavingIdx === -1) return;

                const wasDrawer = leavingIdx === data.currentDrawerIndex;
                const updated = list.filter(p => p.uid !== uidToLeave);

                if (updated.length === 0) {
                    tx.delete(roomRef);
                    return;
                }

                if (!updated.some(p => p.isHost)) {
                    updated[0] = { ...updated[0], isHost: true };
                }

                let nextDrawerIdx = data.currentDrawerIndex;
                if (leavingIdx < data.currentDrawerIndex) nextDrawerIdx--;
                if (nextDrawerIdx >= updated.length || nextDrawerIdx < 0) nextDrawerIdx = 0;

                if ((data.status === 'drawing' || data.status === 'selecting') && updated.length < 2) {
                    tx.update(roomRef, { players: updated, currentDrawerIndex: nextDrawerIdx, status: 'gameover' });
                    return;
                }

                if (wasDrawer && (data.status === 'drawing' || data.status === 'selecting')) {
                    tx.update(roomRef, {
                        players: updated.map(p => ({ ...p, isCorrect: false })),
                        status: 'selecting',
                        currentDrawerIndex: nextDrawerIdx,
                        currentWord: '',
                        strokes: [],
                        guesses: firebase.firestore.FieldValue.arrayUnion({
                            name: 'SYSTEM',
                            text: `${list[leavingIdx].name} left. Moving to next drawer.`,
                            isSystem: true,
                            isCorrect: false
                        }),
                        timer: 0
                    });
                    return;
                }

                tx.update(roomRef, { players: updated, currentDrawerIndex: nextDrawerIdx });
            });
        } catch {
            // Ignore cleanup failure when room already closed
        }
    }

    resetLocalLobbyState();
}

function startGame() {
    if (!isHost || !localRoomState) return;
    if (!localRoomState.players || localRoomState.players.length < 2) {
        showToast('Need at least 2 players to start!');
        return;
    }
    advanceToNextTurn(1, 0);
}

function getTurnRemainingSeconds(data) {
    if (!data || data.status !== 'drawing' || data.timer <= 0) return 0;
    const guesses = Array.isArray(data.guesses) ? data.guesses : [];
    const sysStart = guesses.find(g => g && g.isSystem && typeof g.startMs === 'number');
    const anchorMs = sysStart ? sysStart.startMs : turnStartMs;
    if (!anchorMs) return TURN_DURATION_SEC;
    const elapsed = Math.floor((Date.now() - anchorMs) / 1000);
    return Math.max(0, TURN_DURATION_SEC - elapsed);
}

function buildMaskedWordHint(word, elapsedSec) {
    const chars = String(word || '').split('');
    if (chars.length === 0) return '';
    // Reveal 1st character at 35s elapsed and last character at 58s elapsed for non-drawers
    return chars.map((ch, idx) => {
        if (ch === ' ') return '  ';
        if (elapsedSec >= 35 && idx === 0) return `${ch.toUpperCase()} `;
        if (elapsedSec >= 58 && idx === chars.length - 1 && chars.length > 3) return `${ch.toUpperCase()} `;
        return '_ ';
    }).join('');
}

function handleRoomStateUpdate(data) {
    localRoomState = data;
    const players = Array.isArray(data.players) ? data.players : [];

    myPlayerIndex = players.findIndex(p => p.uid === myUid);
    if (myPlayerIndex === -1) {
        resetLocalLobbyState();
        return;
    }

    isHost = Boolean(players[myPlayerIndex].isHost);

    if (data.status === 'waiting') {
        document.getElementById('btn-start-game').style.display = isHost ? 'block' : 'none';
        document.getElementById('host-wait-msg').style.display = isHost ? 'none' : 'block';
    }

    // Lobby player list
    const playersListDiv = document.getElementById('lobby-players-list');
    playersListDiv.innerHTML = '';
    players.forEach(p => {
        const row = document.createElement('div');
        row.className = 'lobby-player-row';
        const left = document.createElement('span');
        left.textContent = `${p.name} ${p.isHost ? '(HOST)' : ''}`;
        const right = document.createElement('span');
        right.textContent = `${p.score} pts`;
        row.appendChild(left);
        row.appendChild(right);
        playersListDiv.appendChild(row);
    });

    // Sidebar scoreboard
    const scoreboardDiv = document.getElementById('player-list-panel');
    scoreboardDiv.innerHTML = '';
    players.forEach((p, idx) => {
        const card = document.createElement('div');
        card.className = `player-card ${idx === data.currentDrawerIndex && data.status === 'drawing' ? 'is-drawer' : ''} ${p.isCorrect ? 'is-correct' : ''}`;
        const roleLabel = data.status === 'drawing' && idx === data.currentDrawerIndex ? ' (DRAWING)' : '';

        const nameDiv = document.createElement('div');
        nameDiv.className = 'player-card-name';
        nameDiv.textContent = `${p.name}${roleLabel}`;
        const scoreDiv = document.createElement('div');
        scoreDiv.className = 'player-card-score';
        scoreDiv.textContent = `${p.score} PTS`;

        card.appendChild(nameDiv);
        card.appendChild(scoreDiv);
        scoreboardDiv.appendChild(card);
    });

    if (data.status !== 'waiting') {
        document.getElementById('hud-round').textContent = `${data.round}/${MAX_ROUNDS}`;
    }

    if (data.status === 'waiting') {
        clearTimers();
        document.getElementById('lobby-overlay').style.display = 'flex';
        document.getElementById('lobby-setup-view').style.display = 'none';
        document.getElementById('lobby-waiting-view').style.display = 'block';
        document.getElementById('lobby-gameover-view').style.display = 'none';
    } else if (data.status === 'selecting') {
        clearTimers();
        isEndingTurn = false;
        lastDrawingTurnKey = '';
        document.getElementById('hud-timer').textContent = '--';
        document.getElementById('lobby-overlay').style.display = 'none';
        document.getElementById('drawer-toolbar').style.display = 'none';
        document.getElementById('chat-input').disabled = true;
        document.getElementById('btn-send-chat').disabled = true;

        const safeIdx = Math.min(data.currentDrawerIndex, players.length - 1);
        const drawer = players[safeIdx];
        const selectionKey = `${data.round}_${safeIdx}_${drawer?.uid}`;
        const choicesDiv = document.getElementById('word-choices-container');

        document.getElementById('choice-dialog-overlay').style.display = 'flex';
        if (selectionKey !== lastSelectionTurnKey) {
            lastSelectionTurnKey = selectionKey;
            choicesDiv.innerHTML = '';
            if (drawer && drawer.uid === myUid) {
                getRandomChoices(3).forEach(word => {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'choice-btn';
                    btn.textContent = word;
                    btn.addEventListener('click', () => selectWordToDraw(word));
                    choicesDiv.appendChild(btn);
                });
            } else {
                const waitDiv = document.createElement('div');
                waitDiv.style.cssText = 'font-size: 20px; color: #9692a8; margin: 15px 0;';
                waitDiv.textContent = `WAITING FOR ${String(drawer?.name || 'DRAWER').toUpperCase()} TO CHOOSE A WORD...`;
                choicesDiv.appendChild(waitDiv);
            }
        }

        document.getElementById('word-display').textContent =
            drawer && drawer.uid === myUid ? 'CHOOSE A WORD TO DRAW!' : 'WAITING FOR DRAWER...';

        ctx.fillStyle = '#f7f6f9';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        localStrokesRenderedCount = 0;
    } else if (data.status === 'drawing') {
        lastSelectionTurnKey = '';
        document.getElementById('lobby-overlay').style.display = 'none';
        document.getElementById('choice-dialog-overlay').style.display = 'none';

        const drawKey = `${data.round}_${data.currentDrawerIndex}_${data.currentWord}`;
        if (drawKey !== lastDrawingTurnKey) {
            lastDrawingTurnKey = drawKey;
            const sysStart = (data.guesses || []).find(g => g && g.isSystem && typeof g.startMs === 'number');
            turnStartMs = sysStart ? sysStart.startMs : Date.now();
        }

        const isMeDrawer = isActiveDrawer();
        const sendBtn = document.getElementById('btn-send-chat');
        const chatInput = document.getElementById('chat-input');

        if (isMeDrawer) {
            document.getElementById('drawer-toolbar').style.display = 'flex';
            chatInput.disabled = true;
            chatInput.placeholder = 'YOU ARE THE DRAWER!';
            sendBtn.disabled = true;
            document.getElementById('word-display').textContent = 'WORD: ' + String(data.currentWord || '').toUpperCase();
        } else {
            document.getElementById('drawer-toolbar').style.display = 'none';
            const amICorrect = Boolean(players[myPlayerIndex].isCorrect);
            chatInput.disabled = amICorrect;
            chatInput.placeholder = amICorrect ? 'YOU GUESSED CORRECT!' : 'Type guess...';
            sendBtn.disabled = amICorrect;

            const rem = getTurnRemainingSeconds(data);
            const elapsed = TURN_DURATION_SEC - rem;
            document.getElementById('word-display').textContent =
                data.timer === 0
                    ? `ANSWER: ${String(data.currentWord || '').toUpperCase()}`
                    : `GUESS: ${buildMaskedWordHint(data.currentWord, elapsed)}`;
        }

        const strokes = data.strokes || [];
        if (strokes.length === 0 && localStrokesRenderedCount > 0) {
            ctx.fillStyle = '#f7f6f9';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            localStrokesRenderedCount = 0;
        } else if (strokes.length !== localStrokesRenderedCount) {
            redrawCanvas();
        }

        // Handle reveal phase & promoted-host recovery if turn already hit timer === 0
        if (data.timer === 0) {
            document.getElementById('hud-timer').textContent = '0';
            if (isHost && !turnAdvanceTimer) {
                isEndingTurn = true;
                turnAdvanceTimer = setTimeout(advanceTurnSequence, 2200);
            }
        } else {
            ensureLocalCountdownRunning();
            // Check immediately whether all guessers got it right!
            if (isHost && !isEndingTurn) {
                const activeGuessers = players.filter((_, idx) => idx !== data.currentDrawerIndex);
                if (activeGuessers.length > 0 && activeGuessers.every(p => p.isCorrect)) {
                    endDrawingTurn();
                }
            }
        }
    } else if (data.status === 'gameover') {
        clearTimers();
        isEndingTurn = false;
        document.getElementById('choice-dialog-overlay').style.display = 'none';
        document.getElementById('lobby-overlay').style.display = 'flex';
        document.getElementById('lobby-setup-view').style.display = 'none';
        document.getElementById('lobby-waiting-view').style.display = 'none';
        document.getElementById('lobby-gameover-view').style.display = 'flex';

        let winner = players[0] || { name: '--', score: 0 };
        players.forEach(p => { if (p.score > winner.score) winner = p; });

        document.getElementById('gameover-winner-text').textContent = `WINNER: ${String(winner.name).toUpperCase()}`;
        document.getElementById('gameover-score-text').textContent = `SCORE: ${winner.score} POINTS`;

        if (!hasSentGameOver && myPlayerIndex !== -1 && window.parent && window.parent !== window) {
            hasSentGameOver = true;
            window.parent.postMessage({
                type: 'FINIXX_GAME_OVER',
                game: 'scribble',
                score: players[myPlayerIndex].score
            }, window.location.origin);
        }
    }

    // Differential chat rendering (avoids rebuilding chat DOM unless messages changed)
    const guesses = Array.isArray(data.guesses) ? data.guesses : [];
    if (guesses.length !== renderedGuessesCount) {
        renderedGuessesCount = guesses.length;
        const chatBox = document.getElementById('chat-box');
        chatBox.innerHTML = '';
        guesses.forEach(msg => {
            const div = document.createElement('div');
            if (msg.isCorrect) {
                div.className = 'chat-msg correct';
                div.textContent = `${msg.name} ${msg.text}`;
            } else if (msg.isSystem) {
                div.className = 'chat-msg system';
                div.textContent = msg.text;
            } else {
                div.className = 'chat-msg';
                div.textContent = `${msg.name}: ${msg.text}`;
            }
            chatBox.appendChild(div);
        });
        chatBox.scrollTop = chatBox.scrollHeight;
    }
}

function ensureLocalCountdownRunning() {
    if (localCountdownId) return;
    localCountdownId = setInterval(() => {
        if (!localRoomState || localRoomState.status !== 'drawing') {
            clearInterval(localCountdownId);
            localCountdownId = null;
            return;
        }
        const rem = getTurnRemainingSeconds(localRoomState);
        const timerEl = document.getElementById('hud-timer');
        if (timerEl) timerEl.textContent = String(rem);

        if (!isActiveDrawer() && localRoomState.timer > 0) {
            const elapsed = TURN_DURATION_SEC - rem;
            const wd = document.getElementById('word-display');
            if (wd) wd.textContent = `GUESS: ${buildMaskedWordHint(localRoomState.currentWord, elapsed)}`;
        }

        if (rem <= 0 && isHost && !isEndingTurn) {
            endDrawingTurn();
        }
    }, 500);
}

function getRandomChoices(count) {
    let available = WORD_LIST.filter(w => !usedWords.has(w));
    if (available.length < count) {
        usedWords.clear();
        available = [...WORD_LIST];
    }
    const result = [];
    for (let i = 0; i < count; i++) {
        const idx = Math.floor(Math.random() * available.length);
        const chosen = available.splice(idx, 1)[0];
        usedWords.add(chosen);
        result.push(chosen);
    }
    return result;
}

function selectWordToDraw(word) {
    if (!db || !roomCode) return;
    if (window.playLaserSound) window.playLaserSound();
    document.getElementById('choice-dialog-overlay').style.display = 'none';
    const roomRef = db.collection('scribble_rooms').doc(roomCode);

    db.runTransaction(async tx => {
        const snap = await tx.get(roomRef);
        if (!snap.exists) return;
        const data = snap.data();
        const drawer = (data.players || [])[data.currentDrawerIndex];
        if (!drawer || drawer.uid !== myUid || data.status !== 'selecting') return;

        const resetPlayers = (data.players || []).map(p => ({ ...p, isCorrect: false }));
        tx.update(roomRef, {
            status: 'drawing',
            currentWord: word.toLowerCase(),
            timer: TURN_DURATION_SEC,
            strokes: [],
            players: resetPlayers,
            guesses: [{
                name: 'SYSTEM',
                text: `${drawer.name.toUpperCase()} is drawing now!`,
                isSystem: true,
                isCorrect: false,
                startMs: Date.now()
            }]
        });
    }).catch(err => showToast('Error starting turn: ' + err.message));
}

function submitChatGuess() {
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';

    if (!localRoomState || localRoomState.status !== 'drawing' || !db || !roomCode) return;
    if (isActiveDrawer()) return;

    const guessClean = text.toLowerCase();
    const targetClean = String(localRoomState.currentWord || '').toLowerCase();

    if (guessClean === targetClean) {
        const roomRef = db.collection('scribble_rooms').doc(roomCode);
        const remSeconds = getTurnRemainingSeconds(localRoomState);
        db.runTransaction(async transaction => {
            const doc = await transaction.get(roomRef);
            if (!doc.exists) return;
            const data = doc.data();
            if (data.status !== 'drawing') return;
            const playersList = Array.isArray(data.players) ? data.players : [];
            const myIdx = playersList.findIndex(p => p.uid === myUid);
            if (myIdx === -1 || playersList[myIdx].isCorrect) return;

            const pointsGained = Math.max(15, Math.round(remSeconds * 1.5));
            const updatedPlayers = playersList.map((p, idx) => {
                if (idx === myIdx) return { ...p, score: p.score + pointsGained, isCorrect: true };
                if (idx === data.currentDrawerIndex) return { ...p, score: p.score + 10 };
                return { ...p };
            });

            const updatedGuesses = [
                ...(data.guesses || []),
                {
                    name: playersList[myIdx].name.toUpperCase(),
                    text: `guessed the word! (+${pointsGained})`,
                    isSystem: false,
                    isCorrect: true
                }
            ];
            transaction.update(roomRef, { players: updatedPlayers, guesses: updatedGuesses });
        }).then(() => {
            if (window.playCoinSound) window.playCoinSound();
        }).catch(err => console.error('Guess score update failed:', err));
    } else {
        db.collection('scribble_rooms').doc(roomCode).update({
            guesses: firebase.firestore.FieldValue.arrayUnion({
                name: playerName,
                text: text.slice(0, 80),
                isSystem: false,
                isCorrect: false
            })
        }).catch(err => showToast('Failed to send chat: ' + err.message));
    }
}

async function endDrawingTurn() {
    if (!isHost || !db || !roomCode || isEndingTurn) return;
    isEndingTurn = true;
    const roomRef = db.collection('scribble_rooms').doc(roomCode);
    try {
        await db.runTransaction(async tx => {
            const snap = await tx.get(roomRef);
            if (!snap.exists) return;
            const data = snap.data();
            if (data.status !== 'drawing' || data.timer === 0) return;

            const answerWord = String(data.currentWord || '').toUpperCase();
            tx.update(roomRef, {
                timer: 0,
                guesses: [
                    ...(data.guesses || []),
                    {
                        name: 'SYSTEM',
                        text: `The word was: ${answerWord}`,
                        isSystem: true,
                        isCorrect: false
                    }
                ]
            });
        });
    } catch (err) {
        isEndingTurn = false;
        console.error('[Scribble] End turn failed:', err);
    }
}

function advanceTurnSequence() {
    turnAdvanceTimer = null;
    if (!isHost || !localRoomState) return;

    let nextRound = localRoomState.round;
    let nextDrawerIdx = localRoomState.currentDrawerIndex + 1;

    if (nextDrawerIdx >= localRoomState.players.length) {
        nextDrawerIdx = 0;
        nextRound += 1;
    }
    advanceToNextTurn(nextRound, nextDrawerIdx);
}

function advanceToNextTurn(roundVal, drawerIdx) {
    if (!db || !roomCode) return;
    if (roundVal > MAX_ROUNDS) {
        db.collection('scribble_rooms').doc(roomCode).update({ status: 'gameover' })
            .catch(err => showToast('Failed to end match: ' + err.message));
        return;
    }

    db.collection('scribble_rooms').doc(roomCode).update({
        status: 'selecting',
        round: roundVal,
        currentDrawerIndex: drawerIdx,
        currentWord: '',
        strokes: [],
        guesses: [],
        timer: 0
    }).catch(err => showToast('Failed to advance turn: ' + err.message));
}

refreshReconnectBanner();
