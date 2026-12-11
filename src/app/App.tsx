import { lazy, Suspense, useEffect, useMemo, useRef, type PointerEvent } from 'react';
import { AirCursorLayer } from '../components/AirCursorLayer';
import { CameraFeed } from '../components/CameraFeed';
import { Controls } from '../components/Controls';
import { Instructions } from '../components/Instructions';
import { LandmarkOverlay } from '../components/LandmarkOverlay';
import { StatusPanel } from '../components/StatusPanel';
import { Toast } from '../components/Toast';
import { disposeHandLandmarker } from '../features/hand-tracking/handLandmarker';
import { useCamera } from '../features/hand-tracking/useCamera';
import { useHandTracking } from '../features/hand-tracking/useHandTracking';
import { detectCameraSupport, detectWebGL } from '../lib/support';
import { livePointer, useInteractionStore } from '../store/interactionStore';
import styles from './App.module.css';

// three + rapier are the bulk of the bundle; load them after the UI paints.
const Scene = lazy(() => import('../scene/Scene').then((m) => ({ default: m.Scene })));

const CAMERA_HINTS = {
  ok: null,
  insecure: 'Camera cần HTTPS hoặc localhost. Bạn vẫn có thể thử bằng chuột/cảm ứng.',
  unsupported: 'Trình duyệt này không hỗ trợ camera. Bạn vẫn có thể thử bằng chuột/cảm ứng.',
} as const;

function updatePointer(e: PointerEvent<HTMLDivElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  livePointer.x = e.clientX - rect.left;
  livePointer.y = e.clientY - rect.top;
}

function WebGLFallback() {
  return (
    <main className={styles.fallback}>
      <h1>Hand Interaction Lab</h1>
      <p>
        Trình duyệt hoặc thiết bị này không hỗ trợ WebGL, nên không thể hiển thị cảnh 3D. Hãy thử Chrome, Edge, Firefox
        hoặc Safari bản mới, và bật tăng tốc phần cứng.
      </p>
    </main>
  );
}

export function App() {
  const webgl = useMemo(detectWebGL, []);
  const cameraSupport = useMemo(detectCameraSupport, []);
  const videoRef = useRef<HTMLVideoElement>(null);
  const { start, stop, switchFacing } = useCamera(videoRef);
  useHandTracking(videoRef);

  useEffect(() => () => void disposeHandLandmarker(), []);

  const hideOverlays = useInteractionStore((s) => s.hideOverlays);
  // Keyboard shortcut H toggles the on-screen text overlays.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'h' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable]')) return;
      useInteractionStore.getState().toggleOverlays();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!webgl) return <WebGLFallback />;

  const cameraAvailable = cameraSupport === 'ok';
  const startCamera = () => void start();

  return (
    <div className={styles.app}>
      <div
        className={styles.stage}
        onPointerMove={(e) => {
          updatePointer(e);
          livePointer.active = true;
        }}
        onPointerDown={(e) => {
          updatePointer(e);
          livePointer.active = true;
          livePointer.down = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerUp={(e) => {
          livePointer.down = false;
          if (e.pointerType !== 'mouse') livePointer.active = false;
        }}
        onPointerCancel={() => {
          livePointer.down = false;
          livePointer.active = false;
        }}
        onPointerLeave={() => {
          if (!livePointer.down) livePointer.active = false;
        }}
      >
        <CameraFeed ref={videoRef} />
        <div className={styles.vignette} aria-hidden />
        <LandmarkOverlay />
        <Suspense fallback={<div className={styles.sceneLoading}>Đang tải cảnh 3D…</div>}>
          <Scene />
        </Suspense>
      </div>

      {!hideOverlays && (
        <>
          <header className={styles.header}>
            <h1 className={styles.title}>Hand Interaction Lab</h1>
            <p className={styles.subtitle}>MediaPipe hand tracking · React Three Fiber · Rapier physics</p>
          </header>
          <StatusPanel />
        </>
      )}
      <Controls
        onStart={startCamera}
        onStop={stop}
        onSwitchCamera={switchFacing}
        cameraAvailable={cameraAvailable}
      />
      {!hideOverlays && (
        <p className={styles.privacy}>🔒 Video được xử lý cục bộ trên thiết bị; không được tải lên máy chủ.</p>
      )}
      <Instructions
        onStartCamera={startCamera}
        cameraAvailable={cameraAvailable}
        cameraHint={CAMERA_HINTS[cameraSupport]}
      />
      <Toast />
      <AirCursorLayer />
    </div>
  );
}
