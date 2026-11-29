/**
 * One facade cell (a bay wide, a floor tall), as data rather than colour:
 * red 0 marks window glass, green below 1 darkens the wall (floor band,
 * sill). The building shader tints walls by their colour and paints glass.
 * The bottom-left margin stays plain for roofs.
 */
export function facadeTile() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgb(255,255,255)";
  g.fillRect(0, 0, 64, 64);
  // Canvas y grows downward, so the tile's bottom margin is y > 52.
  g.fillStyle = "rgb(255,200,255)";
  g.fillRect(14, 12, 36, 38);
  g.fillStyle = "rgb(0,255,255)";
  g.fillRect(17, 14, 30, 34);
  g.fillStyle = "rgb(255,215,255)";
  g.fillRect(0, 0, 64, 3);
  return c;
}
