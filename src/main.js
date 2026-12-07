import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/* ============================================================
   Seeded random (same beautiful tree every time)
   ============================================================ */
let seed = 20261225;
function rnd(a = 0, b = 1) {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return a + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (b - a);
}

const MOBILE = Math.min(innerWidth, innerHeight) < 700;

/* ============================================================
   Renderer / scene / camera
   ============================================================ */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById("app").appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x000000, 0.024);
scene.fog.color.setRGB(0.1, 0.062, 0.15, THREE.LinearSRGBColorSpace);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.2;

const camera = new THREE.PerspectiveCamera(MOBILE ? 50 : 38, innerWidth / innerHeight, 0.1, 400);
const TARGET = new THREE.Vector3(0, MOBILE ? 2.3 : 2.1, 0);
const END_DIST = MOBILE ? 19 : 15.5;
camera.position.set(0, 4, 32);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.enablePan = false;
controls.minDistance = 6;
controls.maxDistance = 24;
controls.minPolarAngle = 0.75;
controls.maxPolarAngle = 1.5;
controls.autoRotateSpeed = 0.45;
controls.enabled = false;

/* ============================================================
   Helpers: glow texture
   ============================================================ */
function glowTexture(inner = "rgba(255,230,170,1)", mid = "rgba(255,170,70,0.35)") {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner);
  gr.addColorStop(0.2, mid);
  gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ============================================================
   Sky dome, stars, moon
   ============================================================ */
{
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(200, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {},
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader: `varying vec3 vP; void main(){
        float h = clamp(vP.y, -0.1, 1.0);
        vec3 horizon = vec3(0.1,0.062,0.15);
        vec3 top = vec3(0.01,0.006,0.03);
        vec3 c = mix(horizon, top, pow(max(h,0.0), 0.55));
        gl_FragColor = vec4(c,1.0);
      }`,
    })
  );
  scene.add(sky);
}

const starUniforms = { uTime: { value: 0 } };
{
  const N = 2500;
  const pos = new Float32Array(N * 3), ph = new Float32Array(N), sz = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const th = rnd(0, Math.PI * 2), y = rnd(0.08, 1);
    const r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(th) * r * 180, y * 180, Math.sin(th) * r * 180], i * 3);
    ph[i] = rnd(0, 6.28); sz[i] = rnd(0.6, 2.2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aPhase", new THREE.BufferAttribute(ph, 1));
  g.setAttribute("aSize", new THREE.BufferAttribute(sz, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    uniforms: starUniforms,
    vertexShader: `attribute float aPhase; attribute float aSize; uniform float uTime; varying float vA;
      void main(){ vA = 0.45 + 0.55*sin(uTime*1.3 + aPhase*3.0); vec4 mv = modelViewMatrix*vec4(position,1.0);
      gl_PointSize = aSize * ${renderer.getPixelRatio().toFixed(1)}; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,d)*vA; gl_FragColor = vec4(0.85,0.9,1.0,a); }`,
  });
  scene.add(new THREE.Points(g, m));

  const moon = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture("rgba(240,245,255,1)", "rgba(150,180,255,0.18)"),
    fog: false, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  moon.position.set(-60, 70, -120);
  moon.scale.setScalar(55);
  scene.add(moon);
}

/* ============================================================
   Lights
   ============================================================ */
scene.add(new THREE.HemisphereLight(0x5a4a8a, 0x0d0b18, 0.32));

const moonLight = new THREE.DirectionalLight(0xc4b8ff, 0.65);
moonLight.position.set(-7, 12, 5);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048);
Object.assign(moonLight.shadow.camera, { left: -7, right: 7, top: 9, bottom: -3, near: 1, far: 30 });
moonLight.shadow.bias = -0.0004;
moonLight.shadow.normalBias = 0.03;
moonLight.shadow.radius = 4;
scene.add(moonLight);

/* ============================================================
   Snowy ground
   ============================================================ */
{
  const geo = new THREE.PlaneGeometry(160, 160, 200, 200);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const d = Math.hypot(x, z);
    let h = Math.sin(x * 0.35) * Math.cos(z * 0.3) * 0.12 + Math.sin(x * 1.3 + z * 0.9) * 0.03;
    h *= Math.min(d / 4, 1);
    p.setY(i, h);
  }
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xd5deee, roughness: 0.92 }));
  ground.receiveShadow = true;
  scene.add(ground);

  // soft snow mound around the trunk
  const mound = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xedf2fb, roughness: 0.95 })
  );
  mound.scale.set(1.6, 0.18, 1.6);
  mound.receiveShadow = true;
  scene.add(mound);
}

/* Glittering snow crystals on the ground */
const glintUniforms = { uTime: { value: 0 } };
{
  const N = MOBILE ? 1200 : 2600;
  const pos = new Float32Array(N * 3), ph = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = rnd(0, Math.PI * 2), r = Math.sqrt(rnd()) * 14 + 0.6;
    pos.set([Math.cos(a) * r, 0.16, Math.sin(a) * r], i * 3);
    ph[i] = rnd(0, 100);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aPhase", new THREE.BufferAttribute(ph, 1));
  scene.add(new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: glintUniforms,
    vertexShader: `attribute float aPhase; uniform float uTime; varying float vA;
      void main(){ vA = pow(max(0.0, sin(uTime*1.7 + aPhase)), 14.0); vec4 mv = modelViewMatrix*vec4(position,1.0);
      gl_PointSize = 2.6 * ${renderer.getPixelRatio().toFixed(1)} * (8.0 / -mv.z); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; void main(){ vec2 c = gl_PointCoord-0.5; float s = max(0.0, 1.0 - (abs(c.x)+abs(c.y))*2.2); gl_FragColor = vec4(0.9,0.95,1.0, s*vA*1.6); }`,
  })));
}

/* ============================================================
   Romantic setting: heart of candles, rose petals, bokeh
   ============================================================ */
