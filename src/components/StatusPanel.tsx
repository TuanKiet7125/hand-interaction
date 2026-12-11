import { useInteractionStore } from '../store/interactionStore';
import styles from './ui.module.css';

function useStatusMessage(): { text: string; tone: 'info' | 'busy' | 'error' | 'ok' } {
  const s = useInteractionStore();
  if (s.cameraError) return { text: s.cameraError, tone: 'error' };
  if (s.modelError) return { text: s.modelError, tone: 'error' };
  if (s.cameraStatus === 'starting') return { text: 'Đang mở camera… hãy cho phép quyền camera nếu trình duyệt hỏi.', tone: 'busy' };
  if (s.cameraStatus === 'running' && s.modelStatus === 'loading') return { text: 'Đang tải model AI nhận diện tay…', tone: 'busy' };
  if (s.grabbedIds.length === 2) return { text: 'Đang cầm 2 vật — mỗi tay điều khiển một vật.', tone: 'ok' };
  if (s.grabbedIds.length > 0) {
    return s.inputSource === 'hand'
      ? { text: 'Đang cầm — di chuyển tay để kéo, xoay cổ tay để xoay, mở ngón để thả hoặc vung tay để ném.', tone: 'ok' }
      : { text: 'Đang cầm — kéo để di chuyển, thả chuột nhanh để ném.', tone: 'ok' };
  }
  if (s.cameraStatus === 'running') {
    if (s.tracking.hands.length === 0) return { text: 'Đưa bàn tay vào khung hình.', tone: 'info' };
    if (s.hoveredIds.length > 0) return { text: 'Chụm ngón cái và ngón trỏ để cầm vật — hoặc vuốt qua để làm nó quay.', tone: 'ok' };
    return { text: 'Di chuyển con trỏ tới một vật thể.', tone: 'info' };
  }
  return { text: 'Bấm “Bật camera” để điều khiển bằng tay — hoặc dùng chuột/cảm ứng để thử ngay.', tone: 'info' };
}

const CAMERA_LABEL = { idle: 'Tắt', starting: 'Đang mở', running: 'Đang chạy', error: 'Lỗi' } as const;
const MODEL_LABEL = { idle: 'Chưa tải', loading: 'Đang tải', ready: 'Sẵn sàng', error: 'Lỗi' } as const;
const HAND_LABEL = { Left: 'Trái', Right: 'Phải', Unknown: '?' } as const;

export function StatusPanel() {
  const cameraStatus = useInteractionStore((s) => s.cameraStatus);
  const modelStatus = useInteractionStore((s) => s.modelStatus);
  const tracking = useInteractionStore((s) => s.tracking);
  const message = useStatusMessage();
  const handsText =
    tracking.hands.length === 0
      ? 'Không thấy'
      : tracking.hands.map((h) => `${HAND_LABEL[h.label]}${h.pinching ? ' · pinch' : ''}`).join(', ');

  return (
    <section className={styles.status} aria-label="Trạng thái" data-air-ui>
      <dl className={styles.chips}>
        <div className={styles.chip} data-state={cameraStatus}>
          <dt>Camera</dt>
          <dd>{CAMERA_LABEL[cameraStatus]}</dd>
        </div>
        <div className={styles.chip} data-state={modelStatus}>
          <dt>Model</dt>
          <dd>
            {modelStatus === 'loading' && <span className={styles.spinner} aria-hidden />}
            {MODEL_LABEL[modelStatus]}
          </dd>
        </div>
        <div className={styles.chip} data-state={tracking.hands.length > 0 ? 'running' : 'idle'}>
          <dt>Tay</dt>
          <dd>{handsText}</dd>
        </div>
        <div className={styles.chip}>
          <dt>AI FPS</dt>
          <dd>
            {cameraStatus === 'running' && modelStatus === 'ready' ? `${tracking.fps} · ${tracking.inferenceMs}ms` : '—'}
          </dd>
        </div>
      </dl>
      <p className={styles.message} data-tone={message.tone} role="status" aria-live="polite">
        {message.text}
      </p>
    </section>
  );
}
