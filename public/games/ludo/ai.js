import {
    COLORS_ORDER,
    HOME_GOAL_STEP,
    HOME_RUN_START_STEP,
    SAFE_TRACK_INDICES,
    TRACK,
    TRACK_END_STEP
} from './constants.js';
import {
    computeMoveOutcome,
    getTrackIndexForStep
} from './rules.js';

function isTrackCellThreatened(tokensMap, playersMap, color, trackIndex) {
    if (trackIndex === -1 || SAFE_TRACK_INDICES.has(trackIndex)) {
        return false;
    }

    const totalCells = TRACK.length;
    for (const oppColor of COLORS_ORDER) {
        if (oppColor === color || !playersMap[oppColor]?.active) continue;
        for (const oppStep of tokensMap[oppColor]) {
            if (oppStep < 1 || oppStep > TRACK_END_STEP) continue;
            const oppTrackIdx = getTrackIndexForStep(oppColor, oppStep);
            const dist = (trackIndex - oppTrackIdx + totalCells) % totalCells;
            if (dist >= 1 && dist <= 6 && oppStep + dist <= TRACK_END_STEP) {
                return true;
            }
        }
    }
    return false;
}

function formsFriendlyShield(tokensMap, color, trackIndex, excludeTokenId) {
    if (trackIndex === -1 || SAFE_TRACK_INDICES.has(trackIndex)) return false;
    return tokensMap[color].some((step, idx) => {
        if (idx === excludeTokenId) return false;
        return step >= 1 && step <= TRACK_END_STEP && getTrackIndexForStep(color, step) === trackIndex;
    });
}

export function selectBestAIMove(tokensMap, playersMap, color, movableIds, roll) {
    if (!Array.isArray(movableIds) || movableIds.length === 0) return null;
    if (movableIds.length === 1) return movableIds[0];

    let bestId = movableIds[0];
    let bestScore = -Infinity;

    for (const id of movableIds) {
        const outcome = computeMoveOutcome(tokensMap, playersMap, color, id, roll);
        if (!outcome) continue;

        const { fromStep, toStep, capturedList, won } = outcome;
        let score = 0;

        if (won) return id;
        if (toStep === HOME_GOAL_STEP) score += 500;

        if (capturedList.length > 0) {
            const oppMaxStep = Math.max(...capturedList.map(c => c.fromStep));
            score += 320 + oppMaxStep * 2;
        }

        if (fromStep < HOME_RUN_START_STEP && toStep >= HOME_RUN_START_STEP) {
            score += 220;
        }

        if (fromStep === 0) {
            score += 190;
        }

        const fromTrackIdx = getTrackIndexForStep(color, fromStep);
        const toTrackIdx = getTrackIndexForStep(color, toStep);
        const currentlyThreatened = isTrackCellThreatened(tokensMap, playersMap, color, fromTrackIdx);
        const targetThreatened = isTrackCellThreatened(tokensMap, playersMap, color, toTrackIdx);

        if (currentlyThreatened && !targetThreatened) {
            score += 140;
        }

        if (toTrackIdx !== -1 && SAFE_TRACK_INDICES.has(toTrackIdx)) {
            score += 110;
        } else if (formsFriendlyShield(tokensMap, color, toTrackIdx, id)) {
            score += 95;
        }

        if (targetThreatened && !formsFriendlyShield(tokensMap, color, toTrackIdx, id)) {
            score -= 130;
            // Penalize abandoning a safe star straight into an opponent's firing line
            if (fromTrackIdx !== -1 && SAFE_TRACK_INDICES.has(fromTrackIdx)) {
                score -= 70;
            }
        }

        score += toStep * 1.5;

        if (score > bestScore) {
            bestScore = score;
            bestId = id;
        }
    }

    return bestId;
}
