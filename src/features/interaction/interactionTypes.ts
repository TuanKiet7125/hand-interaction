import type { Object3D, Plane, Quaternion, Vector3 } from 'three';
import type { RapierRigidBody } from '@react-three/rapier';
import type { Vec2 } from '../../lib/math';
import type { HandLabel } from '../hand-tracking/types';
import type { StaticGesture } from '../hand-tracking/gestures';
import type { InputSource } from '../../store/interactionStore';

/**
 * Interaction state machine (plan §7):
 *   NO_HAND  → hand seen → TRACKING
 *   TRACKING → pinch + hit → GRABBING
 *   GRABBING → pinch held: move / pinch released or hand lost > 300 ms: release
 */
export type InteractionMode = 'NO_HAND' | 'TRACKING' | 'GRABBING';

export interface InputSample {
  source: Exclude<InputSource, 'none'>;
  /** Cursor in normalized device coordinates. */
  ndc: Vec2;
  pinching: boolean;
  /** Screen-space angle of wrist → middle MCP, or null for pointer input. */
  roll: number | null;
  handLabel: HandLabel | null;
  gesture: StaticGesture;
}

export interface DraggableEntry {
  body: RapierRigidBody;
  mesh: Object3D;
  spawn: [number, number, number];
}

export interface VelocitySample {
  x: number;
  y: number;
  z: number;
  t: number;
}

export interface GrabState {
  id: string;
  handLabel: HandLabel | null;
  /** Camera-facing plane through the object at pickup depth. */
  plane: Plane;
  /** Object position minus the cursor hit point; decays so the object glides to the cursor. */
  offset: Vector3;
  startRotation: Quaternion;
  rollAxis: Vector3;
  lastRoll: number | null;
  rollAccum: number;
  samples: VelocitySample[];
}

/** Draggable rigid bodies currently in the scene, keyed by id. */
export const draggableRegistry = new Map<string, DraggableEntry>();
