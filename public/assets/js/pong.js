const AI_PROFILES = {
    easy:   { tracking: 0.055, maxStep: 5.5, errorRange: 28, scoreMult: 0.8 },
    medium: { tracking: 0.09,  maxStep: 8.5, errorRange: 14, scoreMult: 1.0 },
    hard:   { tracking: 0.135, maxStep: 12.0, errorRange: 4, scoreMult: 1.35 }
};

function initPong() {
    const WIN_SCORE = 10;
    const canvas = document.createElement('canvas');
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');

    let selectedMode = 'medium'; // easy, medium, hard, 2p
    let isRunning = false;
    let isPaused = false;
    let rafId = null;
    let lastFrameTime = performance.now();

    let playerScore = 0;
    let enemyScore = 0;
    let rallyCount = 0;
    let serveDelayTimer = 0;

    let playerPaddleVy = 0;
    let lastPlayerPaddleY = 0;
    let aiNoiseOffset = 0;

    const keysPressed = { w: false, s: false, up: false, down: false };
    let particles = [];

    function createPaddle(x, y, w, h) {
        return {
            _x: x,
            _y: y,
            _width: w,
            _height: h,
            setX(nx) { this._x = nx; },
            setY(ny) { this._y = Math.max(0, Math.min(height - this._height, ny)); },
            getX() { return this._x; },
            getY() { return this._y; },
            getWidth() { return this._width; },
            getHeight() { return this._height; },
            render(c) { c.fillRect(this._x, this._y, this._width, this._height); }
        };
    }

    const paddleH = Math.max(84, height * 0.20);
    const playerPaddle = createPaddle(20, (height - paddleH) / 2, 12, paddleH);
    const enemyPaddle = createPaddle(width - 32, (height - paddleH) / 2, 12, paddleH);

    const ball = {
        _x: width / 2,
        _y: height / 2,
        _prevX: width / 2,
        _prevY: height / 2,
        _vx: -6,
        _vy: 2,
        _spin: 0,
        _speed: 7,
        _size: 10,
        _history: [],

        update(dt) {
            this._prevX = this._x;
            this._prevY = this._y;
            this._history.push({ x: this._x, y: this._y });
            if (this._history.length > 6) this._history.shift();

            this._x += this._vx * dt;
            this._y += (this._vy + this._spin) * dt;
            this._spin *= Math.pow(0.93, dt);
        },

        render(c) {
            for (let i = 0; i < this._history.length; i++) {
                const pos = this._history[i];
                const alpha = ((i + 1) / (this._history.length + 1)) * 0.35;
                c.beginPath();
                c.fillStyle = `rgba(255, 255, 255, ${alpha})`;
                c.arc(pos.x, pos.y, this._size * (0.55 + i * 0.08), 0, Math.PI * 2);
                c.fill();
            }
            c.beginPath();
            c.fillStyle = '#ffffff';
            c.arc(this._x, this._y, this._size, 0, Math.PI * 2);
            c.fill();
        }
    };

    function getBaseBallSpeed() {
        return Math.max(5.5, Math.min(8.0, width / 130));
    }

    function updateHudTags() {
        const modeTag = document.getElementById('pong-mode-tag');
        const rallyTag = document.getElementById('pong-rally-tag');
        if (modeTag) {
            modeTag.textContent = selectedMode === '2p' ? '2P LOCAL' : `VS ${selectedMode.toUpperCase()}`;
        }
        if (rallyTag) {
            rallyTag.textContent = `RALLY: ${rallyCount}`;
        }
    }

    function resetBall(servesToPlayer) {
        ball._x = width / 2;
        ball._y = height / 2;
        ball._prevX = ball._x;
        ball._prevY = ball._y;
        ball._speed = getBaseBallSpeed();
        ball._spin = 0;
        ball._history = [];
        const initAngle = (Math.random() * 0.55 - 0.275);
        ball._vx = (servesToPlayer ? -1 : 1) * ball._speed * Math.cos(initAngle);
        ball._vy = ball._speed * Math.sin(initAngle);
        rallyCount = 0;
        serveDelayTimer = 22;
        const prof = AI_PROFILES[selectedMode];
        aiNoiseOffset = prof ? (Math.random() * 2 - 1) * prof.errorRange : 0;
        updateHudTags();
    }

    function startMatch() {
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        playerScore = 0;
        enemyScore = 0;
        particles = [];
        isRunning = true;
        isPaused = false;

        playerPaddle.setY((height - playerPaddle.getHeight()) / 2);
        enemyPaddle.setY((height - enemyPaddle.getHeight()) / 2);
        lastPlayerPaddleY = playerPaddle.getY();
        resetBall(true);

        document.getElementById('setup-modal').style.display = 'none';
        document.getElementById('pause-modal').style.display = 'none';
        document.getElementById('game-modal').style.display = 'none';
        document.getElementById('pong-hud').style.display = 'flex';
        updateHudTags();

        lastFrameTime = performance.now();
        rafId = requestAnimationFrame(update);
    }

    function togglePause(force) {
        if (!isRunning) return;
        isPaused = force !== undefined ? force : !isPaused;
        document.getElementById('pause-modal').style.display = isPaused ? 'flex' : 'none';
        if (!isPaused) {
            lastFrameTime = performance.now();
        }
    }

    function openModeMenu() {
        isRunning = false;
        isPaused = false;
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        document.getElementById('pong-hud').style.display = 'none';
        document.getElementById('pause-modal').style.display = 'none';
        document.getElementById('game-modal').style.display = 'none';
        document.getElementById('setup-modal').style.display = 'flex';
    }

    function finishMatch(title) {
        isRunning = false;
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        const displayScore = `${playerScore} - ${enemyScore}`;
        let rankedScore = null;
        if (selectedMode !== '2p') {
            const mult = (AI_PROFILES[selectedMode]?.scoreMult) || 1;
            const raw = playerScore >= WIN_SCORE
                ? Math.max(100, playerScore * 100 - enemyScore * 40)
                : playerScore * 50;
            rankedScore = Math.round(raw * mult);
        }
        if (window.showGameModal) {
            window.showGameModal(title, displayScore, rankedScore);
        } else {
            alert(`${title} (${displayScore})`);
        }
    }

    function handlePaddleHit(paddleObj, isPlayer) {
        const relativeY = (ball._y - paddleObj.getY()) / paddleObj.getHeight();
        const normalized = Math.max(-1, Math.min(1, (relativeY - 0.5) * 2));
        const bounceAngle = normalized * (Math.PI / 3);

        let currentSpeed = ball._speed;
        if (isPlayer && Math.abs(playerPaddleVy) > 5.5) {
            currentSpeed *= 1.22;
            ball._spin = Math.max(-5, Math.min(5, playerPaddleVy * 0.32));
        } else {
            ball._spin = isPlayer ? Math.max(-3, Math.min(3, playerPaddleVy * 0.14)) : 0;
        }

        ball._speed = Math.min(18, currentSpeed + 0.45);
        ball._x = isPlayer
            ? paddleObj.getX() + paddleObj.getWidth() + ball._size
            : paddleObj.getX() - ball._size;
        ball._prevX = ball._x;

        ball._vx = (isPlayer ? 1 : -1) * ball._speed * Math.cos(bounceAngle);
        ball._vy = ball._speed * Math.sin(bounceAngle);

        rallyCount++;
        const prof = AI_PROFILES[selectedMode];
        if (prof) {
            aiNoiseOffset = (Math.random() * 2 - 1) * prof.errorRange;
        }
        updateHudTags();

        for (let i = 0; i < 12; i++) {
            particles.push({
                x: ball._x,
                y: ball._y,
                vx: (isPlayer ? 1 : -1) * (Math.random() * 4 + 2),
                vy: Math.random() * 6 - 3,
                size: Math.random() * 3 + 1.5,
                color: isPlayer ? '#dfc06f' : '#ff0146',
                alpha: 1.0
            });
        }
        if (window.playLaserSound) window.playLaserSound();
    }

    function sweptPaddleHit(paddleObj, isLeftPaddle) {
        const pTop = paddleObj.getY();
        const pBottom = pTop + paddleObj.getHeight();
        if (isLeftPaddle) {
            if (ball._vx >= 0) return false;
            const faceX = paddleObj.getX() + paddleObj.getWidth() + ball._size;
            const prev = ball._prevX;
            const curr = ball._x;
            if (prev >= faceX - 4 && curr <= faceX && curr >= paddleObj.getX() - ball._size) {
                const denom = prev - curr;
                const t = denom > 0.001 ? Math.max(0, Math.min(1, (prev - faceX) / denom)) : 0.5;
                const hitY = ball._prevY + (ball._y - ball._prevY) * t;
                if (hitY + ball._size >= pTop && hitY - ball._size <= pBottom) {
                    ball._y = hitY;
                    return true;
                }
            }
            return false;
        }

        if (ball._vx <= 0) return false;
        const faceX = paddleObj.getX() - ball._size;
        const prev = ball._prevX;
        const curr = ball._x;
        if (prev <= faceX + 4 && curr >= faceX && curr <= paddleObj.getX() + paddleObj.getWidth() + ball._size) {
            const denom = curr - prev;
            const t = denom > 0.001 ? Math.max(0, Math.min(1, (faceX - prev) / denom)) : 0.5;
            const hitY = ball._prevY + (ball._y - ball._prevY) * t;
            if (hitY + ball._size >= pTop && hitY - ball._size <= pBottom) {
                ball._y = hitY;
                return true;
            }
        }
        return false;
    }

    function update(now) {
        if (!isRunning) return;
        if (isPaused) {
            lastFrameTime = now || performance.now();
            rafId = requestAnimationFrame(update);
            return;
        }

        const dt = Math.min(2.5, Math.max(0.2, ((now || performance.now()) - lastFrameTime) / (1000 / 60)));
        lastFrameTime = now || performance.now();

        const keySpd = 9.5 * dt;
        if (selectedMode === '2p') {
            if (keysPressed.w) playerPaddle.setY(playerPaddle.getY() - keySpd);
            if (keysPressed.s) playerPaddle.setY(playerPaddle.getY() + keySpd);
            if (keysPressed.up) enemyPaddle.setY(enemyPaddle.getY() - keySpd);
            if (keysPressed.down) enemyPaddle.setY(enemyPaddle.getY() + keySpd);
        } else {
            if (keysPressed.w || keysPressed.up) playerPaddle.setY(playerPaddle.getY() - keySpd);
            if (keysPressed.s || keysPressed.down) playerPaddle.setY(playerPaddle.getY() + keySpd);
        }

        playerPaddleVy = (playerPaddle.getY() - lastPlayerPaddleY) / dt;
        lastPlayerPaddleY = playerPaddle.getY();

        if (serveDelayTimer > 0) {
            serveDelayTimer = Math.max(0, serveDelayTimer - dt);
        } else {
            ball.update(dt);
        }

        // Wall reflections with spin damping so spin cannot trap ball on borders
        if (ball._y - ball._size < 0) {
            ball._y = ball._size;
            ball._vy = Math.abs(ball._vy);
            ball._spin = -ball._spin * 0.45;
            if (window.playLaserSound) window.playLaserSound();
        } else if (ball._y + ball._size > height) {
            ball._y = height - ball._size;
            ball._vy = -Math.abs(ball._vy);
            ball._spin = -ball._spin * 0.45;
            if (window.playLaserSound) window.playLaserSound();
        }

        if (sweptPaddleHit(playerPaddle, true)) {
            handlePaddleHit(playerPaddle, true);
        } else if (sweptPaddleHit(enemyPaddle, false)) {
            handlePaddleHit(enemyPaddle, false);
        }

        if (ball._x - ball._size < 0) {
            enemyScore++;
            if (window.playExplosionSound) window.playExplosionSound();
            if (enemyScore >= WIN_SCORE) {
                renderFrame();
                finishMatch(selectedMode === '2p' ? 'PLAYER 2 WINS!' : 'GAME OVER');
                return;
            }
            resetBall(true);
        } else if (ball._x + ball._size > width) {
            playerScore++;
            if (window.playCoinSound) window.playCoinSound();
            if (playerScore >= WIN_SCORE) {
                renderFrame();
                finishMatch(selectedMode === '2p' ? 'PLAYER 1 WINS!' : 'YOU HAVE WON!');
                return;
            }
            resetBall(false);
        }

        // Predictive AI tracking when approaching; re-centers calmly when moving away
        if (selectedMode !== '2p') {
            const prof = AI_PROFILES[selectedMode] || AI_PROFILES.medium;
            const aimY = ball._vx > 0
                ? ball._y + aiNoiseOffset - enemyPaddle.getHeight() / 2
                : (height - enemyPaddle.getHeight()) / 2;
            const currentY = enemyPaddle.getY();
            const delta = aimY - currentY;
            const step = Math.max(-prof.maxStep * dt, Math.min(prof.maxStep * dt, delta * Math.min(1, prof.tracking * dt)));
            enemyPaddle.setY(currentY + step);
        }

        for (let p = particles.length - 1; p >= 0; p--) {
            const part = particles[p];
            part.x += part.vx * dt;
            part.y += part.vy * dt;
            part.alpha -= 0.04 * dt;
            if (part.alpha <= 0) particles.splice(p, 1);
        }

        renderFrame();
        rafId = requestAnimationFrame(update);
    }

    function renderFrame() {
        ctx.fillStyle = '#0e0c15';
        ctx.fillRect(0, 0, width, height);

        ctx.strokeStyle = 'rgba(223, 192, 111, 0.16)';
        ctx.lineWidth = 4;
        ctx.setLineDash([15, 15]);
        ctx.beginPath();
        ctx.moveTo(width / 2, 0);
        ctx.lineTo(width / 2, height);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#dfc06f';
        playerPaddle.render(ctx);
        ctx.fillStyle = '#ff0146';
        enemyPaddle.render(ctx);
        ball.render(ctx);

        particles.forEach(part => {
            ctx.save();
            ctx.globalAlpha = Math.max(0, part.alpha);
            ctx.fillStyle = part.color;
            ctx.fillRect(part.x, part.y, part.size, part.size);
            ctx.restore();
        });

        const scoreFontSize = Math.min(76, Math.max(40, Math.floor(width * 0.12)));
        ctx.font = `${scoreFontSize}px 'Jersey 10', sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(223, 192, 111, 0.42)';
        ctx.fillText(String(playerScore), width / 4, Math.max(90, height / 5));
        ctx.fillStyle = 'rgba(255, 1, 70, 0.28)';
        ctx.fillText(String(enemyScore), (width / 4) * 3, Math.max(90, height / 5));

        if (isRunning && rallyCount === 0 && !isPaused) {
            ctx.font = `16px 'Jersey 10', sans-serif`;
            ctx.fillStyle = 'rgba(150, 146, 168, 0.72)';
            ctx.fillText(selectedMode === '2p' ? 'P1: W / S OR LEFT TOUCH' : 'YOU: W / S OR MOUSE / TOUCH', width / 4, height - 22);
            ctx.fillText(selectedMode === '2p' ? 'P2: UP / DOWN OR RIGHT TOUCH' : 'CPU OPPONENT', (width / 4) * 3, height - 22);
        }
    }

    // Event wiring
    window.addEventListener('resize', () => {
        width = canvas.width = window.innerWidth;
        height = canvas.height = window.innerHeight;
        const newH = Math.max(84, height * 0.20);
        playerPaddle._height = newH;
        enemyPaddle._height = newH;
        enemyPaddle.setX(width - 32);
        playerPaddle.setY(playerPaddle.getY());
        enemyPaddle.setY(enemyPaddle.getY());
        if (!isRunning) renderFrame();
    });

    canvas.addEventListener('mousemove', e => {
        if (!isRunning || isPaused || selectedMode === '2p') return;
        const rect = canvas.getBoundingClientRect();
        playerPaddle.setY(e.clientY - rect.top - playerPaddle.getHeight() / 2);
    });

    const handleTouch = e => {
        if (!isRunning || isPaused || e.touches.length === 0) return;
        const rect = canvas.getBoundingClientRect();
        if (selectedMode === '2p') {
            for (const touch of e.touches) {
                const tx = touch.clientX - rect.left;
                const ty = touch.clientY - rect.top;
                if (tx < width / 2) playerPaddle.setY(ty - playerPaddle.getHeight() / 2);
                else enemyPaddle.setY(ty - enemyPaddle.getHeight() / 2);
            }
        } else {
            playerPaddle.setY(e.touches[0].clientY - rect.top - playerPaddle.getHeight() / 2);
        }
        e.preventDefault();
    };
    canvas.addEventListener('touchstart', handleTouch, { passive: false });
    canvas.addEventListener('touchmove', handleTouch, { passive: false });

    window.addEventListener('keydown', e => {
        if (e.code === 'KeyW') keysPressed.w = true;
        if (e.code === 'KeyS') keysPressed.s = true;
        if (e.code === 'ArrowUp') { keysPressed.up = true; e.preventDefault(); }
        if (e.code === 'ArrowDown') { keysPressed.down = true; e.preventDefault(); }
        if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) togglePause();
    }, { passive: false });

    window.addEventListener('keyup', e => {
        if (e.code === 'KeyW') keysPressed.w = false;
        if (e.code === 'KeyS') keysPressed.s = false;
        if (e.code === 'ArrowUp') keysPressed.up = false;
        if (e.code === 'ArrowDown') keysPressed.down = false;
    });

    document.querySelectorAll('.mode-choice').forEach(btn => {
        btn.addEventListener('click', () => {
            selectedMode = btn.dataset.mode || 'medium';
            document.querySelectorAll('.mode-choice').forEach(b => b.classList.toggle('selected', b === btn));
        });
    });

    document.getElementById('pong-start-btn')?.addEventListener('click', startMatch);
    document.getElementById('pong-pause-btn')?.addEventListener('click', () => togglePause());
    document.getElementById('pong-resume-btn')?.addEventListener('click', () => togglePause(false));
    document.getElementById('pong-menu-btn')?.addEventListener('click', openModeMenu);
    document.getElementById('pong-restart-btn')?.addEventListener('click', startMatch);
    document.getElementById('pong-modes-end-btn')?.addEventListener('click', openModeMenu);

    renderFrame();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPong);
} else {
    initPong();
}
