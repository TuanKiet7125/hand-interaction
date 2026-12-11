import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { Vec2 } from '../../lib/math';

export const WRIST = 0;
export const THUMB_TIP = 4;
export const INDEX_FINGER_TIP = 8;
export const MIDDLE_FINGER_MCP = 9;
export const MIDDLE_FINGER_TIP = 12;

/**
 * Pinch thresholds, expressed relative to hand size (wrist → middle MCP) so
 * they behave the same close to and far from the camera. At a typical arm's
 * length a hand is ~0.15 of the frame tall, which maps the plan's absolute
 * 0.045 / 0.070 thresholds to roughly these ratios.
 */
export const PINCH_START_RATIO = 0.3;
export const PINCH_END_RATIO = 0.48;

/** MediaPipe hand skeleton (same topology as HandLandmarker.HAND_CONNECTIONS). */
export const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

/** 2D distance in frame space, with x scaled by the video aspect ratio. */
function distance(a: NormalizedLandmark, b: NormalizedLandmark, aspect: number) {
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y);
}

export interface PinchMeasure {
  ratio: number;
  point: Vec2;
}

export function measurePinch(landmarks: NormalizedLandmark[], aspect: number): PinchMeasure {
  const thumb = landmarks[THUMB_TIP];
  const index = landmarks[INDEX_FINGER_TIP];
  const handSize = Math.max(distance(landmarks[WRIST], landmarks[MIDDLE_FINGER_MCP], aspect), 1e-4);
  return {
    ratio: distance(thumb, index, aspect) / handSize,
    point: { x: (thumb.x + index.x) / 2, y: (thumb.y + index.y) / 2 },
  };
}

/** Hysteresis: start below PINCH_START_RATIO, hold until above PINCH_END_RATIO. */
export function nextPinchState(wasPinching: boolean, ratio: number): boolean {
  return wasPinching ? ratio < PINCH_END_RATIO : ratio < PINCH_START_RATIO;
}
