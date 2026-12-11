import { createRef, useMemo } from 'react';
import { HandCursor, type HandCursorHandle } from '../../scene/HandCursor';
import { MAX_AGENTS, useGrabInteraction } from './useGrabInteraction';

/** Connects hand/pointer input to the physics scene and draws one 3D cursor per hand. */
export function InteractionController() {
  const cursors = useMemo(() => Array.from({ length: MAX_AGENTS }, () => createRef<HandCursorHandle>()), []);
  useGrabInteraction(cursors);
  return (
    <>
      {cursors.map((ref, i) => (
        <HandCursor key={i} ref={ref} />
      ))}
    </>
  );
}
