import { Suspense, useEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import type { PerspectiveCamera } from 'three';
import { useInteractionStore } from '../store/interactionStore';
import { InteractionController } from '../features/interaction/InteractionController';
import { DraggableObject, type DraggableObjectProps, type ShapeKind } from './DraggableObject';
import { Ground } from './Ground';
import { SceneLights } from './SceneLights';
import { CAMERA_POSITION, CAMERA_TARGET, sceneBounds } from './bounds';

const SHAPES: { kind: ShapeKind; color: string }[] = [
  { kind: 'box', color: '#ff7a59' },
  { kind: 'sphere', color: '#7cf3c8' },
  { kind: 'torus', color: '#ffd166' },
  { kind: 'icosahedron', color: '#9b8cff' },
  { kind: 'cone', color: '#4cc9f0' },
];

/** Aims the camera and widens the field of view on portrait screens. */
function CameraRig() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const aspect = useThree((s) => s.size.width / s.size.height);
  useEffect(() => {
    camera.fov = aspect < 0.8 ? 62 : 45;
    camera.lookAt(...CAMERA_TARGET);
    camera.updateProjectionMatrix();
  }, [camera, aspect]);
  return null;
}

function SceneObjects() {
  // Spawn layout is computed once per reset, from the current play-area width.
  const [objects] = useState<DraggableObjectProps[]>(() => {
    const spread = Math.min(sceneBounds.halfWidth - 0.8, 3.2);
    return SHAPES.map((shape, i) => ({
      ...shape,
      id: `${shape.kind}-${i}`,
      position: [
        -spread + (spread * 2 * i) / (SHAPES.length - 1),
        2.2 + (i % 2) * 1.2,
        (i % 3) * 0.4 - 0.4,
      ],
    }));
  });
  return objects.map((o) => <DraggableObject key={o.id} {...o} />);
}

export function Scene() {
  const resetKey = useInteractionStore((s) => s.resetKey);

  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 2]}
      camera={{ position: CAMERA_POSITION, fov: 45, near: 0.1, far: 100 }}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0 }}
      aria-hidden
    >
      <CameraRig />
      <SceneLights />
      <Suspense fallback={null}>
        <Physics key={resetKey} gravity={[0, -9.81, 0]}>
          <Ground />
          <SceneObjects />
          <InteractionController />
        </Physics>
      </Suspense>
    </Canvas>
  );
}
