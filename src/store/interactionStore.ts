import { create } from 'zustand';
import type { StaticGesture } from '../features/hand-tracking/gestures';
import type {
  CameraStatus,
  FacingMode,
  HandFrame,
  HandLabel,
  ModelStatus,
} from '../features/hand-tracking/types';

export type InputSource = 'hand' | 'pointer' | 'none';

export interface TrackingSummary {
  hands: { label: HandLabel; pinching: boolean }[];
  /** Detections per second. */
  fps: number;
  /** Average inference time in ms. */
  inferenceMs: number;
}

interface InteractionState {
  cameraStatus: CameraStatus;
  cameraError: string | null;
  facing: FacingMode;
  modelStatus: ModelStatus;
  modelError: string | null;
  showSkeleton: boolean;
  numHands: 1 | 2;
  showHelp: boolean;
  /** Hide the on-screen header, status panel and privacy line. */
  hideOverlays: boolean;
  tracking: TrackingSummary;
  inputSource: InputSource;
  /** Objects under any cursor / held by any hand (one entry per hand). */
  hoveredIds: string[];
  grabbedIds: string[];
  resetKey: number;
  /** Short feedback message (e.g. after a gesture shortcut). */
  toast: { text: string; id: number } | null;

  setCamera: (status: CameraStatus, error?: string | null) => void;
  setFacing: (facing: FacingMode) => void;
  setModel: (status: ModelStatus, error?: string | null) => void;
  toggleSkeleton: () => void;
  setNumHands: (n: 1 | 2) => void;
  setShowHelp: (show: boolean) => void;
  toggleOverlays: () => void;
  setTracking: (tracking: TrackingSummary) => void;
  setInputSource: (source: InputSource) => void;
  setHovered: (ids: string[]) => void;
  setGrabbed: (ids: string[]) => void;
  resetScene: () => void;
  showToast: (text: string) => void;
}

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

const HIDE_OVERLAYS_KEY = 'hand-lab:hide-overlays';

function readHideOverlays(): boolean {
  try {
    return localStorage.getItem(HIDE_OVERLAYS_KEY) === '1';
  } catch {
    return false;
  }
}

const EMPTY_TRACKING: TrackingSummary = { hands: [], fps: 0, inferenceMs: 0 };

export const useInteractionStore = create<InteractionState>((set, get) => ({
  cameraStatus: 'idle',
  cameraError: null,
  facing: 'user',
  modelStatus: 'idle',
  modelError: null,
  showSkeleton: true,
  numHands: 1,
  showHelp: true,
  hideOverlays: readHideOverlays(),
  tracking: EMPTY_TRACKING,
  inputSource: 'none',
  hoveredIds: [],
  grabbedIds: [],
  resetKey: 0,
  toast: null,

  setCamera: (cameraStatus, cameraError = null) =>
    set(cameraStatus === 'running' || cameraStatus === 'starting'
      ? { cameraStatus, cameraError }
      : { cameraStatus, cameraError, tracking: EMPTY_TRACKING }),
  setFacing: (facing) => set({ facing }),
  setModel: (modelStatus, modelError = null) => set({ modelStatus, modelError }),
  toggleSkeleton: () => set((s) => ({ showSkeleton: !s.showSkeleton })),
  setNumHands: (numHands) => set({ numHands }),
  setShowHelp: (showHelp) => set({ showHelp }),
  toggleOverlays: () =>
    set((s) => {
      const hideOverlays = !s.hideOverlays;
      try {
        localStorage.setItem(HIDE_OVERLAYS_KEY, hideOverlays ? '1' : '0');
      } catch {
        /* storage unavailable (private mode) */
      }
      return { hideOverlays };
    }),
  setTracking: (tracking) => set({ tracking }),
  setInputSource: (inputSource) => {
    if (get().inputSource !== inputSource) set({ inputSource });
  },
  setHovered: (hoveredIds) => {
    if (!sameIds(get().hoveredIds, hoveredIds)) set({ hoveredIds });
  },
  setGrabbed: (grabbedIds) => {
    if (!sameIds(get().grabbedIds, grabbedIds)) set({ grabbedIds });
  },
  showToast: (text) => set((s) => ({ toast: { text, id: (s.toast?.id ?? 0) + 1 } })),
  resetScene: () => set((s) => ({ resetKey: s.resetKey + 1, hoveredIds: [], grabbedIds: [] })),
}));

/** High-frequency hand data, shared outside React (see HandFrame). */
export const liveHand: HandFrame = {
  hands: [],
  lastSeen: 0,
  videoWidth: 640,
  videoHeight: 480,
  mirrored: true,
};

/**
 * Hand cursors in screen space, one per interaction agent. Written by the 3D
 * controller, read by the DOM air-cursor layer, which writes back overUi so
 * the 3D scene ignores a hand that is pointing at the UI.
 */
export interface LiveCursor {
  active: boolean;
  /** Client pixels. */
  x: number;
  y: number;
  pinching: boolean;
  gesture: StaticGesture;
  grabbing: boolean;
  overUi: boolean;
}

export const liveCursors: LiveCursor[] = Array.from({ length: 2 }, () => ({
  active: false,
  x: 0,
  y: 0,
  pinching: false,
  gesture: 'none' as StaticGesture,
  grabbing: false,
  overUi: false,
}));

/** Mouse / touch fallback input, used when no hand is visible. */
export const livePointer = {
  /** Pointer is over the stage (or captured while pressed). */
  active: false,
  down: false,
  /** Position in stage pixels. */
  x: 0,
  y: 0,
};
