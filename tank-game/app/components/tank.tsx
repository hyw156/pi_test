"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { GameEngine } from "../game/engine";
import {
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  PLAYER_LIVES,
  ENEMY_TOTAL,
} from "../game/constants";
import styles from "./tank.module.css";

type Status = "playing" | "over" | "win" | "defeat" | "paused";

export default function TankGame() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  // 标记当前是否应继续运行动画循环
  const runningRef = useRef(true);
  const [hud, setHud] = useState({
    lives: PLAYER_LIVES,
    kills: 0,
    level: 1,
  });
  const [status, setStatus] = useState<Status>("playing");

  /** 创建并绑定一个新的游戏引擎 */
  const startNewGame = useCallback((level: number) => {
    // 创建引擎并立即赋值给 ref
    const engine = new GameEngine(level);
    engineRef.current = engine;
    setHud({
      lives: engine.playerLives,
      kills: engine.kills,
      level: engine.level,
    });
    setStatus(engine.paused ? "paused" : "playing");
    return engine;
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    runningRef.current = true;

    // 开始新游戏（不会重复，因为 effect 只运行一次）
    const engine = startNewGame(1);

    // 键盘控制
    const keyDown = (e: KeyboardEvent) => {
      const cur = engineRef.current;
      if (!cur) return;
      const k = e.key;
      if (k === "ArrowUp" || k === "w" || k === "W") cur.setKeys({ up: true });
      if (k === "ArrowDown" || k === "s" || k === "S") cur.setKeys({ down: true });
      if (k === "ArrowLeft" || k === "a" || k === "A") cur.setKeys({ left: true });
      if (k === "ArrowRight" || k === "d" || k === "D") cur.setKeys({ right: true });
      if (k === " ") {
        cur.startFire();
        e.preventDefault();
      }
      if (k === "p" || k === "P" || k === "Escape") {
        cur.togglePause();
      }
    };
    const keyUp = (e: KeyboardEvent) => {
      const cur = engineRef.current;
      if (!cur) return;
      const k = e.key;
      if (k === "ArrowUp" || k === "w" || k === "W") cur.setKeys({ up: false });
      if (k === "ArrowDown" || k === "s" || k === "S") cur.setKeys({ down: false });
      if (k === "ArrowLeft" || k === "a" || k === "A") cur.setKeys({ left: false });
      if (k === "ArrowRight" || k === "d" || k === "D") cur.setKeys({ right: false });
      if (k === " ") cur.stopFire();
    };

    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);

    let raf = 0;
    let last = performance.now();

    const loop = (now: number) => {
      if (!runningRef.current) return;
      // 每次都从 ref 读取当前引擎，确保 restart/nextLevel 后生效
      const cur = engineRef.current;
      if (!cur) {
        raf = requestAnimationFrame(loop);
        return;
      }
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      cur.update(dt);
      cur.render(ctx);

      // 更新 HUD
      setHud({
        lives: cur.playerLives,
        kills: cur.kills,
        level: cur.level,
      });
      if (cur.gameOver) setStatus("over");
      else if (cur.win) setStatus("win");
      else if (cur.defeat) setStatus("defeat");
      else setStatus(cur.paused ? "paused" : "playing");

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      runningRef.current = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
    };
  }, [startNewGame]);

  const restart = () => {
    startNewGame(1);
  };

  const nextLevel = () => {
    const next = (engineRef.current?.level || 1) + 1;
    startNewGame(next);
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.gameBox}>
        <div className={styles.sidebar}>
          <h1 className={styles.title}>坦克大战</h1>
          <div className={styles.stat}>
            <span>关卡</span>
            <strong>{hud.level}</strong>
          </div>
          <div className={styles.stat}>
            <span>生命</span>
            <strong>{hud.lives}</strong>
          </div>
          <div className={styles.stat}>
            <span>击杀</span>
            <strong>{hud.kills}/{ENEMY_TOTAL}</strong>
          </div>
          <div className={styles.controls}>
            <p>⬆⬇⬅➡ 移动</p>
            <p>空格 开火</p>
            <p>P / Esc 暂停</p>
          </div>
        </div>

        <div className={styles.stage}>
          <canvas
            ref={canvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            className={styles.canvas}
          />
          {status !== "playing" && (
            <div className={styles.overlay}>
              {status === "over" && (
                <>
                  <h2>游戏结束</h2>
                  <button onClick={restart}>重新开始</button>
                </>
              )}
              {status === "win" && (
                <>
                  <h2>🎉 通关！</h2>
                  <button onClick={nextLevel}>下一关</button>
                </>
              )}
              {status === "defeat" && (
                <>
                  <h2>基地被摧毁！</h2>
                  <button onClick={restart}>重新开始</button>
                </>
              )}
              {status === "paused" && <h2>⏸ 暂停</h2>}
            </div>
          )}
        </div>
      </div>
      <p className={styles.hint}>使用方向键或 WASD 移动，空格键射击</p>
    </div>
  );
}
