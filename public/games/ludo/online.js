import {
    JOIN_COLOR_ORDER,
    MAX_CONSECUTIVE_SIXES,
    ROOM_CODE_ALPHABET,
    TURN_TIMEOUT_MS,
    createInitialTokensMap
} from './constants.js';
import {
    computeMoveOutcome,
    getEffectiveHostUid,
    getMovableTokenIds,
    getNextActiveColor,
    playersListToMap
} from './rules.js';

const STORAGE_UID_KEY = 'finixx_ludo_uid';
const STORAGE_ROOM_KEY = 'finixx_ludo_room';

export function sanitizeNickname(raw) {
    return String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 16);
}

export function ensureClientIdentity() {
    try {
        if (typeof firebase !== 'undefined' && Array.isArray(firebase.apps) && firebase.apps.length > 0 && firebase.auth) {
            const user = firebase.auth().currentUser;
            if (user && user.uid) return user.uid;
        }
    } catch {
        // Fallback to tab-scoped session identity if Firebase is not initialized yet
    }
    try {
        const existing = window.sessionStorage.getItem(STORAGE_UID_KEY);
        if (existing) return existing;
        const generated = (window.crypto && window.crypto.randomUUID)
            ? window.crypto.randomUUID()
            : 'guest_' + Math.random().toString(36).slice(2, 12);
        window.sessionStorage.setItem(STORAGE_UID_KEY, generated);
        return generated;
    } catch {
        if (!window._ludoSessionUid) {
            window._ludoSessionUid = 'guest_' + Math.random().toString(36).slice(2, 12);
        }
        return window._ludoSessionUid;
    }
}

export function saveActiveRoomSession(code, name) {
    try {
        if (code) window.sessionStorage.setItem(STORAGE_ROOM_KEY, code);
        if (name) window.sessionStorage.setItem('finixx_ludo_name', name);
    } catch {
        // Ignore storage quota errors
    }
}

export function getSavedRoomSession() {
    try {
        return {
            code: window.sessionStorage.getItem(STORAGE_ROOM_KEY) || '',
            name: window.sessionStorage.getItem('finixx_ludo_name') || ''
        };
    } catch {
        return { code: '', name: '' };
    }
}

export function clearSavedRoomSession() {
    try {
        window.sessionStorage.removeItem(STORAGE_ROOM_KEY);
    } catch {
        // Ignore
    }
}

function generateRoomCode() {
    let code = '';
    for (let i = 0; i < 4; i++) {
        code += ROOM_CODE_ALPHABET.charAt(Math.floor(Math.random() * ROOM_CODE_ALPHABET.length));
    }
    return code;
}

export async function createOnlineRoomRecord(db, nickname, uid) {
    const cleanName = sanitizeNickname(nickname);
    if (!cleanName) throw new Error('Please enter a nickname.');

    for (let attempt = 0; attempt < 5; attempt++) {
        const code = generateRoomCode();
        const ref = db.collection('ludo_rooms').doc(code);
        try {
            await db.runTransaction(async transaction => {
                const snap = await transaction.get(ref);
                if (snap.exists) {
                    throw new Error('ROOM_COLLISION');
                }
                transaction.set(ref, {
                    code,
                    playersList: [{ name: cleanName, color: 'green', isAI: false, active: true, uid }],
                    status: 'waiting',
                    currentTurn: 'green',
                    diceValue: 1,
                    hasRolled: false,
                    consecutiveSixes: 0,
                    tokens: createInitialTokensMap(),
                    lastMove: null,
                    timestamp: firebase.firestore.FieldValue.serverTimestamp()
                });
            });
            saveActiveRoomSession(code, cleanName);
            return { code, ref, name: cleanName, role: 'green', isHost: true };
        } catch (err) {
            if (err && err.message === 'ROOM_COLLISION') continue;
            throw err;
        }
    }
    throw new Error('Could not allocate an unused room code. Please try again.');
}

