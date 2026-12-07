/**
 * @file camera.ts
 * @brief Viewport projection and coordinate transformation system.
 * @details Converts coordinates between mathematical space (with optional 2x2 linear transforms) and logical CSS screen pixel coordinates.
 */

import type { CameraState, Point2D } from '../types';

/**
 * @brief Manages spatial viewport projections and 2x2 linear coordinate transforms.
 */
export class Camera {
  /** @brief Current viewport center (x, y) and pixel-per-unit zoom level. */
  state: CameraState = { x: 0, y: 0, zoom: 50 };

  /** @brief Forward 2x2 linear transformation matrix applied before camera projection. */
  transform: number[][] = [
    [1, 0],
    [0, 1],
  ];

  /** @brief Inverse 2x2 transformation matrix used when mapping screen coordinates back to math space. */
  invTransform: number[][] = [
    [1, 0],
    [0, 1],
  ];

  /**
   * @brief Sets the active 2x2 global linear transformation matrix and precomputes its inverse.
   * @note Falls back to the identity inverse when the matrix is singular (|det| <= 1e-10) or malformed.
   * @param mat 2x2 transformation matrix [[a, b], [c, d]].
   */
  setTransform(mat: number[][]): void {
    if (mat && mat.length === 2 && mat[0] && mat[0].length === 2 && mat[1] && mat[1].length === 2) {
      this.transform = mat;
      const det = mat[0][0] * mat[1][1] - mat[0][1] * mat[1][0];
      if (Math.abs(det) > 1e-10) {
        this.invTransform = [
          [mat[1][1] / det, -mat[0][1] / det],
          [-mat[1][0] / det, mat[0][0] / det],
        ];
      } else {
        this.invTransform = [
          [1, 0],
          [0, 1],
        ];
      }
    } else {
      this.transform = [
        [1, 0],
        [0, 1],
      ];
      this.invTransform = [
        [1, 0],
        [0, 1],
      ];
    }
  }

  /**
   * @brief Transforms mathematical coordinates into logical screen pixel coordinates.
   * @param mathX Horizontal coordinate in mathematical space.
   * @param mathY Vertical coordinate in mathematical space.
   * @param canvasWidth Logical width of the rendering canvas in CSS pixels.
   * @param canvasHeight Logical height of the rendering canvas in CSS pixels.
   * @returns Screen pixel coordinate vector {x, y}.
   */
  mathToScreen(mathX: number, mathY: number, canvasWidth: number, canvasHeight: number): Point2D {
    const tx = this.transform[0][0] * mathX + this.transform[0][1] * mathY;
    const ty = this.transform[1][0] * mathX + this.transform[1][1] * mathY;
    const { x: cx, y: cy, zoom } = this.state;
    return {
      x: canvasWidth / 2 + (tx - cx) * zoom,
      y: canvasHeight / 2 - (ty - cy) * zoom,
    };
  }

  /**
   * @brief Transforms logical screen pixel coordinates back into mathematical space.
   * @param screenX Horizontal coordinate on the canvas in CSS pixels.
   * @param screenY Vertical coordinate on the canvas in CSS pixels.
   * @param canvasWidth Logical width of the rendering canvas in CSS pixels.
   * @param canvasHeight Logical height of the rendering canvas in CSS pixels.
   * @returns Coordinate vector {x, y} mapped into un-transformed mathematical space.
   */
  screenToMath(
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ): Point2D {
    const { x: cx, y: cy, zoom } = this.state;
    const tx = cx + (screenX - canvasWidth / 2) / zoom;
    const ty = cy - (screenY - canvasHeight / 2) / zoom;
    return {
      x: this.invTransform[0][0] * tx + this.invTransform[0][1] * ty,
      y: this.invTransform[1][0] * tx + this.invTransform[1][1] * ty,
    };
  }
}
