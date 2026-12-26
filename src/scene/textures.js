import * as THREE from 'three';

/**
 * Deterministic PRNG for organic splatters, tire treads, and grit.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Soft neutral automotive studio PMREM environment for physically accurate
 * metallic rims, calipers, grilles, rubber, and diffuse bounce.
 * (The signature razor-sharp white hexagonal LED ceiling reflection is rendered
 * analytically per-pixel in GLSL with fwidth() anti-aliasing for 4K vector crispness!)
 */
export function createStudioPMREM(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x16181c);

  // Overhead crisp neutral softbox panels for clean satin-alloy rim & caliper reflections
  const panelGeo = new THREE.PlaneGeometry(14, 14);
  const topPanel = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
  );
  topPanel.position.set(0, 7.5, 0);
  topPanel.rotation.x = Math.PI / 2;
  envScene.add(topPanel);

  // Subtle side cyclorama fill cards so 5-spoke alloys catch bright metallic edge glints
  const sideGeo = new THREE.PlaneGeometry(18, 4.2);
  const sideMat = new THREE.MeshBasicMaterial({ color: 0xd8dce0, side: THREE.DoubleSide });
  for (const [x, z, ry] of [
    [9, 0, -Math.PI / 2],
    [-9, 0, Math.PI / 2],
    [0, 9, Math.PI],
    [0, -9, 0],
  ]) {
    const m = new THREE.Mesh(sideGeo, sideMat);
    m.position.set(x, 1.4, z);
    m.rotation.y = ry;
    envScene.add(m);
  }

  // Soft studio floor bounce
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshBasicMaterial({ color: 0x3b3e44, side: THREE.DoubleSide })
  );
  floor.position.set(0, -3.5, 0);
  floor.rotation.x = -Math.PI / 2;
  envScene.add(floor);

  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  panelGeo.dispose();
  sideGeo.dispose();

  return {
    pmremEnv: rt.texture,
    dispose() {
      rt.dispose();
    },
  };
}

/**
 * High-detail procedural cross-drilled & radially brushed steel brake rotor texture.
 */
