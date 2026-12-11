import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { Plane, Quaternion, Raycaster, Vector2, Vector3, type Object3D } from 'three';
import { clamp, wrapAngle, type Vec2 } from '../../lib/math';
import { AngleSmoother, PointSmoother } from '../hand-tracking/smoothing';
import { MIDDLE_FINGER_MCP, WRIST } from '../hand-tracking/gestures';
import type { HandLabel } from '../hand-tracking/types';
import { liveCursors, liveHand, livePointer, useInteractionStore, type InputSource } from '../../store/interactionStore';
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

/** One agent per hand: each has its own cursor, grab and gesture state. */
export const MAX_AGENTS = 2;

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

/** Hand-to-agent matching: penalty when a hand's label differs from the agent's last one. */
const LABEL_MISMATCH_COST = 0.6;
/** Cost of giving a hand to an agent that has no previous position. */
const FRESH_AGENT_COST = 0.5;

interface SwipeState {
  id: string;
  point: Vector3;
  t: number;
  velocity: Vector3;
}

interface Agent {
  mode: InteractionMode;
  grab: GrabState | null;
  hoveredId: string | null;
  prevPinch: boolean;
  lostAt: number | null;
  smoother: PointSmoother;
  rollSmoother: AngleSmoother;
  swipe: SwipeState | null;
  raycaster: Raycaster;
  /** Last cursor position and hand label, used to keep each hand on the same agent. */
  lastNdc: Vec2 | null;
  lastLabel: HandLabel | null;
  source: InputSource;
}

function createAgent(): Agent {
  return {
    mode: 'NO_HAND',
    grab: null,
    hoveredId: null,
    prevPinch: false,
    lostAt: null,
    smoother: new PointSmoother(),
    rollSmoother: new AngleSmoother(),
    swipe: null,
    raycaster: new Raycaster(),
    lastNdc: null,
    lastLabel: null,
    source: 'none',
  };
}

function readHandSamples(width: number, height: number): InputSample[] {
  const layout: VideoLayout = {
    videoWidth: liveHand.videoWidth,
    videoHeight: liveHand.videoHeight,
    stageWidth: width,
    stageHeight: height,
    mirrored: liveHand.mirrored,
  };
  return liveHand.hands.slice(0, MAX_AGENTS).map((hand) => {
    const p = videoToStage(hand.pinchPoint.x, hand.pinchPoint.y, layout);
    const wrist = videoToStage(hand.landmarks[WRIST].x, hand.landmarks[WRIST].y, layout);
    const mcp = videoToStage(hand.landmarks[MIDDLE_FINGER_MCP].x, hand.landmarks[MIDDLE_FINGER_MCP].y, layout);
    return {
      source: 'hand',
      ndc: stageToNdc(p.x, p.y, width, height),
      pinching: hand.pinching,
      roll: Math.atan2(mcp.y - wrist.y, mcp.x - wrist.x),
      handLabel: hand.label,
      gesture: hand.gesture,
    };
  });
}

function matchCost(sample: InputSample, agent: Agent): number {
  let cost = agent.lastNdc
    ? Math.hypot(sample.ndc.x - agent.lastNdc.x, sample.ndc.y - agent.lastNdc.y)
    : FRESH_AGENT_COST;
  if (agent.lastLabel && sample.handLabel && sample.handLabel !== agent.lastLabel) cost += LABEL_MISMATCH_COST;
  return cost;
}

/**
 * Gives each agent at most one input this frame. Hands are matched to the
 * agent they used last (same label, nearest cursor), so two hands never swap
 * the objects they hold. With no hands, the mouse/touch pointer drives agent 0.
 */