export async function joinOnlineRoomRecord(db, nickname, rawCode, uid) {
    const cleanName = sanitizeNickname(nickname);
    const code = String(rawCode || '').trim().toUpperCase();
    if (!cleanName) throw new Error('Please enter your nickname.');
    if (!/^[A-Z]{4}$/.test(code)) throw new Error('Enter a valid 4-letter room code.');

    const ref = db.collection('ludo_rooms').doc(code);
    let result = null;

    await db.runTransaction(async transaction => {
        const snap = await transaction.get(ref);
        if (!snap.exists) throw new Error('Room not found.');

        const data = snap.data();
        const list = Array.isArray(data.playersList) ? [...data.playersList] : [];
        const existingSeat = list.find(p => p.uid === uid);

        if (existingSeat) {
            if (data.status === 'finished') {
                throw new Error('That match has already finished.');
            }
            let nextList = list;
            if (!existingSeat.active) {
                nextList = list.map(p => (p.uid === uid ? { ...p, active: true } : p));
                transaction.update(ref, { playersList: nextList });
            }
            result = {
                code,
                ref,
                name: existingSeat.name,
                role: existingSeat.color,
                isHost: getEffectiveHostUid(nextList) === uid,
                status: data.status,
                reconnected: true
            };
            return;
        }

        if (data.status !== 'waiting') {
            throw new Error('Room match has already started or finished.');
        }
        if (list.length >= 4) {
            throw new Error('Room is full (max 4 players).');
        }

        let finalName = cleanName;
        if (list.some(p => String(p.name || '').toLowerCase() === finalName.toLowerCase())) {
            finalName = `${cleanName.slice(0, 12)}#${Math.floor(Math.random() * 90 + 10)}`;
        }

        const role = JOIN_COLOR_ORDER.find(c => !list.some(p => p.color === c)) || JOIN_COLOR_ORDER[list.length];
        list.push({ name: finalName, color: role, isAI: false, active: true, uid });
        transaction.update(ref, { playersList: list });

        result = {
            code,
            ref,
            name: finalName,
            role,
            isHost: getEffectiveHostUid(list) === uid,
            status: 'waiting',
            reconnected: false
        };
    });

    saveActiveRoomSession(code, result.name);
    return result;
}

export async function toggleOnlineBotSeat(db, ref, uid, addBot) {
    await db.runTransaction(async transaction => {
        const snap = await transaction.get(ref);
        if (!snap.exists) throw new Error('Room no longer exists.');
        const data = snap.data();
        const list = Array.isArray(data.playersList) ? [...data.playersList] : [];
        if (getEffectiveHostUid(list) !== uid) throw new Error('Only the room host can manage CPU seats.');
        if (data.status !== 'waiting') throw new Error('Cannot change seats after match start.');

        if (addBot) {
            if (list.length >= 4) throw new Error('Room already has 4 players.');
            const role = JOIN_COLOR_ORDER.find(c => !list.some(p => p.color === c));
            if (!role) throw new Error('No empty seat available.');
            const botNum = list.filter(p => p.isAI).length + 1;
            list.push({ name: `CPU ${botNum}`, color: role, isAI: true, active: true, uid: `cpu_${role}` });
        } else {
            let removeIdx = -1;
            for (let i = list.length - 1; i >= 0; i--) {
                if (list[i].isAI) {
                    removeIdx = i;
                    break;
                }
            }
            if (removeIdx === -1) return;
            list.splice(removeIdx, 1);
        }
        transaction.update(ref, { playersList: list });
    });
}

export async function startOnlineMatchRecord(db, ref, uid) {
    await db.runTransaction(async transaction => {
        const snap = await transaction.get(ref);
        if (!snap.exists) throw new Error('Room not found.');
        const data = snap.data();
        const list = Array.isArray(data.playersList) ? data.playersList : [];
        if (getEffectiveHostUid(list) !== uid) throw new Error('Only the host can start the match.');
        if (data.status !== 'waiting') return;

        if (list.length < 2) throw new Error('Need at least 2 players to start.');
        if (!list.some(p => !p.isAI && p.active)) throw new Error('Need at least 1 active human player.');

        const playersMap = playersListToMap(list);
        const firstTurn = playersMap.green?.active ? 'green' : getNextActiveColor(playersMap, 'red');
        const nextSeq = (data.lastMove?.seq || 0) + 1;

        transaction.update(ref, {
            status: 'playing',
            currentTurn: firstTurn,
            hasRolled: false,
            consecutiveSixes: 0,
            diceValue: 1,
            lastMove: {
                moveId: `${Date.now()}_start`,
                seq: nextSeq,
                type: 'start',
                color: firstTurn,
                turnDeadline: Date.now() + TURN_TIMEOUT_MS
            }
        });
    });
}

