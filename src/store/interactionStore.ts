import { create } from 'zustand';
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
  hoveredId: string | null;
  grabbedId: string | null;
  resetKey: number;

  setCamera: (status: CameraStatus, error?: string | null) => void;
  setFacing: (facing: FacingMode) => void;
  setModel: (status: ModelStatus, error?: string | null) => void;
  toggleSkeleton: () => void;
  setNumHands: (n: 1 | 2) => void;
  setShowHelp: (show: boolean) => void;
  toggleOverlays: () => void;
  setTracking: (tracking: TrackingSummary) => void;
  setInputSource: (source: InputSource) => void;
  setHovered: (id: string | null) => void;
  setGrabbed: (id: string | null) => void;
  resetScene: () => void;
}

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
  hoveredId: null,
  grabbedId: null,
  resetKey: 0,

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
  setHovered: (hoveredId) => {
    if (get().hoveredId !== hoveredId) set({ hoveredId });
  },
  setGrabbed: (grabbedId) => {
    if (get().grabbedId !== grabbedId) set({ grabbedId });
  },
  resetScene: () => set((s) => ({ resetKey: s.resetKey + 1, hoveredId: null, grabbedId: null })),
}));

/** High-frequency hand data, shared outside React (see HandFrame). */
export const liveHand: HandFrame = {
  hands: [],
  lastSeen: 0,
  videoWidth: 640,
  videoHeight: 480,
  mirrored: true,
};

/** Mouse / touch fallback input, used when no hand is visible. */
export const livePointer = {
  /** Pointer is over the stage (or captured while pressed). */
  active: false,
  down: false,
  /** Position in stage pixels. */
  x: 0,
  y: 0,
};