function assignInputs(agents: Agent[], width: number, height: number): (InputSample | null)[] {
  const result: (InputSample | null)[] = agents.map(() => null);
  const hands = readHandSamples(width, height);

  if (hands.length === 0) {
    if (livePointer.active || livePointer.down) {
      result[0] = {
        source: 'pointer',
        ndc: stageToNdc(livePointer.x, livePointer.y, width, height),
        pinching: livePointer.down,
        roll: null,
        handLabel: null,
        gesture: 'none',
      };
    }
    return result;
  }

  if (hands.length === 1) {
    const costs = agents.map((agent) => matchCost(hands[0], agent));
    result[costs[0] <= costs[1] ? 0 : 1] = hands[0];
    return result;
  }

  const straight = matchCost(hands[0], agents[0]) + matchCost(hands[1], agents[1]);
  const swapped = matchCost(hands[0], agents[1]) + matchCost(hands[1], agents[0]);
  if (straight <= swapped) {
    result[0] = hands[0];
    result[1] = hands[1];
  } else {
    result[0] = hands[1];
    result[1] = hands[0];
  }
  return result;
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
 * Turns hand (or pointer) input into grab / move / rotate / throw / spin on
 * the registered rigid bodies. Each hand is an independent agent with its
 * own cursor, so two hands can hold two objects at once. Runs once per render
 * frame inside <Physics>.
 */
export function useGrabInteraction(cursorRefs: RefObject<HandCursorHandle | null>[]) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const { rapier } = useRapier();

  const tmp = useMemo(
    () => ({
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
      hovered: [] as string[],
      grabbed: [] as string[],
    }),
    [],
  );

  const agents = useRef<Agent[]>(Array.from({ length: MAX_AGENTS }, createAgent));

  const grabbedByOthers = (self: Agent, id: string) =>
    agents.current.some((a) => a !== self && a.grab?.id === id);

  const releaseGrab = (agent: Agent, withVelocity: boolean) => {
    const grab = agent.grab;
    if (!grab) return;
    agent.grab = null;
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

  const beginGrab = (agent: Agent, id: string, input: InputSample, now: number) => {
    const entry = draggableRegistry.get(id);
    if (!entry || grabbedByOthers(agent, id)) return;
    const t = entry.body.translation();
    const position = new Vector3(t.x, t.y, t.z);
    const r = entry.body.rotation();

    entry.body.setBodyType(rapier.RigidBodyType.KinematicPositionBased, true);
    entry.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    entry.body.setAngvel({ x: 0, y: 0, z: 0 }, true);

    camera.getWorldDirection(tmp.cameraDir);
    const rollAxis = tmp.cameraDir.clone().negate();
    const plane = new Plane().setFromNormalAndCoplanarPoint(rollAxis, position);
    const hit = agent.raycaster.ray.intersectPlane(plane, new Vector3()) ?? position.clone();

    agent.rollSmoother.reset();
    agent.swipe = null;
    agent.grab = {
      id,
      handLabel: input.handLabel,
      plane,
      offset: position.clone().sub(hit),
      startRotation: new Quaternion(r.x, r.y, r.z, r.w),
      rollAxis,
      lastRoll: input.roll === null ? null : agent.rollSmoother.next(input.roll),
      rollAccum: 0,
      samples: [{ x: position.x, y: position.y, z: position.z, t: now }],
    };
  };

  // Release safely if the controller unmounts mid-grab (e.g. scene reset).
  useEffect(
    () => () => {
      agents.current.forEach((agent) => releaseGrab(agent, false));
      useInteractionStore.getState().setGrabbed([]);
    },
    [],
  );

  const pick = (agent: Agent, ndcX: number, ndcY: number, aspect: number): PickResult | null => {
    tmp.meshes.length = 0;
    draggableRegistry.forEach((entry, id) => {
      if (!grabbedByOthers(agent, id)) tmp.meshes.push(entry.mesh);
    });
    const hits = agent.raycaster.intersectObjects(tmp.meshes, false);
    const first = hits.find((h) => typeof h.object.userData.draggableId === 'string');
    if (first) return { id: first.object.userData.draggableId as string, point: first.point.clone() };

    let best: PickResult | null = null;
    let bestDistance = PICK_RADIUS;
    for (const [id, entry] of draggableRegistry) {
      if (grabbedByOthers(agent, id)) continue;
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
  const swipeSpin = (agent: Agent, id: string | null, now: number) => {
    const entry = id ? draggableRegistry.get(id) : undefined;
    if (!id || !entry) {
      agent.swipe = null;
      return;
    }
    const t = entry.body.translation();
    camera.getWorldDirection(tmp.cameraDir).negate(); // n: toward the camera
    tmp.swipePlane.setFromNormalAndCoplanarPoint(tmp.cameraDir, tmp.projected.set(t.x, t.y, t.z));
    if (!agent.raycaster.ray.intersectPlane(tmp.swipePlane, tmp.swipeHit)) return;

    const prev = agent.swipe;
    if (!prev || prev.id !== id || now - prev.t > SWIPE_MAX_GAP_MS) {
      agent.swipe = { id, point: tmp.swipeHit.clone(), t: now, velocity: new Vector3() };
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
      if (agents.current.some((a) => a.grab?.id === id)) return;
      if (entry.body.translation().y < FALL_LIMIT_Y) {
        const [x, y, z] = entry.spawn;
        entry.body.setTranslation({ x, y, z }, true);
        entry.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        entry.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
    });
  };

  /** Runs the NO_HAND / TRACKING / GRABBING state machine for one agent. */
  const updateAgent = (
    agent: Agent,
    index: number,
    input: InputSample | null,
    cursor: HandCursorHandle | null,
    now: number,
  ) => {
    const screen = liveCursors[index];
    // ── NO_HAND ───────────────────────────────────────────────
    if (!input) {
      screen.active = false;
      screen.overUi = false;
      if (agent.grab) {
        agent.lostAt ??= now;
        if (now - agent.lostAt > LOST_HAND_RELEASE_MS) releaseGrab(agent, false);
      }
      if (!agent.grab) {
        agent.mode = 'NO_HAND';
        agent.lastNdc = null;
      }
      agent.prevPinch = false;
      agent.swipe = null;
      agent.hoveredId = null;
      agent.source = 'none';
      agent.smoother.reset();
      cursor?.update(null, false, 'idle');
      return;
    }

    agent.lostAt = null;
    agent.source = input.source;
    if (input.handLabel) agent.lastLabel = input.handLabel;
    const p = agent.smoother.next(input.ndc.x, input.ndc.y, now);
    agent.lastNdc = p;
    tmp.ndc.set(p.x, p.y);
    agent.raycaster.setFromCamera(tmp.ndc, camera);
    const pinchStarted = input.pinching && !agent.prevPinch;
    agent.prevPinch = input.pinching;

    // Publish the hand cursor in client pixels for the DOM air-cursor layer.
    // (The mouse already drives the DOM natively, so only hands are published.)
    screen.active = input.source === 'hand';
    screen.x = ((p.x + 1) / 2) * size.width;
    screen.y = ((1 - p.y) / 2) * size.height;
    screen.pinching = input.pinching;
    screen.gesture = input.gesture;
    screen.grabbing = agent.grab !== null;
    if (!screen.active) screen.overUi = false;

    // Pointing at buttons / panels: the UI layer handles it, the 3D scene ignores it.
    if (screen.overUi && !agent.grab) {
      agent.mode = 'TRACKING';
      agent.hoveredId = null;
      agent.swipe = null;
      cursor?.update(null, false, 'idle');
      return;
    }

    // ── GRABBING ──────────────────────────────────────────────
    const grab = agent.grab;
    if (grab) {
      const entry = draggableRegistry.get(grab.id);
      if (!entry) {
        agent.grab = null;
      } else if (!input.pinching) {
        releaseGrab(agent, true);
      } else {
        if (agent.raycaster.ray.intersectPlane(grab.plane, tmp.hit)) {
          grab.offset.multiplyScalar(OFFSET_DECAY);
          tmp.target.copy(tmp.hit).add(grab.offset);
          clampToBounds(tmp.target);
          entry.body.setNextKinematicTranslation(tmp.target);

          // Rolling the hand rotates the object around the view axis.
          if (input.roll !== null && grab.lastRoll !== null) {
            const roll = agent.rollSmoother.next(input.roll);
            grab.rollAccum += wrapAngle(roll - grab.lastRoll);
            grab.lastRoll = roll;
            tmp.rollQuat.setFromAxisAngle(grab.rollAxis, -grab.rollAccum).multiply(grab.startRotation);
            entry.body.setNextKinematicRotation(tmp.rollQuat);
          }

          grab.samples.push({ x: tmp.target.x, y: tmp.target.y, z: tmp.target.z, t: now });
          if (grab.samples.length > MAX_VELOCITY_SAMPLES) grab.samples.shift();
          cursor?.update(tmp.hit, true, 'grab');
        }
        agent.mode = 'GRABBING';
        agent.hoveredId = grab.id;
        return;
      }
    }

    // ── TRACKING ──────────────────────────────────────────────
    agent.mode = 'TRACKING';
    const picked = pick(agent, p.x, p.y, size.width / size.height);
    agent.hoveredId = picked?.id ?? null;

    let cursorPoint: Vector3 | null = picked?.point ?? null;
    if (!cursorPoint) {
      camera.getWorldDirection(tmp.cameraDir);
      tmp.cursorPlane.setFromNormalAndCoplanarPoint(tmp.cameraDir.negate(), tmp.target.set(0, CAMERA_TARGET[1], 0));
      cursorPoint = agent.raycaster.ray.intersectPlane(tmp.cursorPlane, tmp.hit);
    }
    cursor?.update(cursorPoint, input.pinching, picked ? 'hover' : 'idle');

    if (pinchStarted && picked) {
      beginGrab(agent, picked.id, input, now);
      if (agent.grab) return;
    }
    swipeSpin(agent, picked && picked.point && !input.pinching ? picked.id : null, now);
  };

  useFrame(() => {
    const now = performance.now();
    respawnFallen();

    const list = agents.current;
    const inputs = assignInputs(list, size.width, size.height);
    list.forEach((agent, i) => updateAgent(agent, i, inputs[i], cursorRefs[i]?.current ?? null, now));

    // Publish a compact summary for the UI (store setters ignore unchanged lists).
    tmp.hovered.length = 0;
    tmp.grabbed.length = 0;
    for (const agent of list) {
      if (agent.hoveredId && !tmp.hovered.includes(agent.hoveredId)) tmp.hovered.push(agent.hoveredId);
      if (agent.grab) tmp.grabbed.push(agent.grab.id);
    }
    const store = useInteractionStore.getState();
    store.setHovered([...tmp.hovered].sort());
    store.setGrabbed([...tmp.grabbed].sort());
    store.setInputSource(list.some((a) => a.source === 'hand') ? 'hand' : list[0].source);
  });
}