const candles = [];
{
  // heart path on the ground (tip facing the viewer)
  const heartXZ = (t, s) => {
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    return [(x / 16) * s, (-y / 16) * s + s * 0.18];
  };
  const S = 3.5;
  const N = MOBILE ? 52 : 74;
  const waxMat = new THREE.MeshStandardMaterial({ color: 0xf6e8dc, roughness: 0.6, emissive: 0xff9a60, emissiveIntensity: 0.22 });
  const waxGeo = new THREE.CylinderGeometry(0.05, 0.055, 1, 16);
  const flameTex = glowTexture("rgba(255,245,220,1)", "rgba(255,150,60,0.5)");
  // even spacing along the curve
  const samples = [];
  let total = 0, prev = heartXZ(0, S);
  for (let i = 1; i <= 2000; i++) {
    const p = heartXZ((i / 2000) * Math.PI * 2, S);
    total += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    samples.push({ t: (i / 2000) * Math.PI * 2, d: total });
    prev = p;
  }
  let si = 0;
  for (let k = 0; k < N; k++) {
    const target = (k / N) * total;
    while (si < samples.length - 1 && samples[si].d < target) si++;
    const [x, z] = heartXZ(samples[si].t, S);
    const h = rnd(0.1, 0.24);
    const wax = new THREE.Mesh(waxGeo, waxMat);
    wax.scale.set(1, h, 1);
    wax.position.set(x, 0.12 + h / 2, z);
    wax.castShadow = true;
    scene.add(wax);
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flameTex, color: 0xffc27a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    flame.position.set(x, 0.12 + h + 0.07, z);
    flame.scale.set(0.16, 0.26, 1);
    scene.add(flame);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flameTex, color: 0xff8a6a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    halo.position.copy(flame.position);
    halo.scale.setScalar(1.1);
    scene.add(halo);
    candles.push({ flame, halo, phase: rnd(0, 100), order: k / N });
  }

  // warm candle light on the snow
  const glowCanvas = document.createElement("canvas");
  glowCanvas.width = glowCanvas.height = 256;
  const gc = glowCanvas.getContext("2d");
  const gr = gc.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, "rgba(255,170,150,0.55)");
  gr.addColorStop(0.5, "rgba(255,110,140,0.22)");
  gr.addColorStop(1, "rgba(0,0,0,0)");
  gc.fillStyle = gr; gc.fillRect(0, 0, 256, 256);
  const gtex = new THREE.CanvasTexture(glowCanvas); gtex.colorSpace = THREE.SRGBColorSpace;
  const floorGlow = new THREE.Mesh(new THREE.PlaneGeometry(11, 11), new THREE.MeshBasicMaterial({
    map: gtex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  floorGlow.rotation.x = -Math.PI / 2;
  floorGlow.position.y = 0.2;
  scene.add(floorGlow);
  candles.floorGlow = floorGlow;

  // rose petals scattered inside the heart
  const petalShape = new THREE.Shape();
  petalShape.moveTo(0, 0);
  petalShape.bezierCurveTo(0.06, 0.02, 0.07, 0.09, 0, 0.12);
  petalShape.bezierCurveTo(-0.07, 0.09, -0.06, 0.02, 0, 0);
  const petalGeo = new THREE.ShapeGeometry(petalShape, 6);
  petalGeo.rotateX(-Math.PI / 2);
  const petalCount = MOBILE ? 220 : 420;
  const petals = new THREE.InstancedMesh(petalGeo, new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide }), petalCount);
  const d = new THREE.Object3D();
  const col = new THREE.Color();
  let placed = 0, guard = 0;
  while (placed < petalCount && guard++ < 20000) {
    const x = rnd(-S, S), z = rnd(-S * 0.9, S * 1.1);
    // inside-heart test using the implicit heart equation
    const u = x / (S * 0.95), v = (-(z - S * 0.18)) / (S * 0.95) + 0.05;
    const f = Math.pow(u * u + v * v - 1, 3) - u * u * v * v * v;
    if (f > 0) continue;
    if (Math.hypot(x, z) < 0.5) continue;
    d.position.set(x, 0.135 + rnd(0, 0.02), z);
    d.rotation.set(rnd(-0.25, 0.25), rnd(0, Math.PI * 2), rnd(-0.25, 0.25));
    d.scale.setScalar(rnd(0.8, 1.5));
    d.updateMatrix();
    petals.setMatrixAt(placed, d.matrix);
    petals.setColorAt(placed, col.setHSL(rnd(0.96, 1.0), rnd(0.7, 0.9), rnd(0.25, 0.42)));
    placed++;
  }
  petals.count = placed;
  petals.receiveShadow = true;
  scene.add(petals);
}

/* Dreamy out-of-focus bokeh lights in the distance */
const bokehUniforms = { uTime: { value: 0 }, uPR: { value: renderer.getPixelRatio() }, uOn: { value: 0 } };
{
  const N = MOBILE ? 90 : 160;
  const pos = new Float32Array(N * 3), rr = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const a = rnd(0, Math.PI * 2), r = rnd(16, 40);
    pos.set([Math.cos(a) * r, rnd(0.5, 12), Math.sin(a) * r], i * 3);
    rr.set([rnd(0, 6.28), rnd(0.6, 1.6), rnd(0, 1), rnd(0.15, 0.5)], i * 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aRnd", new THREE.BufferAttribute(rr, 4));
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, uniforms: bokehUniforms,
    vertexShader: `attribute vec4 aRnd; uniform float uTime; uniform float uPR; varying vec3 vC; varying float vA;
      void main(){
        vec3 p = position;
        p.y += sin(uTime*0.25 + aRnd.x) * 0.8;
        p.x += cos(uTime*0.2 + aRnd.x) * 0.6;
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_PointSize = aRnd.y * 1300.0 * uPR / -mv.z;
        vC = mix(vec3(1.0,0.45,0.6), vec3(1.0,0.75,0.45), aRnd.z);
        vA = aRnd.w * (0.65 + 0.35*sin(uTime*0.8 + aRnd.x*4.0));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uOn; varying vec3 vC; varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float disc = smoothstep(1.0, 0.82, d);
        float rim = smoothstep(0.75, 0.95, d) * disc * 0.25;
        float a = (disc * 0.3 + rim) * vA * uOn * (1.0 - d*0.4);
        gl_FragColor = vec4(vC, a * 0.38);
      }`,
  }));
  pts.frustumCulled = false;
  scene.add(pts);
}

/* ============================================================
   THE TREE
   ============================================================ */
const TREE_H = 6.3;
const BASE_Y = 0.45;
const radiusAt = (y) => Math.max(0.06, 2.45 * Math.pow(1 - (y - BASE_Y) / (TREE_H - BASE_Y), 1.08));

// trunk
{
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.2, TREE_H - 0.6, 12),
    new THREE.MeshStandardMaterial({ color: 0x3b2516, roughness: 0.95 })
  );
  trunk.position.y = (TREE_H - 0.6) / 2;
  trunk.castShadow = true;
  scene.add(trunk);
}

