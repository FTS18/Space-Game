import { ENEMY_BASE_STATS } from './constants.js';

function createEnemy(type, img, cw, ch, isVertical, level, overrides = {}) {
    const stats = ENEMY_BASE_STATS[type];
    const hpBonus = type === 'boss'
        ? (level - 1) * 35
        : (type === 'cruiser' ? Math.floor((level - 1) * 1.5) : (type === 'heavyAsteroid' ? Math.floor((level - 1) / 2) : 0));
    const speedScale = 1 + Math.min(0.85, (level - 1) * 0.12);

    let ew = stats.w;
    let eh = stats.h;
    if (type === 'boss') {
        const bossSize = Math.max(100, Math.min(168, Math.floor(Math.min(cw, ch) * 0.34)));
        ew = bossSize;
        eh = bossSize;
    } else if (isVertical && stats.canRotate) {
        ew = stats.h;
        eh = stats.w;
    }

    const hp = stats.hp + hpBonus;
    let x = overrides.x;
    let y = overrides.y;
    let vx = overrides.vx;
    let vy = overrides.vy;

    if (isVertical) {
        if (x === undefined) x = Math.random() * Math.max(20, cw - ew);
        if (y === undefined) y = -eh - 40;
        if (vx === undefined) vx = (Math.random() - 0.5) * 1.8;
        if (vy === undefined) {
            const baseVy = type === 'kamikaze' ? 4.8 : type === 'cruiser' ? 1.4 : type === 'heavyAsteroid' ? 2.1 : 2.8;
            vy = baseVy * speedScale;
        }
    } else {
        if (x === undefined) x = cw + 40;
        if (y === undefined) y = Math.random() * Math.max(20, ch - eh);
        if (vy === undefined) vy = (Math.random() - 0.5) * 1.8;
        if (vx === undefined) {
            const baseVx = type === 'kamikaze' ? 4.8 : type === 'cruiser' ? 1.4 : type === 'heavyAsteroid' ? 2.1 : 2.8;
            vx = -baseVx * speedScale;
        }
    }

    return {
        type,
        img,
        hp,
        maxHp: hp,
        x,
        y,
        w: ew,
        h: eh,
        vx,
        vy,
        timer: Math.floor(Math.random() * 40),
        hitboxInset: stats.hitboxInset,
        canRotate: stats.canRotate,
        scoreValue: stats.score + (level - 1) * (type === 'boss' ? 1000 : 25)
    };
}

export function getWaveQuota(level, wave) {
    // 3 escalating waves per sector before the Boss arrives
    return 8 + (level - 1) * 3 + (wave - 1) * 4;
}

