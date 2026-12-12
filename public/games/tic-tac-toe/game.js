// Finixx Tic Tac Toe Engine - Transactional Multiplayer & Fair Alternating AI

let db = null;

function ensureClientIdentity() {
    try {
        if (typeof firebase !== 'undefined' && Array.isArray(firebase.apps) && firebase.apps.length > 0 && firebase.auth) {
            const current = firebase.auth().currentUser;
            if (current && current.uid) return current.uid;
        }
    } catch {
        // Ignore uninitialized Firebase before config handshake
    }
    try {
        const existing = window.sessionStorage.getItem('finixx_ttt_uid');
        if (existing) return existing;
        const created = (window.crypto && window.crypto.randomUUID)
            ? window.crypto.randomUUID()
            : 'guest_' + Math.random().toString(36).slice(2, 12);
        window.sessionStorage.setItem('finixx_ttt_uid', created);
        return created;
    } catch {
        if (!window._tttUid) window._tttUid = 'guest_' + Math.random().toString(36).slice(2, 12);
        return window._tttUid;
    }
}

let myUid = ensureClientIdentity();

function saveRoomSession(code, name) {
    try {
        if (code) window.sessionStorage.setItem('finixx_ttt_room', code);
        if (name) window.sessionStorage.setItem('finixx_ttt_name', name);
    } catch { /* Ignore */ }
}

function getRoomSession() {
    try {
        return {
            code: window.sessionStorage.getItem('finixx_ttt_room') || '',
            name: window.sessionStorage.getItem('finixx_ttt_name') || ''
        };
    } catch {
        return { code: '', name: '' };
    }
}

function clearRoomSession() {
    try {
        window.sessionStorage.removeItem('finixx_ttt_room');
    } catch { /* Ignore */ }
}

function initTicTacToeFirebase(config) {
    if (db || !config || !config.apiKey) return;
    try {
        if (typeof firebase !== 'undefined') {
            if (!firebase.apps.length) firebase.initializeApp(config);
            db = firebase.firestore();
            myUid = ensureClientIdentity();
        }
    } catch (e) {
        console.error('[TicTacToe] Firebase init failed:', e);
    }
}

const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('apiKey')) {
    initTicTacToeFirebase({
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
            initTicTacToeFirebase(event.data.config);
        }
    });
    if (window.parent && window.parent !== window) {
        const req = () => {
            if (db) return;
            window.parent.postMessage({ type: 'FINIXX_REQUEST_FIREBASE_CONFIG' }, window.location.origin);
        };
        req();
        let tries = 0;
        const id = setInterval(() => {
            if (db || tries >= 8) {
                clearInterval(id);
                return;
            }
            tries++;
            req();
        }, 250);
    }
}

