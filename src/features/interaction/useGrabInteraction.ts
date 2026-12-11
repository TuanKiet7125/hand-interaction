import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { Plane, Quaternion, Raycaster, Vector2, Vector3, type Camera, type Object3D } from 'three';
import { clamp, wrapAngle } from '../../lib/math';
import { AngleSmoother, PointSmoother } from '../hand-tracking/smoothing';
import { MIDDLE_FINGER_MCP, WRIST } from '../hand-tracking/gestures';
import type { TrackedHand } from '../hand-tracking/types';
import { liveHand, livePointer, useInteractionStore } from '../../store/interactionStore';
import { sceneBounds, CAMERA_TARGET } from '../../scene/bounds';
import { stageToNdc, videoToStage, type VideoLayout } from './coordinateMapping';
import {
  draggableRegistry,
  type GrabState,
  type InputSample,
  type InteractionMode,
  type VelocitySample,
} from './interactionTypes';
import type { HandCursorHandle } from '../../scene/HandCursor';

const LOST_HAND_RELEASE_MS = 300;
const THROW_MULTIPLIER = 1.2;
const MAX_THROW_SPEED = 14;
const VELOCITY_WINDOW_MS = 120;
const MAX_VELOCITY_SAMPLES = 10;
/** Proximity pick radius around the cursor, in NDC units (y-scaled). */
const PICK_RADIUS = 0.16;
/** Per-frame decay of the grab offset, so the object glides under the cursor. */
const OFFSET_DECAY = 0.88;
const FALL_LIMIT_Y = -5;

/** Swipe-to-spin: a non-pinching cursor moving across an object spins it. */
const SWIPE_MIN_SPEED = 1.2; // world units / s; slower movement is just hovering
const SWIPE_GAIN = 1.4;
const SWIPE_BLEND = 0.35; // how strongly one frame of contact drags the spin
const SWIPE_RADIUS = 0.5; // approximate object radius
const MAX_SPIN = 18; // rad / s
const SWIPE_MAX_GAP_MS = 120;

function chooseHand(hands: TrackedHand[], preferred: string | null): TrackedHand | null {
  if (hands.length === 0) return null;
  if (preferred) {
    const same = hands.find((h) => h.label === preferred);
    if (same) return same;
  }
  return hands.find((h) => h.pinching) ?? hands[0];
}

function readInput(width: number, height: number, preferredHand: string | null): InputSample | null {
  const hand = chooseHand(liveHand.hands, preferredHand);
  if (hand) {
    const layout: VideoLayout = {
      videoWidth: liveHand.videoWidth,
      videoHeight: liveHand.videoHeight,
      stageWidth: width,
      stageHeight: height,
      mirrored: liveHand.mirrored,
    };
    const p = videoToStage(hand.pinchPoint.x, hand.pinchPoint.y, layout);
    const wrist = videoToStage(hand.landmarks[WRIST].x, hand.landmarks[WRIST].y, layout);
    const mcp = videoToStage(hand.landmarks[MIDDLE_FINGER_MCP].x, hand.landmarks[MIDDLE_FINGER_MCP].y, layout);
    return {
      source: 'hand',
      ndc: stageToNdc(p.x, p.y, width, height),
      pinching: hand.pinching,
      roll: Math.atan2(mcp.y - wrist.y, mcp.x - wrist.x),
      handLabel: hand.label,
    };
  }
  if (livePointer.active || livePointer.down) {
    return {
      source: 'pointer',
      ndc: stageToNdc(livePointer.x, livePointer.y, width, height),
      pinching: livePointer.down,
      roll: null,
      handLabel: null,
    };
  }
  return null;
}

function clampToBounds(v: Vector3) {
  const margin = 0.5;
  v.x = clamp(v.x, -sceneBounds.halfWidth + margin, sceneBounds.halfWidth - margin);
  v.y = clamp(v.y, sceneBounds.minY, sceneBounds.maxY);
  v.z = clamp(v.z, sceneBounds.minZ + margin, sceneBounds.maxZ - margin);
}

