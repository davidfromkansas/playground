/**
 * One facade cell (a bay wide, a floor tall) as a white tile with a dark
 * window and a light floor line. Building colours multiply it, so windows
 * read on any wall. The bottom-left margin stays plain for roofs.
 */
export function facadeTile() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 64, 64);
  // Window: canvas y grows downward, so the tile's bottom margin is y > 52.
  g.fillStyle = "#38424c";
  g.fillRect(17, 14, 30, 34);
  g.fillStyle = "#5d6b78";
  g.fillRect(17, 14, 30, 6);
  // Sill and floor band.
  g.fillStyle = "#d9d4cc";
  g.fillRect(14, 48, 36, 3);
  g.fillRect(0, 0, 64, 3);
  return c;
}
