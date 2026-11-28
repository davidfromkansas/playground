/**
 * Distance, in cells, from every cell to the nearest cell in `seeds`, using a
 * two-pass chamfer transform (steps of 1 and √2). The pulse ring follows the
 * contour of this field, so it grows outward in the shape the user drew.
 */
export function distanceField(
  cols: number,
  rows: number,
  seeds: Iterable<number>,
) {
  const d = new Float32Array(cols * rows).fill(Infinity);
  for (const i of seeds) if (i >= 0 && i < d.length) d[i] = 0;
  const D = Math.SQRT2;
  const relax = (
    i: number,
    c: number,
    r: number,
    dc: number,
    dr: number,
    w: number,
  ) => {
    const nc = c + dc;
    const nr = r + dr;
    if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) return;
    const v = d[nr * cols + nc] + w;
    if (v < d[i]) d[i] = v;
  };
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      relax(i, c, r, -1, 0, 1);
      relax(i, c, r, 0, -1, 1);
      relax(i, c, r, -1, -1, D);
      relax(i, c, r, 1, -1, D);
    }
  for (let r = rows - 1; r >= 0; r--)
    for (let c = cols - 1; c >= 0; c--) {
      const i = r * cols + c;
      relax(i, c, r, 1, 0, 1);
      relax(i, c, r, 0, 1, 1);
      relax(i, c, r, 1, 1, D);
      relax(i, c, r, -1, 1, D);
    }
  return d;
}
