export const ROAD_HALF_WIDTH = 7.0;
export const SHOULDER_WIDTH = 2.6;
export const MAX_NITRO = 100;
export const HIGHSCORE_STORAGE_KEY = 'highscore_neon-drift';

export const CAR_SPECS = {
    viper: {
        name: 'VIPER GT',
        bodyColor: 0xdfc06f,
        accentColor: 0x00ffcc,
        topSpeed: 96,
        nitroSpeed: 132,
        accel: 54,
        steerSpeed: 13.5,
        nitroGainRate: 1.0,
        maxArmor: 3
    },
    pulse: {
        name: 'PULSE R',
        bodyColor: 0x00ccff,
        accentColor: 0xff0146,
        topSpeed: 92,
        nitroSpeed: 130,
        accel: 58,
        steerSpeed: 16.0,
        nitroGainRate: 1.35,
        maxArmor: 3
    },
    apex: {
        name: 'APEX X',
        bodyColor: 0xff0146,
        accentColor: 0xdfc06f,
        topSpeed: 103,
        nitroSpeed: 140,
        accel: 50,
        steerSpeed: 12.2,
        nitroGainRate: 0.9,
        maxArmor: 4
    }
};

export const SECTORS = [
    {
        name: 'SECTOR 1: SYNTH HIGHLANDS',
        length: 900,
        timeBonus: 42,
        skyHex: 0x090616,
        fogHex: 0x130b28,
        neonHex: 0x00ffcc,
        trimHex: 0xdfc06f,
        curveAmpA: 10,
        curveFreqA: 0.009,
        curveAmpB: 5,
        curveFreqB: 0.017,
        hillAmp: 2.8,
        hillFreq: 0.011,
        rivalCount: 6,
        rivalSpeedMin: 42,
        rivalSpeedMax: 68
    },
    {
        name: 'SECTOR 2: GOLDEN CANYON',
        length: 1150,
        timeBonus: 38,
        skyHex: 0x160a10,
        fogHex: 0x28121a,
        neonHex: 0xff7722,
        trimHex: 0xdfc06f,
        curveAmpA: 15,
        curveFreqA: 0.011,
        curveAmpB: 7,
        curveFreqB: 0.021,
        hillAmp: 4.5,
        hillFreq: 0.013,
        rivalCount: 8,
        rivalSpeedMin: 48,
        rivalSpeedMax: 78
    },
    {
        name: 'SECTOR 3: CYBER OVERDRIVE',
        length: 1350,
        timeBonus: 35,
        skyHex: 0x060818,
        fogHex: 0x0c1330,
        neonHex: 0xff0146,
        trimHex: 0x00ccff,
        curveAmpA: 18,
        curveFreqA: 0.013,
        curveAmpB: 9,
        curveFreqB: 0.024,
        hillAmp: 5.5,
        hillFreq: 0.015,
        rivalCount: 10,
        rivalSpeedMin: 54,
        rivalSpeedMax: 86
    }
];

export function getSectorConfig(sectorIndex) {
    const base = SECTORS[(sectorIndex - 1) % SECTORS.length];
    const lapScale = Math.floor((sectorIndex - 1) / SECTORS.length);
    return {
        ...base,
        name: lapScale > 0 ? `SECTOR ${sectorIndex}: HYPER LOOP` : base.name,
        length: base.length + lapScale * 200,
        timeBonus: Math.max(26, base.timeBonus - lapScale * 2),
        rivalCount: Math.min(13, base.rivalCount + lapScale * 2),
        rivalSpeedMin: base.rivalSpeedMin + lapScale * 6,
        rivalSpeedMax: Math.min(102, base.rivalSpeedMax + lapScale * 6)
    };
}
