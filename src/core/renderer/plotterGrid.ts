/**
 * @file plotterGrid.ts
 * @brief Renders Cartesian and polar coordinate grids, axes, and tick labels on Canvas 2D.
 */

import type { ThemeColors } from '../types';
import type { Camera } from './camera';

/**
 * @brief Computes a human-friendly grid step size near `range / targetLines` using 1-2-5 increments.
 * @param range Total visible mathematical span along an axis.
 * @param targetLines Desired approximate number of grid divisions.
 * @returns Positive grid spacing step (falls back to 1 for non-positive or non-finite ranges).
 */
export function getNiceStep(range: number, targetLines: number): number {
  const idealStep = Math.abs(range) / Math.max(1, targetLines);
  if (!Number.isFinite(idealStep) || idealStep <= 0) {
    return 1;
  }
  const exponent = Math.floor(Math.log10(idealStep));
  const fraction = idealStep / Math.pow(10, exponent);

  let niceFraction: number;
  if (fraction < 1.5) niceFraction = 1;
  else if (fraction < 3) niceFraction = 2;
  else if (fraction < 7) niceFraction = 5;
  else niceFraction = 10;

  return niceFraction * Math.pow(10, exponent);
}

/**
 * @brief Renders the coordinate grid (Cartesian or polar), primary axes, and numerical labels.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport transform.
 * @param width Canvas logical width in CSS pixels.
 * @param height Canvas logical height in CSS pixels.
 * @param colors Active theme color palette.
 * @param gridType Grid layout mode ('cartesian' or 'polar').
 */
export function drawGrid(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  width: number,
  height: number,
  colors: ThemeColors,
  gridType: string = 'cartesian'
): void {
  const minMath = camera.screenToMath(0, height, width, height);
  const maxMath = camera.screenToMath(width, 0, width, height);

  ctx.strokeStyle = colors.minor;
  ctx.lineWidth = 1;
  ctx.font = '12px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = colors.text;

  if (gridType === 'polar') {
    const step = getNiceStep(maxMath.x - minMath.x, 10);
    const origin = camera.mathToScreen(0, 0, width, height);
    const corners = [
      { x: 0, y: 0 },
      { x: width, y: 0 },
      { x: 0, y: height },
      { x: width, y: height },
    ];

    let maxRadiusScreen = 0;
    for (const c of corners) {
      maxRadiusScreen = Math.max(maxRadiusScreen, Math.hypot(c.x - origin.x, c.y - origin.y));
    }
    const maxRadiusMath = maxRadiusScreen / camera.state.zoom;

    ctx.beginPath();
    for (let angle = 0; angle < 2 * Math.PI; angle += Math.PI / 12) {
      const endX = origin.x + maxRadiusScreen * Math.cos(angle);
      const endY = origin.y - maxRadiusScreen * Math.sin(angle);
      ctx.moveTo(origin.x, origin.y);
      ctx.lineTo(endX, endY);
    }
    ctx.stroke();

    for (let r = step; r < maxRadiusMath + step; r += step) {
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, r * camera.state.zoom, 0, 2 * Math.PI);
      ctx.stroke();

      ctx.fillText(
        Number(r.toPrecision(3)).toString(),
        origin.x + r * camera.state.zoom + 2,
        origin.y - 2
      );
    }
    return;
  }

  const mathWidth = maxMath.x - minMath.x;
  const mathHeight = maxMath.y - minMath.y;
  const stepX = getNiceStep(mathWidth, 10);
  const stepY = getNiceStep(mathHeight, 10);

  const startX = Math.floor(minMath.x / stepX) * stepX;
  const startY = Math.floor(minMath.y / stepY) * stepY;
  const origin = camera.mathToScreen(0, 0, width, height);

  ctx.beginPath();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let x = startX; x <= maxMath.x; x += stepX) {
    let fixedX = parseFloat(x.toPrecision(10));
    if (Math.abs(fixedX) < 1e-10) fixedX = 0;
    const p1 = camera.mathToScreen(fixedX, minMath.y - mathHeight, width, height);
    const p2 = camera.mathToScreen(fixedX, maxMath.y + mathHeight, width, height);
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);

    if (fixedX !== 0) {
      const labelY = Math.min(Math.max(origin.y + 5, 0), height - 20);
      const labelP = camera.mathToScreen(fixedX, 0, width, height);
      ctx.fillText(fixedX.toString(), labelP.x, labelY);
    }
  }

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let y = startY; y <= maxMath.y; y += stepY) {
    let fixedY = parseFloat(y.toPrecision(10));
    if (Math.abs(fixedY) < 1e-10) fixedY = 0;
    const p1 = camera.mathToScreen(minMath.x - mathWidth, fixedY, width, height);
    const p2 = camera.mathToScreen(maxMath.x + mathWidth, fixedY, width, height);
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);

    if (fixedY !== 0) {
      const labelX = Math.min(Math.max(origin.x - 5, 20), width);
      const labelP = camera.mathToScreen(0, fixedY, width, height);
      ctx.fillText(fixedY.toString(), labelX, labelP.y);
    }
  }
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.strokeStyle = colors.major;
  ctx.beginPath();

  const xAxisP1 = camera.mathToScreen(minMath.x - mathWidth, 0, width, height);
  const xAxisP2 = camera.mathToScreen(maxMath.x + mathWidth, 0, width, height);
  ctx.moveTo(xAxisP1.x, xAxisP1.y);
  ctx.lineTo(xAxisP2.x, xAxisP2.y);

  const yAxisP1 = camera.mathToScreen(0, minMath.y - mathHeight, width, height);
  const yAxisP2 = camera.mathToScreen(0, maxMath.y + mathHeight, width, height);
  ctx.moveTo(yAxisP1.x, yAxisP1.y);
  ctx.lineTo(yAxisP2.x, yAxisP2.y);
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText('0', origin.x - 5, origin.y + 5);
}
