import { useEffect, useRef } from 'react';
import { useInteractionStore } from '../store/interactionStore';
import styles from './ui.module.css';

interface InstructionsProps {
  onStartCamera: () => void;
  cameraAvailable: boolean;
  cameraHint: string | null;
}

const STEPS = [
  { icon: '☝', title: 'Trỏ', text: 'Đưa tay vào khung hình. Điểm giữa ngón cái và ngón trỏ là con trỏ.' },
  { icon: '🤏', title: 'Chụm để cầm', text: 'Chụm ngón cái + ngón trỏ khi con trỏ ở trên một vật.' },
  { icon: '↔', title: 'Kéo & xoay', text: 'Giữ chụm và di chuyển tay. Xoay cổ tay để xoay vật.' },
  { icon: '🌀', title: 'Vuốt để quay', text: 'Không chụm, vuốt nhanh tay qua vật để làm nó quay trên không.' },
  { icon: '💨', title: 'Thả & ném', text: 'Mở ngón để thả — vật lơ lửng tại chỗ. Vung tay rồi mở ngón để ném.' },
];

const UI_GESTURES: [string, string][] = [
  ['🤏', 'Chụm trên một nút = bấm nút'],
  ['✋', 'Giữ tay yên trên nút 1 giây = bấm nút'],
  ['✊', 'Nắm tay, giữ 1 giây = Reset vật thể'],
  ['✌', 'Giơ hai ngón, giữ 1 giây = Ẩn/hiện chữ'],
];

export function Instructions({ onStartCamera, cameraAvailable, cameraHint }: InstructionsProps) {
  const showHelp = useInteractionStore((s) => s.showHelp);
  const setShowHelp = useInteractionStore((s) => s.setShowHelp);
  const primaryRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!showHelp) return;
    primaryRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowHelp(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showHelp, setShowHelp]);

  if (!showHelp) return null;

  return (
    <div className={styles.backdrop} data-air-ui onPointerDown={(e) => e.target === e.currentTarget && setShowHelp(false)}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="help-title">
        <p className={styles.eyebrow}>Hand Interaction Lab</p>
        <h2 id="help-title" className={styles.dialogTitle}>
          Cầm vật thể 3D bằng chính bàn tay bạn
        </h2>
        <ol className={styles.steps}>
          {STEPS.map((step) => (
            <li key={step.title} className={styles.step}>
              <span className={styles.stepIcon} aria-hidden>
                {step.icon}
              </span>
              <span>
                <strong>{step.title}</strong>
                <span className={styles.stepText}>{step.text}</span>
              </span>
            </li>
          ))}
        </ol>
        <h3 className={styles.subheading}>Điều khiển giao diện bằng tay</h3>
        <ul className={styles.gestureList}>
          {UI_GESTURES.map(([icon, text]) => (
            <li key={text}>
              <span aria-hidden>{icon}</span> {text}
            </li>
          ))}
        </ul>
        <p className={styles.privacy}>
          <span aria-hidden>🔒</span> Video được xử lý cục bộ trên thiết bị; không được tải lên máy chủ. Camera chỉ bật
          khi bạn bấm nút.
        </p>
        {cameraHint && <p className={styles.warning}>{cameraHint}</p>}
        <div className={styles.dialogActions}>
          <button
            ref={primaryRef}
            type="button"
            className={`${styles.button} ${styles.primary}`}
            disabled={!cameraAvailable}
            onClick={() => {
              setShowHelp(false);
              onStartCamera();
            }}
          >
            Bật camera
          </button>
          <button type="button" className={styles.button} onClick={() => setShowHelp(false)}>
            Thử bằng chuột / cảm ứng
          </button>
        </div>
        <p className={styles.tip}>Mẹo: đứng nơi đủ sáng, giữ tay cách camera khoảng 40–80 cm.</p>
      </div>
    </div>
  );
}
