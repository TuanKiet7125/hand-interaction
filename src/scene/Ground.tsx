import { useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { Vector3 } from 'three';
import { CAMERA_TARGET, sceneBounds } from './bounds';

const WALL = 0.5; // half thickness

/**
 * Floor plus invisible walls that follow the visible viewport, so thrown
 * objects bounce back instead of leaving the screen.
 */
export function Ground() {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const getViewport = useThree((s) => s.viewport.getCurrentViewport);

  const { halfWidth, top } = useMemo(() => {
    const vp = getViewport(camera, new Vector3(0, CAMERA_TARGET[1], 0), size);
    return { halfWidth: Math.max(2, vp.width / 2), top: CAMERA_TARGET[1] + vp.height / 2 };
  }, [camera, size, getViewport]);
  sceneBounds.halfWidth = halfWidth;
  // With no gravity, keep everything below the top edge of the screen.
  sceneBounds.maxY = Math.max(2.5, top - 0.6);

  const { minZ, maxZ } = sceneBounds;
  const depth = (maxZ - minZ) / 2;
  const centerZ = (maxZ + minZ) / 2;
  const height = sceneBounds.maxY + 0.6;

  return (
    <>
      <RigidBody key={`${halfWidth.toFixed(2)}-${height.toFixed(2)}`} type="fixed" colliders={false} friction={0.9} restitution={0.2}>
        {/* floor */}
        <CuboidCollider args={[halfWidth + 2, WALL, depth + 2]} position={[0, -WALL, centerZ]} />
        {/* side walls */}
        <CuboidCollider args={[WALL, height, depth + 2]} position={[-halfWidth - WALL, height / 2, centerZ]} />
        <CuboidCollider args={[WALL, height, depth + 2]} position={[halfWidth + WALL, height / 2, centerZ]} />
        {/* back / front walls */}
        <CuboidCollider args={[halfWidth + 2, height, WALL]} position={[0, height / 2, minZ - WALL]} />
        <CuboidCollider args={[halfWidth + 2, height, WALL]} position={[0, height / 2, maxZ + WALL]} />
        {/* ceiling */}
        <CuboidCollider args={[halfWidth + 2, WALL, depth + 2]} position={[0, height + WALL, centerZ]} />
      </RigidBody>

      {/* Shadow catcher: transparent except where shadows land, so the camera shows through. */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.001, centerZ]} receiveShadow>
        <planeGeometry args={[halfWidth * 2, maxZ - minZ]} />
        <shadowMaterial transparent opacity={0.35} />
      </mesh>
      <gridHelper
        args={[Math.ceil(halfWidth * 2), Math.ceil(halfWidth * 2), '#7cf3c8', '#7cf3c8']}
        position={[0, 0.002, centerZ]}
        scale={[1, 1, (maxZ - minZ) / Math.ceil(halfWidth * 2)]}
        material-transparent
        material-opacity={0.12}
      />
    </>
  );
}
