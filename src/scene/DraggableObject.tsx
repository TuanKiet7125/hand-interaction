import { memo, useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { RigidBody, type RapierRigidBody } from '@react-three/rapier';
import type { Mesh } from 'three';
import { useInteractionStore } from '../store/interactionStore';
import { draggableRegistry } from '../features/interaction/interactionTypes';

export type ShapeKind = 'box' | 'sphere' | 'torus' | 'cone' | 'icosahedron';

export interface DraggableObjectProps {
  id: string;
  kind: ShapeKind;
  color: string;
  position: [number, number, number];
}

function Geometry({ kind }: { kind: ShapeKind }) {
  switch (kind) {
    case 'box':
      return <boxGeometry args={[0.9, 0.9, 0.9]} />;
    case 'sphere':
      return <sphereGeometry args={[0.5, 40, 24]} />;
    case 'torus':
      return <torusGeometry args={[0.42, 0.17, 20, 48]} />;
    case 'cone':
      return <coneGeometry args={[0.5, 0.95, 32]} />;
    case 'icosahedron':
      return <icosahedronGeometry args={[0.52, 0]} />;
  }
}

/**
 * The visible mesh. It subscribes to hover/grab state on its own so those
 * updates never re-render <RigidBody>, whose prop changes would reset the
 * body (type, translation) while it is held.
 */
function ObjectMesh({ id, kind, color, meshRef }: Omit<DraggableObjectProps, 'position'> & { meshRef: RefObject<Mesh | null> }) {
  const hovered = useInteractionStore((s) => s.hoveredIds.includes(id));
  const grabbed = useInteractionStore((s) => s.grabbedIds.includes(id));

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const targetScale = grabbed ? 1.1 : hovered ? 1.05 : 1;
    mesh.scale.setScalar(mesh.scale.x + (targetScale - mesh.scale.x) * 0.25);
  });

  return (
    <mesh ref={meshRef} castShadow receiveShadow userData={{ draggableId: id }}>
      <Geometry kind={kind} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={grabbed ? 0.55 : hovered ? 0.28 : 0.04}
        roughness={0.35}
        metalness={0.15}
      />
    </mesh>
  );
}

const COLLIDERS = {
  box: 'cuboid',
  sphere: 'ball',
  torus: 'hull',
  cone: 'hull',
  icosahedron: 'hull',
} as const;

export const DraggableObject = memo(function DraggableObject({ id, kind, color, position }: DraggableObjectProps) {
  const body = useRef<RapierRigidBody>(null);
  const mesh = useRef<Mesh>(null);
  const phase = useMemo(() => Math.random() * Math.PI * 2, []);

  // Idle bob: a small vertical force oscillation (zero on average), so objects
  // hover gently without drifting away. Skipped while held.
  useFrame(({ clock }, delta) => {
    const b = body.current;
    if (!b || useInteractionStore.getState().grabbedIds.includes(id)) return;
    const accel = Math.cos(clock.elapsedTime * 1.3 + phase) * 0.35;
    b.applyImpulse({ x: 0, y: accel * b.mass() * Math.min(delta, 0.05), z: 0 }, true);
  });

  useEffect(() => {
    if (!body.current || !mesh.current) return;
    draggableRegistry.set(id, { body: body.current, mesh: mesh.current, spawn: position });
    // A slow initial tumble so the floating objects feel alive.
    body.current.setAngvel({ x: Math.sin(phase) * 0.4, y: 0.5, z: Math.cos(phase) * 0.3 }, true);
    return () => {
      draggableRegistry.delete(id);
    };
    // Position is only the spawn point; the body owns its transform afterwards.
  }, [id]);

  return (
    <RigidBody
      ref={body}
      position={position}
      colliders={COLLIDERS[kind]}
      restitution={0.6}
      friction={0.5}
      linearDamping={1.1}
      angularDamping={0.45}
      ccd
    >
      <ObjectMesh id={id} kind={kind} color={color} meshRef={mesh} />
    </RigidBody>
  );
});
