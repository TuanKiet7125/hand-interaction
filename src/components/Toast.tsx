import { useEffect, useState } from 'react';
import { useInteractionStore } from '../store/interactionStore';
import styles from './ui.module.css';

const TOAST_MS = 1600;

/** Brief confirmation after a gesture shortcut. Always visible, even with text hidden. */
export function Toast() {
  const toast = useInteractionStore((s) => s.toast);
  const [visibleId, setVisibleId] = useState<number | null>(null);

  useEffect(() => {
    if (!toast) return;
    setVisibleId(toast.id);
    const timer = window.setTimeout(() => setVisibleId(null), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!toast || visibleId !== toast.id) return null;
  return (
    <div className={styles.toast} aria-live="polite">
      {toast.text}
    </div>
  );
}
