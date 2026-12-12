import {
    CENTER_HOMES,
    COLORS_ORDER,
    HOME_GOAL_STEP,
    HOME_PATHS,
    HOME_RUN_START_STEP,
    SAFE_TRACK_INDICES,
    TRACK,
    TRACK_END_STEP,
    TRACK_OFFSETS,
    YARD_SPOTS,
    cloneTokensMap
} from './constants.js';

export function getCoordinates(color, step, tokenId) {
    if (step === 0) return YARD_SPOTS[color][tokenId];
    if (step === HOME_GOAL_STEP) return CENTER_HOMES[color];
    if (step >= HOME_RUN_START_STEP && step < HOME_GOAL_STEP) {
        return HOME_PATHS[color][step - HOME_RUN_START_STEP];
    }
    const trackIndex = (TRACK_OFFSETS[color] + step - 1) % TRACK.length;
    return TRACK[trackIndex];
}

export function getTrackIndexAtCoord(r, c) {
    return TRACK.findIndex(cell => cell.r === r && cell.c === c);
}

export function getTrackIndexForStep(color, step) {
    if (step < 1 || step > TRACK_END_STEP) return -1;
    return (TRACK_OFFSETS[color] + step - 1) % TRACK.length;
}

export function isSafeTrackCell(r, c) {
    const idx = getTrackIndexAtCoord(r, c);
    return idx !== -1 && SAFE_TRACK_INDICES.has(idx);
}

export function getTargetStep(currentStep, roll) {
    if (currentStep === 0) return roll === 6 ? 1 : 0;
    return currentStep + roll;
}

export function getMovableTokenIds(tokensMap, color, roll) {
    const steps = tokensMap?.[color];
    if (!Array.isArray(steps) || !Number.isInteger(roll) || roll < 1 || roll > 6) {
        return [];
    }
    const movable = [];
    for (let id = 0; id < steps.length; id++) {
        const step = steps[id];
        if (step === HOME_GOAL_STEP) continue;
        if (step === 0) {
            if (roll === 6) movable.push(id);
            continue;
        }
        if (step + roll <= HOME_GOAL_STEP) {
            movable.push(id);
        }
    }
    return movable;
}

export function findCapturableOpponents(tokensMap, playersMap, moverColor, trackIndex) {
    if (trackIndex === -1 || SAFE_TRACK_INDICES.has(trackIndex)) {
        return [];
    }
    const targets = [];
    for (const oppColor of COLORS_ORDER) {
        if (oppColor === moverColor || !playersMap[oppColor]?.active) continue;
        const oppSteps = tokensMap[oppColor];
        const onSquare = [];
        for (let id = 0; id < oppSteps.length; id++) {
            const s = oppSteps[id];
            if (s < 1 || s > TRACK_END_STEP) continue;
            if (getTrackIndexForStep(oppColor, s) === trackIndex) {
                onSquare.push(id);
            }
        }
        // Standard friendly pair shield ("Jodi"): 2+ same-color tokens protect each other on a cell
        if (onSquare.length === 1) {
            targets.push({ color: oppColor, tokenId: onSquare[0], fromStep: oppSteps[onSquare[0]] });
        }
    }
    return targets;
}

export function computeMoveOutcome(tokensMap, playersMap, color, tokenId, roll) {
    const movable = getMovableTokenIds(tokensMap, color, roll);
    if (!movable.includes(tokenId)) {
        return null;
    }

    const nextTokens = cloneTokensMap(tokensMap);
    const fromStep = nextTokens[color][tokenId];
    const toStep = getTargetStep(fromStep, roll);
    nextTokens[color][tokenId] = toStep;

    const targetTrackIdx = getTrackIndexForStep(color, toStep);
    const capturedList = findCapturableOpponents(nextTokens, playersMap, color, targetTrackIdx);
    for (const cap of capturedList) {
        nextTokens[cap.color][cap.tokenId] = 0;
    }

    const won = nextTokens[color].every(s => s === HOME_GOAL_STEP);
    const rollAgain = !won && (roll === 6 || capturedList.length > 0 || toStep === HOME_GOAL_STEP);

    return {
        nextTokens,
        fromStep,
        toStep,
        capturedList,
        won,
        rollAgain
    };
}

export function getNextActiveColor(playersMap, currentColor) {
    const idx = COLORS_ORDER.indexOf(currentColor);
    const startIdx = idx === -1 ? 0 : idx;
    for (let offset = 1; offset <= COLORS_ORDER.length; offset++) {
        const candidate = COLORS_ORDER[(startIdx + offset) % COLORS_ORDER.length];
        if (playersMap[candidate]?.active) {
            return candidate;
        }
    }
    return currentColor;
}

export function isValidTokensSchema(tokensData) {
    if (!tokensData || typeof tokensData !== 'object') return false;
    for (const color of COLORS_ORDER) {
        const arr = tokensData[color];
        if (!Array.isArray(arr) || arr.length !== 4) return false;
        for (const step of arr) {
            if (!Number.isInteger(step) || step < 0 || step > HOME_GOAL_STEP) return false;
        }
    }
    return true;
}

export function isValidPlayersListSchema(list) {
    if (!Array.isArray(list) || list.length === 0 || list.length > 4) return false;
    const seenColors = new Set();
    for (const p of list) {
        if (!p || typeof p !== 'object') return false;
        if (!COLORS_ORDER.includes(p.color) || seenColors.has(p.color)) return false;
        seenColors.add(p.color);
        if (typeof p.name !== 'string' || !p.name.trim()) return false;
        if (typeof p.uid !== 'string' || !p.uid) return false;
        if (typeof p.active !== 'boolean' || typeof p.isAI !== 'boolean') return false;
    }
    return true;
}

export function isValidRoomSnapshot(data) {
    if (!data || typeof data !== 'object') return false;
    if (!['waiting', 'playing', 'finished'].includes(data.status)) return false;
    if (!COLORS_ORDER.includes(data.currentTurn)) return false;
    if (!Number.isInteger(data.diceValue) || data.diceValue < 1 || data.diceValue > 6) return false;
    if (typeof data.hasRolled !== 'boolean') return false;
    if (!Number.isInteger(data.consecutiveSixes) || data.consecutiveSixes < 0 || data.consecutiveSixes > 3) {
        return false;
    }
    if (!isValidTokensSchema(data.tokens)) return false;
    if (!isValidPlayersListSchema(data.playersList)) return false;
    return true;
}

export function getEffectiveHostUid(list) {
    if (!Array.isArray(list)) return '';
    const host = list.find(p => !p.isAI && p.active) || list[0];
    return host && typeof host.uid === 'string' ? host.uid : '';
}

export function playersListToMap(list) {
    const map = {};
    for (const color of COLORS_ORDER) {
        map[color] = { name: 'Empty', isAI: false, active: false, uid: '' };
    }
    if (Array.isArray(list)) {
        for (const p of list) {
            if (COLORS_ORDER.includes(p.color)) {
                map[p.color] = {
                    name: p.name,
                    isAI: !!p.isAI,
                    active: !!p.active,
                    uid: p.uid || ''
                };
            }
        }
    }
    return map;
}
