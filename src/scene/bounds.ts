/**
 * Play area. halfWidth follows the visible viewport width (set by Ground) so
 * objects stay on screen in both portrait and landscape.
 */
export const sceneBounds = {
  halfWidth: 4,
  minY: 0.45,
  maxY: 6.5,
  minZ: -2.5,
  maxZ: 2.5,
};

export const CAMERA_POSITION: [number, number, number] = [0, 3, 10];
export const CAMERA_TARGET: [number, number, number] = [0, 1.6, 0];
