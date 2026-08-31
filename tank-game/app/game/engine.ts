import {
  TILE,
  COLS,
  ROWS,
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  Direction,
  SPEED,
  TankKind,
  PLAYER_LIVES,
  ENEMY_TOTAL,
  MAX_ENEMY_ON_SCREEN,
  ENEMY_SPAWN_DELAY,
  INVULNERABLE_TIME,
  Tile,
} from "./constants";
import { createMap, PLAYER_SPAWN } from "./map";

export interface Tank {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  dir: Direction;
  kind: TankKind;
  hp: number;
  displayX: number; // 用于平滑渲染的实际坐标
  displayY: number;
  cooldown: number; // 剩余发射冷却
  invulnerable: number; // 无敌时间
  moving: boolean;
}

export interface Bullet {
  id: number;
  x: number;
  y: number;
  dir: Direction;
  speed: number;
  fromPlayer: boolean;
  alive: boolean;
}

export interface Particle {
  id: number;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface Keys {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  fire: boolean;
}

const PLAYER_START = { x: PLAYER_SPAWN.col * TILE, y: PLAYER_SPAWN.row * TILE, dir: "up" as Direction };
const ENEMY_SPAWNS = [
  { x: 0 * TILE, y: 0 * TILE, dir: "down" as Direction },
  { x: 6 * TILE, y: 0 * TILE, dir: "down" as Direction },
  { x: 12 * TILE, y: 0 * TILE, dir: "down" as Direction },
];

export class GameEngine {
  map: number[][];
  player!: Tank;
  enemies: Tank[] = [];
  bullets: Bullet[] = [];
  particles: Particle[] = [];

  keys: Keys = { up: false, down: false, left: false, right: false, fire: false };

  gameOver: boolean = false;
  win: boolean = false;
  paused: boolean = false;
  // 胜利(击杀敌方达到上限)或基地被摧毁导致失败
  defeat: boolean = false;

  playerLives: number = PLAYER_LIVES;
  kills: number = 0;
  level: number = 1;

  private enemySpawned = 0;
  private enemySpawnTimer = 0;
  private nextId = 1;
  private respawnTimer = 0;

  // 调试/参考：AI 决策计时
  private aiThink = 0;

  constructor(level = 1) {
    this.level = level;
    this.map = createMap();
    this.resetLevel();
  }

  private nextIdValue(): number {
    return this.nextId++;
  }

  resetLevel() {
    // 重置地图（消除残留）
    this.map = createMap();
    this.bullets = [];
    this.particles = [];
    this.enemies = [];
    this.enemySpawned = 0;
    this.enemySpawnTimer = ENEMY_SPAWN_DELAY;
    this.kills = 0;

    this.player = this.createTank(
      PLAYER_START.x,
      PLAYER_START.y,
      "up",
      "player",
      true
    );
    this.playerLives = PLAYER_LIVES;
  }

  private createTank(
    x: number,
    y: number,
    dir: Direction,
    kind: TankKind,
    invulnerable = false
  ): Tank {
    return {
      id: this.nextIdValue(),
      x,
      y: y,
      width: TILE,
      height: TILE,
      dir,
      kind,
      hp: 1,
      displayX: x,
      displayY: y,
      cooldown: 0,
      invulnerable: invulnerable ? INVULNERABLE_TIME : 0,
      moving: false,
    };
  }

  setKeys(partial: Partial<Keys>) {
    this.keys = { ...this.keys, ...partial };
  }

  startFire() {
    this.keys.fire = true;
  }

  stopFire() {
    this.keys.fire = false;
  }

  togglePause() {
    this.paused = !this.paused;
  }

  /** 从网格坐标获取格子类型，越界视为钢墙 */
  private tileAt(col: number, row: number): number {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return Tile.Steel;
    return this.map[row][col];
  }

  /** 主更新循环, dt 秒 */
  update(dt: number) {
    if (this.gameOver || this.defeat || this.win || this.paused) return;

    // 减少冷却、无敌计时
    if (this.player.cooldown > 0) this.player.cooldown -= dt;
    if (this.player.invulnerable > 0) this.player.invulnerable -= dt;
    this.player.moving = false;

    this.movePlayer(dt);
    this.handlePlayerFire(dt);

    this.updateEnemies(dt);

    // 生成敌方
    if (
      this.enemySpawned < ENEMY_TOTAL &&
      this.enemies.length < MAX_ENEMY_ON_SCREEN
    ) {
      this.enemySpawnTimer -= dt;
      if (this.enemySpawnTimer <= 0) {
        this.spawnEnemy();
        this.enemySpawnTimer = ENEMY_SPAWN_DELAY;
      }
    }

    this.updateBullets(dt);
    this.updateParticles(dt);

    // 检测胜利
    if (this.kills >= ENEMY_TOTAL) {
      this.win = true;
    }
  }

