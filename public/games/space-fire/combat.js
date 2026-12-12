import {
    COMBO_DURATION_FRAMES,
    MAX_COMBO_MULTIPLIER,
    NOVA_MAX_CHARGE,
    WEAPON_TIERS
} from './constants.js';

export function getHitbox(obj, defaultInset = 0) {
    const inset = typeof obj.hitboxInset === 'number' ? obj.hitboxInset : defaultInset;
    const dx = obj.w * inset;
    const dy = obj.h * inset;
    return {
        x: obj.x + dx,
        y: obj.y + dy,
        w: Math.max(6, obj.w - dx * 2),
        h: Math.max(6, obj.h - dy * 2)
    };
}

export function boxesOverlap(a, b) {
    return b.x < a.x + a.w && b.x + b.w > a.x && b.y < a.y + a.h && b.y + b.h > a.y;
}

export function fireWeaponForTier(ship, playerBullets, isVertical) {
    const bSpeed = 17;
    const bx = isVertical ? ship.x + ship.w / 2 : ship.x + ship.w - 4;
    const by = isVertical ? ship.y + 4 : ship.y + ship.h / 2;
    const forwardVx = isVertical ? 0 : bSpeed;
    const forwardVy = isVertical ? -bSpeed : 0;
    const tier = ship.weaponTier;

    const pushBolt = (vx, vy, damage = 1, piercing = false, size = 10, color = '#dfc06f') => {
        playerBullets.push({
            x: bx - size / 2,
            y: by - size / 2,
            w: size,
            h: size,
            vx,
            vy,
            damage,
            piercing,
            color
        });
    };

    if (tier === 1) {
        pushBolt(forwardVx, forwardVy, 1, false, 10, '#dfc06f');
        return;
    }

    if (tier === 2) {
        pushBolt(forwardVx, forwardVy, 1, false, 11, '#00ffcc');
        if (isVertical) {
            pushBolt(-3.6, forwardVy * 0.92, 1, false, 9, '#dfc06f');
            pushBolt(3.6, forwardVy * 0.92, 1, false, 9, '#dfc06f');
        } else {
            pushBolt(forwardVx * 0.92, -3.6, 1, false, 9, '#dfc06f');
            pushBolt(forwardVx * 0.92, 3.6, 1, false, 9, '#dfc06f');
        }
        return;
    }

    // Tier 3: Plasma Overcharge (piercing 2-damage center core + 4 angled bolts)
    pushBolt(forwardVx * 1.1, forwardVy * 1.1, 2, true, 14, '#00ccff');
    const spreads = [-4.8, -2.2, 2.2, 4.8];
    for (const s of spreads) {
        if (isVertical) {
            pushBolt(s, forwardVy * 0.92, 1, false, 9, '#dfc06f');
        } else {
            pushBolt(forwardVx * 0.92, s, 1, false, 9, '#dfc06f');
        }
    }
}

export function upgradeWeaponTier(ship) {
    if (ship.weaponTier < 3) {
        ship.weaponTier++;
    }
    ship.weaponTimer = WEAPON_TIERS[ship.weaponTier].durationFrames;
}

export function registerKillCombo(state, basePoints) {
    state.comboCount++;
    state.comboTimer = COMBO_DURATION_FRAMES;
    const multiplier = Math.min(MAX_COMBO_MULTIPLIER, 1 + Math.floor((state.comboCount - 1) / 3));
    state.comboMultiplier = multiplier;
    state.novaCharge = Math.min(NOVA_MAX_CHARGE, state.novaCharge + 10);
    return Math.round(basePoints * multiplier);
}