export async function leaveOnlineRoomRecord(db, ref, uid) {
    if (!ref) return;
    await db.runTransaction(async transaction => {
        const snap = await transaction.get(ref);
        if (!snap.exists) return;

        const data = snap.data();
        let list = Array.isArray(data.playersList) ? [...data.playersList] : [];

        if (data.status === 'waiting') {
            list = list.filter(p => p.uid !== uid);
            const activeHumans = list.filter(p => !p.isAI && p.active);
            if (activeHumans.length === 0) {
                transaction.delete(ref);
                return;
            }
            transaction.update(ref, { playersList: list });
            return;
        }

        if (data.status === 'playing') {
            let leftColor = null;
            list = list.map(p => {
                if (p.uid === uid) {
                    leftColor = p.color;
                    return { ...p, active: false };
                }
                return p;
            });

            const activePlayers = list.filter(p => p.active);
            const activeHumans = activePlayers.filter(p => !p.isAI);
            if (activeHumans.length === 0) {
                transaction.delete(ref);
                return;
            }

            const nextSeq = (data.lastMove?.seq || 0) + 1;
            if (activePlayers.length < 2) {
                const winnerColor = activePlayers[0].color;
                transaction.update(ref, {
                    playersList: list,
                    status: 'finished',
                    currentTurn: winnerColor,
                    lastMove: {
                        moveId: `${Date.now()}_forfeit`,
                        seq: nextSeq,
                        type: 'forfeit_win',
                        color: leftColor || winnerColor,
                        winner: winnerColor
                    }
                });
                return;
            }

            const playersMap = playersListToMap(list);
            const patch = { playersList: list };
            if (leftColor && data.currentTurn === leftColor) {
                const nextTurn = getNextActiveColor(playersMap, leftColor);
                patch.currentTurn = nextTurn;
                patch.hasRolled = false;
                patch.consecutiveSixes = 0;
                patch.lastMove = {
                    moveId: `${Date.now()}_left`,
                    seq: nextSeq,
                    type: 'player_left',
                    color: leftColor,
                    nextTurn,
                    turnDeadline: Date.now() + TURN_TIMEOUT_MS
                };
            }
            transaction.update(ref, patch);
        }
    });
    clearSavedRoomSession();
}

export async function commitOnlineRollRecord(db, ref, uid, rollVal) {
    if (!Number.isInteger(rollVal) || rollVal < 1 || rollVal > 6) {
        throw new Error('Invalid dice value.');
    }

    await db.runTransaction(async transaction => {
        const snap = await transaction.get(ref);
        if (!snap.exists) throw new Error('Room no longer exists.');
        const data = snap.data();
        if (data.status !== 'playing') throw new Error('Match is not active.');
        if (data.hasRolled) throw new Error('Dice has already been rolled for this turn.');

        const playersMap = playersListToMap(data.playersList);
        const turnSeat = playersMap[data.currentTurn];
        if (!turnSeat || !turnSeat.active) throw new Error('Active turn seat invalid.');

        const hostUid = getEffectiveHostUid(data.playersList);
        const canAct = turnSeat.isAI ? hostUid === uid : turnSeat.uid === uid;
        if (!canAct) throw new Error('Not your turn to roll.');

        const nextSixes = rollVal === 6 ? (data.consecutiveSixes || 0) + 1 : 0;
        const movable = getMovableTokenIds(data.tokens, data.currentTurn, rollVal);
        const nextSeq = (data.lastMove?.seq || 0) + 1;
        const deadline = Date.now() + TURN_TIMEOUT_MS;

        // Commit turn skip in the same single write when 3 sixes or zero legal moves occur
        if (nextSixes >= MAX_CONSECUTIVE_SIXES || movable.length === 0) {
            const nextTurn = getNextActiveColor(playersMap, data.currentTurn);
            transaction.update(ref, {
                diceValue: rollVal,
                currentTurn: nextTurn,
                hasRolled: false,
                consecutiveSixes: 0,
                lastMove: {
                    moveId: `${Date.now()}_skip`,
                    seq: nextSeq,
                    type: 'roll_skip',
                    color: data.currentTurn,
                    rollValue: rollVal,
                    reason: nextSixes >= MAX_CONSECUTIVE_SIXES ? 'three_sixes' : 'no_moves',
                    nextTurn,
                    turnDeadline: deadline
                }
            });
            return;
        }

        transaction.update(ref, {
            diceValue: rollVal,
            hasRolled: true,
            consecutiveSixes: nextSixes,
            lastMove: {
                moveId: `${Date.now()}_roll`,
                seq: nextSeq,
                type: 'roll',
                color: data.currentTurn,
                rollValue: rollVal,
                turnDeadline: deadline
            }
        });
    });
}