// one sprig of fir needles (built along +Z)
function makeSprig() {
  const parts = [];
  const twig = new THREE.CylinderGeometry(0.005, 0.01, 0.34, 4, 1, true);
  twig.rotateX(Math.PI / 2);
  twig.translate(0, 0, 0.17);
  parts.push(twig);
  const up = new THREE.Vector3(0, 1, 0);
  const steps = 11;
  for (let i = 0; i < steps; i++) {
    const z = 0.02 + (i / steps) * 0.32;
    const len = 0.11 + 0.03 * Math.sin((i / steps) * Math.PI);
    for (let k = 0; k < 3; k++) {
      const phi = k * ((Math.PI * 2) / 3) + i * 0.9;
      const dir = new THREE.Vector3(Math.cos(phi), Math.sin(phi) * 0.55 + 0.15, 0.75).normalize();
      const n = new THREE.ConeGeometry(0.008, len, 3, 1, true);
      n.translate(0, len / 2, 0);
      n.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir));
      n.translate(0, 0, z);
      parts.push(n);
    }
  }
  const merged = mergeGeometries(parts.map((g) => g.toNonIndexed()));
  // vertex colors: darker near twig, lighter at needle tips & sprig end
  const p = merged.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getY(i));
    const t = Math.min(1, r / 0.12) * 0.6 + (p.getZ(i) / 0.36) * 0.4;
    const c = 0.55 + 0.6 * t;
    col.set([c, c, c], i * 3);
  }
  merged.setAttribute("color", new THREE.BufferAttribute(col, 3));
  merged.computeVertexNormals();
  return merged;
}

const sprigGeo = makeSprig();
const sprigMat = new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.8, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.5,
});

const sprigData = [];
const branchPoints = []; // for lights
const branchTips = [];   // for ornaments
{
  const levels = MOBILE ? 34 : 46;
  const dummy = new THREE.Object3D();
  for (let l = 0; l < levels; l++) {
    const y = BASE_Y + 0.25 + (l / levels) * (TREE_H - BASE_Y - 0.55) + rnd(-0.04, 0.04);
    const R = radiusAt(y);
    const n = Math.max(4, Math.round(5 + R * 6));
    const off = rnd(0, Math.PI * 2);
    const droop = 0.3 + 0.18 * (1 - y / TREE_H);
    for (let b = 0; b < n; b++) {
      const a = off + (b / n) * Math.PI * 2 + rnd(-0.22, 0.22);
      const L = R * rnd(0.82, 1.08);
      const ox = Math.cos(a), oz = Math.sin(a);
      const steps = Math.max(3, Math.round(L / 0.085));
      for (let k = 1; k <= steps; k++) {
        const s = k / steps;
        const px = ox * s * L, pz = oz * s * L;
        const py = y + L * (-droop * s + 0.24 * s * s);
        const tangent = new THREE.Vector3(ox * L, L * (-droop + 0.48 * s), oz * L).normalize();
        const copies = s > 0.3 ? 2 : 1;
        for (let c = 0; c < copies; c++) {
          const yaw = (c === 0 ? -1 : 1) * rnd(0.25, 0.75) * (copies === 2 ? 1 : 0.3);
          const dir = tangent.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
          dummy.position.set(px, py, pz);
          dummy.up.set(0, 1, 0);
          dummy.lookAt(px + dir.x, py + dir.y + rnd(-0.1, 0.15), pz + dir.z);
          dummy.rotateZ(rnd(-0.45, 0.45));
          dummy.scale.setScalar(rnd(0.85, 1.15) * (1.05 - 0.25 * s));
          dummy.updateMatrix();
          // color variation
          const color = new THREE.Color().setHSL(rnd(0.35, 0.4), rnd(0.45, 0.65), rnd(0.085, 0.14) + s * 0.04);
          if (s > 0.65 && rnd() < 0.05) color.setRGB(0.78, 0.84, 0.9); // a touch of frost
          sprigData.push({ m: dummy.matrix.clone(), c: color, y: py });
        }
        if (s > 0.7) branchPoints.push(new THREE.Vector3(px, py, pz));
        if (k === steps) branchTips.push(new THREE.Vector3(px, py, pz));
      }
    }
  }
  // tree top spike
  for (let i = 0; i < 14; i++) {
    const y = TREE_H - 0.5 + i * 0.04;
    dummy.position.set(0, y, 0);
    dummy.lookAt(rnd(-1, 1), y + rnd(-0.2, 0.6), rnd(-1, 1));
    dummy.scale.setScalar(0.7);
    dummy.updateMatrix();
    sprigData.push({ m: dummy.matrix.clone(), c: new THREE.Color().setHSL(0.34, 0.5, 0.2), y });
  }
}

const sprigs = new THREE.InstancedMesh(sprigGeo, sprigMat, sprigData.length);
sprigData.forEach((d, i) => { sprigs.setMatrixAt(i, d.m); sprigs.setColorAt(i, d.c); });
sprigs.castShadow = true;
sprigs.receiveShadow = true;
scene.add(sprigs);

/* ============================================================
   Fairy lights
   ============================================================ */
const lightCount = MOBILE ? 260 : 420;
const fairy = [];
{
  const pts = branchPoints.slice();
  for (let i = pts.length - 1; i > 0; i--) { const j = Math.floor(rnd(0, i + 1)); [pts[i], pts[j]] = [pts[j], pts[i]]; }
  const chosen = [];
  for (const p of pts) {
    if (chosen.length >= lightCount) break;
    if (chosen.every((q) => q.distanceToSquared(p) > 0.045)) chosen.push(p);
  }
  for (const p of chosen) {
    const out = new THREE.Vector3(p.x, 0, p.z).normalize().multiplyScalar(0.05);
    const hueRoll = rnd();
    const base = hueRoll < 0.55 ? new THREE.Color(1.0, 0.64, 0.32) : hueRoll < 0.9 ? new THREE.Color(1.0, 0.32, 0.48) : new THREE.Color(1.0, 0.82, 0.72);
    fairy.push({ p: p.clone().add(out), base, phase: rnd(0, 6.28), speed: rnd(0.8, 2.4) });
  }
}
const fairyMesh = new THREE.InstancedMesh(
  new THREE.SphereGeometry(0.026, 8, 6),
  new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
  fairy.length
);
{
  const d = new THREE.Object3D();
  fairy.forEach((f, i) => { d.position.copy(f.p); d.updateMatrix(); fairyMesh.setMatrixAt(i, d.matrix); fairyMesh.setColorAt(i, new THREE.Color(0, 0, 0)); });
}
scene.add(fairyMesh);