  private movePlayer(dt: number) {
    const k = this.keys;
    let dx = 0;
    let dy = 0;
    let dir = this.player.dir;
    let moving = false;

    if (k.up) { dx = 0; dy = -1; dir = "up"; moving = true; }
    else if (k.down) { dx = 0; dy = 1; dir = "down"; moving = true; }
    else if (k.left) { dx = -1; dy = 0; dir = "left"; moving = true; }
    else if (k.right) { dx = 1; dy = 0; dir = "right"; moving = true; }

    this.player.dir = dir;
    this.player.moving = moving || this.player.moving;

    if (!moving) return;

    const tank = this.player;
    const step = SPEED.player * dt;
    this.tryMove(tank, dx * step, dy * step);
  }

  private handlePlayerFire(dt: number) {
    if (this.keys.fire && this.player.cooldown <= 0) {
      this.fireBullet(this.player, true);
      this.player.cooldown = 0.35;
    }
  }

  private updateEnemies(dt: number) {
    this.aiThink -= dt;
    for (const e of this.enemies) {
      if (e.cooldown > 0) e.cooldown -= dt;
      if (e.invulnerable > 0) e.invulnerable -= dt;

      const step = SPEED.enemy * dt;
      // 简单 AI：按当前方向直线前进，撞墙则随机转向
      let dx = 0;
      let dy = 0;
      if (e.dir === "up") dy = -1;
      else if (e.dir === "down") dy = 1;
      else if (e.dir === "left") dx = -1;
      else if (e.dir === "right") dx = 1;

      const moved = this.tryMove(e, dx * step, dy * step);
      if (!moved) {
        // 撞墙，随机转向
        this.randomDir(e);
      } else if (this.aiThink <= 0) {
        // 周期性随机改变方向
        if (Math.random() < 0.15) this.randomDir(e);
        this.aiThink = 0.3;
      }

      // 随机开火
      if (e.cooldown <= 0 && Math.random() < 0.02) {
        this.fireBullet(e, false);
        e.cooldown = 1.2;
      }
    }
  }

  private randomDir(e: Tank) {
    const dirs: Direction[] = ["up", "down", "left", "right"];
    // 尽量不与当前重叠
    let d = dirs[Math.floor(Math.random() * 4)];
    e.dir = d;
  }

  private spawnEnemy() {
    // 选择可用的出生点
    const spawn = ENEMY_SPAWNS[Math.floor(Math.random() * ENEMY_SPAWNS.length)];
    const tank = this.createTank(spawn.x, spawn.y, spawn.dir, "enemy");
    // 避免出生点被占用
    if (this.collidesWithTanks(tank)) return;

    const enemy = this.baseEnemy(tank);
    this.enemies.push(enemy);
    this.enemySpawned++;
  }

  private baseEnemy(t: Tank): Tank {
    return t;
  }

  private fireBullet(tank: Tank, fromPlayer: boolean) {
    // 从炮口位置发射
    const bx = tank.x + TILE / 2;
    const by = tank.y + TILE / 2;
    // 先生成子弹在坦克前方一点，避免初始碰撞
    let ox = 0;
    let oy = 0;
    if (tank.dir === "up") oy = -TILE;
    else if (tank.dir === "down") oy = TILE;
    else if (tank.dir === "left") ox = -TILE;
    else if (tank.dir === "right") ox = TILE;

    const bullet: Bullet = {
      id: this.nextIdValue(),
      x: bx + ox,
      y: by + oy,
      dir: tank.dir,
      speed: fromPlayer ? 420 : 280,
      fromPlayer,
      alive: true,
    };
    this.bullets.push(bullet);
  }

  private updateBullets(dt: number) {
    for (const b of this.bullets) {
      if (!b.alive) continue;
      let dx = 0;
      let dy = 0;
      if (b.dir === "up") dy = -1;
      else if (b.dir === "down") dy = 1;
      else if (b.dir === "left") dx = -1;
      else if (b.dir === "right") dx = 1;
      b.x += dx * b.speed * dt;
      b.y += dy * b.speed * dt;

      // 边界检测
      if (b.x < 0 || b.x > CANVAS_WIDTH || b.y < 0 || b.y > CANVAS_HEIGHT) {
        b.alive = false;
        continue;
      }

      this.handleBulletCollisions(b);
    }

    // 清理死弹
    this.bullets = this.bullets.filter((b) => b.alive);
  }