export function spawnWaveGroup(enemies, imgs, level, wave, cw, ch, isVertical) {
    const roll = Math.random();

    // Sector 1 Wave 1 introduces gentle scouts & asteroids; higher sectors add squads, kamikazes, cruisers
    if (wave >= 2 && roll > 0.72) {
        // V-squadron of 3 UFOs
        const count = 3;
        for (let i = 0; i < count; i++) {
            const offset = i - 1;
            const overrides = isVertical
                ? {
                    x: Math.max(16, Math.min(cw - 60, cw * 0.5 + offset * 68 - 20)),
                    y: -60 - Math.abs(offset) * 48,
                    vx: 0,
                    vy: 2.7 + Math.min(1.5, level * 0.18)
                }
                : {
                    x: cw + 45 + Math.abs(offset) * 48,
                    y: Math.max(20, Math.min(ch - 60, ch * 0.5 + offset * 68 - 20)),
                    vx: -(2.7 + Math.min(1.5, level * 0.18)),
                    vy: 0
                };
            enemies.push(createEnemy('ufo', imgs.ufo, cw, ch, isVertical, level, overrides));
        }
        return count;
    }

    if ((level >= 2 || wave >= 3) && roll > 0.55) {
        // Cruiser flanked by a fast escort
        const cruiser = createEnemy('cruiser', imgs.cruiser, cw, ch, isVertical, level);
        enemies.push(cruiser);
        if (level >= 2) {
            const flankOffset = isVertical ? { x: Math.max(10, Math.min(cw - 50, cruiser.x + cruiser.w + 16)), y: cruiser.y - 20 }
                : { x: cruiser.x + 20, y: Math.max(10, Math.min(ch - 50, cruiser.y + cruiser.h + 16)) };
            enemies.push(createEnemy('ufo', imgs.ufo, cw, ch, isVertical, level, flankOffset));
            return 2;
        }
        return 1;
    }

    if ((level >= 2 || wave >= 2) && roll > 0.36) {
        enemies.push(createEnemy('kamikaze', imgs.kamikaze, cw, ch, isVertical, level));
        if (level >= 3 && Math.random() > 0.5) {
            enemies.push(createEnemy('kamikaze', imgs.kamikaze, cw, ch, isVertical, level));
            return 2;
        }
        return 1;
    }

    if (roll > 0.18) {
        const useHeavy = (level >= 2 || wave === 3) && Math.random() > 0.55;
        enemies.push(createEnemy(
            useHeavy ? 'heavyAsteroid' : 'asteroid',
            useHeavy ? imgs.heavyAsteroid : imgs.asteroid,
            cw, ch, isVertical, level
        ));
        return 1;
    }

    enemies.push(createEnemy('ufo', imgs.ufo, cw, ch, isVertical, level));
    return 1;
}

export function spawnSectorBoss(enemies, imgs, level, cw, ch, isVertical) {
    const overrides = isVertical
        ? { x: Math.max(12, cw / 2 - 75), y: -180, vx: 1.8 + level * 0.15, vy: 1.2 }
        : { x: cw + 60, y: Math.max(12, ch / 2 - 75), vx: -1.2, vy: 1.8 + level * 0.15 };
    const boss = createEnemy('boss', imgs.boss, cw, ch, isVertical, level, overrides);
    enemies.push(boss);
    return boss;
}

export function spawnPowerupDrop(powerups, imgs, ex, ey, isVertical, forcedType = null) {
    const types = ['shield', 'weapon', 'health'];
    const type = forcedType || types[Math.floor(Math.random() * types.length)];
    const img = type === 'shield' ? imgs.shield : type === 'weapon' ? imgs.weapon : imgs.health;
    powerups.push({
        type,
        img,
        x: ex - 18,
        y: ey - 18,
        w: 36,
        h: 36,
        vx: isVertical ? 0 : -2.1,
        vy: isVertical ? 2.1 : 0,
        bobPhase: Math.random() * Math.PI * 2
    });
}