function bootstrap() {
    let board = Array(9).fill(null);
    let currentPlayer = 'X';
    let gameActive = true;
    let gameMode = 'pvp'; // pvp, pve, online
    let difficulty = 'easy';

    let scoreX = 0;
    let scoreO = 0;
    let scoreTies = 0;
    let startingMark = 'X';

    let roomCode = '';
    let playerName = '';
    let myRole = '';
    let unsubscribeRoom = null;
    let localRoomData = null;
    let isSubmittingOnlineMove = false;
    let lastOnlineGameoverKey = '';
    let aiMoveTimer = null;
    let modalTimerId = null;

    const WINNING_CONDITIONS = [
        [0, 1, 2], [3, 4, 5], [6, 7, 8],
        [0, 3, 6], [1, 4, 7], [2, 5, 8],
        [0, 4, 8], [2, 4, 6]
    ];
    const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    const cells = document.querySelectorAll('.cell');
    const playerIndicator = document.getElementById('current-player');
    const scoreXDisplay = document.getElementById('score-x');
    const scoreODisplay = document.getElementById('score-o');
    const scoreTiesDisplay = document.getElementById('score-ties');
    const labelX = document.getElementById('label-x');
    const labelO = document.getElementById('label-o');

    const btnPvP = document.getElementById('btn-pvp');
    const btnPvE = document.getElementById('btn-pve');
    const btnOnline = document.getElementById('btn-online');
    const diffSelectDiv = document.getElementById('diff-select');
    const btnEasy = document.getElementById('btn-easy');
    const btnHard = document.getElementById('btn-hard');

    const lobbyOverlay = document.getElementById('lobby-overlay');
    const lobbySetupView = document.getElementById('lobby-setup-view');
    const lobbyWaitingView = document.getElementById('lobby-waiting-view');

    function clearPendingTimers() {
        if (aiMoveTimer) { clearTimeout(aiMoveTimer); aiMoveTimer = null; }
        if (modalTimerId) { clearTimeout(modalTimerId); modalTimerId = null; }
    }

    function updateTurnIndicator() {
        playerIndicator.textContent = currentPlayer;
        playerIndicator.className = currentPlayer === 'X' ? 'gold-text' : 'red-text';
    }

    function updateScoreboard() {
        scoreXDisplay.textContent = String(scoreX);
        scoreODisplay.textContent = String(scoreO);
        scoreTiesDisplay.textContent = String(scoreTies);
    }

    function resetScores() {
        scoreX = 0;
        scoreO = 0;
        scoreTies = 0;
        startingMark = 'X';
        updateScoreboard();
    }

    function refreshReconnectBanner() {
        const saved = getRoomSession();
        const banner = document.getElementById('reconnect-banner');
        const label = document.getElementById('reconnect-label');
        const nameInput = document.getElementById('player-name-input');
        if (nameInput && !nameInput.value && saved.name) nameInput.value = saved.name;
        if (banner && label) {
            if (saved.code && /^[A-Z0-9]{4}$/.test(saved.code)) {
                label.textContent = `Resume ${saved.code}`;
                banner.style.display = 'flex';
            } else {
                banner.style.display = 'none';
            }
        }
    }

    function setGameMode(mode) {
        clearPendingTimers();
        gameMode = mode;
        btnPvP.classList.toggle('active', mode === 'pvp');
        btnPvE.classList.toggle('active', mode === 'pve');
        btnOnline.classList.toggle('active', mode === 'online');
        diffSelectDiv.style.display = mode === 'pve' ? 'flex' : 'none';

        if (mode === 'pvp') {
            labelX.textContent = 'PLAYER X';
            labelO.textContent = 'PLAYER O';
            closeOnlineSession();
        } else if (mode === 'pve') {
            labelX.textContent = 'PLAYER X';
            labelO.textContent = 'COMPUTER';
            closeOnlineSession();
        } else if (mode === 'online') {
            lobbyOverlay.style.display = 'flex';
            lobbySetupView.style.display = 'flex';
            lobbyWaitingView.style.display = 'none';
            refreshReconnectBanner();
        }
        if (window.playLaserSound) window.playLaserSound();
    }

    function setDifficulty(diff) {
        difficulty = diff;
        btnEasy.classList.toggle('active', diff === 'easy');
        btnHard.classList.toggle('active', diff === 'hard');
        if (window.playLaserSound) window.playLaserSound();
    }

    btnPvP.addEventListener('click', () => { setGameMode('pvp'); resetScores(); restartRound(); });
    btnPvE.addEventListener('click', () => { setGameMode('pve'); resetScores(); restartRound(); });
    btnOnline.addEventListener('click', () => {
        if (!db) {
            alert('Online play is unavailable. Firebase configuration not ready.');
            return;
        }
        setGameMode('online');
    });
    btnEasy.addEventListener('click', () => { setDifficulty('easy'); resetScores(); restartRound(); });
    btnHard.addEventListener('click', () => { setDifficulty('hard'); resetScores(); restartRound(); });
    document.getElementById('btn-reset-scores')?.addEventListener('click', () => {
        if (gameMode === 'online') return;
        resetScores();
        restartRound();
        if (window.playLaserSound) window.playLaserSound();
    });

    document.getElementById('btn-play-again-modal')?.addEventListener('click', restartRound);

    cells.forEach(cell => cell.addEventListener('click', () => handleCellClick(cell)));

    function handleCellClick(cell) {
        const index = parseInt(cell.getAttribute('data-index'), 10);
        if (!Number.isInteger(index) || index < 0 || index > 8) return;

        if (gameMode === 'online') {
            if (!localRoomData || localRoomData.status !== 'playing' || !gameActive) return;
            if (isSubmittingOnlineMove || localRoomData.currentPlayer !== myRole || board[index] !== null) return;
            makeOnlineMove(index);
            return;
        }

        if (!gameActive || board[index] !== null) return;
        if (gameMode === 'pve' && currentPlayer !== 'X') return;

        makeMove(index, currentPlayer);

        const winCond = getWinningCondition(board, currentPlayer);
        if (winCond) {
            drawWinLine(winCond);
            endRound(currentPlayer, `${currentPlayer} WINS!`);
            return;
        }
        if (checkTie(board)) {
            endRound('tie', 'TIE GAME!');
            return;
        }

        currentPlayer = currentPlayer === 'X' ? 'O' : 'X';
        updateTurnIndicator();

        if (gameMode === 'pve' && currentPlayer === 'O' && gameActive) {
            aiMoveTimer = setTimeout(makeAIMove, 380);
        }
    }

    function makeMove(index, player) {
        board[index] = player;
        const cell = cells[index];
        cell.classList.remove('x-mark', 'o-mark');
        cell.classList.add(`${player.toLowerCase()}-mark`);
        if (player === 'X') {
            if (window.playCoinSound) window.playCoinSound();
        } else if (window.playLaserSound) {
            window.playLaserSound();
        }
    }

    // ==========================================
    // ONLINE MULTIPLAYER ENGINE (Transactional)
    // ==========================================
    document.getElementById('btn-cancel-online')?.addEventListener('click', () => setGameMode('pvp'));
    document.getElementById('btn-create-room')?.addEventListener('click', createOnlineRoom);
    document.getElementById('btn-join-room')?.addEventListener('click', () => joinOnlineRoom());
    document.getElementById('btn-rejoin-room')?.addEventListener('click', () => {
        const saved = getRoomSession();
        if (saved.code) joinOnlineRoom(saved.code);
    });
    document.getElementById('btn-leave-lobby')?.addEventListener('click', async () => {
        await leaveOnlineRoom();
        setGameMode('pvp');
        resetScores();
        restartRound();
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

    async function createOnlineRoom() {
        if (!db) return;
        myUid = ensureClientIdentity();
        let name = sanitizeNickname(document.getElementById('player-name-input')?.value);
        if (!name) name = 'Player' + Math.floor(Math.random() * 9000 + 1000);

        for (let attempt = 0; attempt < 5; attempt++) {
            const candidateCode = generateRoomCode();
            const ref = db.collection('tictactoe_rooms').doc(candidateCode);
            try {
                await db.runTransaction(async tx => {
                    const snap = await tx.get(ref);
                    if (snap.exists) throw new Error('ROOM_EXISTS');
                    tx.set(ref, {
                        roomCode: candidateCode,
                        status: 'waiting',
                        players: [{ name, role: 'X', uid: myUid }],
                        board: Array(9).fill(null),
                        currentPlayer: 'X',
                        scores: { X: 0, O: 0, Ties: 0 },
                        createdAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                });
                playerName = name;
                roomCode = candidateCode;
                myRole = 'X';
                saveRoomSession(roomCode, playerName);
                enterLobby();
                return;
            } catch (err) {
                if (err && err.message === 'ROOM_EXISTS') continue;
                alert('Error creating room: ' + (err?.message || err));
                return;
            }
        }
        alert('Could not create unique room code. Please try again.');
    }

    async function joinOnlineRoom(overrideCode) {
        if (!db) return;
        myUid = ensureClientIdentity();
        let desiredName = sanitizeNickname(document.getElementById('player-name-input')?.value || getRoomSession().name);
        if (!desiredName) desiredName = 'Player' + Math.floor(Math.random() * 9000 + 1000);

        const targetCode = String(overrideCode || document.getElementById('room-code-input')?.value || '').trim().toUpperCase();
        if (!/^[A-Z0-9]{4}$/.test(targetCode)) {
            alert('Please enter a valid 4-letter room code!');
            return;
        }

        const roomRef = db.collection('tictactoe_rooms').doc(targetCode);
        let finalName = desiredName;
        let assignedRole = 'O';

        try {
            await db.runTransaction(async tx => {
                const doc = await tx.get(roomRef);
                if (!doc.exists) throw new Error('Room not found!');
                const data = doc.data();
                const list = Array.isArray(data.players) ? [...data.players] : [];
                const existing = list.find(p => p.uid === myUid);

                if (existing) {
                    finalName = existing.name;
                    assignedRole = existing.role;
                    return;
                }

                if (data.status !== 'waiting') throw new Error('Lobby is already active/full!');
                if (list.length >= 2) throw new Error('Room is full!');

                finalName = desiredName;
                if (list.some(p => String(p.name || '').toLowerCase() === finalName.toLowerCase())) {
                    finalName = `${desiredName.slice(0, 12)}#${Math.floor(Math.random() * 90 + 10)}`;
                }

                assignedRole = list.some(p => p.role === 'X') ? 'O' : 'X';
                list.push({ name: finalName, role: assignedRole, uid: myUid });
                tx.update(roomRef, {
                    players: list,
                    board: Array(9).fill(null),
                    status: list.length >= 2 ? 'playing' : 'waiting'
                });
            });

            playerName = finalName;
            roomCode = targetCode;
            myRole = assignedRole;
            saveRoomSession(roomCode, playerName);
            enterLobby();
        } catch (err) {
            if (overrideCode) clearRoomSession();
            refreshReconnectBanner();
            alert(err?.message || 'Error joining lobby.');
        }
    }

    function enterLobby() {
        lobbySetupView.style.display = 'none';
        lobbyWaitingView.style.display = 'flex';
        document.getElementById('lobby-code-display').textContent = roomCode;
        lastOnlineGameoverKey = '';

        if (unsubscribeRoom) unsubscribeRoom();
        unsubscribeRoom = db.collection('tictactoe_rooms').doc(roomCode).onSnapshot(doc => {
            if (!doc.exists) {
                clearRoomSession();
                leaveOnlineRoom();
                setGameMode('pvp');
                return;
            }
            handleOnlineStateUpdate(doc.data());
        });
    }

    async function leaveOnlineRoom() {
        await closeOnlineSession();
        clearRoomSession();
        roomCode = '';
        playerName = '';
        myRole = '';
        localRoomData = null;
        lastOnlineGameoverKey = '';
    }

    async function closeOnlineSession() {
        if (unsubscribeRoom) {
            unsubscribeRoom();
            unsubscribeRoom = null;
        }
        if (db && roomCode && myRole) {
            const roomRef = db.collection('tictactoe_rooms').doc(roomCode);
            const leavingRole = myRole;
            try {
                await db.runTransaction(async tx => {
                    const doc = await tx.get(roomRef);
                    if (!doc.exists) return;
                    const data = doc.data();
                    const updated = (data.players || []).filter(p => p.role !== leavingRole);
                    if (updated.length === 0) {
                        tx.delete(roomRef);
                    } else {
                        tx.update(roomRef, {
                            players: updated,
                            board: Array(9).fill(null),
                            currentPlayer: 'X',
                            status: 'waiting'
                        });
                    }
                });
            } catch { /* Ignore */ }
        }
        lobbyOverlay.style.display = 'none';
    }

    function handleOnlineStateUpdate(data) {
        localRoomData = data;
        const list = Array.isArray(data.players) ? data.players : [];
        const p1 = list.find(p => p.role === 'X');
        const p2 = list.find(p => p.role === 'O');

        labelX.textContent = p1 ? p1.name.toUpperCase() : 'WAITING...';
        labelO.textContent = p2 ? p2.name.toUpperCase() : 'WAITING...';

        const playersList = document.getElementById('lobby-players-list');
        playersList.innerHTML = '';
        list.forEach(p => {
            const div = document.createElement('div');
            div.className = 'lobby-player-row';
            const left = document.createElement('span');
            left.textContent = String(p.name || 'PLAYER').toUpperCase();
            const right = document.createElement('span');
            right.textContent = `MARK: ${p.role}`;
            div.appendChild(left);
            div.appendChild(right);
            playersList.appendChild(div);
        });

        if (data.status === 'playing' || data.status === 'gameover') {
            lobbyOverlay.style.display = 'none';
        } else {
            lobbyOverlay.style.display = 'flex';
            lobbySetupView.style.display = 'none';
            lobbyWaitingView.style.display = 'flex';
        }

        board = Array.isArray(data.board) ? data.board : Array(9).fill(null);
        cells.forEach((cell, idx) => {
            const mark = board[idx];
            cell.classList.remove('x-mark', 'o-mark');
            if (mark) cell.classList.add(`${mark.toLowerCase()}-mark`);
        });

        currentPlayer = data.currentPlayer === 'O' ? 'O' : 'X';
        updateTurnIndicator();

        scoreX = Number(data.scores?.X) || 0;
        scoreO = Number(data.scores?.O) || 0;
        scoreTies = Number(data.scores?.Ties) || 0;
        updateScoreboard();

        evaluateOnlineRoundEnd(data);
    }

    function makeOnlineMove(index) {
        if (!db || !roomCode || isSubmittingOnlineMove) return;
        isSubmittingOnlineMove = true;
        const roomRef = db.collection('tictactoe_rooms').doc(roomCode);

        db.runTransaction(async tx => {
            const snap = await tx.get(roomRef);
            if (!snap.exists) return;
            const data = snap.data();
            if (data.status !== 'playing' || data.currentPlayer !== myRole) return;
            const curBoard = Array.isArray(data.board) ? [...data.board] : Array(9).fill(null);
            if (curBoard[index] !== null) return;

            curBoard[index] = myRole;
            const nextPlayer = myRole === 'X' ? 'O' : 'X';
            const winCond = getWinningCondition(curBoard, myRole);

            let targetStatus = 'playing';
            const newScores = {
                X: Number(data.scores?.X) || 0,
                O: Number(data.scores?.O) || 0,
                Ties: Number(data.scores?.Ties) || 0
            };

            if (winCond) {
                targetStatus = 'gameover';
                if (myRole === 'X') newScores.X++;
                else newScores.O++;
            } else if (checkTie(curBoard)) {
                targetStatus = 'gameover';
                newScores.Ties++;
            }

            tx.update(roomRef, {
                board: curBoard,
                currentPlayer: nextPlayer,
                status: targetStatus,
                scores: newScores
            });
        })
        .catch(err => console.log('Make move failed:', err))
        .finally(() => { isSubmittingOnlineMove = false; });
    }

    function evaluateOnlineRoundEnd(data) {
        const winCondX = getWinningCondition(data.board, 'X');
        const winCondO = getWinningCondition(data.board, 'O');
        const roundKey = `${data.status}_${data.scores?.X}_${data.scores?.O}_${data.scores?.Ties}`;

        if (winCondX) {
            drawWinLine(winCondX);
            if (roundKey !== lastOnlineGameoverKey) {
                lastOnlineGameoverKey = roundKey;
                triggerModalTimeout('PLAYER X WINS!', data);
            }
        } else if (winCondO) {
            drawWinLine(winCondO);
            if (roundKey !== lastOnlineGameoverKey) {
                lastOnlineGameoverKey = roundKey;
                triggerModalTimeout('PLAYER O WINS!', data);
            }
        } else if (checkTie(data.board) && data.status === 'gameover') {
            if (roundKey !== lastOnlineGameoverKey) {
                lastOnlineGameoverKey = roundKey;
                triggerModalTimeout('TIE GAME!', data);
            }
        } else {
            lastOnlineGameoverKey = '';
            const svg = document.getElementById('win-line-svg');
            if (svg) svg.style.display = 'none';
            const modal = document.getElementById('game-modal');
            if (modal) modal.style.display = 'none';
            gameActive = true;
        }
    }

    function triggerModalTimeout(titleText, data) {
        gameActive = false;
        if (modalTimerId) clearTimeout(modalTimerId);

        modalTimerId = setTimeout(() => {
            modalTimerId = null;
            if (window.showGameModal) {
                const scoreSummary = `${labelX.textContent}: ${data.scores.X} | ${labelO.textContent}: ${data.scores.O} | Ties: ${data.scores.Ties}`;
                const didWin = titleText.includes(`PLAYER ${myRole} WINS`);
                const isTie = titleText.includes('TIE');
                const onlinePoints = didWin ? 300 : isTie ? 100 : 0;
                window.showGameModal(titleText, scoreSummary, onlinePoints);
            }
        }, 700);
    }

    // ==========================================
    // LOCAL & AI ENGINE (Randomized Minimax Ties)
    // ==========================================
    function makeAIMove() {
        aiMoveTimer = null;
        if (!gameActive || gameMode !== 'pve' || currentPlayer !== 'O') return;

        const bestMove = difficulty === 'easy' ? getRandomMove() : getMinimaxMove();
        if (bestMove !== null && bestMove !== undefined) {
            makeMove(bestMove, 'O');

            const winCond = getWinningCondition(board, 'O');
            if (winCond) {
                drawWinLine(winCond);
                endRound('O', 'COMPUTER WINS!');
                return;
            }
            if (checkTie(board)) {
                endRound('tie', 'TIE GAME!');
                return;
            }

            currentPlayer = 'X';
            updateTurnIndicator();
        }
    }

    function getRandomMove() {
        const empty = [];
        for (let i = 0; i < 9; i++) {
            if (board[i] === null) empty.push(i);
        }
        return empty.length ? empty[Math.floor(Math.random() * empty.length)] : null;
    }

    function getMinimaxMove() {
        let bestVal = -Infinity;
        let tiedMoves = [];
        for (let i = 0; i < 9; i++) {
            if (board[i] === null) {
                board[i] = 'O';
                const val = minimax(board, 0, false);
                board[i] = null;
                if (val > bestVal) {
                    bestVal = val;
                    tiedMoves = [i];
                } else if (val === bestVal) {
                    tiedMoves.push(i);
                }
            }
        }
        return tiedMoves.length ? tiedMoves[Math.floor(Math.random() * tiedMoves.length)] : null;
    }

    function minimax(tempBoard, depth, isMax) {
        if (checkWin(tempBoard, 'O')) return 10 - depth;
        if (checkWin(tempBoard, 'X')) return depth - 10;
        if (checkTie(tempBoard)) return 0;

        if (isMax) {
            let best = -Infinity;
            for (let i = 0; i < 9; i++) {
                if (tempBoard[i] === null) {
                    tempBoard[i] = 'O';
                    best = Math.max(best, minimax(tempBoard, depth + 1, false));
                    tempBoard[i] = null;
                }
            }
            return best;
        }
        let best = Infinity;
        for (let i = 0; i < 9; i++) {
            if (tempBoard[i] === null) {
                tempBoard[i] = 'X';
                best = Math.min(best, minimax(tempBoard, depth + 1, true));
                tempBoard[i] = null;
            }
        }
        return best;
    }

    function checkWin(tempBoard, player) {
        return WINNING_CONDITIONS.some(cond => cond.every(idx => tempBoard[idx] === player));
    }

    function getWinningCondition(tempBoard, player) {
        return WINNING_CONDITIONS.find(cond => cond.every(idx => tempBoard[idx] === player));
    }

    function drawWinLine(condition) {
        const startCell = cells[condition[0]];
        const endCell = cells[condition[2]];
        const boardElem = document.querySelector('.board');
        const boardRect = boardElem.getBoundingClientRect();
        const startRect = startCell.getBoundingClientRect();
        const endRect = endCell.getBoundingClientRect();

        const x1 = startRect.left - boardRect.left + startRect.width / 2;
        const y1 = startRect.top - boardRect.top + startRect.height / 2;
        const x2 = endRect.left - boardRect.left + endRect.width / 2;
        const y2 = endRect.top - boardRect.top + endRect.height / 2;

        const svg = document.getElementById('win-line-svg');
        const line = document.getElementById('win-line');
        const length = Math.hypot(x2 - x1, y2 - y1);

        line.setAttribute('x1', String(x1));
        line.setAttribute('y1', String(y1));
        line.setAttribute('x2', String(x2));
        line.setAttribute('y2', String(y2));
        line.setAttribute('stroke-dasharray', String(length));
        line.setAttribute('stroke-dashoffset', String(length));
        svg.style.display = 'block';
        line.getBoundingClientRect();
        line.setAttribute('stroke-dashoffset', '0');
    }

    function checkTie(tempBoard) {
        return Array.isArray(tempBoard) && tempBoard.every(cell => cell !== null);
    }

    function endRound(winner, resultText) {
        gameActive = false;
        if (modalTimerId) clearTimeout(modalTimerId);

        if (winner === 'X') scoreX++;
        else if (winner === 'O') scoreO++;
        else scoreTies++;
        updateScoreboard();
        if (winner === 'tie') {
            if (window.playLaserSound) window.playLaserSound();
        } else {
            if (window.playCoinSound) window.playCoinSound();
        }

        modalTimerId = setTimeout(() => {
            modalTimerId = null;
            if (window.showGameModal) {
                const scoreSummary = `X: ${scoreX} | O: ${scoreO} | Ties: ${scoreTies}`;
                let rankedPoints = null;
                if (gameMode === 'pve') {
                    const winValue = difficulty === 'hard' ? 500 : 250;
                    rankedPoints = winner === 'O' ? 0 : (scoreX * winValue + scoreTies * 50);
                }
                window.showGameModal(resultText, scoreSummary, rankedPoints);
            } else {
                alert(resultText);
            }
        }, 700);
    }

    function restartRound() {
        clearPendingTimers();
        if (gameMode === 'online') {
            if (db && roomCode) {
                const nextStarter = (scoreX + scoreO + scoreTies) % 2 === 0 ? 'X' : 'O';
                db.collection('tictactoe_rooms').doc(roomCode).update({
                    board: Array(9).fill(null),
                    currentPlayer: nextStarter,
                    status: 'playing'
                }).catch(() => {});
            }
            return;
        }

        board = Array(9).fill(null);
        gameActive = true;
        // Alternate first-mover cleanly across rounds in local PvP & PvE
        startingMark = (scoreX + scoreO + scoreTies) % 2 === 0 ? 'X' : 'O';
        currentPlayer = startingMark;
        updateTurnIndicator();

        cells.forEach(cell => cell.classList.remove('x-mark', 'o-mark'));
        const svg = document.getElementById('win-line-svg');
        if (svg) svg.style.display = 'none';
        const modal = document.getElementById('game-modal');
        if (modal) modal.style.display = 'none';

        if (gameMode === 'pve' && currentPlayer === 'O') {
            aiMoveTimer = setTimeout(makeAIMove, 420);
        }
    }

    // Override shared main.js restartGame safely inside modal button
    window.restartGame = restartRound;
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
} else {
    bootstrap();
}