// warm inner lights to make the tree glow from within
const innerLights = [];
for (let i = 0; i < 6; i++) {
  const y = 0.9 + i * 0.85;
  const pl = new THREE.PointLight(0xff8a78, 0, 3.2 + radiusAt(y), 1.6);
  const a = i * 2.1;
  pl.position.set(Math.cos(a) * radiusAt(y) * 0.55, y, Math.sin(a) * radiusAt(y) * 0.55);
  pl.userData.on = 0.9 + 0.2 * (6 - i) / 6;
  scene.add(pl);
  innerLights.push(pl);
}

/* ============================================================
   Hearts helpers
   ============================================================ */
function heartShape(size = 1) {
  const pts = [];
  for (let i = 0; i <= 80; i++) {
    const t = (i / 80) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push(new THREE.Vector2((x / 17) * size, (y / 17) * size));
  }
  return new THREE.Shape(pts);
}
function heartTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.translate(64, 70);
  g.shadowColor = "rgba(255,120,160,0.9)";
  g.shadowBlur = 22;
  const grd = g.createRadialGradient(-10, -14, 4, 0, 0, 50);
  grd.addColorStop(0, "#fff0f4");
  grd.addColorStop(0.45, "#ff8fb1");
  grd.addColorStop(1, "#e0335f");
  g.fillStyle = grd;
  g.beginPath();
  for (let i = 0; i <= 80; i++) {
    const t = (i / 80) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3) * 2.3;
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 2.3;
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ============================================================
   Ornaments (balls + little hearts)
   ============================================================ */
const heartOrnaments = [];
{
  const palette = [
    { color: 0x9e0f1f, metal: 0.75, rough: 0.2 },  // deep red
    { color: 0xe8a598, metal: 1.0, rough: 0.16 },  // rose gold
    { color: 0xf3bccb, metal: 0.55, rough: 0.25 }, // blush pink
    { color: 0xd9b26a, metal: 1.0, rough: 0.18 },  // champagne gold
    { color: 0xd8d9df, metal: 1.0, rough: 0.12 },  // silver
  ];
  const mats = palette.map((p) => new THREE.MeshStandardMaterial({ color: p.color, metalness: p.metal, roughness: p.rough }));
  const heartMats = [
    new THREE.MeshStandardMaterial({ color: 0xb3122e, metalness: 0.7, roughness: 0.18, emissive: 0x400010, emissiveIntensity: 0.4 }),
    new THREE.MeshStandardMaterial({ color: 0xf0a8a0, metalness: 1.0, roughness: 0.15 }),
  ];
  const capMat = new THREE.MeshStandardMaterial({ color: 0xd9a77a, metalness: 1, roughness: 0.3 });
  const ballGeo = new THREE.SphereGeometry(1, 32, 24);
  const capGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.28, 12);
  const hGeo = new THREE.ExtrudeGeometry(heartShape(1), { depth: 0.38, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.12, bevelSegments: 4, curveSegments: 24 });
  hGeo.center();

  const tips = branchTips.filter((t) => t.y > 1.0 && t.y < TREE_H - 0.9);
  for (let i = tips.length - 1; i > 0; i--) { const j = Math.floor(rnd(0, i + 1)); [tips[i], tips[j]] = [tips[j], tips[i]]; }
  const chosen = [];
  const max = MOBILE ? 45 : 65;
  for (const t of tips) {
    if (chosen.length >= max) break;
    if (chosen.every((q) => q.distanceTo(t) > 0.55)) chosen.push(t);
  }
  chosen.forEach((t, i) => {
    const r = 0.075 + 0.055 * (1 - t.y / TREE_H) + rnd(-0.01, 0.015);
    const g = new THREE.Group();
    const inward = new THREE.Vector3(t.x, 0, t.z).normalize().multiplyScalar(-0.1);
    g.position.copy(t).add(inward);
    g.position.y -= r + 0.05;
    if (i % 3 === 0) {
      const h = new THREE.Mesh(hGeo, heartMats[(i / 3) % 2 | 0]);
      h.scale.setScalar(r * 1.35);
      h.castShadow = true;
      g.add(h);
      g.lookAt(t.x * 3, g.position.y, t.z * 3);
      heartOrnaments.push({ g, phase: rnd(0, 6.28), baseY: g.rotation.y });
    } else {
      const ball = new THREE.Mesh(ballGeo, mats[i % mats.length]);
      ball.scale.setScalar(r);
      ball.castShadow = true;
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.scale.setScalar(r);
      cap.position.y = r * 1.05;
      g.add(ball, cap);
    }
    scene.add(g);
  });
}

/* ============================================================
   Heart topper (beating, glowing)
   ============================================================ */
const starGroup = new THREE.Group();
let starGlow, starLight;
{
  const geo = new THREE.ExtrudeGeometry(heartShape(0.42), { depth: 0.12, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.05, bevelSegments: 5, curveSegments: 32 });
  geo.center();
  const heart = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: 0xf5b0a6, metalness: 1, roughness: 0.18, emissive: 0xff3d6e, emissiveIntensity: 0,
  }));
  starGroup.add(heart);
  starGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture("rgba(255,225,232,1)", "rgba(255,80,130,0.35)"), color: 0xffc4d4, transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  starGlow.scale.setScalar(3.2);
  starGroup.add(starGlow);
  starLight = new THREE.PointLight(0xff7a96, 0, 7, 1.6);
  starGroup.add(starLight);
  starGroup.position.set(0, TREE_H + 0.3, 0);
  starGroup.scale.setScalar(0.001);
  scene.add(starGroup);
}

/* ============================================================
   Floating hearts drifting up into the night
   ============================================================ */
