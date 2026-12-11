export function SceneLights() {
  return (
    <>
      <hemisphereLight args={['#dfe9ff', '#1a1f2b', 0.9]} />
      <directionalLight
        position={[4, 9, 6]}
        intensity={2.2}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
        shadow-camera-near={1}
        shadow-camera-far={30}
        shadow-bias={-0.0005}
      />
      <pointLight position={[-5, 4, 4]} intensity={18} color="#7cf3c8" distance={20} />
    </>
  );
}