export function createBrakeRotorTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Outer brushed steel braking disc
  const discGrad = ctx.createRadialGradient(cx, cy, size * 0.22, cx, cy, size * 0.49);
  discGrad.addColorStop(0, '#5a5f66');
  discGrad.addColorStop(0.2, '#b8bec6');
  discGrad.addColorStop(0.55, '#9ea4ad');
  discGrad.addColorStop(0.88, '#c2c8d0');
  discGrad.addColorStop(1, '#585d64');
  ctx.fillStyle = discGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.49, 0, Math.PI * 2);
  ctx.fill();

  // Concentric metallic lathe wear grooves
  for (let r = size * 0.26; r < size * 0.48; r += 2.2) {
    ctx.strokeStyle = r % 4.4 < 2.2 ? 'rgba(255,255,255,0.16)' : 'rgba(20,24,28,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Curved cross-drilled cooling holes (10 radial arcs x 3 holes)
  ctx.fillStyle = '#181a1d';
  for (let i = 0; i < 10; i++) {
    const baseAngle = (i / 10) * Math.PI * 2;
    for (let j = 0; j < 3; j++) {
      const r = size * (0.31 + j * 0.068);
      const ang = baseAngle + j * 0.14;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, 4.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Dark anodized aluminum center rotor hat
  const hatGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.24);
  hatGrad.addColorStop(0, '#1c1e22');
  hatGrad.addColorStop(0.75, '#2b2e34');
  hatGrad.addColorStop(1, '#121316');
  ctx.fillStyle = hatGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.24, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Fine organic gritty mud splatter texture for the "Пачкайте смело" headline letters
 * (thousands of irregular micro-specks & dried clay flakes, matching frame_00_01_3.png).
 */
export function createHeadlineMudDataUrl() {
  const w = 1120;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(9917);

  ctx.fillStyle = '#141210';
  ctx.fillRect(0, 0, w, h);

  const darkSoil = ['#2c1f11', '#3d2b17', '#4e381e', '#1e150c'];
  const midClay = ['#6e5330', '#87683e', '#9c7b4c', '#5c4424'];
  const drySilt = ['#b49566', '#c6a877', '#9f8255'];

  // Organic irregular smudge patches (clustered lower-to-mid like real splash spray)
  for (let i = 0; i < 620; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 1.5 + Math.pow(rng(), 2.2) * 14;
    ctx.fillStyle = darkSoil[Math.floor(rng() * darkSoil.length)];
    ctx.globalAlpha = 0.25 + rng() * 0.45;
    ctx.beginPath();
    ctx.ellipse(x, y, r * (0.7 + rng() * 1.1), r * (0.45 + rng() * 0.8), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Thousands of fine sharp clay splatters
  for (let i = 0; i < 4200; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 0.6 + Math.pow(rng(), 2.6) * 6.5;
    ctx.fillStyle = midClay[Math.floor(rng() * midClay.length)];
    ctx.globalAlpha = 0.35 + rng() * 0.6;
    ctx.beginPath();
    ctx.ellipse(x, y, r * (0.6 + rng() * 1.4), r * (0.5 + rng() * 0.8), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp fine dry silt flecks for high-res grit
  for (let i = 0; i < 5400; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const s = 0.7 + Math.pow(rng(), 2.8) * 3.4;
    ctx.fillStyle = drySilt[Math.floor(rng() * drySilt.length)];
    ctx.globalAlpha = 0.3 + rng() * 0.65;
    ctx.fillRect(x, y, s, s * (0.6 + rng() * 0.9));
  }

  ctx.globalAlpha = 1;
  return canvas.toDataURL('image/png');
}

/**
 * Crisp realistic studio floor mud splashes directly beneath & around the Mustang tires.
 */
export function createFloorMudTexture() {
  const w = 1536;
  const h = 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(7739);

  ctx.clearRect(0, 0, w, h);

  // Soft layered studio-floor muddy puddle washes directly beneath tires & rocker panels
  const stains = [
    [w * 0.27, h * 0.50, 320, 128, 0.34],
    [w * 0.72, h * 0.50, 310, 122, 0.30],
    [w * 0.49, h * 0.50, 440, 145, 0.24],
    [w * 0.22, h * 0.58, 240, 108, 0.24],
    [w * 0.62, h * 0.56, 260, 102, 0.20],
  ];
  for (const [px, py, rx, ry, alpha] of stains) {
    const g = ctx.createRadialGradient(px, py, 6, px, py, rx);
    g.addColorStop(0, `rgba(112, 79, 39, ${alpha})`);
    g.addColorStop(0.45, `rgba(136, 99, 53, ${alpha * 0.58})`);
    g.addColorStop(0.80, `rgba(154, 118, 70, ${alpha * 0.20})`);
    g.addColorStop(1, 'rgba(154, 118, 70, 0)');
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Organic soft mud smudges (blurred-edge spray patches, never sharp polka-dots!)
  const washes = ['#74532a', '#8c6637', '#a67f4d', '#5d411f'];
  for (let i = 0; i < 420; i++) {
    const x = w * (0.04 + rng() * 0.92);
    const yOff = (rng() + rng() + rng() - 1.5) * 0.32;
    const y = h * (0.50 + yOff);
    const dist = Math.abs(yOff) * 2.5;
    if (rng() < dist * 0.52) continue;
    const r = 8 + Math.pow(rng(), 2.0) * 34;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const col = washes[Math.floor(rng() * washes.length)];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rng() * Math.PI);
    ctx.scale(1.4 + rng() * 0.9, 0.45 + rng() * 0.35);
    g.addColorStop(0, col);
    g.addColorStop(0.55, col + '66');
    g.addColorStop(1, col + '00');
    ctx.globalAlpha = 0.14 + rng() * 0.22;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Ultra-fine realistic gritty spray mist & micro-droplets
  const drops = ['#543a1c', '#725027', '#906938', '#ad8651', '#3b2812'];
  for (let i = 0; i < 9500; i++) {
    const x = w * (0.03 + rng() * 0.94);
    const yOff = (rng() + rng() + rng() - 1.5) * 0.38;
    const y = h * (0.50 + yOff);
    const dist = Math.abs(yOff) * 2.3;
    if (rng() < dist * 0.56) continue;

    const r = 0.45 + Math.pow(rng(), 3.2) * (3.2 * (1 - dist * 0.35));
    ctx.fillStyle = drops[Math.floor(rng() * drops.length)];
    ctx.globalAlpha = 0.22 + rng() * 0.52;
    ctx.beginPath();
    ctx.ellipse(x, y, r * (0.9 + rng() * 0.9), r * (0.55 + rng() * 0.7), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Repeatable vertical sport-tire tread PNG data URL for the pure-white "Сделано на Щётовке" Works scene.
 */
export function createTireTrackDataUrl() {
  const w = 160;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(4109);

  ctx.clearRect(0, 0, w, h);
  const pitch = 20;
  ctx.fillStyle = '#141517';

  for (let y = 0; y < h; y += pitch) {
    ctx.beginPath();
    ctx.moveTo(8, y + 2);
    ctx.lineTo(46, y + 6);
    ctx.lineTo(46, y + 16);
    ctx.lineTo(8, y + 11);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(54, y + 2);
    ctx.lineTo(75, y + 0.5);
    ctx.lineTo(75, y + 14);
    ctx.lineTo(54, y + 16);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(85, y + 7);
    ctx.lineTo(106, y + 9);
    ctx.lineTo(106, y + 19.5);
    ctx.lineTo(85, y + 17.5);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(114, y + 6);
    ctx.lineTo(152, y + 2);
    ctx.lineTo(152, y + 11);
    ctx.lineTo(114, y + 16);
    ctx.closePath();
    ctx.fill();
  }

  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 360; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 0.6 + rng() * 1.6;
    ctx.fillStyle = `rgba(0,0,0,${0.12 + rng() * 0.24})`;
    ctx.fillRect(x, y, r, r * 1.3);
  }
  ctx.globalCompositeOperation = 'source-over';
  return canvas.toDataURL('image/png');
}

/**
 * Crisp sport-tire tread texture for the twin parallel tracks behind the rear wheels.
 */
export function createTireTrackTexture() {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(3105);

  ctx.clearRect(0, 0, w, h);

  const pitch = 32;
  ctx.fillStyle = '#151618';

  for (let y = 0; y < h; y += pitch) {
    ctx.beginPath();
    ctx.moveTo(14, y + 3);
    ctx.lineTo(74, y + 10);
    ctx.lineTo(74, y + 25);
    ctx.lineTo(14, y + 18);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(86, y + 4);
    ctx.lineTo(120, y + 1);
    ctx.lineTo(120, y + 22);
    ctx.lineTo(86, y + 25);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(136, y + 11);
    ctx.lineTo(170, y + 14);
    ctx.lineTo(170, y + 31);
    ctx.lineTo(136, y + 28);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(182, y + 10);
    ctx.lineTo(242, y + 3);
    ctx.lineTo(242, y + 18);
    ctx.lineTo(182, y + 25);
    ctx.closePath();
    ctx.fill();
  }

  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 650; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 0.8 + rng() * 2.2;
    ctx.fillStyle = `rgba(0,0,0,${0.12 + rng() * 0.24})`;
    ctx.fillRect(x, y, r, r * 1.4);
  }
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 7.5);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Velvety multi-layered studio ambient-occlusion contact shadow grounded beneath
 * the Mustang chassis & 4 tires (replaces jagged low-res shadow-map silhouettes).
 */
export function createContactShadowTexture() {
  const w = 1024;
  const h = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, w, h);

  const drawOval = (cx, cy, rx, ry, alpha) => {
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    g.addColorStop(0, `rgba(10, 11, 13, ${alpha})`);
    g.addColorStop(0.42, `rgba(10, 11, 13, ${alpha * 0.62})`);
    g.addColorStop(0.76, `rgba(10, 11, 13, ${alpha * 0.18})`);
    g.addColorStop(1, 'rgba(10, 11, 13, 0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Wide velvety studio cyclorama bounce shadow
  drawOval(w * 0.5, h * 0.5, w * 0.48, h * 0.47, 0.44);
  // Crisp underbody dark core shadow
  drawOval(w * 0.5, h * 0.5, w * 0.30, h * 0.38, 0.72);
  drawOval(w * 0.5, h * 0.5, w * 0.24, h * 0.32, 0.55);

  // Grounded deep contact pads right beneath all 4 tires
  drawOval(w * 0.29, h * 0.24, w * 0.10, h * 0.08, 0.85);
  drawOval(w * 0.71, h * 0.24, w * 0.10, h * 0.08, 0.85);
  drawOval(w * 0.29, h * 0.73, w * 0.10, h * 0.08, 0.85);
  drawOval(w * 0.71, h * 0.73, w * 0.10, h * 0.08, 0.85);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