const heartUniforms = { uTime: { value: 0 }, uPR: { value: renderer.getPixelRatio() }, uMap: { value: heartTexture() }, uOn: { value: 0 } };
{
  const N = MOBILE ? 50 : 90;
  const pos = new Float32Array(N * 3), rr = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = rnd(0, Math.PI * 2), r = rnd(1.2, 8);
    pos.set([Math.cos(a) * r, rnd(0, 11), Math.sin(a) * r], i * 3);
    rr.set([rnd(0.18, 0.4), rnd(0, 6.28), rnd(0.6, 1.4)], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aRnd", new THREE.BufferAttribute(rr, 3));
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: heartUniforms,
    vertexShader: `attribute vec3 aRnd; uniform float uTime; uniform float uPR; varying float vA;
      void main(){
        vec3 p = position;
        p.y = mod(p.y + uTime * aRnd.x, 11.0);
        p.x += sin(uTime*0.7 + aRnd.y) * 0.5;
        p.z += cos(uTime*0.5 + aRnd.y) * 0.4;
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_PointSize = aRnd.z * 190.0 * uPR / -mv.z;
        vA = smoothstep(0.0, 1.5, p.y) * smoothstep(11.0, 7.0, p.y) * (0.55 + 0.45*sin(uTime*2.0 + aRnd.y*3.0));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uMap; uniform float uOn; varying float vA;
      void main(){ vec4 c = texture2D(uMap, vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y)); gl_FragColor = vec4(c.rgb, c.a * vA * uOn * 0.85); }`,
  }));
  pts.frustumCulled = false;
  scene.add(pts);
}

/* ============================================================
   Love letters: envelopes hanging all around the tree
   ============================================================ */
const MESSAGES = window.MESSAGES || ["Merry Christmas"];
const envelopes = [];
{
  const W = 0.44, H = 0.3;
  const paperMat = new THREE.MeshStandardMaterial({ color: 0xf8ece3, roughness: 0.75, emissive: 0xffd9cc, emissiveIntensity: 0.12 });
  const flapMat = new THREE.MeshStandardMaterial({ color: 0xf0d6ca, roughness: 0.75, emissive: 0xffd0c0, emissiveIntensity: 0.1, side: THREE.DoubleSide });
  const pocketMat = new THREE.MeshStandardMaterial({ color: 0xf4e1d6, roughness: 0.75, emissive: 0xffd0c0, emissiveIntensity: 0.1, side: THREE.DoubleSide });
  const stringMat = new THREE.MeshStandardMaterial({ color: 0xd9a77a, metalness: 1, roughness: 0.35 });
  const haloTex = glowTexture("rgba(255,235,225,0.9)", "rgba(255,120,160,0.28)");

  const bodyGeo = new THREE.BoxGeometry(W, H, 0.025);
  const flapShape = new THREE.Shape([new THREE.Vector2(-W / 2, H / 2), new THREE.Vector2(W / 2, H / 2), new THREE.Vector2(0, -H * 0.08)]);
  const flapGeo = new THREE.ShapeGeometry(flapShape);
  const pocketShape = new THREE.Shape([
    new THREE.Vector2(-W / 2, -H / 2), new THREE.Vector2(W / 2, -H / 2), new THREE.Vector2(W / 2, H / 2 - 0.01),
    new THREE.Vector2(0, -H * 0.02), new THREE.Vector2(-W / 2, H / 2 - 0.01),
  ]);
  const pocketGeo = new THREE.ShapeGeometry(pocketShape);
  const sealGeo = new THREE.ExtrudeGeometry(heartShape(0.06), { depth: 0.012, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3 });
  sealGeo.center();
  const stringGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.32, 6);

  const n = MESSAGES.length;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1.35 + (n === 1 ? 1.5 : (i / (n - 1)) * 3.5);
    const a = i * golden * 1.0 + 0.6;
    const r = radiusAt(y) * 0.98 + 0.12;
    const g = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, paperMat);
    const pocket = new THREE.Mesh(pocketGeo, pocketMat); pocket.position.z = 0.0135;
    const flap = new THREE.Mesh(flapGeo, flapMat); flap.position.z = 0.015;
    const seal = new THREE.Mesh(sealGeo, new THREE.MeshStandardMaterial({ color: 0xa3122a, metalness: 0.35, roughness: 0.35, emissive: 0x5a0010, emissiveIntensity: 0.5 }));
    seal.position.set(0, -H * 0.06, 0.03);
    const str = new THREE.Mesh(stringGeo, stringMat); str.position.y = H / 2 + 0.16;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(1.1);
    halo.position.z = -0.05;
    [body, pocket, flap, seal, str].forEach((m) => { m.castShadow = true; m.userData.envIndex = i; });
    g.add(halo, body, pocket, flap, seal, str);
    g.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    g.lookAt(Math.cos(a) * r * 3, y, Math.sin(a) * r * 3);
    g.userData.baseRot = g.rotation.clone();
    g.scale.setScalar(0.001);
    scene.add(g);
    envelopes.push({ g, seal, halo, opened: false, phase: rnd(0, 6.28), angle: a, hover: 0, index: i });
  }
}

/* ============================================================
   Gifts under the tree
   ============================================================ */
function gift(w, h, d, color, ribbon, x, z, rotY) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05 }));
  box.position.y = h / 2;
  const rm = new THREE.MeshStandardMaterial({ color: ribbon, roughness: 0.3, metalness: 0.6 });
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.012, h + 0.012, 0.07), rm); r1.position.y = h / 2;
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, h + 0.012, d + 0.012), rm); r2.position.y = h / 2;
  const bowGeo = new THREE.TorusGeometry(0.07, 0.022, 8, 20);
  const b1 = new THREE.Mesh(bowGeo, rm); b1.position.set(-0.06, h + 0.05, 0); b1.rotation.set(0, Math.PI / 2, 0.6);
  const b2 = new THREE.Mesh(bowGeo, rm); b2.position.set(0.06, h + 0.05, 0); b2.rotation.set(0, Math.PI / 2, -0.6);
  b1.rotation.order = b2.rotation.order = "YXZ";
  b1.rotation.set(0.6, 0, 0); b1.position.set(0, h + 0.05, -0.06);
  b2.rotation.set(-0.6, 0, 0); b2.position.set(0, h + 0.05, 0.06);
  b1.rotateY(Math.PI / 2); b2.rotateY(Math.PI / 2);
  g.add(box, r1, r2, b1, b2);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.position.set(x, 0.12, z);
  g.rotation.y = rotY;
  scene.add(g);
}
gift(0.7, 0.5, 0.6, 0x8c1022, 0xe0b45a, 1.35, 1.0, 0.4);
gift(0.45, 0.38, 0.45, 0xf2efe6, 0xa8182a, 0.75, 1.65, -0.3);
gift(0.55, 0.7, 0.5, 0x0f4a34, 0xe0b45a, -1.2, 1.25, 0.2);
gift(0.4, 0.3, 0.55, 0xd8b25e, 0x8c1022, -0.45, 1.85, 0.9);
gift(0.6, 0.42, 0.6, 0x1b2a5e, 0xd7d9e0, -1.75, 0.2, -0.5);
gift(0.38, 0.55, 0.38, 0xa8182a, 0xf5f1e8, 1.8, -0.3, 0.7);

