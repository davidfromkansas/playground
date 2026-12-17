import * as T from "three";

// Fit in a fixed sky frame, not the planet's rotating reference frame.
const tilt = -1.18;
const orientation = new T.Quaternion().setFromAxisAngle(
  new T.Vector3(1, 0, 0),
  tilt,
);
const inverse = orientation.clone().invert();

export function frameCelestial(
  camera: T.PerspectiveCamera,
  bodies: T.Mesh[],
  labels: HTMLCollection,
  width: number,
  height: number,
) {
  const top = width < 640 ? 64 : 80;
  const bottom = Math.min(height * 0.32, 132);
  const usable = height - top - bottom;
  const points = bodies.map((body) =>
    body.position.clone().applyQuaternion(inverse),
  );
  const bounds = new T.Box3().setFromPoints(points);
  const focus = bounds.getCenter(new T.Vector3());
  const focal = height / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)));
  const halfWidth = width / 2 - 40;
  const halfHeight = Math.max(30, usable / 2 - 28);
  let distance = 0;
  for (const p of points) {
    const span = Math.max(
      (Math.abs(p.x - focus.x) + 1.3) / halfWidth,
      (Math.abs(p.y - focus.y) + 1.3) / halfHeight,
    );
    distance = Math.max(distance, p.z - focus.z + focal * span + 1.3);
  }
  camera.quaternion.copy(orientation);
  camera.position.copy(focus);
  camera.position.z += distance;
  camera.position.applyQuaternion(orientation);
  camera.setViewOffset(width, height, 0, (bottom - top) / 2, width, height);
  camera.updateMatrixWorld();

  const discs = bodies.map((body, i) => {
    const p = body.position.clone().project(camera);
    return {
      x: ((1 + p.x) * width) / 2,
      y: ((1 - p.y) * height) / 2,
      r: (body.scale.x * focal) / (distance + focus.z - points[i].z),
    };
  });
  const placed: { x: number; y: number }[] = [];
  discs.forEach(({ x, y, r }, i) => {
    const options = [
      { x, y: y + r + 15 },
      { x, y: y - r - 15 },
      { x: x + r + 33, y },
      { x: x - r - 33, y },
      { x: x + r + 33, y: y - 24 },
      { x: x - r - 33, y: y - 24 },
      { x: x + r + 33, y: y + 24 },
      { x: x - r - 33, y: y + 24 },
    ];
    const label =
      options.find(
        (p) =>
          p.x >= 29 &&
          p.x <= width - 29 &&
          p.y >= top + 10 &&
          p.y <= height - bottom - 10 &&
          placed.every(
            (q) => Math.abs(q.x - p.x) >= 58 || Math.abs(q.y - p.y) >= 22,
          ) &&
          discs.every(
            (q) =>
              Math.abs(q.x - p.x) >= q.r + 30 ||
              Math.abs(q.y - p.y) >= q.r + 12,
          ),
      ) ?? options[0];
    placed.push(label);
    const element = labels[i] as HTMLElement;
    element.style.transform = `translate(${label.x - 28}px, ${label.y - 10}px)`;
  });
}