  private handleBulletCollisions(b: Bullet) {
    const left = b.x;
    const right = b.x;
    const top = b.y;
    const bottom = b.y;

    // 与瓷砖碰撞
    const col = Math.floor(b.x / TILE);
    const row = Math.floor(b.y / TILE);
    const t = this.tileAt(col, row);
    if (t === Tile.Brick || t === Tile.Steel) {
      b.alive = false;
      this.destroyTile(col, row, t);
      this.spawnParticle(b.x, b.y, 24, "#ffd580");
      return;
    }
    if (t === Tile.Base) {
      b.alive = false;
      this.defeat = true;
      return;
    }

    // 与坦克碰撞
    if (b.fromPlayer) {
      for (const e of this.enemies) {
        if (this.rectHit(left, top, 0, 0, e)) {
          b.alive = false;
          this.destroyEnemy(e);
          return;
        }
      }
    } else {
      if (this.player.invulnerable <= 0 && this.pointInTank(b.x, b.y, this.player)) {
        b.alive = false;
        this.destroyPlayer();
        return;
      }
    }

    // 子弹互打
    for (const other of this.bullets) {
      if (other === b || !other.alive) continue;
      if (
        other.fromPlayer !== b.fromPlayer &&
        Math.abs(other.x - b.x) < 4 &&
        Math.abs(other.y - b.y) < 4
      ) {
        b.alive = false;
        other.alive = false;
        this.spawnParticle(b.x, b.y, 16, "#ffffff");
        return;
      }
    }
  }

  private pointInTank(px: number, py: number, tank: Tank): boolean {
    return (
      px >= tank.x &&
      px <= tank.x + tank.width &&
      py >= tank.y &&
      py <= tank.y + tank.height
    );
  }

  private rectHit(x: number, y: number, w: number, h: number, tank: Tank): boolean {
    const tw = tank.width;
    const th = tank.height;
    return (
      x < tank.x + tw &&
      x + w > tank.x &&
      y < tank.y + th &&
      y + h > tank.y
    );
  }

  private destroyEnemy(e: Tank) {
    this.enemies = this.enemies.filter((en) => en.id !== e.id);
    this.kills++;
    this.spawnParticle(e.x + TILE / 2, e.y + TILE / 2, 40, "#ff6b6b");
  }

  private destroyPlayer() {
    this.playerLives--;
    if (this.playerLives <= 0) {
      this.gameOver = true;
    } else {
      // 重生
      this.respawnPlayer();
    }
  }

  private respawnPlayer() {
    this.player.x = PLAYER_START.x;
    this.player.y = PLAYER_START.y;
    this.player.dir = "up";
    this.player.invulnerable = INVULNERABLE_TIME;
    // 确认出生点无碰撞
  }

  /** 尝试移动坦克，返回是否成功移动 */
  private tryMove(tank: Tank, dx: number, dy: number): boolean {
    const nx = tank.x + dx;
    const ny = tank.y + dy;

    // 边界
    if (nx < 0 || nx + tank.width > CANVAS_WIDTH) return false;
    if (ny < 0 || ny + tank.height > CANVAS_HEIGHT) return false;

    // 瓷砖碰撞（检查坦克覆盖到的格子）
    if (this.tankHitsTile(nx, ny, tank.width, tank.height)) return false;

    // 与其他坦克碰撞
    const others =
      tank.kind === "player" ? this.enemies : [this.player, ...this.enemies.filter((o) => o.id !== tank.id)];
    for (const o of others) {
      if (
        nx < o.x + o.width &&
        nx + tank.width > o.x &&
        ny < o.y + o.height &&
        ny + tank.height > o.y
      ) {
        return false;
      }
    }

    tank.x = nx;
    tank.y = ny;
    return true;
  }

  private collidesWithTanks(tank: Tank): boolean {
    const all = [this.player, ...this.enemies];
    for (const o of all) {
      if (o.id === tank.id) continue;
      if (
        tank.x < o.x + o.width &&
        tank.x + tank.width > o.x &&
        tank.y < o.y + o.height &&
        tank.y + tank.height > o.y
      ) {
        return true;
      }
    }
    return false;
  }

  private tankHitsTile(x: number, y: number, w: number, h: number): boolean {
    // 检查坦克覆盖范围内所有格子
    const colStart = Math.floor(x / TILE);
    const colEnd = Math.floor((x + w - 0.01) / TILE);
    const rowStart = Math.floor(y / TILE);
    const rowEnd = Math.floor((y + h - 0.01) / TILE);

    for (let r = rowStart; r <= rowEnd; r++) {
      for (let c = colStart; c <= colEnd; c++) {
        const t = this.tileAt(c, r);
        if (t === Tile.Brick || t === Tile.Steel || t === Tile.Base) return true;
      }
    }
    return false;
  }

  private destroyTile(col: number, row: number, t: number) {
    if (t === Tile.Brick) {
      this.map[row][col] = Tile.Empty;
    }
    // 钢墙不能被摧毁（简单模式）
  }

