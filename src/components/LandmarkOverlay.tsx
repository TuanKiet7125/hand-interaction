import { useEffect, useRef } from 'react';
import { liveHand, useInteractionStore } from '../store/interactionStore';
import { HAND_CONNECTIONS, INDEX_FINGER_TIP, THUMB_TIP } from '../features/hand-tracking/gestures';
import { videoToStage, type VideoLayout } from '../features/interaction/coordinateMapping';
import styles from './ui.module.css';

/** Debug skeleton: 21 landmarks and bones, drawn on a 2D canvas over the video. */
export function LandmarkOverlay() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let raf = 0;
    let drewLastFrame = false;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const { showSkeleton } = useInteractionStore.getState();
      const hands = showSkeleton ? liveHand.hands : [];
      if (hands.length === 0 && !drewLastFrame) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      drewLastFrame = hands.length > 0;

      const layout: VideoLayout = {
        videoWidth: liveHand.videoWidth,
        videoHeight: liveHand.videoHeight,
        stageWidth: width,
        stageHeight: height,
        mirrored: liveHand.mirrored,
      };

      for (const hand of hands) {
        const points = hand.landmarks.map((lm) => videoToStage(lm.x, lm.y, layout));
        const accent = hand.pinching ? '#ff7a59' : '#7cf3c8';

        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.beginPath();
        for (const [a, b] of HAND_CONNECTIONS) {
          ctx.moveTo(points[a].x, points[a].y);
          ctx.lineTo(points[b].x, points[b].y);
        }
        ctx.stroke();

        points.forEach((p, i) => {
          const isPinchTip = i === THUMB_TIP || i === INDEX_FINGER_TIP;
          ctx.beginPath();
          ctx.arc(p.x, p.y, isPinchTip ? 6 : 4, 0, Math.PI * 2);
          ctx.fillStyle = isPinchTip ? accent : '#ffffff';
          ctx.fill();
        });

        // Pinch line between thumb and index tips.
        const t = points[THUMB_TIP];
        const ix = points[INDEX_FINGER_TIP];
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = accent;
        ctx.beginPath();
        ctx.moveTo(t.x, t.y);
        ctx.lineTo(ix.x, ix.y);
        ctx.stroke();
        ctx.setLineDash([]);

        const wrist = points[0];
        ctx.font = '600 13px system-ui, sans-serif';
        ctx.fillStyle = accent;
        ctx.fillText(hand.label === 'Left' ? 'Tay trái' : hand.label === 'Right' ? 'Tay phải' : 'Tay', wrist.x + 10, wrist.y + 18);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={canvasRef} className={styles.overlay} aria-hidden />;
}
