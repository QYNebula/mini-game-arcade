// Local coordinates are measured in tiles, with +y down the map and +z up.
// The same mesh library is used for the offline sprite atlas and WebGL view.
import { colors } from "./art.mjs?v=2";
export const modelIndex = (a) => a.owner * 8 + (a.grey ? 4 : 0) + a.level - 1;
function model(owner, grey, level) {
  const vertices = [],
    paint = colors[owner],
    trim = grey ? "#39354b" : "#fff3cf",
    glass = grey ? "#ffa94b" : "#3080a9",
    gold = "#ffd063";
  function face(points, hex, light) {
    const rgb = hex
      .slice(1)
      .match(/../g)
      .map((x) => (parseInt(x, 16) * light) / 255);
    for (let i = 2; i < points.length; i++)
      for (const p of [points[0], points[i - 1], points[i]]) vertices.push(...p, ...rgb);
  }
  function block(x, y, z, w, d, h, c, taper = 1, n = 4) {
    const ring = (z, r) =>
      Array.from({ length: n }, (_, i) => {
        const a = ((i + 0.5) * Math.PI * 2) / n;
        return [x + (Math.cos(a) * w * r) / 2, y + (Math.sin(a) * d * r) / 2, z];
      });
    const k = n === 4 ? Math.SQRT2 : 1;
    const b = ring(z, k),
      t = ring(z + h, k * taper);
    face(t, c, 1.1);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        theta = ((i + 1) * Math.PI * 2) / n;
      face([b[i], b[j], t[j], t[i]], c, 0.77 + 0.18 * Math.sin(theta) - 0.17 * Math.cos(theta));
    }
  }
  function tower(x, y, z, w, d, floors, clad = trim) {
    for (let i = 0; i < floors; i++) {
      const bottom = z + i * 0.155;
      block(x, y, bottom, w, d, 0.155, clad);
      block(x, y, bottom + 0.026, w + 0.008, d + 0.008, 0.095, glass);
      for (const k of [-0.46, -0.23, 0, 0.23, 0.46]) {
        block(x + w * k, y, bottom, 0.026, d + 0.018, 0.15, clad);
        block(x, y + d * k, bottom, w + 0.018, 0.024, 0.15, clad);
      }
      block(x, y, bottom + 0.135, w + 0.045, d + 0.045, 0.02, i === floors - 1 ? paint : clad);
    }
    const top = z + 0.155 * floors;
    block(x, y, top, w * 0.84, d * 0.84, 0.014, "#788a96");
    block(x - 0.06, y, top + 0.014, 0.12, 0.13, 0.047, trim);
    return top;
  }
  block(0, 0, 0, 0.78, 0.74, 0.08, paint, 0.96);
  block(0, 0, 0.08, 0.7, 0.66, 0.025, grey ? "#646078" : "#e2d0aa");
  let height;
  if (level === 1) {
    block(0, 0, 0.105, 0.54, 0.4, 0.23, grey ? "#757984" : "#ffe7a9");
    block(0, 0.21, 0.11, 0.42, 0.026, 0.18, "#334c57");
    for (let i = -1; i < 2; i++)
      block(i * 0.145, 0.23, 0.115, 0.112, 0.018, 0.14, grey ? "#adada6" : "#ffbc5b");
    block(0, 0, 0.335, 0.66, 0.53, 0.145, grey ? "#475672" : paint, 0.52);
    block(0, 0, 0.48, 0.4, 0.06, 0.026, gold);
    for (let i = -3; i <= 3; i++)
      block(i * 0.076, 0.246, 0.265, 0.075, 0.146, 0.058, grey ? "#455363" : i % 2 ? paint : "#fff2d7", 0.9);
    height = 0.49;
  } else if (!grey) {
    if (level === 2) height = tower(0, 0, 0.105, 0.52, 0.44, 3);
    if (level === 3) {
      tower(0.16, 0.08, 0.105, 0.28, 0.36, 3);
      height = tower(-0.108, -0.04, 0.105, 0.336, 0.44, 5);
    }
    if (level === 4) {
      tower(0, 0, 0.105, 0.58, 0.48, 2);
      height = tower(0, 0, 0.415, 0.38, 0.36, 5, "#bdeaff");
      block(0, 0, height, 0.34, 0.32, 0.142, paint, 0.56);
      height += 0.142;
    }
  } else if (level === 2) {
    tower(-0.07, 0.06, 0.105, 0.42, 0.34, 2);
    for (const x of [-0.15, 0.11]) {
      block(x, -0.2, 0.105, 0.12, 0.12, 0.6, "#aa4832", 0.65, 10);
      for (const z of [0.51, 0.63]) block(x, -0.2, z, 0.098, 0.098, 0.05, "#fff9dd", 1, 10);
    }
    height = 0.52;
  } else if (level === 3) {
    tower(0.096, -0.065, 0.105, 0.36, 0.36, 4);
    for (const y of [-0.12, 0.13]) {
      block(-0.21, y, 0.105, 0.211, 0.211, 0.48, "#9596aa", 1, 12);
      block(-0.21, y, 0.585, 0.217, 0.217, 0.09, paint, 0.23, 12);
      block(-0.21, y, 0.37, 0.221, 0.221, 0.053, gold, 1, 12);
    }
    height = 0.73;
  } else {
    tower(0, 0, 0.105, 0.58, 0.46, 2);
    for (let i = 0; i < 5; i++) {
      block(0, 0, 0.415 + i * 0.129, 0.405, 0.405, 0.13, "#423659", 1, 12);
      block(0, 0, 0.445 + i * 0.129, 0.417, 0.417, 0.032, gold, 1, 12);
    }
    block(0, 0, 1.06, 0.5, 0.5, 0.16, paint, 0.34, 12);
    height = 1.22;
  }
  for (const x of [-0.29, 0.29]) {
    block(x, 0.248, 0.105, 0.037, 0.037, 0.097, "#79452b");
    block(x, 0.248, 0.18, 0.136, 0.136, 0.162, "#42a765", 0.19, 8);
  }
  block(0, 0, height, 0.021, 0.021, 0.27, "#47342c");
  block(0.113, 0, height + 0.127, 0.23, 0.024, 0.138, paint);
  block(0, 0, height + 0.26, 0.041, 0.041, 0.04, gold, 1, 8);
  return new Float32Array(vertices);
}
function shader(gl, type, source) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
  return sh;
}
export function initModels(canvas, onLoss) {
  const g = canvas.getContext("webgl", { alpha: true, antialias: true, preserveDrawingBuffer: false });
  if (!g) throw Error("WebGL unavailable");
  canvas.addEventListener("webglcontextlost", onLoss);
  const program = g.createProgram();
  g.attachShader(
    program,
    shader(
      g,
      g.VERTEX_SHADER,
      `
 attribute vec3 pos,rgb;
 uniform vec2 center,scale,origin,yaw,tilt;
 uniform float lift,brightness;
 varying vec3 color;
 void main(){
  vec2 xy=pos.xy+origin;
  float depth=dot(xy,yaw.yx);
  float h=pos.z*lift;
  vec2 p=vec2(dot(xy,vec2(yaw.x,-yaw.y)),depth*tilt.x-h*tilt.y);
  gl_Position=vec4(center+p*scale,-(depth*tilt.y+h*tilt.x)/32.,1.);
  color=brightness*rgb*(.89+.11*min(1.,pos.z*3.));
 }`,
    ),
  );
  g.attachShader(
    program,
    shader(
      g,
      g.FRAGMENT_SHADER,
      `
 precision mediump float; varying vec3 color;
 void main(){gl_FragColor=vec4(color,1.);}`,
    ),
  );
  g.linkProgram(program);
  if (!g.getProgramParameter(program, g.LINK_STATUS)) throw Error(g.getProgramInfoLog(program));
  g.useProgram(program);
  g.enable(g.DEPTH_TEST);
  const loc = (k) => g.getUniformLocation(program, k);
  const u = Object.fromEntries(
    ["center", "scale", "origin", "yaw", "tilt", "lift", "brightness"].map((k) => [k, loc(k)]),
  );
  const models = Array.from({ length: 32 }, (_, i) => model(i >> 3, !!(i & 4), (i % 4) + 1));
  const buffer = g.createBuffer();
  g.bindBuffer(g.ARRAY_BUFFER, buffer);
  const combined = new Float32Array(models.reduce((n, m) => n + m.length, 0));
  let at = 0;
  const ranges = models.map((m) => {
    combined.set(m, at);
    const range = [at / 6, m.length / 6];
    at += m.length;
    return range;
  });
  g.bufferData(g.ARRAY_BUFFER, combined, g.STATIC_DRAW);
  for (const [attr, offset] of [
    ["pos", 0],
    ["rgb", 12],
  ]) {
    const i = g.getAttribLocation(program, attr);
    g.enableVertexAttribArray(i);
    g.vertexAttribPointer(i, 3, g.FLOAT, false, 24, offset);
  }
  function render(w, h, dpr, size, cx, cy, angle, tilt, items) {
    const W = Math.max(1, Math.round(w * dpr)),
      H = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    g.viewport(0, 0, W, H);
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    g.uniform2f(u.center, (2 * cx) / w - 1, 1 - (2 * cy) / h);
    g.uniform2f(u.scale, (2 * size) / w, (-2 * size) / h);
    g.uniform2f(u.yaw, Math.cos(angle), Math.sin(angle));
    g.uniform2f(u.tilt, Math.cos(tilt), Math.sin(tilt));
    for (const { x, y, index, lift = 1, brightness = 1 } of items) {
      g.uniform2f(u.origin, x, y);
      g.uniform1f(u.lift, lift);
      g.uniform1f(u.brightness, brightness);
      g.drawArrays(g.TRIANGLES, ...ranges[index]);
    }
  }
  render(
    64,
    64,
    1,
    24,
    32,
    43,
    0,
    0.6,
    models.map((m, index) => ({ x: 0, y: 0, index })),
  );
  g.finish();
  if (g.isContextLost() || g.getError() !== g.NO_ERROR) throw Error("3D initialization failed");
  return render;
}
