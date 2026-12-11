import { useImperativeHandle, useRef, type Ref } from 'react';
import { useThree } from '@react-three/fiber';
import { Color, type Group, type MeshBasicMaterial, type Vector3 } from 'three';

export type CursorState = 'idle' | 'hover' | 'grab';

export interface HandCursorHandle {
  /** Called every frame by the interaction controller; null hides the cursor. */
  update: (position: Vector3 | null, pinching: boolean, state: CursorState) => void;
}

const COLORS: Record<CursorState, Color> = {
  idle: new Color('#e6edf7'),
  hover: new Color('#7cf3c8'),
  grab: new Color('#ff7a59'),
};

export function HandCursor({ ref }: { ref: Ref<HandCursorHandle> }) {
  const camera = useThree((s) => s.camera);
  const group = useRef<Group>(null);
  const ringMaterial = useRef<MeshBasicMaterial>(null);
  const dotMaterial = useRef<MeshBasicMaterial>(null);
  const ringScale = useRef(1);

  useImperativeHandle(
    ref,
    () => ({
      update(position, pinching, state) {
        const g = group.current;
        if (!g) return;
        g.visible = position !== null;
        if (!position) return;
        g.position.copy(position);
        g.quaternion.copy(camera.quaternion);
        ringScale.current += ((pinching ? 0.55 : 1) - ringScale.current) * 0.35;
        g.scale.setScalar(ringScale.current);
        const color = pinching && state === 'idle' ? COLORS.grab : COLORS[state];
        ringMaterial.current?.color.copy(color);
        dotMaterial.current?.color.copy(color);
      },
    }),
    [camera],
  );

  return (
    <group ref={group} visible={false} renderOrder={10}>
      {/* Dark halo keeps the cursor readable over objects of the same color. */}
      <mesh renderOrder={9}>
        <ringGeometry args={[0.17, 0.3, 48]} />
        <meshBasicMaterial color="#05070a" transparent opacity={0.55} depthTest={false} />
      </mesh>
      <mesh renderOrder={10}>
        <ringGeometry args={[0.2, 0.26, 48]} />
        <meshBasicMaterial ref={ringMaterial} transparent opacity={0.95} depthTest={false} />
      </mesh>
      <mesh renderOrder={10}>
        <circleGeometry args={[0.06, 24]} />
        <meshBasicMaterial ref={dotMaterial} transparent opacity={0.95} depthTest={false} />
      </mesh>
    </group>
  );
}
