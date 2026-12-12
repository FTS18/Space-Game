export const ASSETS = {
    ship: 'ghg.png',
    ufo: 'UFO2.png',
    asteroid: 'asteriod.png',
    heavyAsteroid: 'asteriod2.png',
    kamikaze: 'kamikaze_v4.png',
    cruiser: 'cruiser_v4.png',
    boss: 'boss_v4.png',
    shield: 'shield_v4.png',
    weapon: 'weapon_v4.png',
    health: 'health_v4.png'
};

export const SECTOR_NAMES = [
    'OUTER RIM',
    'DEBRIS BELT',
    'INTERCEPTOR ZONE',
    'CRUISER BLOCKADE',
    'NEBULA CORE'
];

export const WAVES_PER_LEVEL = 3;
export const COMBO_DURATION_FRAMES = 210; // ~3.5s at 60fps
export const MAX_COMBO_MULTIPLIER = 5;
export const NOVA_MAX_CHARGE = 100;
export const HIGHSCORE_STORAGE_KEY = 'highscore_space-fire';

export const WEAPON_TIERS = {
    1: { label: 'LASER I', cooldownFrames: 11, durationFrames: 0 },
    2: { label: 'TRIPLE II', cooldownFrames: 9, durationFrames: 720 },
    3: { label: 'PLASMA III', cooldownFrames: 8, durationFrames: 720 }
};

export const ENEMY_BASE_STATS = {
    ufo:           { w: 58,  h: 38,  hp: 1,  score: 100,  hitboxInset: 0.20, canRotate: true },
    asteroid:      { w: 48,  h: 48,  hp: 2,  score: 140,  hitboxInset: 0.16, canRotate: false },
    heavyAsteroid: { w: 62,  h: 62,  hp: 4,  score: 220,  hitboxInset: 0.16, canRotate: false },
    kamikaze:      { w: 42,  h: 42,  hp: 1,  score: 200,  hitboxInset: 0.20, canRotate: true },
    cruiser:       { w: 96,  h: 76,  hp: 6,  score: 360,  hitboxInset: 0.20, canRotate: true },
    boss:          { w: 150, h: 150, hp: 55, score: 2500, hitboxInset: 0.18, canRotate: false }
};

export function getSectorTitle(level) {
    const idx = (level - 1) % SECTOR_NAMES.length;
    return `SECTOR ${level}: ${SECTOR_NAMES[idx]}`;
}