function computeThrowVelocity(samples: VelocitySample[], out: Vector3): Vector3 {
  out.set(0, 0, 0);
  if (samples.length < 2) return out;
  const latest = samples[samples.length - 1];
  const oldest = samples.find((s) => latest.t - s.t <= VELOCITY_WINDOW_MS) ?? samples[0];
  const dt = (latest.t - oldest.t) / 1000;
  if (dt < 0.016) return out;
  out.set((latest.x - oldest.x) / dt, (latest.y - oldest.y) / dt, (latest.z - oldest.z) / dt);
  out.multiplyScalar(THROW_MULTIPLIER);
  if (out.length() > MAX_THROW_SPEED) out.setLength(MAX_THROW_SPEED);
  return out;
}

interface PickResult {
  id: string;
  point: Vector3 | null;
}

/**
 * Turns hand (or pointer) input into grab / move / rotate / throw on the
 * registered rigid bodies. Runs once per render frame inside <Physics>.
 */
export function useGrabInteraction(cursorRef: RefObject<HandCursorHandle | null>) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const { rapier } = useRapier();

  const tmp = useMemo(
    () => ({
      raycaster: new Raycaster(),
      ndc: new Vector2(),
      hit: new Vector3(),
      target: new Vector3(),
      velocity: new Vector3(),
      projected: new Vector3(),
      swipePlane: new Plane(),
      swipeHit: new Vector3(),
      spin: new Vector3(),
      cameraDir: new Vector3(),
      cursorPlane: new Plane(),
      rollQuat: new Quaternion(),
      meshes: [] as Object3D[],
    }),
    [],
  );

  const state = useRef({
    mode: 'NO_HAND' as InteractionMode,
    grab: null as GrabState | null,
    prevPinch: false,
    lostAt: null as number | null,
    smoother: new PointSmoother(),
    rollSmoother: new AngleSmoother(),
    /** Last cursor contact point on the hovered object's camera-facing plane. */
    swipe: null as { id: string; point: Vector3; t: number; velocity: Vector3 } | null,
  });

  const actions = useMemo(() => {
    const releaseGrab = (withVelocity: boolean) => {
      const s = state.current;
      const grab = s.grab;
      if (!grab) return;
      s.grab = null;
      useInteractionStore.getState().setGrabbed(null);
      const entry = draggableRegistry.get(grab.id);
      if (!entry) return;
      try {
        entry.body.setBodyType(rapier.RigidBodyType.Dynamic, true);
        const v = withVelocity ? computeThrowVelocity(grab.samples, tmp.velocity) : tmp.velocity.set(0, 0, 0);
        entry.body.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
        // A little spin in the direction of travel (ω = up × v · k).
        entry.body.setAngvel({ x: v.z * 0.15, y: 0, z: -v.x * 0.15 }, true);
      } catch {
        /* body was removed together with the physics world (reset) */
      }
    };

    const beginGrab = (id: string, input: InputSample, cam: Camera, now: number) => {
      const entry = draggableRegistry.get(id);
      if (!entry) return;
      const s = state.current;
      const t = entry.body.translation();
      const position = new Vector3(t.x, t.y, t.z);
      const r = entry.body.rotation();

      entry.body.setBodyType(rapier.RigidBodyType.KinematicPositionBased, true);
      entry.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      entry.body.setAngvel({ x: 0, y: 0, z: 0 }, true);

      cam.getWorldDirection(tmp.cameraDir);
      const rollAxis = tmp.cameraDir.clone().negate();
      const plane = new Plane().setFromNormalAndCoplanarPoint(rollAxis, position);
      const hit = tmp.raycaster.ray.intersectPlane(plane, new Vector3()) ?? position.clone();

      s.rollSmoother.reset();
      s.grab = {
        id,
        handLabel: input.handLabel,
        plane,
        offset: position.clone().sub(hit),
        startRotation: new Quaternion(r.x, r.y, r.z, r.w),
        rollAxis,
        lastRoll: input.roll === null ? null : s.rollSmoother.next(input.roll),
        rollAccum: 0,
        samples: [{ x: position.x, y: position.y, z: position.z, t: now }],
      };
      useInteractionStore.getState().setGrabbed(id);
    };

    return { releaseGrab, beginGrab };
  }, [rapier, tmp]);

  // Release safely if the controller unmounts mid-grab (e.g. scene reset).
  useEffect(() => () => actions.releaseGrab(false), [actions]);

  const pick = (ndcX: number, ndcY: number, aspect: number): PickResult | null => {
    tmp.meshes.length = 0;
    draggableRegistry.forEach((entry) => tmp.meshes.push(entry.mesh));
    const hits = tmp.raycaster.intersectObjects(tmp.meshes, false);
    const first = hits.find((h) => typeof h.object.userData.draggableId === 'string');
    if (first) return { id: first.object.userData.draggableId as string, point: first.point };

    let best: PickResult | null = null;
    let bestDistance = PICK_RADIUS;
    for (const [id, entry] of draggableRegistry) {
      const t = entry.body.translation();
      tmp.projected.set(t.x, t.y, t.z).project(camera);
      const d = Math.hypot((tmp.projected.x - ndcX) * aspect, tmp.projected.y - ndcY);
      if (d < bestDistance) {
        bestDistance = d;
        best = { id, point: null };
      }
    }
    return best;
  };

  /**
   * Spins the object under the cursor like a globe: the contact point is
   * tracked on a camera-facing plane through the object, and the hand's
   * sliding velocity v there gives the spin ω = (n × v) / r, n toward camera.
   */
  const swipeSpin = (id: string | null, now: number) => {
    const s = state.current;
    const entry = id ? draggableRegistry.get(id) : undefined;
    if (!id || !entry) {
      s.swipe = null;
      return;
    }
    const t = entry.body.translation();
    camera.getWorldDirection(tmp.cameraDir).negate(); // n: toward the camera
    tmp.swipePlane.setFromNormalAndCoplanarPoint(tmp.cameraDir, tmp.projected.set(t.x, t.y, t.z));
    if (!tmp.raycaster.ray.intersectPlane(tmp.swipePlane, tmp.swipeHit)) return;

    const prev = s.swipe;
    if (!prev || prev.id !== id || now - prev.t > SWIPE_MAX_GAP_MS) {
      s.swipe = { id, point: tmp.swipeHit.clone(), t: now, velocity: new Vector3() };
      return;
    }
    const dt = (now - prev.t) / 1000;
    if (dt <= 0) return;
    // Hand data arrives at ~30 Hz while we render at 60+, so smooth the velocity.
    tmp.spin.copy(tmp.swipeHit).sub(prev.point).divideScalar(dt);
    prev.velocity.lerp(tmp.spin, 0.5);
    prev.point.copy(tmp.swipeHit);
    prev.t = now;

    if (prev.velocity.length() < SWIPE_MIN_SPEED) return;
    tmp.spin.crossVectors(tmp.cameraDir, prev.velocity).multiplyScalar(SWIPE_GAIN / SWIPE_RADIUS);
    const w = entry.body.angvel();
    tmp.projected.set(w.x, w.y, w.z).lerp(tmp.spin, SWIPE_BLEND);
    if (tmp.projected.length() > MAX_SPIN) tmp.projected.setLength(MAX_SPIN);
    entry.body.setAngvel({ x: tmp.projected.x, y: tmp.projected.y, z: tmp.projected.z }, true);
  };

  const respawnFallen = () => {
    draggableRegistry.forEach((entry, id) => {
      if (state.current.grab?.id === id) return;
      if (entry.body.translation().y < FALL_LIMIT_Y) {
        const [x, y, z] = entry.spawn;
        entry.body.setTranslation({ x, y, z }, true);
        entry.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        entry.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
    });
  };

  useFrame(() => {
    const now = performance.now();
    const s = state.current;
    const store = useInteractionStore.getState();
    const cursor = cursorRef.current;
    respawnFallen();

    const input = readInput(size.width, size.height, s.grab?.handLabel ?? null);

    // ── NO_HAND ───────────────────────────────────────────────
    if (!input) {
      if (s.grab) {
        s.lostAt ??= now;
        if (now - s.lostAt > LOST_HAND_RELEASE_MS) actions.releaseGrab(false);
      }
      if (!s.grab) s.mode = 'NO_HAND';
      s.prevPinch = false;
      s.swipe = null;
      s.smoother.reset();
      store.setHovered(null);
      store.setInputSource('none');
      cursor?.update(null, false, 'idle');
      return;
    }

    s.lostAt = null;
    store.setInputSource(input.source);
    const p = s.smoother.next(input.ndc.x, input.ndc.y, now);
    tmp.ndc.set(p.x, p.y);
    tmp.raycaster.setFromCamera(tmp.ndc, camera);
    const pinchStarted = input.pinching && !s.prevPinch;
    s.prevPinch = input.pinching;

    // ── GRABBING ──────────────────────────────────────────────
    const grab = s.grab;
    if (grab) {
      const entry = draggableRegistry.get(grab.id);
      if (!entry) {
        s.grab = null;
        store.setGrabbed(null);
      } else {
        if (!input.pinching) {
          actions.releaseGrab(true);
        } else {
          if (tmp.raycaster.ray.intersectPlane(grab.plane, tmp.hit)) {
            grab.offset.multiplyScalar(OFFSET_DECAY);
            tmp.target.copy(tmp.hit).add(grab.offset);
            clampToBounds(tmp.target);
            entry.body.setNextKinematicTranslation(tmp.target);

            // Rolling the hand rotates the object around the view axis.
            if (input.roll !== null && grab.lastRoll !== null) {
              const roll = s.rollSmoother.next(input.roll);
              grab.rollAccum += wrapAngle(roll - grab.lastRoll);
              grab.lastRoll = roll;
              tmp.rollQuat.setFromAxisAngle(grab.rollAxis, -grab.rollAccum).multiply(grab.startRotation);
              entry.body.setNextKinematicRotation(tmp.rollQuat);
            }

            grab.samples.push({ x: tmp.target.x, y: tmp.target.y, z: tmp.target.z, t: now });
            if (grab.samples.length > MAX_VELOCITY_SAMPLES) grab.samples.shift();
            cursor?.update(tmp.hit, true, 'grab');
          }
          s.mode = 'GRABBING';
          store.setHovered(grab.id);
          return;
        }
      }
    }

    // ── TRACKING ──────────────────────────────────────────────
    s.mode = 'TRACKING';
    const picked = pick(p.x, p.y, size.width / size.height);
    store.setHovered(picked?.id ?? null);

    let cursorPoint: Vector3 | null = picked?.point ?? null;
    if (!cursorPoint) {
      camera.getWorldDirection(tmp.cameraDir);
      tmp.cursorPlane.setFromNormalAndCoplanarPoint(
        tmp.cameraDir.negate(),
        tmp.target.set(0, CAMERA_TARGET[1], 0),
      );
      cursorPoint = tmp.raycaster.ray.intersectPlane(tmp.cursorPlane, tmp.hit);
    }
    cursor?.update(cursorPoint, input.pinching, picked ? 'hover' : 'idle');

    if (pinchStarted && picked) {
      s.swipe = null;
      actions.beginGrab(picked.id, input, camera, now);
      return;
    }
    swipeSpin(picked && picked.point && !input.pinching ? picked.id : null, now);
  });
}
