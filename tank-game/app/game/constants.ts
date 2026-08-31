// 游戏常量与类型定义

/** 每个格子的大小（像素） */
export const TILE = 32;

/** 网格列数 */
export const COLS = 13;

/** 网格行数 */
export const ROWS = 13;

/** 画布宽 */
export const CANVAS_WIDTH = COLS * TILE;

/** 画布高 */
export const CANVAS_HEIGHT = ROWS * TILE;

/** 方向类型 */
export type Direction = "up" | "down" | "left" | "right";

/** 格子值 */
export const Tile = {
  Empty: 0,
  Brick: 1,
  Steel: 2,
  Base: 3,
  Water: 4,
} as const;

/** 坦克类型 */
export type TankKind = "player" | "enemy";

/** 坦克速度 */
export const SPEED = {
  player: 220, // 像素/秒
  enemy: 130,
};

/** 坦克基本属性 */
export const TANK_SIZE = TILE;

/** 初始玩家坦克数量（生命） */
export const PLAYER_LIVES = 3;

export const ENEMY_TOTAL = 20;

export const MAX_ENEMY_ON_SCREEN = 4;

export const ENEMY_SPAWN_DELAY = 1.5; // 秒

export const INVULNERABLE_TIME = 3; // 玩家出生保护时间（秒）