/* ============================================================
   Falling snow (GPU animated)
   ============================================================ */
const snowUniforms = { uTime: { value: 0 }, uPR: { value: renderer.getPixelRatio() } };
{
  const N = MOBILE ? 3000 : 6500;
  const pos = new Float32Array(N * 3), rnds = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos.set([rnd(-22, 22), rnd(0, 18), rnd(-22, 22)], i * 3);
    rnds.set([rnd(0.4, 1.0), rnd(0, 6.28), rnd(0.5, 1.6)], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aRnd", new THREE.BufferAttribute(rnds, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: snowUniforms,
    vertexShader: `attribute vec3 aRnd; uniform float uTime; uniform float uPR; varying float vA;
      void main(){
        vec3 p = position;
        p.y = mod(p.y - uTime * 0.55 * aRnd.x, 18.0);
        p.x += sin(uTime*0.6*aRnd.x + aRnd.y) * 0.45;
        p.z += cos(uTime*0.5*aRnd.x + aRnd.y) * 0.35;
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_PointSize = aRnd.z * 22.0 * uPR / -mv.z;
        vA = smoothstep(40.0, 6.0, -mv.z) * 0.9;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.1,d)*vA; gl_FragColor = vec4(0.95,0.97,1.0,a); }`,
  });
  const snow = new THREE.Points(g, m);
  snow.frustumCulled = false;
  scene.add(snow);
}

/* ============================================================
   Wish bursts: a heart made of sparks
   ============================================================ */
const bursts = [];
const sparkTex = glowTexture("rgba(255,240,245,1)", "rgba(255,110,150,0.45)");
function makeWish() {
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const N = 260;
  const pos = new Float32Array(N * 3);
  const vel = [];
  for (let i = 0; i < N; i++) {
    if (i < 180) {
      const t = (i / 180) * Math.PI * 2;
      const hx = (16 * Math.pow(Math.sin(t), 3)) / 16;
      const hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16;
      vel.push(right.clone().multiplyScalar(hx * 1.9).add(up.clone().multiplyScalar(hy * 1.9 + 0.3)));
    } else {
      const th = rnd(0, Math.PI * 2), ph = Math.acos(rnd(-1, 1)), sp = rnd(0.3, 1.2);
      vel.push(new THREE.Vector3(Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp, Math.sin(ph) * Math.sin(th) * sp));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ map: sparkTex, size: 0.16, color: 0xffb3c8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(g, m);
  pts.position.copy(starGroup.position);
  pts.frustumCulled = false;
  scene.add(pts);
  bursts.push({ pts, vel, life: 0 });
  starFlash = 1.5;
}
let starFlash = 0;

/* ============================================================
   Post-processing (bloom)
   ============================================================ */
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.95, 0.55, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});

/* ============================================================
   UI: letters, wishes, hint, music
   ============================================================ */
if (window.TITLE) document.getElementById("title").textContent = window.TITLE;
const $ = (id) => document.getElementById(id);
$("greeting").textContent = window.GREETING || "My Love,";
$("signature").textContent = window.SIGNATURE || "Forever ❤";

let openedCount = 0;
let letterOpen = false;
function updateCounter() { $("wishes").textContent = `Letters found: ${openedCount} / ${MESSAGES.length}`; }

function showToast(text) {
  const t = $("toast");
  t.textContent = text;
  t.classList.remove("show"); void t.offsetWidth; t.classList.add("show");
}

function openLetter(i) {
  const env = envelopes[i];
  letterOpen = true;
  controls.autoRotate = false;
  $("letterNum").textContent = `Letter ${i + 1} of ${MESSAGES.length}`;
  $("letterText").textContent = MESSAGES[i];
  const wrap = $("letter");
  wrap.classList.remove("open", "closing");
  wrap.classList.add("visible");
  void wrap.offsetWidth;
  wrap.classList.add("open");
  letterSound();
  if (!env.opened) {
    env.opened = true;
    openedCount++;
    env.seal.material.color.set(0xd9a77a);
    env.seal.material.emissive.set(0x3a2410);
    env.seal.material.metalness = 1;
    updateCounter();
  }
}
function closeLetter() {
  if (!letterOpen) return;
  const wrap = $("letter");
  wrap.classList.add("closing");
  setTimeout(() => {
    wrap.classList.remove("visible", "open", "closing");
    letterOpen = false;
    controls.autoRotate = true;
    if (openedCount === MESSAGES.length && !window.__allFound) {
      window.__allFound = true;
      makeWish();
      showToast(window.FINALE || "You found every letter. I love you ❤");
      wishSound();
    }
  }, 500);
}
$("closeLetter").addEventListener("click", (e) => { e.stopPropagation(); closeLetter(); });
$("letter").addEventListener("click", (e) => { if (e.target.id === "letter") closeLetter(); });
addEventListener("keydown", (e) => { if (e.key === "Escape") closeLetter(); });

// picking envelopes
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const envMeshes = [];
envelopes.forEach((e) => e.g.traverse((o) => { if (o.isMesh) envMeshes.push(o); }));
function pickEnvelope(x, y) {
  pointer.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(envMeshes, false);
  for (const h of hits) {
    const env = envelopes[h.object.userData.envIndex];
    // only envelopes on the side of the tree facing us
    const out = new THREE.Vector3(Math.cos(env.angle), 0, Math.sin(env.angle));
    const toCam = camera.position.clone().sub(env.g.position).setY(0).normalize();
    if (out.dot(toCam) > 0.05) return env;
  }
  return null;
}
let hovered = null;
renderer.domElement.addEventListener("pointermove", (e) => {
  if (!introDone) return;
  hovered = pickEnvelope(e.clientX, e.clientY);
  renderer.domElement.style.cursor = hovered ? "pointer" : "grab";
});

let downPos = null;
renderer.domElement.addEventListener("pointerdown", (e) => { downPos = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener("pointerup", (e) => {
  if (!downPos || !introDone || letterOpen) return;
  if (Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]) > 8) return; // was a drag
  const env = pickEnvelope(e.clientX, e.clientY);
  if (env) { openLetter(env.index); return; }
  makeWish();
  showToast(window.WISH_TEXT || "Your wish for us has been sent ❤");
  wishSound();
});

/* ---- Audio: reverb, original music-box love song, harp sparkle on click ---- */
let ac = null, master = null, sfx = null, playing = false, loopT = null;

