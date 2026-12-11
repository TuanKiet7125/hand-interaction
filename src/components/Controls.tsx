import { useInteractionStore } from '../store/interactionStore';
import styles from './ui.module.css';

interface ControlsProps {
  onStart: () => void;
  onStop: () => void;
  onSwitchCamera: () => void;
  cameraAvailable: boolean;
}

export function Controls({ onStart, onStop, onSwitchCamera, cameraAvailable }: ControlsProps) {
  const cameraStatus = useInteractionStore((s) => s.cameraStatus);
  const showSkeleton = useInteractionStore((s) => s.showSkeleton);
  const numHands = useInteractionStore((s) => s.numHands);
  const toggleSkeleton = useInteractionStore((s) => s.toggleSkeleton);
  const setNumHands = useInteractionStore((s) => s.setNumHands);
  const resetScene = useInteractionStore((s) => s.resetScene);
  const setShowHelp = useInteractionStore((s) => s.setShowHelp);
  const hideOverlays = useInteractionStore((s) => s.hideOverlays);
  const toggleOverlays = useInteractionStore((s) => s.toggleOverlays);

  const running = cameraStatus === 'running';
  const starting = cameraStatus === 'starting';

  return (
    <nav className={styles.controls} aria-label="Điều khiển" data-air-ui>
      {running || starting ? (
        <button type="button" className={`${styles.button} ${styles.danger}`} onClick={onStop} aria-label="Tắt camera">
          <span aria-hidden>■</span> Tắt camera
        </button>
      ) : (
        <button
          type="button"
          className={`${styles.button} ${styles.primary}`}
          onClick={onStart}
          disabled={!cameraAvailable}
          aria-label="Bật camera"
          title={cameraAvailable ? undefined : 'Camera không khả dụng trên trình duyệt này'}
        >
          <span aria-hidden>●</span> Bật camera
        </button>
      )}
      <button
        type="button"
        className={styles.button}
        onClick={onSwitchCamera}
        disabled={!running}
        aria-label="Đổi camera trước/sau"
        title="Đổi camera trước/sau"
      >
        <span aria-hidden>⇄</span> <span className={styles.label}>Đổi camera</span>
      </button>
      <button type="button" className={styles.button} onClick={resetScene} aria-label="Đặt lại vật thể">
        <span aria-hidden>↺</span> <span className={styles.label}>Reset</span>
      </button>
      <button
        type="button"
        className={`${styles.button} ${showSkeleton ? styles.active : ''}`}
        onClick={toggleSkeleton}
        aria-pressed={showSkeleton}
        aria-label="Hiện khung xương bàn tay"
      >
        <span aria-hidden>✋</span> <span className={styles.label}>Skeleton</span>
      </button>
      <button
        type="button"
        className={`${styles.button} ${numHands === 2 ? styles.active : ''}`}
        onClick={() => setNumHands(numHands === 1 ? 2 : 1)}
        aria-pressed={numHands === 2}
        aria-label="Nhận diện hai tay"
      >
        <span aria-hidden>{numHands}</span> <span className={styles.label}>tay</span>
      </button>
      <button
        type="button"
        className={`${styles.button} ${hideOverlays ? styles.active : ''}`}
        onClick={toggleOverlays}
        aria-pressed={hideOverlays}
        aria-label={hideOverlays ? 'Hiện thanh hướng dẫn (phím H)' : 'Ẩn thanh hướng dẫn (phím H)'}
        title={hideOverlays ? 'Hiện thanh hướng dẫn (H)' : 'Ẩn thanh hướng dẫn (H)'}
      >
        <span aria-hidden>{hideOverlays ? '◉' : '◎'}</span>{' '}
        <span className={styles.label}>{hideOverlays ? 'Hiện chữ' : 'Ẩn chữ'}</span>
      </button>
      <button type="button" className={styles.button} onClick={() => setShowHelp(true)} aria-label="Xem hướng dẫn">
        <span aria-hidden>?</span>
      </button>
    </nav>
  );
}
