import type { HandLandmarker, HandLandmarkerOptions } from '@mediapipe/tasks-vision';

const BASE = import.meta.env.BASE_URL;
/** WASM runtime and model are served from public/ so nothing depends on a CDN. */
const WASM_PATH = `${BASE}mediapipe`;
const MODEL_PATH = `${BASE}models/hand_landmarker.task`;

let instance: Promise<HandLandmarker> | null = null;

async function create(numHands: number): Promise<HandLandmarker> {
  // Loaded on demand: the MediaPipe bundle stays out of the first paint.
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
  const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
  const options = (delegate: 'GPU' | 'CPU'): HandLandmarkerOptions => ({
    baseOptions: { modelAssetPath: MODEL_PATH, delegate },
    runningMode: 'VIDEO',
    numHands,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  try {
    return await HandLandmarker.createFromOptions(fileset, options('GPU'));
  } catch (gpuError) {
    console.warn('GPU delegate unavailable, falling back to CPU.', gpuError);
    return HandLandmarker.createFromOptions(fileset, options('CPU'));
  }
}

/** Returns the shared HandLandmarker, creating it on first use. */
export function getHandLandmarker(numHands: number): Promise<HandLandmarker> {
  if (!instance) {
    instance = create(numHands).catch((error) => {
      instance = null; // allow a retry
      throw error;
    });
  }
  return instance;
}

export async function disposeHandLandmarker() {
  const pending = instance;
  instance = null;
  if (!pending) return;
  try {
    (await pending).close();
  } catch {
    /* creation failed or already closed */
  }
}