// If you put your own song in the folder as "music.mp3", it is played instead of the melody.
const songFile = new Audio();
let hasFile = false;
songFile.loop = true;
songFile.volume = 0.85;
songFile.addEventListener("canplaythrough", () => { hasFile = true; }, { once: true });
songFile.src = window.SONG_FILE || "music.mp3";
songFile.load();

function nf(n) {
  const m = n.match(/^([A-G])(b|#)?(\d)$/);
  const semis = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
  return 440 * Math.pow(2, (12 * (+m[3] + 1) + semis - 69) / 12);
}
function ensureAudio() {
  if (!ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const len = ac.sampleRate * 3;
    const ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    const rev = ac.createConvolver(); rev.buffer = ir;
    const wet = ac.createGain(); wet.gain.value = 0.42;
    rev.connect(wet).connect(ac.destination);
    master = ac.createGain(); master.gain.value = 0;
    master.connect(ac.destination); master.connect(rev);
    sfx = ac.createGain(); sfx.gain.value = 0.32;
    sfx.connect(ac.destination); sfx.connect(rev);
  }
  ac.resume();
}

// music-box tine
function tine(freq, when, vol = 1, dest = master) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(0.4 * vol, when + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 2.4);
  g.connect(dest);
  [[1, 1], [2, 0.28], [4.03, 0.09], [6.2, 0.03]].forEach(([mul, v]) => {
    const o = ac.createOscillator(), og = ac.createGain();
    o.type = "sine"; o.frequency.value = freq * mul; og.gain.value = v;
    o.connect(og).connect(g); o.start(when); o.stop(when + 2.5);
  });
}
// soft warm pad
function pad(notes, when, dur) {
  const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(0.05, when + 0.6);
  g.gain.linearRampToValueAtTime(0.0001, when + dur + 0.4);
  lp.connect(g).connect(master);
  notes.forEach((n) => {
    [-4, 4].forEach((det) => {
      const o = ac.createOscillator(); o.type = "triangle"; o.frequency.value = nf(n); o.detune.value = det;
      o.connect(lp); o.start(when); o.stop(when + dur + 0.5);
    });
  });
}

// An original waltz in F major ("For You")
const MELODY = [
  ["A4",2],["C5",1], ["F5",2],["E5",1], ["D5",2],["C5",1], ["A4",3],
  ["Bb4",2],["D5",1], ["G5",2],["F5",1], ["E5",2],["D5",1], ["C5",3],
  ["A4",2],["C5",1], ["F5",2],["A5",1], ["G5",2],["F5",1], ["D5",3],
  ["Bb4",2],["D5",1], ["C5",2],["E5",1], ["F5",3], ["F5",3],
];
const PROG = ["F","F","Bb","F", "Bb","C","C","F", "F","Dm","Bb","Gm", "Gm","C","F","F"];
const CH = { F: ["F3","A3","C4"], Bb: ["F3","Bb3","D4"], C: ["E3","G3","C4"], Dm: ["F3","A3","D4"], Gm: ["G3","Bb3","D4"] };
const BASS = { F: "F2", Bb: "Bb2", C: "C3", Dm: "D3", Gm: "G2" };
const BEAT = 0.46;

function playSong() {
  let t = ac.currentTime + 0.15;
  const start = t;
  PROG.forEach((c, bar) => {
    const bt = start + bar * 3 * BEAT;
    tine(nf(BASS[c]) * 2, bt, 0.35);
    tine(nf(CH[c][1]) * 2, bt + BEAT, 0.12);
    tine(nf(CH[c][2]) * 2, bt + 2 * BEAT, 0.12);
    pad(CH[c], bt, 3 * BEAT);
  });
  for (const [n, b] of MELODY) { tine(nf(n), t, 0.9); t += b * BEAT; }
  const total = PROG.length * 3 * BEAT;
  loopT = setTimeout(() => playing && playSong(), total * 1000);
}

// harp-like glissando + shimmer when you make a wish
function pluck(freq, when, vol) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(vol, when + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 1.6);
  const lp = ac.createBiquadFilter(); lp.type = "lowpass";
  lp.frequency.setValueAtTime(freq * 6, when);
  lp.frequency.exponentialRampToValueAtTime(freq * 1.5, when + 0.8);
  lp.connect(g).connect(sfx);
  [["triangle", 1, 1], ["sine", 2, 0.35]].forEach(([type, mul, v]) => {
    const o = ac.createOscillator(), og = ac.createGain();
    o.type = type; o.frequency.value = freq * mul; og.gain.value = v;
    o.connect(og).connect(lp); o.start(when); o.stop(when + 1.7);
  });
}
function wishSound() {
  ensureAudio();
  const now = ac.currentTime;
  ["F5","A5","C6","E6","F6","A6","C7"].forEach((n, i) => pluck(nf(n), now + i * 0.06, 0.5 - i * 0.04));
  tine(nf("F7"), now + 0.48, 0.25, sfx);
  tine(nf("C7"), now + 0.62, 0.18, sfx);
}

// soft paper rustle + tender chime when a letter opens
function letterSound() {
  ensureAudio();
  const now = ac.currentTime;
  const len = ac.sampleRate * 0.5;
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(Math.sin((i / len) * Math.PI), 2);
  const src = ac.createBufferSource(); src.buffer = buf;
  const bp = ac.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 3200; bp.Q.value = 0.7;
  const g = ac.createGain(); g.gain.value = 0.25;
  src.connect(bp).connect(g).connect(sfx); src.start(now + 0.05);
  ["C6","E6","G6","C7"].forEach((n, i) => tine(nf(n), now + 0.7 + i * 0.16, 0.45 - i * 0.06, sfx));
}

$("musicBtn").addEventListener("click", () => {
  ensureAudio();
  playing = !playing;
  if (playing) {
    if (hasFile) songFile.play().catch(() => {});
    else { master.gain.setValueAtTime(0.22, ac.currentTime); playSong(); }
    $("musicBtn").textContent = "❚❚  Pause our song";
  } else {
    songFile.pause();
    clearTimeout(loopT);
    if (master) master.gain.setValueAtTime(0, ac.currentTime);
    $("musicBtn").textContent = "♪  Play our song";
  }
});

/* ============================================================
   Animation loop
   ============================================================ */
const clock = new THREE.Clock();
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const startPos = camera.position.clone();
const endPos = new THREE.Vector3(Math.sin(0.5) * END_DIST, 2.9, Math.cos(0.5) * END_DIST);
let introDone = false;
let uiStage = 0;
const tmpColor = new THREE.Color();

