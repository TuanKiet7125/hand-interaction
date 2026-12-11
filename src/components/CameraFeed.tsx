import type { Ref } from 'react';
import { useInteractionStore } from '../store/interactionStore';
import styles from './ui.module.css';

export function CameraFeed({ ref }: { ref: Ref<HTMLVideoElement> }) {
  const running = useInteractionStore((s) => s.cameraStatus === 'running');
  const mirrored = useInteractionStore((s) => s.facing === 'user');
  return (
    <video
      ref={ref}
      className={`${styles.video} ${mirrored ? styles.mirrored : ''} ${running ? styles.videoOn : ''}`}
      playsInline
      muted
      autoPlay
      aria-label="Hình ảnh camera"
    />
  );
}
