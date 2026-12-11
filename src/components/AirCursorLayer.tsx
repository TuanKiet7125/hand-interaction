import { useEffect, useRef } from 'react';
import type { StaticGesture } from '../features/hand-tracking/gestures';
import { liveCursors, useInteractionStore } from '../store/interactionStore';
import styles from './ui.module.css';

/** Hold the hand still over a button this long to press it. */
const DWELL_MS = 1000;
/** Hold a shortcut gesture this long to trigger it. */
const GESTURE_HOLD_MS = 1000;
/** A gesture may flicker for this long without restarting its timer. */
const GESTURE_GRACE_MS = 180;

interface Shortcut {
  icon: string;
  label: string;
  run: () => void;
}

const SHORTCUTS: Partial<Record<StaticGesture, Shortcut>> = {
  fist: {
    icon: '✊',
    label: 'Reset',
    run: () => {
      const s = useInteractionStore.getState();
      s.resetScene();
      s.showToast('✊ Đã đặt lại vật thể');
    },
  },
  victory: {
    icon: '✌',
    label: 'Ẩn/hiện chữ',
    run: () => {
      const s = useInteractionStore.getState();
      s.toggleOverlays();
      s.showToast(useInteractionStore.getState().hideOverlays ? '✌ Đã ẩn chữ' : '✌ Đã hiện chữ');
    },
  },
};

interface CursorState {
  target: HTMLElement | null;
  hoverSince: number;
  /** Already pressed while on this target; must leave it before pressing again by dwell. */
  pressed: boolean;
  prevPinch: boolean;
  gesture: StaticGesture | null;
  gestureSince: number;
  gestureLastSeen: number;
  gestureFired: boolean;
}

const newState = (): CursorState => ({
  target: null,
  hoverSince: 0,
  pressed: false,
  prevPinch: false,
  gesture: null,
  gestureSince: 0,
  gestureLastSeen: 0,
  gestureFired: false,
});

function setTarget(state: CursorState, target: HTMLElement | null, now: number) {
  if (state.target === target) return;
  state.target?.removeAttribute('data-air-hover');
  target?.setAttribute('data-air-hover', '');
  state.target = target;
  state.hoverSince = now;
  state.pressed = false;
}

function press(target: HTMLElement) {
  target.setAttribute('data-air-press', '');
  window.setTimeout(() => target.removeAttribute('data-air-press'), 180);
  target.click();
}

/**
 * Lets the hand act as a mouse on the DOM UI: pinch over a button to click it,
 * or hold the hand still over it for a second. Also runs whole-hand shortcut
 * gestures (fist = reset, victory = hide text). Draws its own cursor on top of
 * the UI because the 3D cursor lives under it.
 */
export function AirCursorLayer() {
  const cursorRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const states = liveCursors.map(newState);
    let raf = 0;

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();

      liveCursors.forEach((c, i) => {
        const state = states[i];
        const el = cursorRefs.current[i];
        if (!c.active) {
          setTarget(state, null, now);
          state.gesture = null;
          state.prevPinch = false;
          c.overUi = false;
          if (el) el.style.display = 'none';
          return;
        }

        // While holding an object, the hand belongs to the 3D scene.
        const hit = c.grabbing ? null : document.elementFromPoint(c.x, c.y);
        const uiArea = hit?.closest<HTMLElement>('[data-air-ui]') ?? null;
        const button = hit?.closest<HTMLElement>('button:not(:disabled)') ?? null;
        c.overUi = uiArea !== null;
        setTarget(state, button, now);

        // Click: pinch starts over a button.
        const pinchStarted = c.pinching && !state.prevPinch;
        state.prevPinch = c.pinching;
        if (button && pinchStarted) {
          press(button);
          state.pressed = true;
        }

        // Dwell: open hand held over the same button.
        let progress = 0;
        let label = '';
        if (button && !state.pressed && !c.pinching) {
          progress = (now - state.hoverSince) / DWELL_MS;
          if (progress >= 1) {
            press(button);
            state.pressed = true;
            progress = 0;
          }
        }

        // Whole-hand shortcut gestures, only away from the UI and when not holding anything.
        const shortcutGesture = !c.grabbing && !uiArea && SHORTCUTS[c.gesture] ? c.gesture : null;
        if (shortcutGesture) {
          if (state.gesture !== shortcutGesture) {
            state.gesture = shortcutGesture;
            state.gestureSince = now;
            state.gestureFired = false;
          }
          state.gestureLastSeen = now;
        } else if (state.gesture && now - state.gestureLastSeen > GESTURE_GRACE_MS) {
          state.gesture = null;
        }
        const shortcut = state.gesture ? SHORTCUTS[state.gesture] : undefined;
        if (shortcut && !state.gestureFired) {
          progress = (now - state.gestureSince) / GESTURE_HOLD_MS;
          label = `${shortcut.icon} ${shortcut.label}`;
          if (progress >= 1) {
            state.gestureFired = true;
            shortcut.run();
          }
        }

        if (!el) return;
        const visible = c.overUi || (shortcut !== undefined && !state.gestureFired);
        el.style.display = visible ? 'block' : 'none';
        if (!visible) return;
        el.style.transform = `translate(${c.x}px, ${c.y}px)`;
        el.style.setProperty('--p', String(Math.min(progress, 1)));
        el.dataset.pinching = c.pinching ? 'true' : 'false';
        const labelEl = el.lastElementChild as HTMLElement | null;
        if (labelEl && labelEl.textContent !== label) labelEl.textContent = label;
      });
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      states.forEach((s) => setTarget(s, null, 0));
      liveCursors.forEach((c) => (c.overUi = false));
    };
  }, []);

  return (
    <>
      {liveCursors.map((_, i) => (
        <div
          key={i}
          ref={(el) => {
            cursorRefs.current[i] = el;
          }}
          className={styles.airCursor}
          aria-hidden
        >
          <span className={styles.airRing} />
          <span className={styles.airLabel} />
        </div>
      ))}
    </>
  );
}
