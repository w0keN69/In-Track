// Integer drawing primitives for the portrait and for authoring runner layers.
// The caller chooses the palette, origin, clipping and destination.
export function pixels(put) {
  function dot(col, x, y) {
    put(col, Math.round(x), Math.round(y));
  }
  function row(col, y, left, right) {
    for (let x = Math.round(left); x <= Math.round(right); x++) dot(col, x, y);
  }
  function oval(col, x, y, rx, ry = rx) {
    for (let i = -ry; i <= ry; i++) {
      const dx = Math.floor((rx + .36) * Math.sqrt(1 - (i / (ry + .36)) ** 2));
      row(col, y + i, x - dx, x + dx);
    }
  }
  function line(col, ...points) {
    for (let i = 0; i < points.length - 2; i += 2) {
      const [x,y,u,v] = points.slice(i, i + 4);
      const n = Math.max(Math.abs(u - x), Math.abs(v - y), 1);
      for (let j = 0; j <= n; j++) dot(col, x + j * (u - x) / n, y + j * (v - y) / n);
    }
  }
  function poly(col, ...points) {
    const ys = points.filter((_, i) => i % 2);
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      const hits = [];
      for (let i = 0; i < points.length; i += 2) {
        const j = (i + 2) % points.length;
        const a = points[i+1], b = points[j+1];
        if ((y > a) !== (y > b)) hits.push(points[i] + (y-a) * (points[j]-points[i]) / (b-a));
      }
      hits.sort((a,b) => a-b);
      for (let i = 0; i < hits.length; i += 2) row(col, y, hits[i], hits[i+1]);
    }
    line(col, ...points, points[0], points[1]);
  }
  return {dot, row, oval, line, poly};
}
