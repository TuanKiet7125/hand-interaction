import type { Vec2 } from '../../lib/math';

export interface VideoLayout {
  videoWidth: number;
  videoHeight: number;
  stageWidth: number;
  stageHeight: number;
  mirrored: boolean;
}

/**
 * Maps a point in raw video coordinates [0..1] to stage pixels, matching how
 * the <video> is drawn: `object-fit: cover`, centered, and mirrored with CSS
 * when using the front camera.
 */
export function videoToStage(x: number, y: number, layout: VideoLayout): Vec2 {
  const { videoWidth, videoHeight, stageWidth, stageHeight, mirrored } = layout;
  const scale = Math.max(stageWidth / videoWidth, stageHeight / videoHeight);
  const drawnWidth = videoWidth * scale;
  const drawnHeight = videoHeight * scale;
  const offsetX = (stageWidth - drawnWidth) / 2;
  const offsetY = (stageHeight - drawnHeight) / 2;
  const sx = offsetX + x * drawnWidth;
  return {
    x: mirrored ? stageWidth - sx : sx,
    y: offsetY + y * drawnHeight,
  };
}

/** Stage pixels → normalized device coordinates [-1..1], y up. */
export function stageToNdc(x: number, y: number, stageWidth: number, stageHeight: number): Vec2 {
  return {
    x: (x / stageWidth) * 2 - 1,
    y: -((y / stageHeight) * 2 - 1),
  };
}