const LIGHTS_START = 2.2, LIGHTS_DUR = 3.0, STAR_T = 5.4, INTRO_T = 7.0;

function animate() {
  const t = clock.getElapsedTime();
  const dt = Math.min(clock.getDelta ? 0.016 : 0.016, 0.05);

  starUniforms.uTime.value = t;
  glintUniforms.uTime.value = t;
  snowUniforms.uTime.value = t;
  heartUniforms.uTime.value = t;
  bokehUniforms.uTime.value = t;
  bokehUniforms.uOn.value = THREE.MathUtils.clamp((t - 0.5) / 4, 0, 1);
  {
    const cStart = 4.6, cDur = 2.2;
    for (const c of candles) {
      const on = THREE.MathUtils.clamp((t - cStart - c.order * cDur) * 2.5, 0, 1);
      const fl = 0.82 + 0.1 * Math.sin(t * 9 + c.phase) + 0.08 * Math.sin(t * 23.7 + c.phase * 2);
      c.flame.material.opacity = on * fl;
      c.flame.scale.set(0.19 * fl, 0.33 * (0.9 + 0.2 * fl), 1);
      c.halo.material.opacity = on * fl * 0.55;
    }
    candles.floorGlow.material.opacity = THREE.MathUtils.clamp((t - cStart) / (cDur + 1), 0, 1) * (0.9 + 0.05 * Math.sin(t * 5));
  }
  heartUniforms.uOn.value = THREE.MathUtils.clamp((t - 6.0) / 3, 0, 1);
  envelopes.forEach((e, i) => {
    const appear = THREE.MathUtils.clamp((t - (STAR_T + 1.2) - i * 0.15) * 2, 0, 1);
    e.hover += ((hovered === e ? 1 : 0) - e.hover) * 0.15;
    e.g.scale.setScalar(Math.max(0.001, ease(appear) * (1 + e.hover * 0.25)));
    e.g.rotation.copy(e.g.userData.baseRot);
    e.g.rotateZ(Math.sin(t * 1.3 + e.phase) * 0.08);
    e.g.rotateX(Math.sin(t * 0.9 + e.phase) * 0.06);
    const pulse = e.opened ? 0.18 : 0.55 + 0.35 * Math.sin(t * 2.4 + e.phase);
    e.halo.material.opacity = appear * (pulse + e.hover * 0.5);
  });
  heartOrnaments.forEach((h) => { h.g.rotation.y = h.baseY + Math.sin(t * 0.9 + h.phase) * 0.35; });

  // cinematic intro camera
  if (!introDone) {
    const k = ease(Math.min(t / INTRO_T, 1));
    const ang = 0.5 - (1 - k) * 0.9;
    const dist = THREE.MathUtils.lerp(startPos.length(), END_DIST, k);
    camera.position.set(Math.sin(ang) * dist, THREE.MathUtils.lerp(startPos.y, endPos.y, k), Math.cos(ang) * dist);
    camera.lookAt(TARGET);
    if (t >= INTRO_T) { introDone = true; controls.enabled = true; controls.autoRotate = true; }
  } else {
    controls.update();
  }

  // fairy lights turn on bottom -> top, then twinkle
  for (let i = 0; i < fairy.length; i++) {
    const f = fairy[i];
    const onAt = LIGHTS_START + (f.p.y / TREE_H) * LIGHTS_DUR;
    const on = THREE.MathUtils.clamp((t - onAt) * 3, 0, 1);
    const tw = 0.7 + 0.3 * Math.sin(t * f.speed + f.phase);
    tmpColor.copy(f.base).multiplyScalar(on * tw * 5.0);
    fairyMesh.setColorAt(i, tmpColor);
  }
  fairyMesh.instanceColor.needsUpdate = true;

  innerLights.forEach((pl) => {
    const onAt = LIGHTS_START + (pl.position.y / TREE_H) * LIGHTS_DUR;
    const on = THREE.MathUtils.clamp((t - onAt) * 1.5, 0, 1);
    pl.intensity = on * pl.userData.on * (4.0 + 0.4 * Math.sin(t * 2 + pl.position.y));
  });

  // star appears, rotates & breathes
  const s = THREE.MathUtils.clamp((t - STAR_T) / 1.4, 0, 1);
  const pop = s < 1 ? ease(s) * (1 + Math.sin(s * Math.PI) * 0.25) : 1;
  const ph = (t * 1.15) % 1;
  const beat = 1 + 0.08 * Math.exp(-ph * 14) + 0.05 * Math.exp(-Math.max(0, ph - 0.18) * 14) * (ph > 0.18 ? 1 : 0);
  starGroup.scale.setScalar(Math.max(pop * beat, 0.001));
  starGroup.rotation.y = Math.sin(t * 0.7) * 0.55;
  starFlash *= 0.965;
  const breathe = 0.85 + 0.15 * Math.sin(t * 2.1);
  starGroup.children[0].material.emissiveIntensity = s * (1.6 + starFlash * 2.5) * breathe;
  starGlow.material.opacity = s * Math.min(1, 0.75 * breathe + starFlash * 0.4);
  starGlow.scale.setScalar(3.2 + starFlash * 2.5);
  starLight.intensity = s * (3 + starFlash * 6);

  // wish bursts
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i];
    b.life += 0.016;
    const arr = b.pts.geometry.attributes.position.array;
    for (let j = 0; j < b.vel.length; j++) {
      const v = b.vel[j];
      v.y -= 0.016 * 0.9; v.multiplyScalar(0.985);
      arr[j * 3] += v.x * 0.016; arr[j * 3 + 1] += v.y * 0.016; arr[j * 3 + 2] += v.z * 0.016;
    }
    b.pts.geometry.attributes.position.needsUpdate = true;
    b.pts.material.opacity = Math.max(0, 1 - b.life / 3);
    if (b.life > 3) { scene.remove(b.pts); b.pts.geometry.dispose(); b.pts.material.dispose(); bursts.splice(i, 1); }
  }

  // UI timeline
  if (uiStage === 0 && t > 0.3) { $("loader").classList.add("hide"); uiStage = 1; }
  if (uiStage === 1 && t > STAR_T + 1.0) { $("title").classList.add("show"); uiStage = 2; }
  if (uiStage === 2 && t > STAR_T + 2.6) { updateCounter(); $("wishes").classList.add("show"); uiStage = 3; }
  if (uiStage === 3 && t > INTRO_T + 2.5) { $("hint").classList.add("show"); uiStage = 4; }

  composer.render();
  requestAnimationFrame(animate);
}
animate();
