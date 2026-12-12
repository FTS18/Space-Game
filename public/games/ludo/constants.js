export const COLORS_ORDER = ['green', 'yellow', 'blue', 'red'];

// Opposite seating first so 2-player matches face diagonally (26 steps apart).
export const JOIN_COLOR_ORDER = ['green', 'blue', 'yellow', 'red'];

export const COLOR_HEX = {
    green: '#00ff66',
    yellow: '#dfc06f',
    blue: '#00ccff',
    red: '#ff0146'
};

export const HOME_GOAL_STEP = 57;
export const TRACK_END_STEP = 51;
export const HOME_RUN_START_STEP = 52;
export const MAX_CONSECUTIVE_SIXES = 3;

export const TURN_TIMEOUT_MS = 30000;
export const DICE_ROLL_MS = 750;
export const STEP_ANIM_MS = 140;
export const AUTO_MOVE_DELAY_MS = 360;
export const TURN_PAUSE_MS = 900;

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

// Clockwise main track coordinates (52 cells, index 0-51)
export const TRACK = [
    { r: 6, c: 0 },  { r: 6, c: 1 },  { r: 6, c: 2 },  { r: 6, c: 3 },  { r: 6, c: 4 },  { r: 6, c: 5 },
    { r: 5, c: 6 },  { r: 4, c: 6 },  { r: 3, c: 6 },  { r: 2, c: 6 },  { r: 1, c: 6 },  { r: 0, c: 6 },
    { r: 0, c: 7 },
    { r: 0, c: 8 },  { r: 1, c: 8 },  { r: 2, c: 8 },  { r: 3, c: 8 },  { r: 4, c: 8 },  { r: 5, c: 8 },
    { r: 6, c: 9 },  { r: 6, c: 10 }, { r: 6, c: 11 }, { r: 6, c: 12 }, { r: 6, c: 13 }, { r: 6, c: 14 },
    { r: 7, c: 14 },
    { r: 8, c: 14 }, { r: 8, c: 13 }, { r: 8, c: 12 }, { r: 8, c: 11 }, { r: 8, c: 10 }, { r: 8, c: 9 },
    { r: 9, c: 8 },  { r: 10, c: 8 }, { r: 11, c: 8 }, { r: 12, c: 8 }, { r: 13, c: 8 }, { r: 14, c: 8 },
    { r: 14, c: 7 },
    { r: 14, c: 6 }, { r: 13, c: 6 }, { r: 12, c: 6 }, { r: 11, c: 6 }, { r: 10, c: 6 }, { r: 9, c: 6 },
    { r: 8, c: 5 },  { r: 8, c: 4 },  { r: 8, c: 3 },  { r: 8, c: 2 },  { r: 8, c: 1 },  { r: 8, c: 0 },
    { r: 7, c: 0 }
];

export const TRACK_OFFSETS = { green: 1, yellow: 14, blue: 27, red: 40 };
export const SAFE_TRACK_INDICES = new Set([1, 9, 14, 22, 27, 35, 40, 48]);

export const HOME_PATHS = {
    green:  [{ r: 7, c: 1 },  { r: 7, c: 2 },  { r: 7, c: 3 },  { r: 7, c: 4 },  { r: 7, c: 5 }],
    yellow: [{ r: 1, c: 7 },  { r: 2, c: 7 },  { r: 3, c: 7 },  { r: 4, c: 7 },  { r: 5, c: 7 }],
    blue:   [{ r: 7, c: 13 }, { r: 7, c: 12 }, { r: 7, c: 11 }, { r: 7, c: 10 }, { r: 7, c: 9 }],
    red:    [{ r: 13, c: 7 }, { r: 12, c: 7 }, { r: 11, c: 7 }, { r: 10, c: 7 }, { r: 9, c: 7 }]
};

export const CENTER_HOMES = {
    green:  { r: 7, c: 6 },
    yellow: { r: 6, c: 7 },
    blue:   { r: 7, c: 8 },
    red:    { r: 8, c: 7 }
};

export const YARD_SPOTS = {
    green:  [{ r: 2, c: 2 },   { r: 2, c: 3 },   { r: 3, c: 2 },   { r: 3, c: 3 }],
    yellow: [{ r: 2, c: 11 },  { r: 2, c: 12 },  { r: 3, c: 11 },  { r: 3, c: 12 }],
    blue:   [{ r: 11, c: 11 }, { r: 11, c: 12 }, { r: 12, c: 11 }, { r: 12, c: 12 }],
    red:    [{ r: 11, c: 2 },  { r: 11, c: 3 },  { r: 12, c: 2 },  { r: 12, c: 3 }]
};

export function createInitialTokensMap() {
    return {
        green:  [0, 0, 0, 0],
        yellow: [0, 0, 0, 0],
        blue:   [0, 0, 0, 0],
        red:    [0, 0, 0, 0]
    };
}

export function cloneTokensMap(tokensObj) {
    const out = {};
    for (const color of COLORS_ORDER) {
        const src = Array.isArray(tokensObj?.[color]) ? tokensObj[color] : [0, 0, 0, 0];
        out[color] = [0, 1, 2, 3].map(i => {
            const v = src[i];
            return typeof v === 'object' && v !== null ? Number(v.step) || 0 : Number(v) || 0;
        });
    }
    return out;
}
