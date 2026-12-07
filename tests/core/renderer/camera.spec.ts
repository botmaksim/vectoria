import { describe, expect, it } from 'vitest';
import { Camera } from '../../../src/core/renderer/camera';

describe('Camera', () => {
  it('maps between mathematical coordinates and CSS screen coordinates under pan and zoom', () => {
    const cam = new Camera();
    cam.state = { x: 2, y: -1, zoom: 100 };

    const screen = cam.mathToScreen(4, 1, 800, 600);
    expect(screen).toEqual({ x: 600, y: 100 });

    const roundTrip = cam.screenToMath(screen.x, screen.y, 800, 600);
    expect(roundTrip.x).toBeCloseTo(4, 10);
    expect(roundTrip.y).toBeCloseTo(1, 10);
  });

  it('applies invertible 2x2 transforms and falls back safely for singular or malformed matrices', () => {
    const cam = new Camera();
    cam.setTransform([
      [2, 0],
      [0, 0.5],
    ]);
    const screen = cam.mathToScreen(3, 4, 800, 600);
    const back = cam.screenToMath(screen.x, screen.y, 800, 600);
    expect(back.x).toBeCloseTo(3, 10);
    expect(back.y).toBeCloseTo(4, 10);

    // Singular matrix -> identity inverse fallback
    cam.setTransform([
      [1, 2],
      [2, 4],
    ]);
    expect(cam.invTransform).toEqual([
      [1, 0],
      [0, 1],
    ]);

    // Malformed matrix -> identity transform and inverse fallback
    cam.setTransform([[1]] as unknown as number[][]);
    expect(cam.transform).toEqual([
      [1, 0],
      [0, 1],
    ]);
    expect(cam.invTransform).toEqual([
      [1, 0],
      [0, 1],
    ]);
  });
});
