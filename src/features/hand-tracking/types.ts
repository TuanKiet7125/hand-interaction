import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { Vec2 } from '../../lib/math';
import type { StaticGesture } from './gestures';

export type HandLabel = 'Left' | 'Right' | 'Unknown';
export type FacingMode = 'user' | 'environment';
export type CameraStatus = 'idle' | 'starting' | 'running' | 'error';
export type ModelStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface TrackedHand {
  /** 21 landmarks, normalized to the raw (un-mirrored) video frame. */
  landmarks: NormalizedLandmark[];
  /** The user's own hand (Left/Right), corrected for the camera facing mode. */
  label: HandLabel;
  score: number;
  /** Thumb–index distance divided by hand size (wrist → middle MCP). */
  pinchRatio: number;
  /** Pinch state after hysteresis. */
  pinching: boolean;
  /** Midpoint of thumb tip and index tip, raw video coordinates [0..1]. */
  pinchPoint: Vec2;
  /** Static hand pose (fist, victory…) used for UI shortcuts. */
  gesture: StaticGesture;
}

/**
 * Latest hand-tracking output. Written by the detection loop and read every
 * render frame by the interaction controller and the landmark overlay, so it
 * is a plain mutable object instead of React state.
 */
export interface HandFrame {
  hands: TrackedHand[];
  /** performance.now() of the last frame in which at least one hand was seen. */
  lastSeen: number;
  videoWidth: number;
  videoHeight: number;
  /** True when the video is displayed mirrored (front camera). */
  mirrored: boolean;
}
