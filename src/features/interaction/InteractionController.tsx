import { useRef } from 'react';
import { HandCursor, type HandCursorHandle } from '../../scene/HandCursor';
import { useGrabInteraction } from './useGrabInteraction';

/** Connects hand/pointer input to the physics scene and draws the 3D cursor. */
export function InteractionController() {
  const cursor = useRef<HandCursorHandle>(null);
  useGrabInteraction(cursor);
  return <HandCursor ref={cursor} />;
}
