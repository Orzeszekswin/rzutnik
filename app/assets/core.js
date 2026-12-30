// Rdzen Rzutnika MaD3D: homografia, strefy, projekty. Dziala w przegladarce i Node.
(function (root) {
  'use strict';
  function solveLinear(A, b) {
    var n = b.length, M = A.map(function (r, i) { return r.slice().concat([b[i]]); });
    for (var c = 0; c < n; c++) {
      var piv = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      if (Math.abs(M[piv][c]) < 1e-12) return null;
      var tmp = M[c]; M[c] = M[piv]; M[piv] = tmp;
      var d = M[c][c];
      for (var j = c; j <= n; j++) M[c][j] /= d;
      for (var r2 = 0; r2 < n; r2++) {
        if (r2 === c) continue;
        var f = M[r2][c];
        if (f === 0) continue;
        for (var j2 = c; j2 <= n; j2++) M[r2][j2] -= f * M[c][j2];
      }
    }
    return M.map(function (r) { return r[n]; });
  }
  // Homografia: 4 punkty zrodlowe -> 4 docelowe. Zwraca [a,b,c,d,e,f,g,h] (i=1).
  function homography(src, dst) {
    if (!src || !dst || src.length !== 4 || dst.length !== 4) return null;
    var A = [], b = [];
    for (var i = 0; i < 4; i++) {
      var x = src[i].x, y = src[i].y, u = dst[i].x, v = dst[i].y;
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    return solveLinear(A, b);
  }
  function applyH(H, x, y) {
    var w = H[6] * x + H[7] * y + 1;
    if (Math.abs(w) < 1e-12) return { x: 0, y: 0 };
    return { x: (H[0] * x + H[1] * y + H[2]) / w, y: (H[3] * x + H[4] * y + H[5]) / w };
  }
  function unitSquare() { return [{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}]; }
  function bbox(points) {
    var xs = points.map(function(p){return p.x;}), ys = points.map(function(p){return p.y;});
    return { x0: Math.min.apply(null,xs), y0: Math.min.apply(null,ys),
             x1: Math.max.apply(null,xs), y1: Math.max.apply(null,ys) };
  }
  function pointInPolygon(pt, poly) {
    var inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
      if (((yi > pt.y) !== (yj > pt.y)) &&
          (pt.x < (xj - xi) * (pt.y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  function polygonArea(poly) {
    var a = 0;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++)
      a += (poly[j].x + poly[i].x) * (poly[j].y - poly[i].y);
    return Math.abs(a / 2);
  }
  var seq = 1;
  function makeZone(kind, opts) {
    opts = opts || {};
    var cx = opts.cx != null ? opts.cx : 0.5, cy = opts.cy != null ? opts.cy : 0.5;
    var w = opts.w || 0.44, h = opts.h || 0.4, pts = [];
    if (kind === 'trojkat') {
      pts = [{x:cx,y:cy-h/2},{x:cx+w/2,y:cy+h/2},{x:cx-w/2,y:cy+h/2}];
    } else if (kind === 'wielokat' || kind === 'kolo') {
      var n = kind === 'kolo' ? 16 : 5;
      for (var i = 0; i < n; i++) {
        var a = -Math.PI/2 + i * 2 * Math.PI / n;
        pts.push({ x: cx + Math.cos(a) * w/2, y: cy + Math.sin(a) * h/2 });
      }
    } else {
      kind = 'prostokat';
      pts = [{x:cx-w/2,y:cy-h/2},{x:cx+w/2,y:cy-h/2},{x:cx+w/2,y:cy+h/2},{x:cx-w/2,y:cy+h/2}];
    }
    return {
      id: 'z' + (seq++) + '_' + Date.now().toString(36),
      name: opts.name || ('Strefa ' + seq),
      kind: kind, points: pts,
      content: opts.content || 'efekt', // efekt|kolor|zdjecie|film|napis
      effect: opts.effect || 'fala',
      color: opts.color || '#7c4dff', color2: opts.color2 || '#00e5ff',
      text: opts.text || 'MaD3D',
      opacity: opts.opacity != null ? opts.opacity : 1,
      brightness: opts.brightness != null ? opts.brightness : 1,
      speed: opts.speed != null ? opts.speed : 1,
      fit: opts.fit || 'cover', // cover|stretch
      visible: true, mediaName: ''
    };
  }
  function addPoint(zone, edgeIndex) {
    if (zone.points.length >= 24) return false;
    var i = ((edgeIndex % zone.points.length) + zone.points.length) % zone.points.length;
    var a = zone.points[i], b = zone.points[(i + 1) % zone.points.length];
    zone.points.splice(i + 1, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    if (zone.kind === 'prostokat') zone.kind = 'wielokat';
    return true;
  }
  function removePoint(zone, index) {
    if (zone.points.length <= 3) return false;
    zone.points.splice(index, 1);
    if (zone.kind === 'prostokat') zone.kind = 'wielokat';
    return true;
  }
  function moveZone(zone, dx, dy) {
    zone.points.forEach(function (p) {
      p.x = Math.min(1.2, Math.max(-0.2, p.x + dx));
      p.y = Math.min(1.2, Math.max(-0.2, p.y + dy));
    });
  }
  // Projekt: tylko dane, bez mediow (film/zdjecie zostaja w sesji).
  function serializeProject(name, zones, settings) {
    return JSON.stringify({ app: 'rzutnik-mad3d', version: 1, name: name,
      savedAt: new Date().toISOString(), settings: settings || {},
      zones: zones.map(function (z) {
        var c = Object.assign({}, z); delete c._media; return c;
      }) });
  }
  function parseProject(json) {
    var p = typeof json === 'string' ? JSON.parse(json) : json;
    if (!p || p.app !== 'rzutnik-mad3d' || !Array.isArray(p.zones)) throw new Error('To nie jest projekt Rzutnika MaD3D');
    p.zones.forEach(function (z) {
      if (!Array.isArray(z.points) || z.points.length < 3) throw new Error('Strefa bez punktow');
      z.points = z.points.map(function (pt) { return { x: +pt.x, y: +pt.y }; });
    });
    return p;
  }
  var api = { homography: homography, applyH: applyH, unitSquare: unitSquare, bbox: bbox,
    pointInPolygon: pointInPolygon, polygonArea: polygonArea, makeZone: makeZone,
    addPoint: addPoint, removePoint: removePoint, moveZone: moveZone,
    serializeProject: serializeProject, parseProject: parseProject };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RzutnikCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
