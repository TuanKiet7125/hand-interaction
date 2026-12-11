import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { detectCameraSupport } from '../../lib/support';
import { liveHand, useInteractionStore } from '../../store/interactionStore';
import type { FacingMode } from './types';

function describeCameraError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Quyền camera bị từ chối. Hãy cho phép camera trong thanh địa chỉ của trình duyệt rồi thử lại.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Không tìm thấy camera phù hợp trên thiết bị này.';
    case 'NotReadableError':
    case 'AbortError':
      return 'Camera đang được ứng dụng khác sử dụng hoặc không thể mở.';
    default:
      return 'Không thể mở camera. Hãy thử lại hoặc dùng chuột/cảm ứng.';
  }
}

export function useCamera(videoRef: RefObject<HTMLVideoElement | null>) {
  const streamRef = useRef<MediaStream | null>(null);
  /** Increments on every start/stop so a slow getUserMedia can't win a race. */
  const requestRef = useRef(0);
  const setCamera = useInteractionStore((s) => s.setCamera);
  const setFacing = useInteractionStore((s) => s.setFacing);

  const releaseStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.srcObject = null;
    }
    liveHand.hands = [];
  }, [videoRef]);

  const stop = useCallback(() => {
    requestRef.current += 1;
    releaseStream();
    setCamera('idle');
  }, [releaseStream, setCamera]);

  const start = useCallback(
    async (facing: FacingMode = useInteractionStore.getState().facing) => {
      const support = detectCameraSupport();
      if (support === 'insecure') {
        setCamera('error', 'Camera chỉ hoạt động qua HTTPS hoặc localhost.');
        return;
      }
      if (support === 'unsupported') {
        setCamera('error', 'Trình duyệt này không hỗ trợ truy cập camera.');
        return;
      }

      const request = ++requestRef.current;
      releaseStream();
      setFacing(facing);
      setCamera('starting');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: facing,
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 30, max: 30 },
          },
        });
        if (request !== requestRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) throw new Error('Video element missing');
        video.srcObject = stream;
        await video.play();
        if (request !== requestRef.current) return;
        liveHand.mirrored = facing === 'user';
        setCamera('running');
      } catch (error) {
        if (request !== requestRef.current) return;
        console.error(error);
        releaseStream();
        setCamera('error', describeCameraError(error));
      }
    },
    [releaseStream, setCamera, setFacing, videoRef],
  );

  const switchFacing = useCallback(() => {
    const next: FacingMode = useInteractionStore.getState().facing === 'user' ? 'environment' : 'user';
    void start(next);
  }, [start]);

  // Never leave the webcam on after leaving the page or unmounting.
  useEffect(() => {
    const onPageHide = () => stop();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      requestRef.current += 1;
      releaseStream();
    };
  }, [releaseStream, stop]);

  return { start, stop, switchFacing };
}