  private spawnParticle(x: number, y: number, size: number, color: string) {
    this.particles.push({
      id: this.nextIdValue(),
      x,
      y,
      life: 0.4,
      maxLife: 0.4,
      size,
      color,
    });
  }

  private updateParticles(dt: number) {
    for (const p of this.particles) {
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  /** 渲染到 Canvas */
  render(ctx: CanvasRenderingContext2D) {
    this.renderMap(ctx);
    this.renderParticles(ctx);
    // 坦克：先敌人后玩家（玩家绘制在上）
    for (const e of this.enemies) this.renderTank(ctx, e);
    this.renderTank(ctx, this.player);
    this.renderBullets(ctx);
  }

  private renderMap(ctx: CanvasRenderingContext2D) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = this.map[r][c];
        if (t === Tile.Empty) continue;
        const px = c * TILE;
        const py = r * TILE;
        if (t === Tile.Brick) {
          ctx.fillStyle = "#b45309";
          // 砖纹
          for (let i = 0; i < 2; i++) {
            for (let j = 0; j < 2; j++) {
              ctx.fillRect(px + i * (TILE / 2), py + j * (TILE / 2), TILE / 2 - 1, TILE / 2 - 1);
            }
          }
          ctx.strokeStyle = "#78350f";
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
        } else if (t === Tile.Steel) {
          ctx.fillStyle = "#e5e7eb";
          ctx.fillRect(px, py, TILE, TILE);
          ctx.strokeStyle = "#9ca3af";
          ctx.lineWidth = 2;
          // 对角十字钢纹
          ctx.beginPath();
          ctx.moveTo(px, py); ctx.lineTo(px + TILE, py + TILE);
          ctx.moveTo(px + TILE, py); ctx.lineTo(px, py + TILE);
          ctx.stroke();
        } else if (t === Tile.Base) {
          ctx.fillStyle = "#111";
          ctx.fillRect(px, py, TILE, TILE);
          ctx.fillStyle = "#fbbf24";
          ctx.font = "20px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("◆", px + TILE / 2, py + TILE / 2);
        }
      }
    }
  }

  private renderTank(ctx: CanvasRenderingContext2D, t: Tank) {
    // 无敌闪烁
    if (t.invulnerable > 0 && Math.floor(t.invulnerable * 10) % 2 === 0) {
      return;
    }

    const cx = t.x + TILE / 2;
    const cy = t.y + TILE / 2;

    ctx.save();
    ctx.translate(cx, cy);
    const angle = this.dirAngle(t.dir);
    ctx.rotate(angle);

    // 车身
    if (t.kind === "player") {
      ctx.fillStyle = "#22c55e";
      ctx.strokeStyle = "#14532d";
    } else {
      ctx.fillStyle = "#ef4444";
      ctx.strokeStyle = "#7f1d1d";
    }

    // 履带（左右两条）
    ctx.fillRect(-TILE / 2, -TILE / 2, 8, TILE);
    ctx.fillRect(TILE / 2 - 8, -TILE / 2, 8, TILE);

    ctx.fillStyle = t.kind === "player" ? "#16a34a" : "#dc2626";
    ctx.fillRect(-TILE / 2 + 8, -TILE / 2 + 4, TILE - 16, TILE - 8);

    // 炮塔
    ctx.fillStyle = t.kind === "player" ? "#4ade80" : "#f87171";
    ctx.fillRect(-7, -7, 14, 14);

    // 炮管（向上，因为已旋转）
    ctx.fillStyle = t.kind === "player" ? "#166534" : "#991b1b";
    ctx.fillRect(-3, -TILE / 2 - 4, 6, TILE / 2 + 4);

    ctx.restore();
  }

  private dirAngle(d: Direction): number {
    switch (d) {
      case "up": return 0;
      case "right": return Math.PI / 2;
      case "down": return Math.PI;
      case "left": return -Math.PI / 2;
    }
  }

  private renderBullets(ctx: CanvasRenderingContext2D) {
    for (const b of this.bullets) {
      ctx.fillStyle = b.fromPlayer ? "#fef08a" : "#fca5a5";
      ctx.fillRect(b.x - 3, b.y - 3, 6, 6);
      // 弹头轨迹
      ctx.fillStyle = b.fromPlayer ? "#fff" : "#fee2e2";
      ctx.fillRect(b.x - 1.5, b.y - 1.5, 3, 3);
    }
  }

  private renderParticles(ctx: CanvasRenderingContext2D) {
    for (const p of this.particles) {
      const alpha = p.life / p.maxLife;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      const rad = (p.size / 2) * (0.4 + 0.6 * alpha);
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}
