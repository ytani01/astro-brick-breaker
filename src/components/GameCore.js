export class GameCore {
  constructor(canvas, soundManager, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sounds = soundManager;
    this.callbacks = callbacks; // onScoreChange, onLivesChange, onStateChange, onComboChange, onStageChange

    // Canvas Virtual Size (Fixed Aspect Ratio)
    this.width = 800;
    this.height = 550;
    this.canvas.width = this.width;
    this.canvas.height = this.height;

    // Game Constants
    this.PADDLE_HEIGHT = 16;
    this.BALL_RADIUS = 8;
    this.DEFAULT_PADDLE_WIDTH = 120;
    this.EXPANDED_PADDLE_WIDTH = 180;
    this.LASER_COOLDOWN = 300; // ms

    // Game State variables
    this.state = 'START'; // START, PLAYING, PAUSED, GAME_OVER, STAGE_CLEAR
    this.score = 0;
    this.lives = 3;
    this.stage = 1;
    this.combo = 0;
    this.comboTimer = null;
    this.screenShake = 0;

    // Game Objects
    this.paddle = {
      x: this.width / 2 - this.DEFAULT_PADDLE_WIDTH / 2,
      y: this.height - 40,
      width: this.DEFAULT_PADDLE_WIDTH,
      height: this.PADDLE_HEIGHT,
      speed: 10,
      glowColor: '#00f0ff',
      isLaser: false,
      laserTimer: 0,
      expandTimer: 0,
    };

    this.balls = [];
    this.bricks = [];
    this.particles = [];
    this.powerups = [];
    this.lasers = [];

    // Controller Input
    this.keys = {};
    this.mouseX = null;

    // Animation & Loop
    this.lastTime = 0;
    this.laserLastFired = 0;

    this.initEventListeners();
  }

  // --- Initializers ---
  initStage() {
    this.balls = [this.createBall(this.width / 2, this.paddle.y - this.BALL_RADIUS - 5, 4, -4)];
    this.createBricks();
    this.powerups = [];
    this.particles = [];
    this.lasers = [];
    this.paddle.width = this.DEFAULT_PADDLE_WIDTH;
    this.paddle.isLaser = false;
    this.paddle.expandTimer = 0;
    this.paddle.laserTimer = 0;
    this.combo = 0;
    this.updateCombo(0);
  }

  createBall(x, y, vx, vy) {
    return {
      x,
      y,
      vx,
      vy,
      radius: this.BALL_RADIUS,
      speed: Math.sqrt(vx * vx + vy * vy),
      color: '#ffffff',
      glowColor: '#ff007f',
      trail: [] // For visual motion blur trail
    };
  }

  createBricks() {
    this.bricks = [];
    const rows = 3 + Math.min(this.stage, 3); // ステージに応じて行数アップ
    const cols = 9;
    const padding = 12;
    const offsetTop = 60;
    const offsetLeft = 40;
    
    // 計算により各ブロックの幅を割り振る
    const brickWidth = (this.width - offsetLeft * 2 - (cols - 1) * padding) / cols;
    const brickHeight = 22;

    // ネオンカラーのグラデーション行
    const colorsByRow = [
      '#ff007f', // Pink
      '#7f00ff', // Purple
      '#00f0ff', // Cyan
      '#39ff14', // Lime
      '#ffd700', // Gold
      '#ff5722'  // Orange
    ];

    for (let r = 0; r < rows; r++) {
      const rowColor = colorsByRow[r % colorsByRow.length];
      // 行の上の方ほど耐久力があるようにする
      const maxHp = r === 0 ? 3 : (r === 1 ? 2 : 1);
      
      for (let c = 0; c < cols; c++) {
        this.bricks.push({
          x: offsetLeft + c * (brickWidth + padding),
          y: offsetTop + r * (brickHeight + padding),
          width: brickWidth,
          height: brickHeight,
          color: rowColor,
          hp: maxHp,
          maxHp: maxHp,
          points: maxHp * 100,
        });
      }
    }
  }

  // --- Input Listeners ---
  initEventListeners() {
    // Key downs
    window.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;

      // Space to start / pause / fire lasers
      if (e.code === 'Space') {
        e.preventDefault();
        if (this.state === 'START' || this.state === 'GAME_OVER' || this.state === 'STAGE_CLEAR') {
          this.startGame();
        } else if (this.state === 'PLAYING') {
          if (this.paddle.isLaser) {
            this.fireLaser();
          } else {
            // パーズにする
            this.setState('PAUSED');
          }
        } else if (this.state === 'PAUSED') {
          this.setState('PLAYING');
        }
      }
      
      // Escape for Pause toggle
      if (e.code === 'Escape' && (this.state === 'PLAYING' || this.state === 'PAUSED')) {
        this.setState(this.state === 'PLAYING' ? 'PAUSED' : 'PLAYING');
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });

    // Mouse control
    this.canvas.addEventListener('mousemove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = this.width / rect.width;
      this.mouseX = (e.clientX - rect.left) * scaleX;
    });

    // Touch control for mobile compatibility
    this.canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = this.width / rect.width;
      const touch = e.touches[0];
      this.mouseX = (touch.clientX - rect.left) * scaleX;
    }, { passive: false });

    this.canvas.addEventListener('touchstart', (e) => {
      this.sounds.resume(); // Safari/Chrome autoplay policy workaround
      if (this.state === 'START' || this.state === 'GAME_OVER' || this.state === 'STAGE_CLEAR') {
        this.startGame();
      }
    });
  }

  startGame() {
    this.sounds.resume();
    if (this.state === 'GAME_OVER') {
      this.score = 0;
      this.lives = 3;
      this.stage = 1;
      this.callbacks.onScoreChange(this.score);
      this.callbacks.onLivesChange(this.lives);
      this.callbacks.onStageChange(this.stage);
    } else if (this.state === 'STAGE_CLEAR') {
      this.stage++;
      this.callbacks.onStageChange(this.stage);
    }
    
    this.initStage();
    this.setState('PLAYING');
  }

  setState(newState) {
    this.state = newState;
    this.callbacks.onStateChange(newState);
    
    if (newState === 'GAME_OVER') {
      this.sounds.playLose();
    } else if (newState === 'STAGE_CLEAR') {
      this.sounds.playWin();
    }
  }

  // --- Game Loop Methods ---
  update(dt) {
    if (this.state !== 'PLAYING') return;

    // 1. Paddle movement (Keyboard priority, fallback to mouse)
    let moveDir = 0;
    if (this.keys['ArrowLeft'] || this.keys['KeyA']) moveDir = -1;
    if (this.keys['ArrowRight'] || this.keys['KeyD']) moveDir = 1;

    if (moveDir !== 0) {
      this.paddle.x += moveDir * this.paddle.speed;
    } else if (this.mouseX !== null) {
      // Smooth lerp to mouse position
      const targetX = this.mouseX - this.paddle.width / 2;
      this.paddle.x += (targetX - this.paddle.x) * 0.25;
    }

    // Constraint paddle inside screen boundary
    if (this.paddle.x < 0) this.paddle.x = 0;
    if (this.paddle.x + this.paddle.width > this.width) this.paddle.x = this.width - this.paddle.width;

    // 2. Power-up timers
    if (this.paddle.expandTimer > 0) {
      this.paddle.expandTimer -= dt;
      if (this.paddle.expandTimer <= 0) {
        this.paddle.width = this.DEFAULT_PADDLE_WIDTH;
      }
    }

    if (this.paddle.isLaser) {
      this.paddle.laserTimer -= dt;
      if (this.paddle.laserTimer <= 0) {
        this.paddle.isLaser = false;
      }
      // 自動連射 (キーが押し続けられている場合)
      if (this.keys['Space'] || this.keys['ArrowUp'] || this.keys['KeyW']) {
        this.fireLaser();
      }
    }

    // 3. Update Lasers
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const laser = this.lasers[i];
      laser.y -= laser.speed;
      
      // Laser & Brick Collision
      let hit = false;
      for (let j = 0; j < this.bricks.length; j++) {
        const brick = this.bricks[j];
        if (
          laser.x >= brick.x &&
          laser.x <= brick.x + brick.width &&
          laser.y >= brick.y &&
          laser.y <= brick.y + brick.height
        ) {
          this.hitBrick(j);
          hit = true;
          break;
        }
      }
      
      if (hit || laser.y < 0) {
        this.lasers.splice(i, 1);
      }
    }

    // 4. Update Balls
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const ball = this.balls[i];

      // Slow motion effect if 'S' powerup is active
      const isSlow = this.powerups.some(p => p.type === 'slow' && p.active);
      const speedMult = isSlow ? 0.6 : 1.0;

      ball.x += ball.vx * speedMult;
      ball.y += ball.vy * speedMult;

      // Ball trail updates
      ball.trail.push({ x: ball.x, y: ball.y });
      if (ball.trail.length > 8) ball.trail.shift();

      // Screen border bounce
      if (ball.x - ball.radius <= 0) {
        ball.x = ball.radius;
        ball.vx = -ball.vx;
        this.sounds.playBounce('wall');
      } else if (ball.x + ball.radius >= this.width) {
        ball.x = this.width - ball.radius;
        ball.vx = -ball.vx;
        this.sounds.playBounce('wall');
      }

      if (ball.y - ball.radius <= 0) {
        ball.y = ball.radius;
        ball.vy = -ball.vy;
        this.sounds.playBounce('wall');
      }

      // Ball and Paddle collision
      if (
        ball.y + ball.radius >= this.paddle.y &&
        ball.y - ball.radius <= this.paddle.y + this.paddle.height &&
        ball.x >= this.paddle.x &&
        ball.x <= this.paddle.x + this.paddle.width
      ) {
        // 反射角調整：パドルの中央からの当たりどころで反射角度が変わるようにする
        const hitPoint = (ball.x - (this.paddle.x + this.paddle.width / 2)) / (this.paddle.width / 2);
        
        // 角度を設定（最大 60度まで）
        const angle = hitPoint * (Math.PI / 3); 
        const speed = ball.speed;

        ball.vx = speed * Math.sin(angle);
        ball.vy = -speed * Math.cos(angle);

        // ボールが下に入り込まないようにパドルの上にリポジショニング
        ball.y = this.paddle.y - ball.radius;

        this.sounds.playBounce('paddle');
        this.resetComboTimer(); // パドルに触れたらコンボはある程度持続するが新規増加はリセット
      }

      // Ball and Brick Collision
      for (let j = 0; j < this.bricks.length; j++) {
        const brick = this.bricks[j];
        if (this.checkBallBrickCollision(ball, brick)) {
          // 反射処理
          const overlapX = Math.min(ball.x + ball.radius - brick.x, brick.x + brick.width - (ball.x - ball.radius));
          const overlapY = Math.min(ball.y + ball.radius - brick.y, brick.y + brick.height - (ball.y - ball.radius));

          if (overlapX < overlapY) {
            ball.vx = -ball.vx;
            ball.x += ball.vx > 0 ? overlapX : -overlapX;
          } else {
            ball.vy = -ball.vy;
            ball.y += ball.vy > 0 ? overlapY : -overlapY;
          }

          this.hitBrick(j);
          this.screenShake = 6; // ボール衝突時のシェイク
          break; // 1フレームに1ブロックとだけ衝突判定
        }
      }

      // Bottom wall (Lose ball)
      if (ball.y + ball.radius > this.height) {
        this.balls.splice(i, 1);
      }
    }

    // No balls left -> Lose a life
    if (this.balls.length === 0) {
      this.lives--;
      this.callbacks.onLivesChange(this.lives);
      this.combo = 0;
      this.updateCombo(0);

      if (this.lives <= 0) {
        this.setState('GAME_OVER');
      } else {
        // サーブ状態にする（パドルの上にボールを生成）
        this.balls = [this.createBall(this.width / 2, this.paddle.y - this.BALL_RADIUS - 5, 4, -4)];
        this.mouseX = this.width / 2;
        this.paddle.x = this.width / 2 - this.paddle.width / 2;
      }
    }

    // 5. Update Power-ups
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const powerup = this.powerups[i];
      powerup.y += powerup.speed;

      // Check collision with Paddle
      if (
        powerup.y + powerup.height >= this.paddle.y &&
        powerup.y <= this.paddle.y + this.paddle.height &&
        powerup.x + powerup.width >= this.paddle.x &&
        powerup.x <= this.paddle.x + this.paddle.width
      ) {
        this.applyPowerup(powerup.type);
        this.powerups.splice(i, 1);
        this.sounds.playPowerup();
        continue;
      }

      // Border check
      if (powerup.y > this.height) {
        this.powerups.splice(i, 1);
      }
    }

    // 6. Update Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.12; // 重力効果
      p.alpha -= p.decay;

      if (p.alpha <= 0) {
        this.particles.splice(i, 1);
      }
    }

    // Stage Clear Check
    if (this.bricks.length === 0) {
      this.setState('STAGE_CLEAR');
    }

    // Decrease screen shake
    if (this.screenShake > 0) {
      this.screenShake -= dt * 0.05;
    }
  }

  checkBallBrickCollision(ball, brick) {
    const closestX = Math.max(brick.x, Math.min(ball.x, brick.x + brick.width));
    const closestY = Math.max(brick.y, Math.min(ball.y, brick.y + brick.height));
    const distanceX = ball.x - closestX;
    const distanceY = ball.y - closestY;
    const distanceSquared = (distanceX * distanceX) + (distanceY * distanceY);
    return distanceSquared < (ball.radius * ball.radius);
  }

  hitBrick(index) {
    const brick = this.bricks[index];
    brick.hp--;
    
    // コンボ処理
    this.combo++;
    this.updateCombo(this.combo);
    
    // スコア加算 (コンボ倍率適用)
    const pts = brick.points * (1 + Math.floor(this.combo / 3) * 0.5);
    this.score += Math.round(pts);
    this.callbacks.onScoreChange(this.score);

    this.sounds.playBreak(this.combo);
    this.createBreakParticles(brick.x, brick.y, brick.width, brick.height, brick.color);

    // コムボタイマーのリセットと開始
    this.resetComboTimer();

    if (brick.hp <= 0) {
      // 確率でパワーアップをドロップ (15%)
      if (Math.random() < 0.18) {
        this.spawnPowerup(brick.x + brick.width / 2, brick.y + brick.height / 2);
      }
      this.bricks.splice(index, 1);
    }
  }

  spawnPowerup(x, y) {
    const types = ['multi', 'expand', 'laser', 'slow'];
    const randomType = types[Math.floor(Math.random() * types.length)];
    this.powerups.push({
      x: x - 15,
      y: y - 10,
      width: 30,
      height: 20,
      type: randomType,
      speed: 2.2,
    });
  }

  applyPowerup(type) {
    if (type === 'multi') {
      // 画面上の全ボールを分裂させる
      const newBalls = [];
      this.balls.forEach((ball) => {
        // 少し角度をずらして2つ追加
        newBalls.push(this.createBall(ball.x, ball.y, ball.vx * 0.9 - ball.vy * 0.2, ball.vy * 0.9 + ball.vx * 0.2));
        newBalls.push(this.createBall(ball.x, ball.y, ball.vx * 0.9 + ball.vy * 0.2, ball.vy * 0.9 - ball.vx * 0.2));
      });
      this.balls.push(...newBalls);
    } else if (type === 'expand') {
      this.paddle.width = this.EXPANDED_PADDLE_WIDTH;
      this.paddle.expandTimer = 8000; // 8秒持続
    } else if (type === 'laser') {
      this.paddle.isLaser = true;
      this.paddle.laserTimer = 7000; // 7秒持続
    } else if (type === 'slow') {
      // スローモーション効果
      // 2秒間一時的に遅くする (update関数で対応)
    }
  }

  fireLaser() {
    const now = Date.now();
    if (now - this.laserLastFired < this.LASER_COOLDOWN) return;
    
    this.laserLastFired = now;
    this.sounds.playLaser();
    
    // パドルの左端と右端から発射
    this.lasers.push({
      x: this.paddle.x + 10,
      y: this.paddle.y,
      speed: 8,
      width: 4,
      height: 15,
    });
    this.lasers.push({
      x: this.paddle.x + this.paddle.width - 14,
      y: this.paddle.y,
      speed: 8,
      width: 4,
      height: 15,
    });
  }

  // --- Combo Timer Management ---
  resetComboTimer() {
    if (this.comboTimer) clearTimeout(this.comboTimer);
    this.comboTimer = setTimeout(() => {
      this.combo = 0;
      this.updateCombo(0);
    }, 3000); // 3秒以内に次のヒットがなければリセット
  }

  updateCombo(count) {
    this.callbacks.onComboChange(count);
  }

  // --- Visual Particles ---
  createBreakParticles(bx, by, bw, bh, color) {
    const particleCount = 12 + Math.floor(Math.random() * 8);
    for (let i = 0; i < particleCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * 4;
      this.particles.push({
        x: bx + bw / 2,
        y: by + bh / 2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1, // 少し上向きの推進力
        radius: 2 + Math.random() * 3,
        color: color,
        alpha: 1,
        decay: 0.02 + Math.random() * 0.03,
      });
    }
  }

  // --- Rendering ---
  draw(timestamp) {
    // 時間差分の取得
    if (!this.lastTime) this.lastTime = timestamp;
    const dt = timestamp - this.lastTime;
    this.lastTime = timestamp;

    this.update(dt);

    this.ctx.save();
    
    // Screen Shake Application
    if (this.screenShake > 0) {
      const dx = (Math.random() - 0.5) * this.screenShake;
      const dy = (Math.random() - 0.5) * this.screenShake;
      this.ctx.translate(dx, dy);
    }

    // Clear Canvas with subtle translucent black to allow trails
    this.ctx.fillStyle = 'rgba(5, 7, 10, 0.25)';
    this.ctx.fillRect(0, 0, this.width, this.height);

    // 1. Draw Bricks
    this.bricks.forEach((brick) => {
      this.ctx.save();
      
      // ネオン風ブロックの塗りつぶしと枠線
      // HPに応じて透明度を変化させる
      const alpha = brick.hp / brick.maxHp;
      this.ctx.fillStyle = `rgba(${this.hexToRgb(brick.color)}, ${0.15 + alpha * 0.15})`;
      this.ctx.strokeStyle = brick.color;
      this.ctx.lineWidth = 2.5;

      // Glow effect for full health bricks
      if (brick.hp === brick.maxHp) {
        this.ctx.shadowBlur = 8;
        this.ctx.shadowColor = brick.color;
      }

      // 角丸長方形の描画
      this.drawRoundedRect(brick.x, brick.y, brick.width, brick.height, 4);
      this.ctx.fill();
      this.ctx.stroke();
      this.ctx.restore();
    });

    // 2. Draw Lasers
    this.lasers.forEach((laser) => {
      this.ctx.save();
      this.ctx.fillStyle = '#ff007f';
      this.ctx.shadowBlur = 10;
      this.ctx.shadowColor = '#ff007f';
      this.ctx.fillRect(laser.x, laser.y, laser.width, laser.height);
      this.ctx.restore();
    });

    // 3. Draw Power-ups
    this.powerups.forEach((pu) => {
      this.ctx.save();
      
      // パワーアップの種類による色分け
      let color = '#ffd700'; // Expand -> Gold
      let label = 'E';
      if (pu.type === 'multi') {
        color = '#00f0ff'; // Cyan
        label = 'M';
      } else if (pu.type === 'laser') {
        color = '#ff007f'; // Pink
        label = 'L';
      } else if (pu.type === 'slow') {
        color = '#39ff14'; // Lime
        label = 'S';
      }

      this.ctx.fillStyle = 'rgba(20, 20, 20, 0.9)';
      this.ctx.strokeStyle = color;
      this.ctx.lineWidth = 2;
      this.ctx.shadowBlur = 12;
      this.ctx.shadowColor = color;

      // カプセル型の描画
      this.drawRoundedRect(pu.x, pu.y, pu.width, pu.height, pu.height / 2);
      this.ctx.fill();
      this.ctx.stroke();

      // 内側のテキスト (M, E, L, S)
      this.ctx.fillStyle = '#ffffff';
      this.ctx.font = 'bold 12px sans-serif';
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(label, pu.x + pu.width / 2, pu.y + pu.height / 2 + 1);

      this.ctx.restore();
    });

    // 4. Draw Paddle
    this.ctx.save();
    const grad = this.ctx.createLinearGradient(this.paddle.x, 0, this.paddle.x + this.paddle.width, 0);
    if (this.paddle.isLaser) {
      grad.addColorStop(0, '#ff007f');
      grad.addColorStop(0.5, '#ffd700');
      grad.addColorStop(1, '#ff007f');
      this.ctx.shadowColor = '#ff007f';
    } else {
      grad.addColorStop(0, '#00f0ff');
      grad.addColorStop(0.5, '#7f00ff');
      grad.addColorStop(1, '#00f0ff');
      this.ctx.shadowColor = '#00f0ff';
    }
    
    this.ctx.fillStyle = grad;
    this.ctx.shadowBlur = 15;
    
    this.drawRoundedRect(this.paddle.x, this.paddle.y, this.paddle.width, this.paddle.height, this.paddle.height / 2);
    this.ctx.fill();
    this.ctx.restore();

    // Laser mode visual decor
    if (this.paddle.isLaser) {
      this.ctx.save();
      this.ctx.strokeStyle = '#ffffff';
      this.ctx.lineWidth = 1.5;
      this.ctx.beginPath();
      // パドル左右端に小さなビーム銃口を表示
      this.ctx.arc(this.paddle.x + 12, this.paddle.y + 4, 3, 0, Math.PI * 2);
      this.ctx.arc(this.paddle.x + this.paddle.width - 12, this.paddle.y + 4, 3, 0, Math.PI * 2);
      this.ctx.stroke();
      this.ctx.restore();
    }

    // 5. Draw Particles
    this.particles.forEach((p) => {
      this.ctx.save();
      this.ctx.globalAlpha = p.alpha;
      this.ctx.fillStyle = p.color;
      this.ctx.shadowBlur = 6;
      this.ctx.shadowColor = p.color;
      this.ctx.beginPath();
      this.ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();
    });

    // 6. Draw Balls (with motion trails)
    this.balls.forEach((ball) => {
      // A. Draw Trails
      ball.trail.forEach((pos, idx) => {
        this.ctx.save();
        const ratio = (idx + 1) / ball.trail.length;
        this.ctx.fillStyle = `rgba(${this.hexToRgb(ball.glowColor)}, ${ratio * 0.25})`;
        this.ctx.beginPath();
        this.ctx.arc(pos.x, pos.y, ball.radius * ratio, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.restore();
      });

      // B. Draw Core Ball
      this.ctx.save();
      this.ctx.fillStyle = '#ffffff';
      this.ctx.shadowBlur = 12;
      this.ctx.shadowColor = ball.glowColor;
      
      this.ctx.beginPath();
      this.ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();
    });

    this.ctx.restore();
  }

  // --- Rendering Utilities ---
  drawRoundedRect(x, y, width, height, radius) {
    this.ctx.beginPath();
    this.ctx.moveTo(x + radius, y);
    this.ctx.lineTo(x + width - radius, y);
    this.ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    this.ctx.lineTo(x + width, y + height - radius);
    this.ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    this.ctx.lineTo(x + radius, y + height);
    this.ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    this.ctx.lineTo(x, y + radius);
    this.ctx.quadraticCurveTo(x, y, x + radius, y);
    this.ctx.closePath();
  }

  hexToRgb(hex) {
    const shorthandRegex = /^#?([a-f\d])([a-f\d])([a-f\d])$/i;
    hex = hex.replace(shorthandRegex, (m, r, g, b) => r + r + g + g + b + b);
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? 
      `${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}` 
      : '255, 255, 255';
  }
}
