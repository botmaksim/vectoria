/**
 * @file physicsEngine.ts
 * @brief Continuous Verlet integration constraint-based physics engine.
 * @details Solves spatial position constraints and terrain collisions for kinematic structures such as pendulums, linkages, and cloth meshes.
 */

import { Logger } from '../../utils/logger';

/**
 * @brief Represents a point mass particle in the Verlet physics simulation.
 */
export interface VerletNode {
  /** @brief Unique identifier for the node. */
  id: string;
  /** @brief Current horizontal position. */
  x: number;
  /** @brief Current vertical position. */
  y: number;
  /** @brief Previous horizontal position used for implicit Verlet velocity. */
  oldX: number;
  /** @brief Previous vertical position used for implicit Verlet velocity. */
  oldY: number;
  /** @brief Indicates whether the node is statically fixed in space. */
  pinned: boolean;
}

/**
 * @brief Represents a rigid distance constraint between two Verlet nodes.
 */
export interface VerletConstraint {
  /** @brief Identifier of the first connected node. */
  nodeA: string;
  /** @brief Identifier of the second connected node. */
  nodeB: string;
  /** @brief Rest distance to maintain between the two nodes. */
  length: number;
}

/**
 * @brief Manages the time-corrected Verlet integration simulation of nodes and distance constraints.
 */
export class PhysicsEngine {
  /** @brief Active particle nodes indexed by their unique string identifiers. */
  nodes = new Map<string, VerletNode>();
  /** @brief Active distance constraints relaxed on every simulation step. */
  constraints: VerletConstraint[] = [];
  /** @brief Global gravitational acceleration vector (m/s^2). */
  gravity = { x: 0, y: -9.81 };
  /** @brief Time delta of the previous step, used for Time-Corrected Verlet scaling. */
  lastDt: number = 0;

  /**
   * @brief Registers a new particle node or updates a pinned node's fixed coordinates.
   * @param id Unique node identifier.
   * @param x Initial or pinned X position.
   * @param y Initial or pinned Y position.
   * @param pinned True if the node should remain fixed in place.
   */
  registerNode(id: string, x: number, y: number, pinned: boolean = false): void {
    if (!this.nodes.has(id)) {
      Logger.debug('PhysicsEngine', `Registering new node: ${id}`);
      this.nodes.set(id, { id, x, y, oldX: x, oldY: y, pinned });
    } else if (pinned) {
      const node = this.nodes.get(id)!;
      node.x = x;
      node.y = y;
      node.pinned = true;
    }
  }

  /**
   * @brief Registers a distance constraint between two node identifiers if not already present.
   * @param nodeA First node identifier.
   * @param nodeB Second node identifier.
   * @param length Target rest length between the two nodes.
   */
  registerConstraint(nodeA: string, nodeB: string, length: number): void {
    if (
      !this.constraints.find(
        (c) => (c.nodeA === nodeA && c.nodeB === nodeB) || (c.nodeA === nodeB && c.nodeB === nodeA)
      )
    ) {
      Logger.debug('PhysicsEngine', `Registering constraint between ${nodeA} and ${nodeB}`);
      this.constraints.push({ nodeA, nodeB, length });
    }
  }

  /**
   * @brief Clears all distance constraints while preserving particle node positions.
   */
  clearConstraints(): void {
    this.constraints = [];
  }

  /**
   * @brief Resets the physics engine by clearing all nodes, constraints, and timing state.
   */
  reset(): void {
    Logger.info('PhysicsEngine', 'Resetting all nodes and constraints.');
    this.nodes.clear();
    this.constraints = [];
    this.lastDt = 0;
  }

  /**
   * @brief Advances the physics simulation by one time step.
   * @param dt Elapsed time delta in seconds (clamped to <= 0.1s for numerical stability).
   * @param iterations Number of relaxation passes applied to distance constraints.
   * @param colliders Optional list of explicit terrain floor functions y = f(x).
   */
  step(dt: number, iterations: number = 5, colliders: ((x: number) => number)[] = []): void {
    if (dt > 0.1) dt = 0.1;
    if (dt <= 0) return;

    // Time-Corrected Verlet (TCV): clamp timescale to prevent velocity spikes during frame drops
    let timeScale = this.lastDt > 0 ? dt / this.lastDt : 1.0;
    timeScale = Math.min(Math.max(timeScale, 0.8), 1.2);
    this.lastDt = dt;

    const damping = 0.999;

    for (const node of this.nodes.values()) {
      if (node.pinned) continue;
      const vx = (node.x - node.oldX) * timeScale * damping;
      const vy = (node.y - node.oldY) * timeScale * damping;
      node.oldX = node.x;
      node.oldY = node.y;
      node.x += vx + this.gravity.x * dt * dt;
      node.y += vy + this.gravity.y * dt * dt;

      for (const col of colliders) {
        try {
          const surfaceY = col(node.x);
          if (Number.isFinite(surfaceY) && node.y < surfaceY + 0.2) {
            node.y = surfaceY + 0.2;

            const bounce = 0.3;
            const friction = 0.8;
            const currentVy = node.y - node.oldY;
            const currentVx = node.x - node.oldX;

            node.oldY = node.y + currentVy * bounce;
            node.oldX = node.x - currentVx * friction;
          }
        } catch (err) {
          Logger.debug('PhysicsEngine', 'Collider evaluation error ignored during step.', err);
        }
      }
    }

    const stiffness = 0.8;

    for (let i = 0; i < iterations; i++) {
      for (const c of this.constraints) {
        const a = this.nodes.get(c.nodeA);
        const b = this.nodes.get(c.nodeB);
        if (!a || !b) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist === 0) continue;

        const diff = (c.length - dist) / dist;
        const massA = a.pinned ? 0 : 1;
        const massB = b.pinned ? 0 : 1;
        const totalMass = massA + massB;
        if (totalMass === 0) continue;

        const ratioA = massA / totalMass;
        const ratioB = massB / totalMass;
        const offsetX = dx * diff * stiffness;
        const offsetY = dy * diff * stiffness;

        if (!a.pinned) {
          a.x -= offsetX * ratioA;
          a.y -= offsetY * ratioA;
        }
        if (!b.pinned) {
          b.x += offsetX * ratioB;
          b.y += offsetY * ratioB;
        }
      }
    }
  }
}

/** @brief Shared singleton PhysicsEngine instance used by the canvas render loop. */
export const physicsEngine = new PhysicsEngine();
