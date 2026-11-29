/* ============================================================================
 * Cardiac Nursing System v42 — Procedural Three.js 3D Beating Heart Studio
 * - 12-Part Composite Procedural Anatomical Heart (THREE.Group, PBR materials)
 * - Procedural CanvasTexture myocardial fiber albedo (sRGB), bump & roughness
 * - Smooth Damped Anatomical Cutaway revealing LV/RV chambers, septum & valves
 * - Coronary Ischemia / STEMI Territory Visualizer (LAD, RCA, LCx) + Plaque Ring
 * - InstancedMesh Hemodynamic & Conduction Flow (zero per-frame GC)
 * - Single-Context Dual-Mode: Live Bento Home Widget <-> 100vw Fullscreen Studio
 * - Studio PBR Lighting (RoomEnvironment + ACESFilmic + Warm/Cool + FogExp2)
 * - Software WebGL Guard (afterDraw fence-sync pacing) + 4-Theme Synchronization
 * ============================================================================ */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

(function () {
  'use strict';

  const Core = window.CardiacCore;
  const esc = (Core && Core.escHtml) ? Core.escHtml : (s) => String(s || '');

  // Pre-allocated scratch math objects (Zero GC inside render loop)
  const _vec3 = new THREE.Vector3();
  const _vec3B = new THREE.Vector3();
  const _mat4 = new THREE.Matrix4();
  const _quat = new THREE.Quaternion();
  const _scale = new THREE.Vector3();
  const _colorA = new THREE.Color();
  const _colorB = new THREE.Color();
  const _pointer = new THREE.Vector2();

  // Clinical Territories & Rhythms
  const TERRITORIES = {
    normal: {
      id: 'normal',
      label: 'پرفیوژن طبیعی',
      short: 'طبیعی',
      leads: 'بدون تغییر ST',
      artery: 'تمامی عروق کرونری باز (TIMI 3)',
      nursing: 'پایش روتین ریتم، علائم حیاتی و برون‌ده ادراری در بخش قلب.',
      query: 'پایش استاندارد پرستاری ریتم قلب و همودینامیک در بخش CCU بر اساس گایدلاین AHA'
    },
    anterior_lad: {
      id: 'anterior_lad',
      label: 'ایسکمی قدامی (LAD)',
      short: 'LAD قدامی',
      leads: 'V1 – V4 (ST Elevation)',
      artery: 'شریان نزولی قدامی چپ (LAD)',
      nursing: 'خطر بالای نارسایی حاد بطن چپ، ادم ریه و VT/VF؛ آمادگی برای Primary PCI و پایش نزدیک فشارخون و SpO2.',
      query: 'گایدلاین AHA و ESC مراقبت فوری پرستاری در Anterior STEMI ناشی از انسداد LAD و عوارض آن'
    },
    inferior_rca: {
      id: 'inferior_rca',
      label: 'ایسکمی تحتانی (RCA)',
      short: 'RCA تحتانی',
      leads: 'II, III, aVF (+ چک V4R)',
      artery: 'شریان کرونری راست (RCA)',
      nursing: 'احتمال درگیری بطن راست و بلوک AV! پیش از نیتروگلیسیرین حتماً لید V4R بگیرید و به افت فشار شدید حساس باشید.',
      query: 'گایدلاین AHA مراقبت پرستاری Inferior STEMI انسداد RCA، درگیری بطن راست V4R و منع نیتروگلیسیرین'
    },
    lateral_lcx: {
      id: 'lateral_lcx',
      label: 'ایسکمی جانبی (LCx)',
      short: 'LCx جانبی',
      leads: 'I, aVL, V5 – V6',
      artery: 'شریان چرخشی چپ (LCx)',
      nursing: 'پایش لیدهای خلفی (V7–V9) در صورت افت ST در V1–V3، کنترل ریتم و پیگیری سریع تروپونین سریال.',
      query: 'گایدلاین ESC و AHA مدیریت پرستاری Lateral و Posterior STEMI ناشی از انسداد شریان LCx'
    }
  };

  const RHYTHMS = {
    sinus_72: { id: 'sinus_72', label: 'سینوسی ۷۲', bpm: 72, irregular: false },
    tachy_130: { id: 'tachy_130', label: 'تاکی ۱۳۰', bpm: 130, irregular: false },
    afib_115: { id: 'afib_115', label: 'AFib نامنظم', bpm: 115, irregular: true },
    brady_48: { id: 'brady_48', label: 'برادی ۴۸', bpm: 48, irregular: false }
  };

  const CAMERA_PRESETS = {
    anterior: { pos: [0.22, 0.36, 5.55], target: [0, 0.1, 0] },
    coronary: { pos: [2.85, 0.52, 4.15], target: [0.08, 0.02, 0.12] },
    valves: { pos: [-1.85, 1.55, 4.35], target: [0, 0.22, 0] },
    inferior: { pos: [-3.15, -0.58, 3.85], target: [0, -0.08, 0] }
  };

  const ANATOMY_INFO = {
    lv_wall: {
      title: 'بطن چپ (Left Ventricle)',
      detail: 'پمپ اصلی گردش خون سیستمیک با ضخامت عضلانی بالا؛ انسداد LAD بیشترین افت کسر جهشی (LVEF) را در این دیواره ایجاد می‌کند.'
    },
    rv_wall: {
      title: 'بطن راست (Right Ventricle)',
      detail: 'مسئول پمپاژ خون به شریان ریوی؛ در MI تحتانی (RCA) به پیش‌بار وابسته است و نیترات می‌تواند باعث شوک شود.'
    },
    aorta: {
      title: 'قوس آئورت و شاخه‌های اصلی',
      detail: 'خروج خون اکسیژن‌دار به مغز و اندام‌ها؛ پایش اختلاف فشارخون دو دست و صدای سمعی دریچه آئورت حیاتی است.'
    },
    pulmonary: {
      title: 'تنه و شریان‌های ریوی',
      detail: 'انتقال خون کم‌اکسیژن از بطن راست به ریه‌ها؛ در آمبولی ریه یا فشار ریوی بالا دچار اتساع می‌شود.'
    },
    atria: {
      title: 'دهلیزهای چپ و راست',
      detail: 'محل گره SA و منشأ فیبریلاسیون دهلیزی (AFib)؛ اتساع دهلیز چپ خطر ترومبوز گوشک و سکته مغزی را بالا می‌برد.'
    },
    lad: {
      title: 'شریان LAD (نزولی قدامی چپ)',
      detail: 'خون‌رسانی به دیواره قدامی بطن چپ و دوسوم قدامی سپتوم؛ انسداد آن در لیدهای V1–V4 با ST Elevation دیده می‌شود.'
    },
    lcx: {
      title: 'شریان LCx (چرخشی چپ)',
      detail: 'خون‌رسانی به دیواره جانبی و خلفی بطن چپ؛ انسداد آن تغییرات ST را در I, aVL, V5–V6 ایجاد می‌کند.'
    },
    rca: {
      title: 'شریان RCA (کرونری راست)',
      detail: 'خون‌رسانی به دیواره تحتانی، بطن راست و گره AV؛ انسداد آن با تغییرات II, III, aVF و خطر برادی‌کاردی/بلوک همراه است.'
    },
    valves: {
      title: 'دریچه‌های قلبی (میترال، آئورت، تری‌کاسپید)',
      detail: 'کنترل جریان یک‌طرفه خون در سیستول و دیاستول؛ با اسلایدر «برش آناتومیک» ساختار داخلی حفره‌ها و دریچه‌ها آشکار می‌شود.'
    }
  };

  // Single WebGL capability + Software-WebGL probe (never create multiple probe contexts)
  const webglProbe = (() => {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) return { supported: false, software: true };
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return {
        supported: true,
        software: /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu)
      };
    } catch (e) {
      return { supported: false, software: true };
    }
  })();
  const hasWebGL = webglProbe.supported;
  const isSoftwareGl = webglProbe.software;

  // Procedural CanvasTexture Generators (Zero external 404 assets!)
  function createMyocardiumTextures(maxAniso) {
    const size = 256;
    const colCanvas = document.createElement('canvas');
    colCanvas.width = size;
    colCanvas.height = size;
    const cctx = colCanvas.getContext('2d');

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bctx = bumpCanvas.getContext('2d');

    // Organic myocardial red base
    const grad = cctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#a62639');
    grad.addColorStop(0.5, '#8e1c2e');
    grad.addColorStop(1, '#731526');
    cctx.fillStyle = grad;
    cctx.fillRect(0, 0, size, size);

    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    // Striated muscle fibers + micro-capillary weave
    for (let i = 0; i < 160; i++) {
      const y = (i / 160) * size;
      const amp = 4 + (i % 7);
      cctx.beginPath();
      bctx.beginPath();
      for (let x = 0; x <= size; x += 16) {
        const yy = y + Math.sin((x / size) * Math.PI * 2 + i * 0.35) * amp;
        if (x === 0) { cctx.moveTo(x, yy); bctx.moveTo(x, yy); }
        else { cctx.lineTo(x, yy); bctx.lineTo(x, yy); }
      }
      cctx.strokeStyle = i % 3 === 0 ? 'rgba(220, 95, 112, 0.14)' : 'rgba(65, 8, 18, 0.18)';
      cctx.lineWidth = 1.4;
      cctx.stroke();

      bctx.strokeStyle = i % 2 === 0 ? 'rgba(225,225,225,0.22)' : 'rgba(35,35,35,0.24)';
      bctx.lineWidth = 1.6;
      bctx.stroke();
    }

    const albedo = new THREE.CanvasTexture(colCanvas);
    albedo.colorSpace = THREE.SRGBColorSpace;
    albedo.wrapS = albedo.wrapT = THREE.RepeatWrapping;
    albedo.repeat.set(2, 2);
    albedo.anisotropy = maxAniso;

    const bump = new THREE.CanvasTexture(bumpCanvas);
    bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
    bump.repeat.set(2, 2);
    bump.anisotropy = maxAniso;

    return { albedo, bump };
  }

  function createContactShadowTexture() {
    const s = 256;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(s / 2, s / 2, 12, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
    g.addColorStop(0.5, 'rgba(0, 0, 0, 0.22)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Organic displaced ventricle geometry builder
  function buildSculptedVentricle(rx, ry, rz, apexTiltX, bulgeZ) {
    const geo = new THREE.SphereGeometry(1, 44, 36);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      // Taper cleanly toward cardiac apex at y < 0
      const apexFactor = y < 0 ? Math.max(0.24, 1 + y * 0.62) : (1 - y * 0.08);
      x = x * rx * apexFactor + (y < 0 ? -y * apexTiltX : 0);
      z = z * rz * apexFactor + Math.cos(y * 1.4) * bulgeZ * (z > 0 ? 1 : 0.4);
      y = y * ry;
      // Subtle organic muscular furrow
      const groove = Math.sin(x * 3.8 + y * 2.4) * 0.024;
      pos.setXYZ(i, x + groove, y, z + groove * 0.7);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // --------------------------------------------------------------------------
  // Core Three.js Single-Context Heart Engine
  // --------------------------------------------------------------------------
  class CardiacHeartEngine {
    constructor() {
      this.mode = 'paused'; // 'widget' | 'fullscreen' | 'paused'
      this.territory = 'normal';
      this.rhythm = 'sinus_72';
      this.bpm = 72;
      this.targetCutaway = 0;
      this.currentCutaway = 0;
      this.selectedPart = null;
      this.disposed = false;
      this.contextLost = false;
      this.shadersCompiled = false;
      this.running = false;
      this.frameId = 0;
      this.phase = 0;
      this.lastTime = performance.now();
      this.lastRaycastMs = 0;
      this.camAnim = null;

      this.stateListeners = [];
      this.partListeners = [];

      if (!hasWebGL) {
        this.fallback = true;
        return;
      }

      this.initScene();
    }

    isContextReady() {
      if (this.fallback || this.disposed || this.contextLost || !this.renderer) return false;
      try {
        const gl = this.renderer.getContext();
        if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) {
          this.contextLost = true;
          return false;
        }
        return true;
      } catch (e) {
        return false;
      }
    }

    rebuildEnvironment() {
      if (!this.isContextReady() || !this.scene) return;
      try {
        if (this.envRT) {
          this.envRT.dispose();
          this.envRT = null;
        }
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        const roomEnv = new RoomEnvironment();
        this.envRT = pmrem.fromScene(roomEnv, 0.04);
        this.scene.environment = this.envRT.texture;
        roomEnv.dispose();
        pmrem.dispose();
      } catch (e) {
        this.scene.environment = null;
      }
    }

    initScene() {
      try {
        this.renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          alpha: false
        });
      } catch (e) {
        this.fallback = true;
        return;
      }

      if (!this.isContextReady()) {
        this.fallback = true;
        return;
      }

      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.12;
      this.renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.shadowMap.enabled = !isSoftwareGl;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.renderer.debug.onShaderError = (gl, program, glVertexShader, glFragmentShader) => {
        if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) {
          this.contextLost = true;
          this.stop();
          return;
        }
        const progLog = (gl.getProgramInfoLog(program) || '').trim();
        const vLog = (gl.getShaderInfoLog(glVertexShader) || '').trim();
        const fLog = (gl.getShaderInfoLog(glFragmentShader) || '').trim();
        if (progLog || vLog || fLog) {
          console.error('THREE.WebGLProgram Shader Error:', progLog, vLog, fLog);
        } else {
          // Empty info log with LINK_STATUS=false indicates an evicted/reset GL context
          this.contextLost = true;
          this.stop();
        }
      };
      this.renderer.domElement.setAttribute('aria-label', 'مدل سه‌بعدی تعاملی قلب');

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(38, 1.35, 0.1, 45);
      this.camera.position.set(0.22, 0.36, 5.55);

      // Studio PBR Environment Reflection (RoomEnvironment on every device)
      this.rebuildEnvironment();

      // Balanced 3-Point Warm/Cool Studio Lighting
      this.hemiLight = new THREE.HemisphereLight(0x88d4ff, 0x162033, 0.85);
      this.scene.add(this.hemiLight);

      this.keyLight = new THREE.DirectionalLight(0xfff1e2, 1.85);
      this.keyLight.position.set(3.4, 4.6, 3.8);
      if (!isSoftwareGl) {
        this.keyLight.castShadow = true;
        this.keyLight.shadow.mapSize.set(1024, 1024);
        this.keyLight.shadow.camera.near = 0.5;
        this.keyLight.shadow.camera.far = 16;
        const d = 3.2;
        this.keyLight.shadow.camera.left = -d;
        this.keyLight.shadow.camera.right = d;
        this.keyLight.shadow.camera.top = d;
        this.keyLight.shadow.camera.bottom = -d;
        this.keyLight.shadow.bias = -0.0005;
        this.keyLight.shadow.normalBias = 0.02;
      }
      this.scene.add(this.keyLight);

      this.rimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
      this.rimLight.position.set(-3.8, 2.2, -3.2);
      this.scene.add(this.rimLight);

      this.underFill = new THREE.PointLight(0x10b981, 0.55, 10, 2);
      this.underFill.position.set(0, -2.4, 1.4);
      this.scene.add(this.underFill);

      // OrbitControls with smooth damping
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = !isSoftwareGl;
      this.controls.dampingFactor = 0.065;
      this.controls.enablePan = false;
      this.controls.minDistance = 2.8;
      this.controls.maxDistance = 8.6;
      this.controls.target.set(0, 0.1, 0);
      this.controls.addEventListener('start', () => {
        this.camAnim = null; // Never fight manual camera drag!
      });

      this.raycaster = new THREE.Raycaster();
      this.raycaster.layers.set(1);
      this.clickableMeshes = [];

      this.buildCompositeHeart();
      this.buildStudioPedestal();
      this.syncThemeColors();

      // Context loss & restore resilience (never compile/render on a lost GL context!)
      this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.contextLost = true;
        this.shadersCompiled = false;
        this.envRT = null; // Owned by lost context — do not call gl.delete on restore
        this.stop();
      });
      this.renderer.domElement.addEventListener('webglcontextrestored', () => {
        this.contextLost = false;
        this.shadersCompiled = false;
        window.setTimeout(() => {
          if (!this.isContextReady()) return;
          try {
            this.renderer.resetState();
            this.rebuildEnvironment();
            if (this.myoTex) {
              this.myoTex.albedo.needsUpdate = true;
              this.myoTex.bump.needsUpdate = true;
            }
            if (this.shadowTex) this.shadowTex.needsUpdate = true;
            this.syncThemeColors();
            if (this.mode !== 'paused') this.start();
          } catch (e) {}
        }, 0);
      });

      // Click / Tap anatomy raycasting
      this.pointerDownPos = { x: 0, y: 0 };
      this.renderer.domElement.addEventListener('pointerdown', (e) => {
        this.pointerDownPos.x = e.clientX;
        this.pointerDownPos.y = e.clientY;
      });
      this.renderer.domElement.addEventListener('pointerup', (e) => {
        const dx = Math.abs(e.clientX - this.pointerDownPos.x);
        const dy = Math.abs(e.clientY - this.pointerDownPos.y);
        if (dx < 8 && dy < 8) this.pickAnatomy(e);
      });
    }

    registerPickable(mesh, partId) {
      mesh.userData.partId = partId;
      mesh.layers.enable(1);
      this.clickableMeshes.push(mesh);
    }

    buildCompositeHeart() {
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      const myoTex = createMyocardiumTextures(maxAniso);
      this.myoTex = myoTex;

      this.heartRoot = new THREE.Group();
      this.heartRoot.position.set(0, 0.14, 0);
      this.scene.add(this.heartRoot);

      // Materials with distinct PBR roughness/metalness contrast across adjacent parts
      this.matLV = new THREE.MeshPhysicalMaterial({
        color: 0xb92b3f,
        map: myoTex.albedo,
        bumpMap: myoTex.bump,
        bumpScale: 0.035,
        roughness: 0.42,
        metalness: 0.04,
        clearcoat: 0.42,
        clearcoatRoughness: 0.28
      });

      this.matRV = new THREE.MeshPhysicalMaterial({
        color: 0xa6253b,
        map: myoTex.albedo,
        bumpMap: myoTex.bump,
        bumpScale: 0.03,
        roughness: 0.48,
        metalness: 0.04,
        clearcoat: 0.32,
        clearcoatRoughness: 0.35
      });

      this.matAtria = new THREE.MeshPhysicalMaterial({
        color: 0x8d223c,
        roughness: 0.56,
        metalness: 0.05,
        clearcoat: 0.2
      });

      this.matAorta = new THREE.MeshPhysicalMaterial({
        color: 0xd94858,
        roughness: 0.34,
        metalness: 0.06,
        clearcoat: 0.5
      });

      this.matPulm = new THREE.MeshPhysicalMaterial({
        color: 0x4b6cb7,
        roughness: 0.44,
        metalness: 0.08,
        clearcoat: 0.32
      });

      this.matVena = new THREE.MeshStandardMaterial({
        color: 0x3b5998,
        roughness: 0.55,
        metalness: 0.08
      });

      this.matEndo = new THREE.MeshPhysicalMaterial({
        color: 0x5c1122,
        roughness: 0.28,
        metalness: 0.05,
        clearcoat: 0.55,
        side: THREE.DoubleSide
      });

      this.matValve = new THREE.MeshStandardMaterial({
        color: 0xf1e7dd,
        roughness: 0.36,
        metalness: 0.04,
        side: THREE.DoubleSide
      });

      // Coronary materials (individual so ischemia highlights exact vessel!)
      this.matLAD = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.28, metalness: 0.12, emissive: 0x220408, emissiveIntensity: 0.4 });
      this.matLCx = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.3, metalness: 0.12, emissive: 0x220408, emissiveIntensity: 0.35 });
      this.matRCA = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.3, metalness: 0.12, emissive: 0x220408, emissiveIntensity: 0.35 });

      // 1. Left Ventricle (Primary cohesive conical silhouette)
      const lvGeo = buildSculptedVentricle(0.84, 1.1, 0.78, 0.3, 0.09);
      this.lvMesh = new THREE.Mesh(lvGeo, this.matLV);
      this.lvMesh.position.set(0.14, -0.2, -0.04);
      this.lvMesh.rotation.z = -0.24;
      this.lvMesh.castShadow = !isSoftwareGl;
      this.lvMesh.receiveShadow = !isSoftwareGl;
      this.registerPickable(this.lvMesh, 'lv_wall');
      this.heartRoot.add(this.lvMesh);

      // 2. Right Ventricle (Anterior crescentic chamber — glides open during Cutaway!)
      this.anteriorShellGroup = new THREE.Group();
      this.heartRoot.add(this.anteriorShellGroup);

      const rvGeo = buildSculptedVentricle(0.68, 0.94, 0.6, 0.22, 0.12);
      this.rvMesh = new THREE.Mesh(rvGeo, this.matRV);
      this.rvMesh.position.set(-0.2, -0.16, 0.22);
      this.rvMesh.rotation.set(0.06, -0.22, -0.18);
      this.rvMesh.castShadow = !isSoftwareGl;
      this.rvMesh.receiveShadow = !isSoftwareGl;
      this.registerPickable(this.rvMesh, 'rv_wall');
      this.anteriorShellGroup.add(this.rvMesh);

      // 3. Interior Anatomical Cutaway Core (Septum, Endocardial Cavities & 3 Valves)
      this.interiorGroup = new THREE.Group();
      this.interiorGroup.visible = false;
      this.heartRoot.add(this.interiorGroup);

      // Interventricular septum wall
      const septumGeo = new THREE.CapsuleGeometry(0.16, 0.92, 10, 18);
      const septumMesh = new THREE.Mesh(septumGeo, this.matEndo);
      septumMesh.position.set(-0.02, -0.22, 0.12);
      septumMesh.rotation.z = -0.24;
      this.interiorGroup.add(septumMesh);

      // LV & RV interior endocardial sculpted shells
      const lvCavity = new THREE.Mesh(new THREE.SphereGeometry(0.46, 24, 20), this.matEndo);
      lvCavity.scale.set(0.82, 1.28, 0.72);
      lvCavity.position.set(0.28, -0.2, 0.12);
      lvCavity.rotation.z = -0.24;
      this.interiorGroup.add(lvCavity);

      const rvCavity = new THREE.Mesh(new THREE.SphereGeometry(0.38, 22, 18), this.matEndo);
      rvCavity.scale.set(0.75, 1.15, 0.65);
      rvCavity.position.set(-0.26, -0.18, 0.24);
      rvCavity.rotation.z = -0.18;
      this.interiorGroup.add(rvCavity);

      // Cardiac Valve Annuli & Dynamic Leaflets (Mitral, Aortic, Tricuspid)
      this.valvesGroup = new THREE.Group();
      this.valveLeaflets = [];
      const valveSpecs = [
        { name: 'mitral', pos: [0.34, 0.36, 0.08], rot: [Math.PI / 2.2, 0, -0.25], r: 0.2 },
        { name: 'aortic', pos: [0.05, 0.52, 0.16], rot: [Math.PI / 2.4, 0.2, 0], r: 0.16 },
        { name: 'tricuspid', pos: [-0.34, 0.32, 0.24], rot: [Math.PI / 2.2, 0, 0.22], r: 0.21 }
      ];
      valveSpecs.forEach((vs) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(vs.r, 0.032, 12, 28), this.matValve);
        ring.position.set(...vs.pos);
        ring.rotation.set(...vs.rot);
        this.registerPickable(ring, 'valves');
        this.valvesGroup.add(ring);

        for (let k = 0; k < 2; k++) {
          const leaf = new THREE.Mesh(new THREE.CircleGeometry(vs.r * 0.82, 16, 0, Math.PI), this.matValve);
          leaf.position.set(...vs.pos);
          leaf.rotation.set(vs.rot[0], vs.rot[1], vs.rot[2] + k * Math.PI);
          leaf.userData.baseRotX = vs.rot[0];
          leaf.userData.side = k === 0 ? 1 : -1;
          this.valveLeaflets.push(leaf);
          this.valvesGroup.add(leaf);
        }
      });
      this.interiorGroup.add(this.valvesGroup);

      // 4. Left & Right Atria + Auricles
      this.atriaGroup = new THREE.Group();
      const raMesh = new THREE.Mesh(new THREE.SphereGeometry(0.46, 28, 24), this.matAtria);
      raMesh.scale.set(0.96, 0.92, 0.88);
      raMesh.position.set(-0.56, 0.48, 0.08);
      this.registerPickable(raMesh, 'atria');
      this.atriaGroup.add(raMesh);

      const laMesh = new THREE.Mesh(new THREE.SphereGeometry(0.45, 28, 24), this.matAtria);
      laMesh.scale.set(1.06, 0.84, 0.86);
      laMesh.position.set(0.48, 0.56, -0.22);
      this.registerPickable(laMesh, 'atria');
      this.atriaGroup.add(laMesh);
      this.heartRoot.add(this.atriaGroup);

      // 5. Ascending Aorta, Aortic Arch & 3 Superior Great Branches (TubeGeometry)
      const aortaCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.06, 0.42, 0.08),
        new THREE.Vector3(0.16, 0.98, 0.05),
        new THREE.Vector3(0.08, 1.38, -0.08),
        new THREE.Vector3(-0.22, 1.36, -0.32),
        new THREE.Vector3(-0.28, 0.85, -0.52),
        new THREE.Vector3(-0.22, -0.45, -0.56)
      ]);
      const aortaMesh = new THREE.Mesh(new THREE.TubeGeometry(aortaCurve, 56, 0.21, 18, false), this.matAorta);
      aortaMesh.castShadow = !isSoftwareGl;
      this.registerPickable(aortaMesh, 'aorta');
      this.heartRoot.add(aortaMesh);

      // 3 Superior Aortic Arch Branches (Brachiocephalic, L. Carotid, L. Subclavian)
      [
        [[0.08, 1.36, -0.04], [0.02, 1.72, -0.02]],
        [[-0.04, 1.4, -0.14], [-0.08, 1.76, -0.15]],
        [[-0.18, 1.35, -0.26], [-0.26, 1.68, -0.3]]
      ].forEach(([p0, p1]) => {
        const c = new THREE.CatmullRomCurve3([new THREE.Vector3(...p0), new THREE.Vector3(...p1)]);
        const br = new THREE.Mesh(new THREE.TubeGeometry(c, 12, 0.068, 12, false), this.matAorta);
        this.registerPickable(br, 'aorta');
        this.heartRoot.add(br);
      });

      // 6. Pulmonary Trunk & Bifurcation
      const pulmCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.18, 0.34, 0.34),
        new THREE.Vector3(-0.08, 0.82, 0.36),
        new THREE.Vector3(0.28, 0.98, 0.16),
        new THREE.Vector3(0.76, 0.94, -0.08)
      ]);
      const pulmMesh = new THREE.Mesh(new THREE.TubeGeometry(pulmCurve, 34, 0.17, 16, false), this.matPulm);
      this.registerPickable(pulmMesh, 'pulmonary');
      this.heartRoot.add(pulmMesh);

      const rPulmCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.18, 0.94, 0.18),
        new THREE.Vector3(-0.34, 0.92, -0.1),
        new THREE.Vector3(-0.82, 0.86, -0.16)
      ]);
      const rPulmMesh = new THREE.Mesh(new THREE.TubeGeometry(rPulmCurve, 22, 0.13, 14, false), this.matPulm);
      this.registerPickable(rPulmMesh, 'pulmonary');
      this.heartRoot.add(rPulmMesh);

      // 7. Superior & Inferior Vena Cava
      const svcCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.62, 1.48, -0.04),
        new THREE.Vector3(-0.6, 0.88, 0.04),
        new THREE.Vector3(-0.56, 0.56, 0.06)
      ]);
      const svcMesh = new THREE.Mesh(new THREE.TubeGeometry(svcCurve, 18, 0.15, 14, false), this.matVena);
      this.registerPickable(svcMesh, 'atria');
      this.heartRoot.add(svcMesh);

      const ivcCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.54, 0.14, -0.14),
        new THREE.Vector3(-0.56, -0.82, -0.26)
      ]);
      const ivcMesh = new THREE.Mesh(new THREE.TubeGeometry(ivcCurve, 12, 0.15, 14, false), this.matVena);
      this.heartRoot.add(ivcMesh);

      // 8. Coronary Arterial Tree (LAD, LCx, RCA + Major Branches)
      this.coronaryGroup = new THREE.Group();
      this.heartRoot.add(this.coronaryGroup);

      // LAD (Anterior Interventricular Sulcus — seated cleanly atop anterior epicardium)
      const ladCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.12, 0.44, 0.56),
        new THREE.Vector3(0.11, 0.14, 0.78),
        new THREE.Vector3(0.2, -0.24, 0.76),
        new THREE.Vector3(0.32, -0.64, 0.56),
        new THREE.Vector3(0.38, -0.92, 0.34)
      ]);
      this.ladMesh = new THREE.Mesh(new THREE.TubeGeometry(ladCurve, 40, 0.038, 10, false), this.matLAD);
      this.registerPickable(this.ladMesh, 'lad');
      this.coronaryGroup.add(this.ladMesh);

      const d1Curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.15, 0.02, 0.78),
        new THREE.Vector3(0.52, -0.14, 0.66),
        new THREE.Vector3(0.76, -0.38, 0.42)
      ]);
      this.d1Mesh = new THREE.Mesh(new THREE.TubeGeometry(d1Curve, 22, 0.024, 8, false), this.matLAD);
      this.registerPickable(this.d1Mesh, 'lad');
      this.coronaryGroup.add(this.d1Mesh);

      // LCx (Left Circumflex wrapping lateral wall)
      const lcxCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.16, 0.44, 0.38),
        new THREE.Vector3(0.62, 0.3, 0.26),
        new THREE.Vector3(0.88, 0.06, -0.06),
        new THREE.Vector3(0.76, -0.22, -0.4),
        new THREE.Vector3(0.4, -0.48, -0.54)
      ]);
      this.lcxMesh = new THREE.Mesh(new THREE.TubeGeometry(lcxCurve, 36, 0.034, 10, false), this.matLCx);
      this.registerPickable(this.lcxMesh, 'lcx');
      this.coronaryGroup.add(this.lcxMesh);

      const om1Curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.82, 0.14, 0.04),
        new THREE.Vector3(0.88, -0.26, 0.08),
        new THREE.Vector3(0.76, -0.66, 0.06)
      ]);
      this.om1Mesh = new THREE.Mesh(new THREE.TubeGeometry(om1Curve, 20, 0.021, 8, false), this.matLCx);
      this.registerPickable(this.om1Mesh, 'lcx');
      this.coronaryGroup.add(this.om1Mesh);

      // RCA (Right Coronary Artery wrapping right margin -> inferior wall)
      const rcaCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.08, 0.4, 0.42),
        new THREE.Vector3(-0.52, 0.22, 0.52),
        new THREE.Vector3(-0.78, -0.14, 0.4),
        new THREE.Vector3(-0.64, -0.58, 0.2),
        new THREE.Vector3(-0.22, -0.88, 0.04),
        new THREE.Vector3(0.16, -0.96, -0.2)
      ]);
      this.rcaMesh = new THREE.Mesh(new THREE.TubeGeometry(rcaCurve, 40, 0.036, 10, false), this.matRCA);
      this.registerPickable(this.rcaMesh, 'rca');
      this.coronaryGroup.add(this.rcaMesh);

      // 9. Dynamic Stenotic Plaque / Occlusion Ring (shown during Ischemia!)
      this.plaqueMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.4,
        roughness: 0.22,
        metalness: 0.35
      });
      this.plaqueRing = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.024, 12, 24), this.plaqueMat);
      this.plaqueRing.visible = false;
      this.coronaryGroup.add(this.plaqueRing);

      // 10. Dynamic Ischemic Territory Overlay Patch (Hypoperfused Myocardium)
      this.ischemiaPatchMat = new THREE.MeshPhysicalMaterial({
        color: 0x4c1d95,
        emissive: 0x7c3aed,
        emissiveIntensity: 0.35,
        roughness: 0.68,
        metalness: 0.02,
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      this.ischemiaPatch = new THREE.Mesh(new THREE.SphereGeometry(0.56, 26, 22), this.ischemiaPatchMat);
      this.ischemiaPatch.scale.set(0.95, 1.15, 0.42);
      this.ischemiaPatch.visible = false;
      this.heartRoot.add(this.ischemiaPatch);

      // 11. InstancedMesh Hemodynamic & Conduction Flow Beads (44 beads, zero GC)
      this.flowPaths = [
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.56, 0.56, 0.06),
          new THREE.Vector3(-0.34, 0.24, 0.22),
          new THREE.Vector3(-0.22, -0.26, 0.24),
          new THREE.Vector3(-0.1, 0.72, 0.32),
          new THREE.Vector3(0.45, 0.94, 0.08)
        ]),
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.46, 0.54, -0.18),
          new THREE.Vector3(0.32, 0.14, 0.08),
          new THREE.Vector3(0.28, -0.42, 0.06),
          new THREE.Vector3(0.12, 0.68, 0.08),
          new THREE.Vector3(0.08, 1.36, -0.08),
          new THREE.Vector3(-0.26, 0.85, -0.5)
        ])
      ];
      this.beadCount = 44;
      const beadGeo = new THREE.SphereGeometry(0.032, 8, 8);
      const beadMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      this.flowInstanced = new THREE.InstancedMesh(beadGeo, beadMat, this.beadCount);
      this.flowInstanced.frustumCulled = false;
      this.beadSeeds = [];
      for (let i = 0; i < this.beadCount; i++) {
        const isArterial = i >= this.beadCount / 2;
        const seed = {
          pathIdx: isArterial ? 1 : 0,
          offset: (i % (this.beadCount / 2)) / (this.beadCount / 2),
          jitter: ((i * 37) % 10) * 0.005
        };
        this.beadSeeds.push(seed);
        this.flowPaths[seed.pathIdx].getPointAt(seed.offset, _vec3);
        _vec3.x += seed.jitter;
        _vec3.y += seed.jitter * 0.5;
        _scale.set(0.75, 0.75, 0.75);
        _mat4.compose(_vec3, _quat.identity(), _scale);
        this.flowInstanced.setMatrixAt(i, _mat4);
        _colorA.setHex(isArterial ? 0x34d399 : 0x38bdf8);
        this.flowInstanced.setColorAt(i, _colorA);
      }
      this.flowInstanced.instanceMatrix.needsUpdate = true;
      if (this.flowInstanced.instanceColor) this.flowInstanced.instanceColor.needsUpdate = true;
      this.flowInstanced.computeBoundingSphere();
      this.heartRoot.add(this.flowInstanced);
    }

    buildStudioPedestal() {
      // 12. Grounded Studio Base Ring + Soft Radial Contact Shadow Plane
      const shadowTex = createContactShadowTexture();
      this.shadowTex = shadowTex;
      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 3.4),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.44, depthWrite: false })
      );
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.set(0, -1.48, 0);
      this.scene.add(shadowPlane);

      const baseRingPts = [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(1.25, 0),
        new THREE.Vector2(1.28, 0.04),
        new THREE.Vector2(1.18, 0.08),
        new THREE.Vector2(0.01, 0.08)
      ];
      const baseGeo = new THREE.LatheGeometry(baseRingPts, 48);
      this.baseMat = new THREE.MeshStandardMaterial({
        color: 0x0f1d32,
        roughness: 0.34,
        metalness: 0.72
      });
      const baseMesh = new THREE.Mesh(baseGeo, this.baseMat);
      baseMesh.position.set(0, -1.56, 0);
      baseMesh.receiveShadow = !isSoftwareGl;
      this.scene.add(baseMesh);

      const accentRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.22, 0.012, 10, 64),
        new THREE.MeshBasicMaterial({ color: 0x10b981 })
      );
      accentRing.rotation.x = Math.PI / 2;
      accentRing.position.set(0, -1.475, 0);
      this.scene.add(accentRing);
    }

    syncThemeColors() {
      if (!this.scene) return;
      const theme = document.documentElement.getAttribute('data-v41-theme') || 'clinical-night';
      let bgHex = 0x060d18;
      let baseHex = 0x102036;
      if (theme === 'pearl-light') {
        bgHex = 0xe4edf7;
        baseHex = 0xcbd5e1;
      } else if (theme === 'cardiac-emerald') {
        bgHex = 0x041311;
        baseHex = 0x0a2923;
      } else if (theme === 'oled-night') {
        bgHex = 0x020408;
        baseHex = 0x0b1220;
      }
      this.scene.background = new THREE.Color(bgHex);
      this.scene.fog = new THREE.FogExp2(bgHex, 0.065);
      if (this.baseMat) this.baseMat.color.setHex(baseHex);
    }

    setTerritory(id) {
      if (!TERRITORIES[id]) return;
      this.territory = id;
      if (this.scene) {
        // Reset coronary emissives
        [this.matLAD, this.matLCx, this.matRCA].forEach((m) => {
          m.color.setHex(0xef4444);
          m.emissive.setHex(0x220408);
          m.emissiveIntensity = 0.38;
        });

        if (id === 'normal') {
          this.plaqueRing.visible = false;
          this.ischemiaPatch.visible = false;
        } else if (id === 'anterior_lad') {
          this.matLAD.color.setHex(0xfacc15);
          this.matLAD.emissive.setHex(0xea580c);
          this.matLAD.emissiveIntensity = 1.25;
          this.plaqueRing.position.set(0.14, 0.02, 0.78);
          this.plaqueRing.rotation.set(0.35, 0.1, 0.18);
          this.plaqueRing.visible = true;
          this.ischemiaPatch.position.set(0.28, -0.3, 0.5);
          this.ischemiaPatch.rotation.set(0.15, 0.35, -0.2);
          this.ischemiaPatch.visible = true;
        } else if (id === 'inferior_rca') {
          this.matRCA.color.setHex(0xfacc15);
          this.matRCA.emissive.setHex(0xea580c);
          this.matRCA.emissiveIntensity = 1.25;
          this.plaqueRing.position.set(-0.7, -0.32, 0.32);
          this.plaqueRing.rotation.set(0.5, 0.9, 0.1);
          this.plaqueRing.visible = true;
          this.ischemiaPatch.position.set(-0.22, -0.74, 0.12);
          this.ischemiaPatch.rotation.set(0.95, -0.3, 0.2);
          this.ischemiaPatch.visible = true;
        } else if (id === 'lateral_lcx') {
          this.matLCx.color.setHex(0xfacc15);
          this.matLCx.emissive.setHex(0xea580c);
          this.matLCx.emissiveIntensity = 1.25;
          this.plaqueRing.position.set(0.8, 0.14, 0.02);
          this.plaqueRing.rotation.set(0.2, 1.35, 0.3);
          this.plaqueRing.visible = true;
          this.ischemiaPatch.position.set(0.7, -0.22, -0.06);
          this.ischemiaPatch.rotation.set(0.1, 1.45, -0.15);
          this.ischemiaPatch.visible = true;
        }
      }
      this.emitState();
    }

    setRhythm(id) {
      if (!RHYTHMS[id]) return;
      this.rhythm = id;
      this.bpm = RHYTHMS[id].bpm;
      this.emitState();
    }

    syncFromActiveCcuBed() {
      try {
        const beds = Core ? Core.safeJsonParse(localStorage.getItem('V37_WARD_BEDS'), []) : [];
        if (Array.isArray(beds) && beds.length) {
          const active = beds.find((b) => Number(b.hr) > 30) || beds[0];
          const hr = Number(active && active.hr);
          if (hr >= 35 && hr <= 210) {
            this.bpm = Math.round(hr);
            if (hr >= 115) this.rhythm = 'tachy_130';
            else if (hr <= 54) this.rhythm = 'brady_48';
            else this.rhythm = 'sinus_72';
            this.emitState();
          }
        }
      } catch (e) {}
    }

    setCutaway(v) {
      this.targetCutaway = Math.max(0, Math.min(1, Number(v) || 0));
      this.emitState();
    }

    setCameraPreset(presetName) {
      const p = CAMERA_PRESETS[presetName];
      if (!p || !this.camera) return;
      this.camAnim = {
        pos: new THREE.Vector3(...p.pos),
        target: new THREE.Vector3(...p.target)
      };
    }

    pickAnatomy(ev) {
      const now = performance.now();
      if (now - this.lastRaycastMs < 60 || !this.camera || !this.renderer) return;
      this.lastRaycastMs = now;

      const rect = this.renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      _pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(_pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.clickableMeshes, false);
      if (hits.length > 0) {
        const pid = hits[0].object.userData.partId;
        if (pid && ANATOMY_INFO[pid]) {
          this.selectedPart = pid;
          this.partListeners.forEach((fn) => fn(ANATOMY_INFO[pid], pid));
        }
      }
    }

    mountInto(hostEl, mode) {
      if (!hostEl) return;
      this.mode = mode;
      if (this.fallback) {
        hostEl.innerHTML = '<div class="v42-webgl-fallback">'
          + '<svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="1.8"><path d="M19.5 12.6L12 20l-7.5-7.4a5 5 0 0 1 7.1-7.1L12 6l.4-.5a5 5 0 0 1 7.1 7.1z"/><path d="M4 12h4l1.5-2.6L12 14.4l1.5-2.4H16"/></svg>'
          + '<strong>نمای جایگزین قلب (WebGL در دسترس نیست)</strong>'
          + '<span>پرفیوژن و سناریوهای ایسکمی کرونری همچنان فعال هستند.</span>'
          + '</div>';
        return;
      }

      if (this.renderer.domElement.parentNode !== hostEl) {
        hostEl.innerHTML = '';
        hostEl.appendChild(this.renderer.domElement);
      }
      this.syncThemeColors();
      this.resizeToHost(hostEl, true);
      if (!this.shadersCompiled && !isSoftwareGl && this.isContextReady()) {
        this.shadersCompiled = true;
        try { this.renderer.compile(this.scene, this.camera); } catch (e) {}
      }
      this.start();
    }

    resizeToHost(hostEl, skipRender = false) {
      if (!this.isContextReady() || !hostEl) return;
      const w = Math.max(120, Math.round(hostEl.clientWidth || window.innerWidth));
      const h = Math.max(120, Math.round(hostEl.clientHeight || 300));
      const aspect = w / h;
      this.camera.fov = aspect < 0.85 ? 52 : (aspect < 1.05 ? 44 : 38);
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      if (!skipRender && this.scene && this.mode !== 'paused' && this.isContextReady()) {
        try { this.renderer.render(this.scene, this.camera); } catch (e) {}
      }
    }

    emitState() {
      const snap = {
        mode: this.mode,
        territory: this.territory,
        territoryInfo: TERRITORIES[this.territory],
        rhythm: this.rhythm,
        rhythmInfo: RHYTHMS[this.rhythm],
        bpm: this.bpm,
        cutaway: this.targetCutaway
      };
      this.stateListeners.forEach((fn) => fn(snap));
    }

    onState(fn) { this.stateListeners.push(fn); }
    onPart(fn) { this.partListeners.push(fn); }

    step(dt) {
      const reduced = document.body.classList.contains('v41-motion-low');
      const rInfo = RHYTHMS[this.rhythm] || RHYTHMS.sinus_72;
      const bps = (this.bpm || 72) / 60;

      // Advance cardiac phase (irregular RR interval when AFib selected)
      const jitter = rInfo.irregular ? (1 + Math.sin(this.phase * 2.7) * 0.22 + Math.cos(this.phase * 4.3) * 0.14) : 1;
      if (!reduced) this.phase += dt * bps * Math.PI * 2 * jitter;

      // Physiologic dual-peak cardiac contraction (systolic squeeze + atrial kick)
      const cycle = (this.phase % (Math.PI * 2)) / (Math.PI * 2);
      const systole = Math.exp(-Math.pow((cycle - 0.18) / 0.09, 2));
      const atrialKick = Math.exp(-Math.pow((cycle - 0.85) / 0.08, 2));
      const hypokinesia = this.territory === 'normal' ? 1 : 0.62;

      const lvScale = 1 - systole * 0.068 * hypokinesia;
      const lvStretch = 1 + systole * 0.042 * hypokinesia;
      this.lvMesh.scale.set(lvScale, lvStretch, lvScale);

      const rvScale = 1 - systole * 0.062;
      this.rvMesh.scale.set(rvScale, 1 + systole * 0.036, rvScale);

      const atrScale = 1 + atrialKick * 0.055;
      this.atriaGroup.scale.set(atrScale, 1 - atrialKick * 0.03, atrScale);

      // Smooth exponential damping for Anatomical Cutaway
      const dampFactor = 1 - Math.exp(-7.5 * dt);
      this.currentCutaway += (this.targetCutaway - this.currentCutaway) * dampFactor;
      const c = this.currentCutaway;

      // Slide anterior RV cutaway wall smoothly aside & fade to expose interior chambers & valves
      this.interiorGroup.visible = c > 0.04;
      this.anteriorShellGroup.position.set(-c * 1.12, c * 0.08, c * 0.72);
      this.anteriorShellGroup.rotation.y = -c * 0.58;
      this.matRV.transparent = c > 0.05;
      this.matRV.opacity = 1 - c * 0.62;

      // Flex cardiac valve leaflets synchronously with systole
      if (this.interiorGroup.visible) {
        for (let i = 0; i < this.valveLeaflets.length; i++) {
          const lf = this.valveLeaflets[i];
          lf.rotation.x = lf.userData.baseRotX + lf.userData.side * systole * 0.34;
        }
      }

      // Dynamic ischemia overlay breathing & stenotic plaque ring emphasis
      if (this.ischemiaPatch.visible) {
        const targetOp = 0.52 * (1 - c * 0.45);
        this.ischemiaPatchMat.opacity += (targetOp - this.ischemiaPatchMat.opacity) * dampFactor;
        const pScale = 1 + Math.sin(this.phase * 1.5) * 0.1;
        this.plaqueRing.scale.setScalar(pScale);
      } else {
        this.ischemiaPatchMat.opacity = 0;
      }

      // Gentle ambient rotation in widget mode (stops automatically during manual control or fullscreen inspection)
      if (!reduced && this.mode === 'widget') {
        this.heartRoot.rotation.y += dt * 0.24;
      }

      // Animate InstancedMesh hemodynamic & conduction flow beads (Zero GC!)
      const flowSpeed = 0.22 + (this.bpm / 220) * 0.26;
      const showFlow = this.mode === 'fullscreen' || c > 0.12;
      this.flowInstanced.visible = showFlow;
      if (showFlow) {
        for (let i = 0; i < this.beadCount; i++) {
          const sd = this.beadSeeds[i];
          const t = (sd.offset + (this.phase * 0.045 * flowSpeed)) % 1;
          this.flowPaths[sd.pathIdx].getPointAt(t, _vec3);
          _vec3.x += sd.jitter;
          _vec3.y += sd.jitter * 0.5;
          const bSize = 0.7 + systole * 0.45;
          _scale.set(bSize, bSize, bSize);
          _mat4.compose(_vec3, _quat.identity(), _scale);
          this.flowInstanced.setMatrixAt(i, _mat4);
        }
        this.flowInstanced.instanceMatrix.needsUpdate = true;
      }

      // Smooth damped camera preset transitions
      if (this.camAnim) {
        const k = 1 - Math.exp(-6.2 * dt);
        this.camera.position.lerp(this.camAnim.pos, k);
        this.controls.target.lerp(this.camAnim.target, k);
        if (this.camera.position.distanceTo(this.camAnim.pos) < 0.03) {
          this.camAnim = null;
        }
      }

      this.controls.update();
    }

    afterDraw(cb) {
      if (!this.isContextReady()) {
        this.stop();
        return;
      }
      const gl = this.renderer.getContext();
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (!this.running || !this.isContextReady()) {
            if (sync && gl && !gl.isContextLost()) gl.deleteSync(sync);
            return;
          }
          const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (st === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            this.frameId = window.setTimeout(cb, 80);
          }
        };
        this.frameId = window.setTimeout(poll, 5);
      } else {
        this.frameId = window.setTimeout(cb, 90);
      }
    }

    start() {
      if (!this.isContextReady() || this.running) return;
      this.running = true;
      this.lastTime = performance.now();

      const tick = () => {
        if (!this.running || !this.isContextReady()) {
          this.stop();
          return;
        }
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
        this.lastTime = now;

        this.step(dt);
        if (!this.isContextReady()) {
          this.stop();
          return;
        }
        try {
          this.renderer.render(this.scene, this.camera);
        } catch (e) {
          this.stop();
          return;
        }

        if (isSoftwareGl) this.afterDraw(tick);
        else this.frameId = window.requestAnimationFrame(tick);
      };

      tick();
    }

    stop() {
      this.running = false;
      if (this.frameId) {
        window.cancelAnimationFrame(this.frameId);
        window.clearTimeout(this.frameId);
        this.frameId = 0;
      }
    }
  }

  // --------------------------------------------------------------------------
  // UI Controller: Bento Home Live Widget + 100vw Fullscreen 3D Studio Modal
  // --------------------------------------------------------------------------
  let engine = null;
  let studioOpen = false;

  function ensureEngine() {
    if (!engine) {
      engine = new CardiacHeartEngine();
      engine.syncFromActiveCcuBed();
    }
    return engine;
  }

  function mountWidgetInBentoHome() {
    const home = document.getElementById('v41BentoHome');
    if (!home) return;

    let card = document.getElementById('v42HeartWidgetCard');
    if (!card) {
      card = document.createElement('section');
      card.id = 'v42HeartWidgetCard';
      card.setAttribute('aria-label', 'ویجت سه‌بعدی زنده قلب تپنده');
      card.innerHTML = ''
        + '<div class="v42-hw-grid">'
        + '  <div class="v42-hw-stage">'
        + '    <div class="v42-canvas-mount" id="v42WidgetCanvasHost"></div>'
        + '    <div class="v42-hw-stage-badge">'
        + '      <span class="v41-num" id="v42WidgetBpm">72 BPM</span>'
        + '      <span style="opacity:.45;">|</span>'
        + '      <span id="v42WidgetTerrBadge">پرفیوژن طبیعی</span>'
        + '    </div>'
        + '    <button type="button" class="v42-hw-expand-fab" id="v42OpenFullscreenBtn">'
        + '      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>'
        + '      <span>نمای تمام‌صفحه سه‌بعدی</span>'
        + '    </button>'
        + '  </div>'
        + '  <div class="v42-hw-info">'
        + '    <div>'
        + '      <h2 class="v42-hw-title">استودیوی سه‌بعدی قلب، برش آناتومیک و ایسکمی کرونری</h2>'
        + '      <p class="v42-hw-desc">قلب را بچرخانید، شریان درگیر کرونری را انتخاب کنید یا در نمای تمام‌صفحه با برش آناتومیک حفره‌ها و دریچه‌ها را بررسی کنید.</p>'
        + '    </div>'
        + '    <div class="v42-hw-pills" id="v42WidgetTerrPills">'
        + '      <button type="button" class="v42-terr-btn active" data-terr="normal">طبیعی</button>'
        + '      <button type="button" class="v42-terr-btn" data-terr="anterior_lad">LAD قدامی</button>'
        + '      <button type="button" class="v42-terr-btn" data-terr="inferior_rca">RCA تحتانی</button>'
        + '      <button type="button" class="v42-terr-btn" data-terr="lateral_lcx">LCx جانبی</button>'
        + '    </div>'
        + '    <div class="v42-hw-meta-strip">'
        + '      <span id="v42WidgetLeads">لیدهای ECG: بدون تغییر ST</span>'
        + '      <span id="v42WidgetArtery" style="color:var(--v41-accent);font-weight:700;">عروق باز (TIMI 3)</span>'
        + '    </div>'
        + '    <div class="v42-hw-actions">'
        + '      <button type="button" class="v41-cta-primary" id="v42WidgetFullCta" style="min-height:42px;padding:0 16px;">باز کردن استودیو تمام‌صفحه و برش آناتومیک</button>'
        + '      <button type="button" class="v41-cta-secondary" id="v42WidgetGoogleCta" style="min-height:42px;padding:0 14px;">استعلام گایدلاین گوگل</button>'
        + '    </div>'
        + '  </div>'
        + '</div>';

      const hero = home.querySelector('.v41-hero-card');
      if (hero && hero.parentNode) hero.parentNode.insertBefore(card, hero.nextSibling);
      else home.insertBefore(card, home.firstChild);

      document.getElementById('v42OpenFullscreenBtn').onclick = () => openFullscreenStudio();
      document.getElementById('v42WidgetFullCta').onclick = () => openFullscreenStudio();
      document.getElementById('v42WidgetGoogleCta').onclick = () => {
        openFullscreenStudio();
        setTimeout(() => runStudioIschemiaGuideline(), 180);
      };
      card.querySelectorAll('[data-terr]').forEach((b) => {
        b.onclick = () => ensureEngine().setTerritory(b.getAttribute('data-terr'));
      });
    }

    const eng = ensureEngine();
    syncWidgetLabels(eng);
    if (!studioOpen && document.body.classList.contains('v41-home-active')) {
      const host = document.getElementById('v42WidgetCanvasHost');
      if (host) eng.mountInto(host, 'widget');
    }
  }

  function syncWidgetLabels(eng) {
    const tInfo = TERRITORIES[eng.territory] || TERRITORIES.normal;
    const bpmEl = document.getElementById('v42WidgetBpm');
    const tbEl = document.getElementById('v42WidgetTerrBadge');
    const lEl = document.getElementById('v42WidgetLeads');
    const aEl = document.getElementById('v42WidgetArtery');
    if (bpmEl) bpmEl.textContent = eng.bpm + ' BPM';
    if (tbEl) tbEl.textContent = tInfo.label;
    if (lEl) lEl.textContent = 'لیدهای ECG: ' + tInfo.leads;
    if (aEl) aEl.textContent = tInfo.artery;

    document.querySelectorAll('#v42WidgetTerrPills [data-terr]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-terr') === eng.territory);
    });
  }

  function ensureFullscreenModal() {
    if (document.getElementById('v42HeartStudioModal')) return;
    const modal = document.createElement('div');
    modal.id = 'v42HeartStudioModal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-label', 'استودیو تمام‌صفحه قلب سه‌بعدی');
    modal.innerHTML = ''
      + '<div id="v42StudioCanvasHost"></div>'
      + '<div class="v42-studio-top">'
      + '  <div class="v42-studio-title-pill">'
      + '    <strong style="font-size:14px;">استودیو قلب سه‌بعدی CCU</strong>'
      + '    <span style="opacity:.4;">|</span>'
      + '    <span class="v41-num" id="v42StudioBpm" style="color:#34d399;font-weight:800;">72 BPM</span>'
      + '    <span style="opacity:.4;">|</span>'
      + '    <span id="v42StudioTerrTxt" style="font-size:12.5px;">پرفیوژن طبیعی</span>'
      + '  </div>'
      + '  <button type="button" class="v42-studio-close" id="v42StudioCloseBtn">بستن نمای سه‌بعدی ✕</button>'
      + '</div>'
      + '<div id="v42StudioPartCard"></div>'
      + '<div id="v42StudioGuideDrawer">'
      + '  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">'
      + '    <strong style="font-size:14px;">گایدلاین زنده AHA/ESC (جستجوی گوگل)</strong>'
      + '    <button type="button" class="v42-dock-pill" id="v42CloseGuideBtn">بستن</button>'
      + '  </div>'
      + '  <div id="v42StudioGuideBody"></div>'
      + '</div>'
      + '<div id="v42StudioDockWrap">'
      + '  <button type="button" class="v42-dock-toggle" id="v42DockToggleBtn">▾ مخفی‌سازی کنترل‌ها</button>'
      + '  <div class="v42-studio-dock">'
      + '    <div class="v42-dock-group">'
      + '      <span class="v42-dock-lbl">برش آناتومیک: <b class="v41-num" id="v42CutVal">0%</b></span>'
      + '      <input type="range" class="v42-dock-slider" id="v42CutSlider" min="0" max="100" value="0" aria-label="اسلایدر برش آناتومیک قلب">'
      + '    </div>'
      + '    <div class="v42-dock-group" id="v42StudioTerrGroup">'
      + '      <span class="v42-dock-lbl">ایسکمی:</span>'
      + '      <button type="button" class="v42-dock-pill active" data-st-terr="normal">طبیعی</button>'
      + '      <button type="button" class="v42-dock-pill is-danger" data-st-terr="anterior_lad">LAD قدامی</button>'
      + '      <button type="button" class="v42-dock-pill is-danger" data-st-terr="inferior_rca">RCA تحتانی</button>'
      + '      <button type="button" class="v42-dock-pill is-danger" data-st-terr="lateral_lcx">LCx جانبی</button>'
      + '    </div>'
      + '    <div class="v42-dock-group" id="v42StudioRhythmGroup">'
      + '      <span class="v42-dock-lbl">ریتم:</span>'
      + '      <button type="button" class="v42-dock-pill active" data-st-rhy="sinus_72">۷۲</button>'
      + '      <button type="button" class="v42-dock-pill" data-st-rhy="tachy_130">۱۳۰</button>'
      + '      <button type="button" class="v42-dock-pill" data-st-rhy="afib_115">AFib</button>'
      + '      <button type="button" class="v42-dock-pill" data-st-rhy="brady_48">۴۸</button>'
      + '    </div>'
      + '    <div class="v42-dock-group">'
      + '      <button type="button" class="v42-dock-pill" data-st-cam="anterior">قدامی</button>'
      + '      <button type="button" class="v42-dock-pill" data-st-cam="coronary">کرونری</button>'
      + '      <button type="button" class="v42-dock-pill" data-st-cam="valves">دریچه‌ها</button>'
      + '      <button type="button" class="v42-dock-pill is-google" id="v42StudioGoogleBtn">گایدلاین گوگل</button>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    document.body.appendChild(modal);

    document.getElementById('v42StudioCloseBtn').onclick = closeFullscreenStudio;
    document.getElementById('v42CloseGuideBtn').onclick = () => {
      document.getElementById('v42StudioGuideDrawer')?.classList.remove('open');
    };

    const dockWrap = document.getElementById('v42StudioDockWrap');
    const toggleBtn = document.getElementById('v42DockToggleBtn');
    toggleBtn.onclick = () => {
      const collapsed = dockWrap.classList.toggle('collapsed');
      toggleBtn.textContent = collapsed ? '▴ نمایش کنترل‌ها' : '▾ مخفی‌سازی کنترل‌ها';
    };

    const cutSlider = document.getElementById('v42CutSlider');
    cutSlider.oninput = () => {
      const pct = Number(cutSlider.value) || 0;
      document.getElementById('v42CutVal').textContent = pct + '%';
      ensureEngine().setCutaway(pct / 100);
    };

    modal.querySelectorAll('[data-st-terr]').forEach((b) => {
      b.onclick = () => {
        const tid = b.getAttribute('data-st-terr');
        ensureEngine().setTerritory(tid);
        if (tid === 'anterior_lad') ensureEngine().setCameraPreset('coronary');
        else if (tid === 'inferior_rca') ensureEngine().setCameraPreset('inferior');
        else if (tid === 'lateral_lcx') ensureEngine().setCameraPreset('coronary');
        else ensureEngine().setCameraPreset('anterior');
      };
    });

    modal.querySelectorAll('[data-st-rhy]').forEach((b) => {
      b.onclick = () => ensureEngine().setRhythm(b.getAttribute('data-st-rhy'));
    });

    modal.querySelectorAll('[data-st-cam]').forEach((b) => {
      b.onclick = () => {
        const cam = b.getAttribute('data-st-cam');
        ensureEngine().setCameraPreset(cam);
        if (cam === 'valves' && ensureEngine().targetCutaway < 0.5) {
          cutSlider.value = '75';
          document.getElementById('v42CutVal').textContent = '75%';
          ensureEngine().setCutaway(0.75);
        }
      };
    });

    document.getElementById('v42StudioGoogleBtn').onclick = runStudioIschemiaGuideline;
  }

  function syncStudioHud(snap) {
    const bpmEl = document.getElementById('v42StudioBpm');
    const terrEl = document.getElementById('v42StudioTerrTxt');
    if (bpmEl) bpmEl.textContent = snap.bpm + ' BPM';
    if (terrEl) terrEl.textContent = snap.territoryInfo.label + ' · ' + snap.territoryInfo.leads;

    const cutPct = Math.round((Number(snap.cutaway) || 0) * 100);
    const cutSlider = document.getElementById('v42CutSlider');
    const cutVal = document.getElementById('v42CutVal');
    if (cutSlider && Number(cutSlider.value) !== cutPct) cutSlider.value = String(cutPct);
    if (cutVal) cutVal.textContent = cutPct + '%';

    document.querySelectorAll('[data-st-terr]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-st-terr') === snap.territory);
    });
    document.querySelectorAll('[data-st-rhy]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-st-rhy') === snap.rhythm);
    });

    const partCard = document.getElementById('v42StudioPartCard');
    if (partCard && snap.territory !== 'normal') {
      partCard.innerHTML = '<div class="v42-part-title v42-part-title--alert">' + esc(snap.territoryInfo.label) + ' (' + esc(snap.territoryInfo.leads) + ')</div>'
        + '<div>' + esc(snap.territoryInfo.nursing) + '</div>';
      partCard.classList.add('visible');
    } else if (partCard && !ensureEngine().selectedPart) {
      partCard.classList.remove('visible');
    }
  }

  async function runStudioIschemiaGuideline() {
    const drawer = document.getElementById('v42StudioGuideDrawer');
    const body = document.getElementById('v42StudioGuideBody');
    if (!drawer || !body) return;
    drawer.classList.add('open');

    const eng = ensureEngine();
    const tInfo = TERRITORIES[eng.territory] || TERRITORIES.normal;
    if (!window.V42Search || typeof window.V42Search.queryGrounding !== 'function') {
      body.innerHTML = '<div style="font-size:13px;">ماژول جستجوی گوگل در دسترس نیست.</div>';
      return;
    }

    body.innerHTML = '<div style="font-size:13px;color:var(--v41-muted);">در حال استعلام زنده گایدلاین AHA/ESC از گوگل برای «' + esc(tInfo.label) + '»...</div>';
    try {
      const res = await window.V42Search.queryGrounding({
        query: tInfo.query,
        scope: 'ischemia',
        context: 'وضعیت انتخاب‌شده در مدل سه‌بعدی: ' + tInfo.label + ' | شریان: ' + tInfo.artery + ' | لیدها: ' + tInfo.leads + ' | ضربان: ' + eng.bpm + ' BPM'
      });
      window.V42Search.renderGroundedResultInto(body, res, { label: 'منابع AHA/ESC تاییدشده گوگل' });
    } catch (err) {
      body.innerHTML = '<div style="font-size:13px;color:#fca5a5;">' + esc(err.message || 'خطا در استعلام گایدلاین') + '</div>';
    }
  }

  function openFullscreenStudio() {
    ensureFullscreenModal();
    const modal = document.getElementById('v42HeartStudioModal');
    const host = document.getElementById('v42StudioCanvasHost');
    if (!modal || !host) return;
    studioOpen = true;
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';

    const eng = ensureEngine();
    eng.mountInto(host, 'fullscreen');
    eng.emitState();
  }

  function closeFullscreenStudio() {
    const modal = document.getElementById('v42HeartStudioModal');
    if (modal) modal.classList.remove('open');
    document.body.style.overflow = '';
    studioOpen = false;

    const eng = ensureEngine();
    eng.setCutaway(0);
    const cutSlider = document.getElementById('v42CutSlider');
    if (cutSlider) cutSlider.value = '0';
    const cutVal = document.getElementById('v42CutVal');
    if (cutVal) cutVal.textContent = '0%';

    if (document.body.classList.contains('v41-home-active')) {
      const host = document.getElementById('v42WidgetCanvasHost');
      if (host) eng.mountInto(host, 'widget');
    } else {
      eng.mode = 'paused';
      eng.stop();
    }
  }

  function wireLifecycleHooks() {
    const eng = ensureEngine();
    eng.onState((snap) => {
      syncWidgetLabels(eng);
      syncStudioHud(snap);
    });
    eng.onPart((info) => {
      const card = document.getElementById('v42StudioPartCard');
      if (card && studioOpen) {
        card.innerHTML = '<div class="v42-part-title">' + esc(info.title) + '</div>'
          + '<div>' + esc(info.detail) + '</div>';
        card.classList.add('visible');
      }
    });

    // Resize smoothly for active container
    window.addEventListener('resize', () => {
      if (!engine || engine.fallback) return;
      const host = studioOpen
        ? document.getElementById('v42StudioCanvasHost')
        : document.getElementById('v42WidgetCanvasHost');
      if (host && host.offsetParent !== null) engine.resizeToHost(host);
    });

    // Keyboard shortcuts in Fullscreen Studio (Escape to close, H to toggle dock)
    document.addEventListener('keydown', (e) => {
      if (!studioOpen) return;
      if (e.key === 'Escape') closeFullscreenStudio();
      else if (e.key === 'h' || e.key === 'H') {
        document.getElementById('v42DockToggleBtn')?.click();
      }
    });

    // Sync Three.js background & fog whenever v41 theme changes
    const rootObs = new MutationObserver(() => {
      if (engine) engine.syncThemeColors();
    });
    rootObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-v41-theme'] });

    // Pause WebGL cleanly when navigating away from Bento Home; re-mount when returning Home!
    const bodyObs = new MutationObserver(() => {
      if (studioOpen) return;
      const isHome = document.body.classList.contains('v41-home-active');
      if (isHome) {
        const host = document.getElementById('v42WidgetCanvasHost');
        const alreadyMounted = engine && engine.mode === 'widget' && engine.running && host && engine.renderer && engine.renderer.domElement.parentNode === host;
        if (!alreadyMounted) setTimeout(() => mountWidgetInBentoHome(), 30);
      } else if (engine && engine.mode !== 'paused') {
        engine.mode = 'paused';
        engine.stop();
      }
    });
    bodyObs.observe(document.body, { attributes: true, attributeFilter: ['class'] });

    // Re-attach widget cleanly if v41 re-renders #v41BentoHome innerHTML
    const homeEl = document.getElementById('v41BentoHome');
    if (homeEl) {
      const homeObs = new MutationObserver(() => {
        if (!document.getElementById('v42HeartWidgetCard')) {
          mountWidgetInBentoHome();
        }
      });
      homeObs.observe(homeEl, { childList: true });
    }
  }

  function init() {
    mountWidgetInBentoHome();
    wireLifecycleHooks();

    window.V42Heart = {
      version: '42',
      openFullscreen: openFullscreenStudio,
      closeFullscreen: closeFullscreenStudio,
      setTerritory: (id) => ensureEngine().setTerritory(id),
      setRhythm: (id) => ensureEngine().setRhythm(id),
      setCutaway: (v) => ensureEngine().setCutaway(v),
      isSoftwareGl
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(init, 140));
  } else {
    setTimeout(init, 140);
  }
})();