export async function commitOnlineMoveRecord(db, ref, uid, tokenId) {
    await db.runTransaction(async transaction => {
        const snap = await transaction.get(ref);
        if (!snap.exists) throw new Error('Room no longer exists.');
        const data = snap.data();
        if (data.status !== 'playing') throw new Error('Match is not active.');
        if (!data.hasRolled) throw new Error('Roll the dice before moving.');

        const playersMap = playersListToMap(data.playersList);
        const turnSeat = playersMap[data.currentTurn];
        if (!turnSeat || !turnSeat.active) throw new Error('Active turn seat invalid.');

        const hostUid = getEffectiveHostUid(data.playersList);
        const canAct = turnSeat.isAI ? hostUid === uid : turnSeat.uid === uid;
        if (!canAct) throw new Error('Not your turn to move.');

        const outcome = computeMoveOutcome(data.tokens, playersMap, data.currentTurn, tokenId, data.diceValue);
        if (!outcome) throw new Error('Illegal token move rejected.');

        const nextTurn = outcome.rollAgain
            ? data.currentTurn
            : getNextActiveColor(playersMap, data.currentTurn);
        const nextSixes = outcome.rollAgain ? (data.consecutiveSixes || 0) : 0;
        const nextSeq = (data.lastMove?.seq || 0) + 1;

        transaction.update(ref, {
            tokens: outcome.nextTokens,
            currentTurn: nextTurn,
            hasRolled: false,
            consecutiveSixes: nextSixes,
            status: outcome.won ? 'finished' : 'playing',
            lastMove: {
                moveId: `${Date.now()}_${data.currentTurn}_${tokenId}`,
                seq: nextSeq,
                type: 'move',
                color: data.currentTurn,
                tokenId,
                fromStep: outcome.fromStep,
                toStep: outcome.toStep,
                rollValue: data.diceValue,
                captured: outcome.capturedList,
                extraRoll: outcome.rollAgain,
                won: outcome.won,
                winner: outcome.won ? data.currentTurn : null,
                nextTurn,
                turnDeadline: Date.now() + TURN_TIMEOUT_MS
            }
        });
    });
}

export async function skipExpiredTurnRecord(db, ref, uid) {
    await db.runTransaction(async transaction => {
        const snap = await transaction.get(ref);
        if (!snap.exists) return;
        const data = snap.data();
        if (data.status !== 'playing') return;

        const deadline = data.lastMove?.turnDeadline;
        if (typeof deadline !== 'number' || Date.now() <= deadline) return;

        const list = Array.isArray(data.playersList) ? data.playersList : [];
        if (!list.some(p => p.uid === uid && p.active)) return;

        const playersMap = playersListToMap(list);
        const skippedColor = data.currentTurn;
        const nextTurn = getNextActiveColor(playersMap, skippedColor);
        const nextSeq = (data.lastMove?.seq || 0) + 1;

        transaction.update(ref, {
            currentTurn: nextTurn,
            hasRolled: false,
            consecutiveSixes: 0,
            lastMove: {
                moveId: `${Date.now()}_timeout`,
                seq: nextSeq,
                type: 'timeout',
                color: skippedColor,
                nextTurn,
                turnDeadline: Date.now() + TURN_TIMEOUT_MS
            }
        });
    });
}
