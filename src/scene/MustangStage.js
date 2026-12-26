import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import {
  createStudioPMREM,
  createBrakeRotorTexture,
  createHeadlineMudDataUrl,
  createFloorMudTexture,
  createTireTrackTexture,
  createTireTrackDataUrl,
  createContactShadowTexture,
} from './textures.js';
import { createSharedUniforms, applyMustangMaterials } from './materials.js';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function easeInOutCubic(x) {
  const t = Math.max(0, Math.min(1, x));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Full-viewport Three.js WebGL studio stage driving the smooth 2019 Ford Mustang Roush
 * across 4 discrete, locked cinematic scenes (0: Hero, 1: Services, 2: PPF, 3: Contacts).
 * Never stops in awkward half-transitions!
 */
export class MustangStage {
  constructor({ canvas, onProgress, onReady }) {
    this.canvas = canvas;
    this.onProgress = onProgress;
    this.onReady = onReady;

    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.isMobile = window.innerWidth <= 820;
    this.isReady = false;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(this._targetDpr());
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.1, 80);

    this.envAssets = createStudioPMREM(this.renderer);
    this.scene.environment = this.envAssets.pmremEnv;

    this._headlineMudDataUrl = createHeadlineMudDataUrl();
    this._tireTrackDataUrl = createTireTrackDataUrl();

    // Discrete timed flythrough animation state across 5 scenes (0: Hero, 1: Services, 2: PPF, 3: Works, 4: Contacts)
    this.anim = {
      fromScene: 0,
      toScene: 0,
      progress: 1,
      duration: 0.86,
      timeline: 0,
    };

    // Unified PPF stage transition state (0=none, 1=minimal..5=full)
    // Defaults to 4 ("Максимальный") matching the signature visual references!
    this.selectedPkgId = 4;
    this.ppfAnim = {
      prevPkg: 0,
      nextPkg: 0,
      progress: 1,
      duration: 0.56,
      dir: 1,
    };
    this.activePpfTargetId = 0;
    this.lightsCurrent = 0.0;

    this.orbitYawTarget = 0;
    this.orbitYawCurrent = 0;
    this.carClassYaw = 0;

    this._camPos = new THREE.Vector3();
    this._camTarget = new THREE.Vector3();
    this._camUp = new THREE.Vector3(0, 1, 0);
    this._projVec = new THREE.Vector3();

    this.carGroup = new THREE.Group();
    this.scene.add(this.carGroup);

    this._setupLights();
    this._setupFloor();

    this._handleResize = this._handleResize.bind(this);
    window.addEventListener('resize', this._handleResize);
  }

  get headlineMudDataUrl() {
    return this._headlineMudDataUrl;
  }

  get tireTrackDataUrl() {
    return this._tireTrackDataUrl;
  }

  get isTransitioning() {
    return this.anim.progress < 0.995;
  }

  initUniforms(mudMaskTexture) {
    this.uniforms = createSharedUniforms(mudMaskTexture);
    const dpr = this.renderer.getPixelRatio();
    this.uniforms.uResolution.value.set(window.innerWidth * dpr, window.innerHeight * dpr);
    this._setupFloorMudMesh(mudMaskTexture);
    this._loadMustang();
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xfafbfb, 0x45484d, 0.82);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
    keyLight.position.set(5.5, 11.5, 4.5);
    this.scene.add(keyLight);

    const fillFront = new THREE.DirectionalLight(0xf6f8ff, 0.72);
    fillFront.position.set(-5.0, 4.8, 6.8);
    this.scene.add(fillFront);

    const rimRear = new THREE.DirectionalLight(0xffffff, 0.92);
    rimRear.position.set(-2.5, 5.5, -7.5);
    this.scene.add(rimRear);
  }

  _setupFloor() {
    const aoTex = createContactShadowTexture();
    const aoGeo = new THREE.PlaneGeometry(3.95, 6.75);
    aoGeo.rotateX(-Math.PI / 2);
    const aoMat = new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(aoGeo, aoMat);
    this.contactShadow.position.set(0, 0.002, 0.02);
    this.scene.add(this.contactShadow);

    const trackTex = createTireTrackTexture();
    this.tireTrackMat = new THREE.MeshBasicMaterial({
      map: trackTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });

    const trackLength = 12.5;
    const trackWidth = 0.36;
    const trackGeo = new THREE.PlaneGeometry(trackWidth, trackLength);
    trackGeo.rotateX(-Math.PI / 2);

    this.tireTracksGroup = new THREE.Group();
    const rearWheelZ = -1.25;
    const trackCenterZ = rearWheelZ - trackLength * 0.5;
    for (const xPos of [-0.79, 0.79]) {
      const mesh = new THREE.Mesh(trackGeo, this.tireTrackMat);
      mesh.position.set(xPos, 0.004, trackCenterZ);
      this.tireTracksGroup.add(mesh);
    }
    this.scene.add(this.tireTracksGroup);
  }

  _setupFloorMudMesh(mudMaskTexture) {
    const floorMudTex = createFloorMudTexture();
    const geo = new THREE.PlaneGeometry(8.4, 4.8);
    geo.rotateX(-Math.PI / 2);

    this.floorMudUniforms = {
      uFloorMudTex: { value: floorMudTex },
      uMudMask: { value: mudMaskTexture },
      uResolution: this.uniforms.uResolution,
      uMudStrength: this.uniforms.uMudStrength,
    };

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.floorMudUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D uFloorMudTex;
        uniform sampler2D uMudMask;
        uniform vec2 uResolution;
        uniform float uMudStrength;

        void main() {
          if (uMudStrength <= 0.002) discard;
          vec4 tex = texture2D(uFloorMudTex, vUv);
          vec2 screenUv = clamp(gl_FragCoord.xy / max(uResolution, vec2(1.0)), 0.0, 1.0);
          float wipedMask = texture2D(uMudMask, screenUv).r;
          float a = tex.a * wipedMask * uMudStrength * 0.96;
          if (a < 0.01) discard;
          gl_FragColor = vec4(tex.rgb, a);
        }
      `,
    });

    this.floorMudMesh = new THREE.Mesh(geo, mat);
    this.floorMudMesh.rotation.y = Math.PI / 2;
    this.floorMudMesh.position.set(0.36, 0.003, 0.18);
    this.scene.add(this.floorMudMesh);
  }

  _targetDpr() {
    const cap = window.innerWidth <= 820 ? 1.75 : 2;
    return Math.min(window.devicePixelRatio || 1, cap);
  }

  _loadMustang() {
    const draco = new DRACOLoader();
    draco.setDecoderPath('./draco/');
    draco.setDecoderConfig({ type: 'wasm' });
    draco.preload();

    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    loader.load(
      './models/mustang.glb',
      (gltf) => {
        draco.dispose();
        const model = gltf.scene;

        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const maxLen = Math.max(size.x, size.z);
        const scale = 4.6 / maxLen;
        model.scale.setScalar(scale);
        model.updateMatrixWorld(true);

        let engineZ = 0;
        let engineFound = false;
        model.traverse((obj) => {
          if (obj.isMesh && obj.material?.name === 'engine') {
            const b = new THREE.Box3().setFromObject(obj);
            engineZ = b.getCenter(new THREE.Vector3()).z;
            engineFound = true;
          }
        });
        if (engineFound && engineZ < 0) {
          model.rotation.y = Math.PI;
          model.updateMatrixWorld(true);
        }

        const finalBox = new THREE.Box3().setFromObject(model);
        const center = finalBox.getCenter(new THREE.Vector3());
        model.position.x -= center.x;
        model.position.z -= center.z;
        model.position.y -= finalBox.min.y;

        applyMustangMaterials(model, {
          pmremEnv: this.envAssets.pmremEnv,
          uniforms: this.uniforms,
        });

        this.carGroup.add(model);
        this.mustangModel = model;
        this._attachShowroomHardware();
        this._evaluateCamera(this.anim.timeline);

        const finishReady = () => {
          this.renderer.render(this.scene, this.camera);
          this.isReady = true;
          if (this.onProgress) this.onProgress(1);
          if (this.onReady) this.onReady();
        };

        if (typeof this.renderer.compileAsync === 'function') {
          this.renderer
            .compileAsync(this.scene, this.camera)
            .catch(() => {})
            .finally(finishReady);
        } else {
          finishReady();
        }
      },
      (xhr) => {
        if (xhr.total && this.onProgress) {
          this.onProgress(Math.min(0.96, xhr.loaded / xhr.total));
        }
      },
      (err) => {
        draco.dispose();
        console.error('Failed to load mustang.glb:', err);
      }
    );
  }

  /**
   * Attaches sculpted 3D showroom hardware directly to the normalized Mustang:
   * - 4 cross-drilled & radially brushed ventilated metallic brake rotors behind the 5-spoke alloys
   * - Glowing Mustang signature tri-bar white LED DRL gills inside both crystal front headlights
   */
  _attachShowroomHardware() {
    const hardware = new THREE.Group();

    // 1. Cross-drilled brushed steel brake rotors (normalized car coords: front Z=+1.36, rear Z=-1.23, Y=0.33)
    const rotorTex = createBrakeRotorTexture();
    this.rotorHardwareMat = new THREE.MeshStandardMaterial({
      map: rotorTex,
      color: new THREE.Color(0xd2d6dc),
      roughness: 0.24,
      metalness: 0.90,
      envMap: this.envAssets.pmremEnv,
      envMapIntensity: 1.45,
      transparent: true,
      alphaTest: 0.1,
      side: THREE.DoubleSide,
    });
    const frontRotorGeo = new THREE.CircleGeometry(0.195, 48);
    const rearRotorGeo = new THREE.CircleGeometry(0.175, 48);

    const rotorSpecs = [
      { x: 0.775, y: 0.335, z: 1.36, ry: Math.PI / 2, geo: frontRotorGeo },
      { x: -0.775, y: 0.335, z: 1.36, ry: -Math.PI / 2, geo: frontRotorGeo },
      { x: 0.79, y: 0.335, z: -1.23, ry: Math.PI / 2, geo: rearRotorGeo },
      { x: -0.79, y: 0.335, z: -1.23, ry: -Math.PI / 2, geo: rearRotorGeo },
    ];
    for (const r of rotorSpecs) {
      const m = new THREE.Mesh(r.geo, this.rotorHardwareMat);
      m.position.set(r.x, r.y, r.z);
      m.rotation.y = r.ry;
      hardware.add(m);
    }

    // 2. Signature Mustang tri-bar white LED DRL blades recessed inside front headlamps
    const drlMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff });
    const barGeo = new THREE.BoxGeometry(0.012, 0.056, 0.016);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const bar = new THREE.Mesh(barGeo, drlMat);
        bar.position.set(side * (0.59 + i * 0.032), 0.635 + i * 0.004, 2.025 - i * 0.028);
        bar.rotation.z = side * -0.34;
        bar.rotation.y = side * 0.38;
        hardware.add(bar);
      }
    }

    this.carGroup.add(hardware);
  }

  /**
   * Starts a guaranteed complete cinematic flythrough to targetScene (0..4):
   * 0 = Hero, 1 = Services, 2 = PPF, 3 = Works ("Сделано на Щётовке"), 4 = Contacts ("Щётовка, 35")
   */
  goToScene(targetScene, instant = false) {
    const clamped = Math.max(0, Math.min(4, Math.round(targetScene)));
    this.anim.fromScene = this.anim.timeline;
    this.anim.toScene = clamped;
    const dist = Math.abs(clamped - this.anim.fromScene);

    if (instant || this.reducedMotion || dist < 0.001) {
      this.anim.timeline = clamped;
      this.anim.progress = 1;
      const desiredPkg = clamped === 4 ? 5 : clamped >= 2 ? this.selectedPkgId : 0;
      this.activePpfTargetId = desiredPkg;
      this._startPpfSweep(desiredPkg, true);
      this.lightsCurrent = desiredPkg >= 1 ? 1.0 : 0.0;
    } else {
      this.anim.duration = Math.min(1.22, 0.78 + (dist - 1) * 0.22);
      this.anim.progress = 0;
    }

    if (clamped !== 2) {
      this.orbitYawTarget = 0;
    }
  }

  _startPpfSweep(targetPkgId, instant = false) {
    if (targetPkgId === this.ppfAnim.nextPkg && this.ppfAnim.progress >= 0.99) return;
    this.ppfAnim.prevPkg = this.ppfAnim.progress >= 0.55 ? this.ppfAnim.nextPkg : this.ppfAnim.prevPkg;
    this.ppfAnim.nextPkg = targetPkgId;
    this.ppfAnim.dir = targetPkgId >= this.ppfAnim.prevPkg ? 1.0 : -1.0;

    if (instant || this.reducedMotion) {
      this.ppfAnim.prevPkg = targetPkgId;
      this.ppfAnim.progress = 1.0;
    } else {
      this.ppfAnim.duration = targetPkgId === 5 || this.ppfAnim.prevPkg === 5 ? 0.68 : 0.48;
      this.ppfAnim.progress = 0.0;
    }
  }

  setPpfPackageIndex(pkgIndex, instant = false) {
    // pkgIndex: 0..4 -> shader pkgId: 1..5
    this.selectedPkgId = Math.max(1, Math.min(5, pkgIndex + 1));
    if (this.activePpfTargetId > 0 && this.anim.toScene === 2) {
      this.activePpfTargetId = this.selectedPkgId;
      this._startPpfSweep(this.selectedPkgId, instant);
    }
  }

  setCarClassYaw(yaw) {
    this.carClassYaw = yaw;
  }

  addOrbitDrag(deltaX) {
    this.orbitYawTarget = Math.max(-0.45, Math.min(0.45, this.orbitYawTarget + deltaX * 0.005));
  }

  _evaluateCamera(t) {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const narrow = this.isMobile || aspect < 0.85;

    let keyframes;
    if (narrow) {
      const tanHalfV = Math.tan(THREE.MathUtils.degToRad(38 * 0.5));
      const tanHalfH = tanHalfV * Math.max(0.35, aspect);

      // Aspect-invariant portrait framing: fits `desiredHalfWidth` across viewport width
      // AND pins car height `carRefY` to exact screen NDC Y (+1=top, -1=bottom)
      const frameMobileAngle = (dirVec, anchorXZ, desiredHalfWidth, ndcY, carRefY = 0.58, minDist = 4.5) => {
        const dist = Math.max(minDist, desiredHalfWidth / tanHalfH);
        const halfV = dist * tanHalfV;
        const target = new THREE.Vector3(anchorXZ.x, carRefY - ndcY * halfV, anchorXZ.z);
        const dir = dirVec.clone().normalize();
        const pos = target.clone().addScaledVector(dir, dist);
        return { pos, target, fov: 38 };
      };

      // Mobile 0 ("1. Отмойте сами"): Dramatic close-up of front grille, crystal headlight,
      // glossy hex-reflected front fender & huge front 5-spoke wheel + muddy floor splatters!
      const m0 = frameMobileAngle(
        new THREE.Vector3(3.62, 0.40, 2.45),
        { x: 0.34, z: 1.44 },
        1.14,
        -0.38,
        0.52,
        4.8
      );

      // Mobile 1 ("2. Прайс сверху"): Right half of glossy top-down Mustang pinned along
      // left ~36% edge (top-to-bottom, crisp breathing gap past side mirror) + rear tire track!
      const m1Dist = 2.98 / tanHalfV;
      const m1HalfH = m1Dist * tanHalfH;
      const m1TargetX = -0.96 * m1HalfH;
      const m1 = {
        pos: new THREE.Vector3(m1TargetX, m1Dist, -0.06),
        target: new THREE.Vector3(m1TargetX, 0.0, -0.06),
        up: new THREE.Vector3(0, 0, 1),
        fov: 38,
      };

      // Mobile 2 ("3. Плёнка по пакетам"): Bold large front-left 3/4 Mustang filling upper stage
      // (~94% width) cleanly above the rounded pure-white thumb-zone control sheet!
      const m2 = frameMobileAngle(
        new THREE.Vector3(4.55, 1.32, 7.65),
        { x: -0.15, z: 0.10 },
        1.88,
        0.34,
        0.58,
        8.2
      );

      // Mobile 3 ("4. Сделано на Щётовке"): Clean transition angle behind the pure-white Works gallery
      const m3 = frameMobileAngle(
        new THREE.Vector3(2.2, 1.5, -6.4),
        { x: 0.0, z: 0.0 },
        1.75,
        0.05,
        0.58,
        7.0
      );

      // Mobile 4 ("5. Уехал защищённым"): Symmetrical straight rear yellow Mustang centered below
      // "Щётовка, 35" + phone block, with twin tire tracks stretching down past bottom buttons!
      const m4 = frameMobileAngle(
        new THREE.Vector3(0.0, 0.78, -6.95),
        { x: 0.0, z: 0.0 },
        1.58,
        -0.08,
        0.58,
        6.8
      );

      keyframes = [
        { pos: m0.pos, target: m0.target, up: new THREE.Vector3(0, 1, 0), fov: m0.fov },
        { pos: m1.pos, target: m1.target, up: m1.up, fov: m1.fov },
        { pos: m2.pos, target: m2.target, up: new THREE.Vector3(0, 1, 0), fov: m2.fov },
        { pos: m3.pos, target: m3.target, up: new THREE.Vector3(0, 1, 0), fov: m3.fov },
        { pos: m4.pos, target: m4.target, up: new THREE.Vector3(0, 1, 0), fov: m4.fov },
      ];
    } else {
      keyframes = [
        // Desktop 0: Hero — bold full-width driver-side profile facing left
        {
          pos: new THREE.Vector3(6.30, 0.66, 0.02),
          target: new THREE.Vector3(0.0, 1.05, 0.02),
          up: new THREE.Vector3(0, 1, 0),
          fov: 32,
        },
        // Desktop 1: Services — pure top-down on left third + twin tire tracks below
        {
          pos: new THREE.Vector3(-2.02, 8.95, -0.10),
          target: new THREE.Vector3(-2.02, 0.0, -0.10),
          up: new THREE.Vector3(0, 0, 1),
          fov: 34,
        },
        // Desktop 2: PPF — low dramatic front-left 3/4 filling right 62%
        {
          pos: new THREE.Vector3(3.96, 1.46, 6.12),
          target: new THREE.Vector3(-1.12, 0.56, 0.88),
          up: new THREE.Vector3(0, 1, 0),
          fov: 31,
        },
        // Desktop 3: Works ("Сделано на Щётовке") — smooth rear-quarter bridge behind pure-white Works scene
        {
          pos: new THREE.Vector3(2.25, 1.55, -6.20),
          target: new THREE.Vector3(0.0, 0.85, 0.0),
          up: new THREE.Vector3(0, 1, 0),
          fov: 33,
        },
        // Desktop 4: Contacts — symmetrical straight rear view below "Щётовка, 35"
        {
          pos: new THREE.Vector3(0.0, 1.15, -6.08),
          target: new THREE.Vector3(0.0, 1.00, 0.0),
          up: new THREE.Vector3(0, 1, 0),
          fov: 33,
        },
      ];
    }

    const ppfWeight = 1.0 - Math.min(1.0, Math.abs(t - 2.0));
    const activeYaw = (this.orbitYawCurrent + this.carClassYaw) * ppfWeight;
    if (Math.abs(activeYaw) > 0.0001) {
      const p2 = keyframes[2].pos;
      const t2 = keyframes[2].target;
      const dx = p2.x - t2.x;
      const dz = p2.z - t2.z;
      const cos = Math.cos(activeYaw);
      const sin = Math.sin(activeYaw);
      p2.x = t2.x + dx * cos - dz * sin;
      p2.z = t2.z + dx * sin + dz * cos;
    }

    const seg = Math.min(3, Math.floor(t));
    const localT = smoothstep(0, 1, t - seg);
    const a = keyframes[seg];
    const b = keyframes[seg + 1];

    this._camPos.lerpVectors(a.pos, b.pos, localT);
    this._camTarget.lerpVectors(a.target, b.target, localT);
    this._camUp.lerpVectors(a.up, b.up, localT).normalize();

    const arcBell = Math.sin(localT * Math.PI);
    if (!narrow) {
      if (seg === 0) {
        this._camPos.x += arcBell * 1.25;
        this._camPos.y += arcBell * 1.15;
      } else if (seg === 1) {
        this._camPos.x += arcBell * 2.1;
        this._camPos.z += arcBell * 1.4;
      } else if (seg === 2) {
        this._camPos.x += arcBell * 2.6;
        this._camPos.z -= arcBell * 0.4;
      } else if (seg === 3) {
        this._camPos.x += arcBell * 0.8;
      }
    } else {
      if (seg === 0) {
        this._camPos.x += arcBell * 1.2;
        this._camPos.y += arcBell * 1.2;
      } else if (seg === 1) {
        this._camPos.x += arcBell * 1.8;
        this._camPos.z += arcBell * 1.4;
      } else if (seg === 2) {
        this._camPos.x += arcBell * 2.2;
      }
    }

    const fov = lerp(a.fov, b.fov, localT);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this._camPos);
    this.camera.up.copy(this._camUp);
    this.camera.lookAt(this._camTarget);
    this.camera.updateMatrixWorld();
  }

  projectCarPoint(anchor) {
    this._projVec.set(anchor[0], anchor[1], anchor[2]);
    this.carGroup.localToWorld(this._projVec);
    this._projVec.project(this.camera);
    return {
      x: (this._projVec.x * 0.5 + 0.5) * window.innerWidth,
      y: (-this._projVec.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  render(dt, mudStrength) {
    if (this.anim.progress < 1) {
      this.anim.progress = Math.min(1, this.anim.progress + dt / this.anim.duration);
      const eased = easeInOutCubic(this.anim.progress);
      this.anim.timeline = lerp(this.anim.fromScene, this.anim.toScene, eased);
    }

    this.orbitYawCurrent += (this.orbitYawTarget - this.orbitYawCurrent) * (1 - Math.exp(-10 * dt));

    const t = this.anim.timeline;

    if (this.uniforms) {
      // Keep uResolution locked to actual WebGL drawing buffer pixels (exact across DPR 1, 2, 3)
      this.renderer.getDrawingBufferSize(this.uniforms.uResolution.value);

      this.uniforms.uMudStrength.value = mudStrength;
      if (this.rotorHardwareMat) {
        const clean = 1.0 - mudStrength * 0.80;
        this.rotorHardwareMat.color.setRGB(
          0.82 * clean + 0.24 * (1 - clean),
          0.84 * clean + 0.16 * (1 - clean),
          0.86 * clean + 0.07 * (1 - clean)
        );
      }

      // Scene 0..1: Glossy black (0). Scene 2 (PPF): selectedPkgId. Scene 4 (Contacts — "Уехал защищённым"): Full yellow (5)!
      const desiredPkg = t >= 3.35 ? 5 : t >= 1.65 ? this.selectedPkgId : 0;
      if (desiredPkg !== this.activePpfTargetId) {
        this.activePpfTargetId = desiredPkg;
        this._startPpfSweep(desiredPkg, false);
      }

      if (this.ppfAnim.progress < 1.0) {
        this.ppfAnim.progress = Math.min(1.0, this.ppfAnim.progress + dt / this.ppfAnim.duration);
      }
      const p = 1.0 - Math.pow(1.0 - this.ppfAnim.progress, 3);
      const sweepPos =
        this.ppfAnim.dir > 0 ? lerp(-26.5, 27.5, p) : lerp(27.5, -26.5, p);

      this.uniforms.uPrevPkg.value = this.ppfAnim.prevPkg;
      this.uniforms.uNextPkg.value = this.ppfAnim.nextPkg;
      this.uniforms.uSweepDir.value = this.ppfAnim.dir;
      this.uniforms.uSweepPos.value = sweepPos;

      const targetLights = desiredPkg >= 1 ? 1.0 : 0.0;
      this.lightsCurrent += (targetLights - this.lightsCurrent) * (1 - Math.exp(-9.5 * dt));
      this.uniforms.uPpfLights.value = this.lightsCurrent;
    }

    // Tire tracks appear from Services through Contacts (hidden in Hero)
    const tracksOpacity = smoothstep(0.55, 0.92, t) * 0.90;
    this.tireTrackMat.opacity = tracksOpacity;
    this.tireTracksGroup.visible = tracksOpacity > 0.01;

    this._evaluateCamera(t);
    this.renderer.render(this.scene, this.camera);

    return {
      timeline: t,
      settledScene: this.anim.progress >= 0.995 ? this.anim.toScene : -1,
      toScene: this.anim.toScene,
      progress: this.anim.progress,
    };
  }

  _handleResize() {
    this.isMobile = window.innerWidth <= 820;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = this._targetDpr();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    if (this.uniforms) {
      this.renderer.getDrawingBufferSize(this.uniforms.uResolution.value);
    }
  }
}
