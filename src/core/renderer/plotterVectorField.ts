/**
 * @file plotterVectorField.ts
 * @brief Hydrodynamics particle advection and RK4 ODE phase trajectory visualizer.
 * @details Advances particles through a continuous 2D vector field and integrates explicit ODE trajectories from point spawners via 4th-order Runge-Kutta.
 */

import type { EvaluationScope, Point2D, VectorSample } from '../types';
import { Logger } from '../../utils/logger';
import type { Camera } from './camera';

/** @brief Number of Lagrangian fluid particles simulated in vector fields. */
const PARTICLE_COUNT = 750;
/** @brief Active fluid particle ensemble state. */
let particles: { x: number; y: number; age: number }[] | null = null;
/** @brief Viewport width from the previous simulation frame. */
let lastWidth = 0;
/** @brief Viewport height from the previous simulation frame. */
let lastHeight = 0;

/**
 * @brief Resets the cached vector-field particle ensemble (useful on viewport reset or in tests).
 */
export function resetVectorFieldParticles(): void {
  particles = null;
  lastWidth = 0;
  lastHeight = 0;
}

/**
 * @brief Renders RK4 ODE phase trajectories and advected fluid particles over a vector field.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param vectorData Continuous vector evaluator returning {dx, dy} at (x, y).
 * @param color Stroke and particle fill color hex string.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 * @param scope Variable scope for evaluation.
 * @param dt Frame time delta in seconds.
 * @param odeSpawners Initial coordinates seeded for RK4 phase curves.
 */
export function plotVectorField(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  vectorData: (x: number, y: number, scope: EvaluationScope) => VectorSample | null,
  color: string,
  width: number,
  height: number,
  scope: EvaluationScope,
  dt: number,
  odeSpawners: Point2D[] = []
): void {
  if (!particles || width !== lastWidth || height !== lastHeight) {
    const mathWidth = width / camera.state.zoom;
    const mathHeight = height / camera.state.zoom;
    particles = Array.from({ length: PARTICLE_COUNT }, () => ({
      x: camera.state.x + (Math.random() - 0.5) * mathWidth,
      y: camera.state.y + (Math.random() - 0.5) * mathHeight,
      age: Math.random() * 100,
    }));
    lastWidth = width;
    lastHeight = height;
  }

  const minMath = camera.screenToMath(0, height, width, height);
  const maxMath = camera.screenToMath(width, 0, width, height);

  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  for (const sp of odeSpawners) {
    ctx.beginPath();
    let cx = sp.x;
    let cy = sp.y;
    const startScreen = camera.mathToScreen(cx, cy, width, height);
    ctx.moveTo(startScreen.x, startScreen.y);

    let valid = true;
    for (let step = 0; step < 500 && valid; step++) {
      try {
        const h = 0.05;
        const k1 = vectorData(cx, cy, scope);
        if (!k1) {
          valid = false;
          break;
        }
        const k2 = vectorData(cx + 0.5 * h * k1.dx, cy + 0.5 * h * k1.dy, scope);
        if (!k2) {
          valid = false;
          break;
        }
        const k3 = vectorData(cx + 0.5 * h * k2.dx, cy + 0.5 * h * k2.dy, scope);
        if (!k3) {
          valid = false;
          break;
        }
        const k4 = vectorData(cx + h * k3.dx, cy + h * k3.dy, scope);
        if (!k4) {
          valid = false;
          break;
        }

        cx += (h / 6) * (k1.dx + 2 * k2.dx + 2 * k3.dx + k4.dx);
        cy += (h / 6) * (k1.dy + 2 * k2.dy + 2 * k3.dy + k4.dy);

        if (Number.isNaN(cx) || Number.isNaN(cy)) {
          valid = false;
          break;
        }

        const nextSc = camera.mathToScreen(cx, cy, width, height);
        ctx.lineTo(nextSc.x, nextSc.y);

        if (
          cx < minMath.x - 10 ||
          cx > maxMath.x + 10 ||
          cy < minMath.y - 10 ||
          cy > maxMath.y + 10
        ) {
          break;
        }
      } catch (err) {
        Logger.debug('PlotterVectorField', 'RK4 trajectory step aborted on error.', err);
        valid = false;
      }
    }
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(startScreen.x, startScreen.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = color;
  for (const p of particles) {
    let v: VectorSample | null;
    try {
      v = vectorData(p.x, p.y, scope);
      if (!v) continue;
    } catch {
      continue;
    }

    if (!Number.isNaN(v.dx) && !Number.isNaN(v.dy)) {
      const mag = Math.hypot(v.dx, v.dy) + 0.001;
      const speed = Math.min(mag, 10.0);
      p.x += (v.dx / mag) * speed * dt;
      p.y += (v.dy / mag) * speed * dt;
      p.age += dt * 10;
    }

    if (p.x < minMath.x || p.x > maxMath.x || p.y < minMath.y || p.y > maxMath.y || p.age > 100) {
      p.x = minMath.x + Math.random() * (maxMath.x - minMath.x);
      p.y = minMath.y + Math.random() * (maxMath.y - minMath.y);
      p.age = 0;
    }

    const sp = camera.mathToScreen(p.x, p.y, width, height);
    ctx.globalAlpha = Math.max(0, 1.0 - p.age / 100);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 1.0;
}