export function updateEnemyBehavior(e, ship, enemyBullets, enemies, imgs, level, cw, ch, isVertical, dt) {
    e.timer += dt;
    const shipCx = ship.x + ship.w / 2;
    const shipCy = ship.y + ship.h / 2;
    const eCx = e.x + e.w / 2;
    const eCy = e.y + e.h / 2;

    if (e.type === 'kamikaze') {
        const dx = shipCx - eCx;
        const dy = shipCy - eCy;
        const mag = Math.hypot(dx, dy);
        if (mag > 1) {
            const steer = (0.13 + Math.min(0.1, level * 0.015)) * dt;
            e.vx += (dx / mag) * steer;
            e.vy += (dy / mag) * steer;
            const maxSpd = 6.2 + Math.min(2.2, (level - 1) * 0.35);
            const spd = Math.hypot(e.vx, e.vy);
            if (spd > maxSpd) {
                e.vx = (e.vx / spd) * maxSpd;
                e.vy = (e.vy / spd) * maxSpd;
            }
        }
    }

    if (e.type === 'ufo' && level >= 2) {
        const fireInterval = Math.max(65, 130 - level * 12);
        if (Math.floor(e.timer - dt) < Math.floor(e.timer) && Math.floor(e.timer) % fireInterval === 0) {
            const bSpd = 5.4;
            enemyBullets.push({
                x: eCx - 5,
                y: eCy - 5,
                w: 10,
                h: 10,
                vx: isVertical ? 0 : -bSpd,
                vy: isVertical ? bSpd : 0
            });
        }
    }

    if (e.type === 'cruiser') {
        const fireInterval = Math.max(55, 85 - level * 5);
        if (Math.floor(e.timer - dt) < Math.floor(e.timer) && Math.floor(e.timer) % fireInterval === 0) {
            const dx = shipCx - eCx;
            const dy = shipCy - eCy;
            const dist = Math.hypot(dx, dy) || 1;
            const bSpd = 6.2;
            enemyBullets.push({
                x: eCx - 6,
                y: eCy - 6,
                w: 12,
                h: 12,
                vx: (dx / dist) * bSpd,
                vy: (dy / dist) * bSpd
            });
        }
    }

    if (e.type === 'boss') {
        const marginX = Math.min(36, cw * 0.08);
        const marginY = Math.min(36, ch * 0.08);
        const phase2 = e.hp <= e.maxHp * 0.5;
        const speedMult = phase2 ? 1.45 : 1.0;

        if (isVertical) {
            const targetY = Math.min(72, ch * 0.14);
            e.vy = e.y < targetY ? 1.6 : 0;
            const minX = marginX;
            const maxX = Math.max(minX + 4, cw - e.w - marginX);
            if (e.x <= minX) e.vx = Math.abs(e.vx || 1.8);
            else if (e.x >= maxX) e.vx = -Math.abs(e.vx || 1.8);
        } else {
            const targetX = Math.max(cw * 0.55, cw - e.w - Math.max(48, cw * 0.08));
            e.vx = e.x > targetX ? -1.6 : 0;
            const minY = marginY;
            const maxY = Math.max(minY + 4, ch - e.h - marginY);
            if (e.y <= minY) e.vy = Math.abs(e.vy || 1.8);
            else if (e.y >= maxY) e.vy = -Math.abs(e.vy || 1.8);
        }

        const prevTick = Math.floor(e.timer - dt);
        const currTick = Math.floor(e.timer);
        if (currTick > prevTick) {
            const barrageFreq = Math.max(28, (phase2 ? 42 : 58) - level * 3);
            if (currTick % barrageFreq === 0) {
                const baseSpeed = 5.0 + Math.min(2.0, level * 0.25);
                const angles = phase2 ? [-0.45, -0.22, 0, 0.22, 0.45] : [-0.32, 0, 0.32];
                const aimBase = isVertical ? Math.PI / 2 : Math.PI;
                for (const offsetAngle of angles) {
                    const a = aimBase + offsetAngle;
                    enemyBullets.push({
                        x: eCx - 7,
                        y: eCy - 7,
                        w: 14,
                        h: 14,
                        vx: Math.cos(a) * baseSpeed,
                        vy: Math.sin(a) * baseSpeed
                    });
                }
            }
            // Phase 2 summons an escort scout periodically (capped to avoid clutter)
            if (phase2 && currTick % 260 === 0 && enemies.length < 4) {
                const escortPos = isVertical
                    ? { x: Math.max(10, Math.min(cw - 45, eCx - 20)), y: e.y + e.h }
                    : { x: e.x - 20, y: Math.max(10, Math.min(ch - 45, eCy - 20)) };
                enemies.push(createEnemy('kamikaze', imgs.kamikaze, cw, ch, isVertical, level, escortPos));
            }
        }

        e.x += (e.vx * (e.vy === 0 ? speedMult : 1)) * dt;
        e.y += (e.vy * (e.vx === 0 ? speedMult : 1)) * dt;
        return;
    }

    e.x += e.vx * dt;
    e.y += e.vy * dt;
}
