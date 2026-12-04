// Pixel drawing primitives on a flat array of colours (null = transparent), width*height long.

export function linePoints(x0, y0, x1, y1) {
  const pts = [];
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    pts.push([x0, y0]);
    if (x0 === x1 && y0 === y1) return pts;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

export function rectPoints(x0, y0, x1, y1, filled) {
  const pts = [];
  const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)], [c, d] = [Math.min(y0, y1), Math.max(y0, y1)];
  for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) if (filled || y === c || y === d || x === a || x === b) pts.push([x, y]);
  return pts;
}

// Ellipse inside the box (x0,y0)-(x1,y1): a pixel is in when its centre lies inside the ellipse;
// the outline is every inside pixel with an outside 4-neighbour. Symmetric for any box size.
export function ellipsePoints(x0, y0, x1, y1, filled) {
  const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)], [c, d] = [Math.min(y0, y1), Math.max(y0, y1)];
  const cx = (a + b) / 2, cy = (c + d) / 2, rx = (b - a + 1) / 2, ry = (d - c + 1) / 2;
  const inside = (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  const pts = [];
  for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) {
    if (!inside(x, y)) continue;
    if (filled || !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) pts.push([x, y]);
  }
  return pts;
}

// Flood fill of the 4-connected region sharing the start colour. Returns the changed indices.
export function floodFill(px, w, h, x, y, color) {
  const start = px[y * w + x];
  if (start === color) return [];
  const changed = [];
  const stack = [y * w + x];
  const seen = new Uint8Array(w * h);
  while (stack.length) {
    const i = stack.pop();
    if (seen[i] || px[i] !== start) continue;
    seen[i] = 1;
    px[i] = color;
    changed.push(i);
    const cx = i % w, cy = (i / w) | 0;
    if (cx > 0) stack.push(i - 1);
    if (cx < w - 1) stack.push(i + 1);
    if (cy > 0) stack.push(i - w);
    if (cy < h - 1) stack.push(i + w);
  }
  return changed;
}
