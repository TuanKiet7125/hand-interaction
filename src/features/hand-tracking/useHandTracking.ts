import { useEffect, type RefObject } from 'react';
import type { HandLandmarker, HandLandmarkerResult } from '@mediapipe/tasks-vision';
import { liveHand, useInteractionStore } from '../../store/interactionStore';
import { getHandLandmarker } from './handLandmarker';
import { classifyGesture, measurePinch, nextPinchState } from './gestures';
import type { HandLabel, TrackedHand } from './types';

/** How often the React-visible summary (FPS, hands, pinch) is refreshed. */
const SUMMARY_INTERVAL_MS = 250;
/** Above this average inference time, detect on every other video frame. */
const SLOW_INFERENCE_MS = 45;

function toUserLabel(raw: string | undefined, mirrored: boolean): HandLabel {
  if (raw !== 'Left' && raw !== 'Right') return 'Unknown';
  // MediaPipe assumes a mirrored (selfie) image. We feed it the raw front
  // camera frame, so its labels are swapped relative to the user's hands.
  if (!mirrored) return raw;
  return raw === 'Left' ? 'Right' : 'Left';
}

/**
 * Runs Hand Landmarker on the video while the camera is running. A single
 * effect owns the loop, so React re-renders never start parallel loops.
 */
export function useHandTracking(videoRef: RefObject<HTMLVideoElement | null>) {
  const cameraRunning = useInteractionStore((s) => s.cameraStatus === 'running');
  const numHands = useInteractionStore((s) => s.numHands);

  useEffect(() => {
    if (!cameraRunning) return;
    const store = useInteractionStore.getState();
    let cancelled = false;
    let raf = 0;
    let landmarker: HandLandmarker | null = null;

    let lastVideoTime = -1;
    let frameCounter = 0;
    let avgInference = 0;
    let detections = 0;
    let summaryStart = performance.now();
    /** Pinch hysteresis state per hand label. */
    const pinchState = new Map<string, boolean>();

    const process = (result: HandLandmarkerResult, video: HTMLVideoElement, now: number) => {
      const aspect = video.videoWidth / video.videoHeight;
      const mirrored = liveHand.mirrored;
      const categories = result.handedness ?? result.handednesses ?? [];
      const hands: TrackedHand[] = result.landmarks.map((landmarks, i) => {
        const category = categories[i]?.[0];
        const label = toUserLabel(category?.categoryName, mirrored);
        const duplicate = categories.some((c, j) => j !== i && toUserLabel(c[0]?.categoryName, mirrored) === label);
        const key = label === 'Unknown' || duplicate ? `${label}-${i}` : label;
        const { ratio, point } = measurePinch(landmarks, aspect);
        const pinching = nextPinchState(pinchState.get(key) ?? false, ratio);
        pinchState.set(key, pinching);
        return { landmarks, label, score: category?.score ?? 0, pinchRatio: ratio, pinching, pinchPoint: point, gesture: classifyGesture(landmarks, aspect) };
      });
      if (hands.length === 0) pinchState.clear();

      liveHand.hands = hands;
      liveHand.videoWidth = video.videoWidth;
      liveHand.videoHeight = video.videoHeight;
      if (hands.length > 0) liveHand.lastSeen = now;
    };

    const publishSummary = (now: number) => {
      const elapsed = now - summaryStart;
      if (elapsed < SUMMARY_INTERVAL_MS) return;
      useInteractionStore.getState().setTracking({
        hands: liveHand.hands.map((h) => ({ label: h.label, pinching: h.pinching })),
        fps: Math.round((detections * 1000) / elapsed),
        inferenceMs: Math.round(avgInference),
      });
      detections = 0;
      summaryStart = now;
    };

    const tick = () => {
      if (cancelled || !landmarker) return;
      raf = requestAnimationFrame(tick);
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0) return;
      if (video.currentTime === lastVideoTime) return; // no new frame yet
      lastVideoTime = video.currentTime;
      frameCounter += 1;
      if (avgInference > SLOW_INFERENCE_MS && frameCounter % 2 === 1) return;

      const now = performance.now();
      try {
        const result = landmarker.detectForVideo(video, now);
        avgInference = avgInference * 0.9 + (performance.now() - now) * 0.1;
        detections += 1;
        process(result, video, now);
      } catch (error) {
        console.error('Hand detection failed', error);
      }
      publishSummary(performance.now());
    };

    if (store.modelStatus !== 'ready') store.setModel('loading');
    getHandLandmarker(numHands)
      .then(async (instance) => {
        await instance.setOptions({ numHands });
        if (cancelled) return;
        landmarker = instance;
        useInteractionStore.getState().setModel('ready');
        raf = requestAnimationFrame(tick);
      })
      .catch((error) => {
        console.error(error);
        if (cancelled) return;
        useInteractionStore
          .getState()
          .setModel('error', 'Không tải được model nhận diện tay. Kiểm tra kết nối mạng rồi bật lại camera.');
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      liveHand.hands = [];
    };
  }, [cameraRunning, numHands, videoRef]);
}
