/* ============================================================================
 * Multi-Specialty 3D Clinical Studios v48 — Procedural 3D Model Factories,
 * Shared PBR/X-Ray/Hologram Shaders & Clinical Web Audio Synthesizer
 * - 12 Composite Multi-Part Procedural Models (6–12+ distinct parts each)
 * - Zero external .glb / .png / .mp3 dependencies (100% offline-ready PWA)
 * - sRGB procedural Canvas textures + RoomEnvironment PBR reflections
 * - Pre-allocated math helpers for zero GC pressure in animation loops
 * ============================================================================ */
(function () {
  'use strict';

  // --------------------------------------------------------------------------
  // 1. Procedural Canvas PBR Textures (sRGB Albedo & Linear Bump)
  // --------------------------------------------------------------------------
  function makeProceduralTexture(THREE, kind, baseHex, accentHex, maxAniso) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = baseHex || '#8b4553';
    ctx.fillRect(0, 0, 256, 256);

    if (kind === 'organic') {
      for (let i = 0; i < 420; i++) {
        const x = (Math.sin(i * 19.3) * 0.5 + 0.5) * 256;
        const y = (Math.cos(i * 27.1) * 0.5 + 0.5) * 256;
        const r = 4 + (i % 14);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.07)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = accentHex || 'rgba(255,180,190,0.16)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 24; i++) {
        ctx.beginPath();
        ctx.moveTo(0, (i / 24) * 256);
        ctx.bezierCurveTo(84, (i / 24) * 256 + 12, 172, (i / 24) * 256 - 12, 256, (i / 24) * 256);
        ctx.stroke();
      }
    } else if (kind === 'cortex') {
      // Soft realistic cortical gyri & sulci undulations
      ctx.fillStyle = '#cf8a92';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 42; i++) {
        const y = (i / 42) * 256;
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(92,38,48,0.28)' : 'rgba(255,220,224,0.22)';
        ctx.lineWidth = i % 2 === 0 ? 2.6 : 3.4;
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let x = 0; x <= 256; x += 16) {
          ctx.lineTo(x, y + Math.sin(x * 0.09 + i * 1.7) * 5.2 + Math.cos(x * 0.045 - i) * 3.1);
        }
        ctx.stroke();
      }
    } else if (kind === 'bone') {
      ctx.strokeStyle = 'rgba(180,165,140,0.22)';
      ctx.lineWidth = 1.2;
      for (let x = 0; x < 256; x += 6) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + Math.sin(x) * 2, 256);
        ctx.stroke();
      }
    } else if (kind === 'grid') {
      ctx.strokeStyle = accentHex || 'rgba(56,189,248,0.25)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 256; i += 16) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
      }
    } else if (kind === 'metal') {
      for (let y = 0; y < 256; y += 2) {
        ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
        ctx.fillRect(0, y, 256, 1);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    if (maxAniso) tex.anisotropy = Math.min(8, maxAniso);
    tex.needsUpdate = true;
    return tex;
  }

  function makeContactShadowMesh(THREE, radius) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,0,0,0.52)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.72 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -2.18;
    mesh.renderOrder = -1;
    return mesh;
  }

  // --------------------------------------------------------------------------
  // 2. Shared Custom GLSL Shaders (X-Ray Fresnel + Hologram Scanline)
  // --------------------------------------------------------------------------
  function createXRayMaterial(THREE, tintHex) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(tintHex || 0x38bdf8) },
        uTime: { value: 0 },
        uIntensity: { value: 1.45 },
        uClipZ: { value: 5.0 }
      },
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vec4 mvPosition = viewMatrix * wp;
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPosition.xyz);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uTime;
        uniform float uIntensity;
        uniform float uClipZ;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;
        void main() {
          if (vWorldPos.z > uClipZ) discard;
          float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
          float rim = pow(1.0 - clamp(ndv, 0.0, 1.0), 1.85);
          float core = 0.16 + rim * 0.82;
          vec3 col = mix(uColor * 0.65, vec3(0.92, 0.98, 1.0), rim * 0.72) * uIntensity;
          gl_FragColor = vec4(col, clamp(core, 0.18, 0.94));
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    });
  }

  function createHologramMaterial(THREE, tintHex) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(tintHex || 0x2dd4bf) },
        uTime: { value: 0 },
        uClipZ: { value: 5.0 }
      },
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vec4 mvPosition = viewMatrix * wp;
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPosition.xyz);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uTime;
        uniform float uClipZ;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;
        void main() {
          if (vWorldPos.z > uClipZ) discard;
          float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
          float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 1.75);
          float scan = 0.58 + 0.42 * sin(vWorldPos.y * 28.0 - uTime * 4.5);
          float sweep = smoothstep(0.88, 1.0, sin(vWorldPos.y * 2.4 - uTime * 1.8));
          vec3 col = uColor * (0.78 + fresnel * 1.25) * (0.78 + 0.22 * scan) + vec3(0.45, 0.96, 1.0) * (sweep * 0.55 + fresnel * 0.28);
          float alpha = clamp(0.24 + fresnel * 0.66 + sweep * 0.22, 0.22, 0.94);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    });
  }

  function tagAnatomy(obj, key) {
    obj.traverse((child) => {
      if (child.isMesh) {
        child.userData.anatomyKey = key;
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    return obj;
  }

  function makeTube(THREE, pts, radius, mat, tubularSegs, radialSegs) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const geo = new THREE.TubeGeometry(curve, tubularSegs || 28, radius, radialSegs || 10, false);
    return new THREE.Mesh(geo, mat);
  }

  function createInstancedParticles(THREE, count, radius, colorHex, emissiveHex) {
    const geo = new THREE.SphereGeometry(radius, 8, 8);
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: emissiveHex || colorHex,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.1
    });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.frustumCulled = false;
    return inst;
  }

  // Reusable module-scope math objects (Zero GC inside render loop)
  const _dummy = { pos: null, scale: null, quat: null, mat4: null };
  function ensureMath(THREE) {
    if (!_dummy.pos) {
      _dummy.pos = new THREE.Vector3();
      _dummy.scale = new THREE.Vector3(1, 1, 1);
      _dummy.quat = new THREE.Quaternion();
      _dummy.mat4 = new THREE.Matrix4();
    }
    return _dummy;
  }

  // --------------------------------------------------------------------------
  // 3. Procedural Clinical Web Audio per Specialty (Zero External Files)
  // --------------------------------------------------------------------------
  let localAudioCtx = null;
  function getCtx() {
    if (window.V45Audio && typeof window.V45Audio.isMuted === 'function' && window.V45Audio.isMuted()) return null;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!localAudioCtx) localAudioCtx = new Ctx();
      if (localAudioCtx.state === 'suspended') localAudioCtx.resume().catch(() => {});
      return localAudioCtx;
    } catch (e) {
      return null;
    }
  }

  function playTone(freq, dur, type, vol, freqEnd) {
    const ctx = getCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol || 0.14, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function playFilteredNoise(dur, centerFreq, qVal, vol) {
    const ctx = getCtx();
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * Math.min(1.1, dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(centerFreq, ctx.currentTime);
    bp.Q.setValueAtTime(qVal || 1.8, ctx.currentTime);
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol || 0.1, t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function playSpecialtyCue(specId, stateId) {
    if (window.V45Audio && window.V45Audio.isMuted && window.V45Audio.isMuted()) return;
    switch (specId) {
      case 'icu':
        playFilteredNoise(stateId === 'bronchospasm' ? 0.55 : 0.48, stateId === 'bronchospasm' ? 760 : 320, stateId === 'bronchospasm' ? 5.2 : 1.4, 0.11);
        break;
      case 'er':
        playTone(stateId === 'tension_pneumo' || stateId === 'hemorrhage' ? 880 : 660, 0.12, 'triangle', 0.12);
        setTimeout(() => playTone(stateId === 'tension_pneumo' ? 720 : 660, 0.1, 'sine', 0.09), 150);
        break;
      case 'medsurg':
        playTone(540, 0.09, 'sine', 0.09, 320);
        break;
      case 'peds':
        playTone(stateId === 'rds' ? 920 : 780, 0.08, 'sine', 0.09);
        break;
      case 'or':
        playTone(stateId === 'ischemia' ? 980 : 690, 0.11, 'sine', 0.11);
        break;
      case 'obgyn':
        // Fetal Doppler rapid whoosh (~140 bpm double beat)
        playFilteredNoise(0.11, 240, 2.2, 0.14);
        setTimeout(() => playFilteredNoise(0.11, 260, 2.2, 0.12), 210);
        break;
      case 'dialysis':
        // AV Fistula thrill/bruit whoosh + peristaltic thrum
        playFilteredNoise(0.32, stateId === 'clot' ? 140 : 420, 2.0, stateId === 'clot' ? 0.05 : 0.13);
        break;
      case 'oncology':
        playTone(stateId === 'extravasation' ? 580 : 740, 0.14, 'sine', 0.1, stateId === 'extravasation' ? 420 : 880);
        break;
      case 'neuro':
        playTone(stateId === 'stroke_mca' || stateId === 'hemorrhage' ? 820 : 620, 0.13, 'triangle', 0.11);
        break;
      case 'ortho':
        // Arterial Doppler pulse (dampened in compartment syndrome)
        playFilteredNoise(0.18, stateId === 'compartment' ? 190 : 510, 2.6, stateId === 'compartment' ? 0.04 : 0.13);
        break;
      case 'psych':
        playTone(432, 0.28, 'sine', 0.08, 440);
        break;
      case 'infectious':
        playFilteredNoise(0.36, stateId === 'sepsis' ? 620 : 280, 1.5, 0.08);
        break;
      default:
        playTone(680, 0.1, 'sine', 0.1);
    }
  }

  // --------------------------------------------------------------------------
  // 4. Twelve Bespoke Composite Multi-Part 3D Clinical Models
  // --------------------------------------------------------------------------
  function buildSpecialtyModel(THREE, specId, opts) {
    const maxAniso = (opts && opts.maxAniso) || 4;
    const isSoftwareGl = Boolean(opts && opts.isSoftwareGl);
    const particleScale = (opts && opts.particleScale) || 1;
    const clipPlanes = (opts && opts.clipPlanes) || [];
    const M = ensureMath(THREE);

    const root = new THREE.Group();
    const disposables = { geos: [], mats: [], texs: [] };
    const trackTex = (t) => { disposables.texs.push(t); return t; };
    const trackMat = (m) => {
      m.clippingPlanes = clipPlanes;
      m.clipShadows = true;
      disposables.mats.push(m);
      return m;
    };

    const organicTex = trackTex(makeProceduralTexture(THREE, 'organic', '#c86875', 'rgba(255,220,225,0.2)', maxAniso));
    const cortexTex = trackTex(makeProceduralTexture(THREE, 'cortex', '#d9989f', 'rgba(72,28,38,0.45)', maxAniso));
    const boneTex = trackTex(makeProceduralTexture(THREE, 'bone', '#e7dec8', 'rgba(140,120,90,0.25)', maxAniso));
    const metalTex = trackTex(makeProceduralTexture(THREE, 'metal', '#cbd5e1', null, maxAniso));

    const contactShadow = makeContactShadowMesh(THREE, 2.6);
    root.add(contactShadow);

    let updateFn = () => {};

    // ========================================================================
    // 1. ICU — Sculpted 5-Lobe Lungs, Cartilage Trachea, ETT, Diaphragm & Edema
    // ========================================================================
    if (specId === 'icu') {
      const lungMatL = trackMat(new THREE.MeshPhysicalMaterial({
        color: 0xd97383, map: organicTex, roughness: 0.42, metalness: 0.04, clearcoat: 0.45, clearcoatRoughness: 0.25
      }));
      const lungMatR = trackMat(lungMatL.clone());
      const tracheaMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2d5d0, roughness: 0.55, metalness: 0.05 }));
      const ringMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.1 }));
      const ettMat = trackMat(new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.72, clearcoat: 0.9
      }));
      const edemaMat = trackMat(new THREE.MeshPhysicalMaterial({
        color: 0x0ea5e9, emissive: 0x0369a1, emissiveIntensity: 0.35, roughness: 0.18, transparent: true, opacity: 0.0
      }));
      const diaphMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9f3f4e, roughness: 0.62, metalness: 0.04 }));

      // Trachea + 9 C-shaped cartilage rings + Carina + Main Bronchi
      const airwayGrp = new THREE.Group();
      const trachea = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 1.9, 20), tracheaMat);
      trachea.position.y = 1.45;
      airwayGrp.add(trachea);
      for (let i = 0; i < 8; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.032, 10, 22, Math.PI * 1.55), ringMat);
        ring.rotation.x = Math.PI / 2;
        ring.rotation.z = Math.PI * 0.22;
        ring.position.y = 0.72 + i * 0.2;
        airwayGrp.add(ring);
      }
      airwayGrp.add(makeTube(THREE, [[0, 0.58, 0], [-0.45, 0.25, 0], [-0.95, -0.05, 0.04]], 0.14, tracheaMat));
      airwayGrp.add(makeTube(THREE, [[0, 0.58, 0], [0.48, 0.28, 0], [0.98, 0.02, 0.02]], 0.15, tracheaMat));
      tagAnatomy(airwayGrp, 'trachea');
      root.add(airwayGrp);

      // Endotracheal Tube + Inflatable Cuff
      const ettGrp = new THREE.Group();
      ettGrp.add(makeTube(THREE, [[0.18, 2.75, 0.45], [0.04, 2.25, 0.08], [0, 1.25, 0]], 0.085, ettMat));
      const cuff = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 14), ettMat);
      cuff.scale.set(1.15, 0.78, 1.15);
      cuff.position.set(0, 1.25, 0);
      ettGrp.add(cuff);
      tagAnatomy(ettGrp, 'ett');
      root.add(ettGrp);

      // Right Lung (3 lobes) + Left Lung (2 lobes with cardiac notch)
      const rightLung = new THREE.Group();
      const rSup = new THREE.Mesh(new THREE.SphereGeometry(0.76, 26, 22), lungMatR);
      rSup.scale.set(0.86, 1.05, 0.84); rSup.position.set(1.06, 0.45, 0);
      const rMid = new THREE.Mesh(new THREE.SphereGeometry(0.78, 26, 22), lungMatR);
      rMid.scale.set(0.95, 0.78, 0.9); rMid.position.set(1.16, -0.25, 0.12);
      const rInf = new THREE.Mesh(new THREE.SphereGeometry(0.86, 26, 22), lungMatR);
      rInf.scale.set(0.98, 0.88, 0.92); rInf.position.set(1.12, -0.92, -0.04);
      rightLung.add(rSup, rMid, rInf);
      tagAnatomy(rightLung, 'right_lung');
      root.add(rightLung);

      const leftLung = new THREE.Group();
      const lSup = new THREE.Mesh(new THREE.SphereGeometry(0.74, 26, 22), lungMatL);
      lSup.scale.set(0.84, 1.12, 0.84); lSup.position.set(-1.02, 0.36, 0);
      const lInf = new THREE.Mesh(new THREE.SphereGeometry(0.82, 26, 22), lungMatL);
      lInf.scale.set(0.92, 0.92, 0.9); lInf.position.set(-1.12, -0.78, -0.02);
      leftLung.add(lSup, lInf);
      tagAnatomy(leftLung, 'left_lung');
      root.add(leftLung);

      // Edema fluid layer inside lower lobes
      const edemaR = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.84, 0.9, 22), edemaMat);
      edemaR.position.set(1.12, -1.05, 0);
      const edemaL = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.78, 0.86, 22), edemaMat);
      edemaL.position.set(-1.08, -1.02, 0);
      tagAnatomy(edemaR, 'edema'); tagAnatomy(edemaL, 'edema');
      root.add(edemaR, edemaL);

      // Curved Diaphragm Dome
      const diaph = new THREE.Mesh(new THREE.SphereGeometry(2.15, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.35), diaphMat);
      diaph.scale.set(1.05, 0.42, 0.65);
      diaph.position.set(0, -1.92, 0);
      tagAnatomy(diaph, 'diaphragm');
      root.add(diaph);

      // Animated O2 / Airflow Particles
      const pCount = Math.round(48 * particleScale);
      const particles = createInstancedParticles(THREE, pCount, 0.045, 0x38bdf8, 0x2dd4bf);
      root.add(particles);

      updateFn = (dt, elapsed, st) => {
        const rate = (st.param1 || 16) / 60; // RR Hz
        const peep = st.param2 || 8;
        const phase = Math.sin(elapsed * rate * Math.PI * 2);
        const insp = phase * 0.5 + 0.5;
        let ampL = 0.085, ampR = 0.085, baseL = 1.0, baseR = 1.0;

        if (st.pathology === 'ards') {
          ampL = ampR = 0.035;
          lungMatL.color.setHex(0x8e4a62);
          lungMatR.color.setHex(0x8e4a62);
          edemaMat.opacity = 0.28;
        } else if (st.pathology === 'edema') {
          ampL = ampR = 0.055;
          lungMatL.color.setHex(0xa8556f);
          lungMatR.color.setHex(0xa8556f);
          edemaMat.opacity = 0.58;
        } else if (st.pathology === 'pneumothorax') {
          baseL = 0.56; ampL = 0.015; ampR = 0.1;
          lungMatL.color.setHex(0x64748b);
          lungMatR.color.setHex(0xd97383);
          edemaMat.opacity = 0.0;
        } else if (st.pathology === 'bronchospasm') {
          ampL = ampR = 0.05;
          lungMatL.color.setHex(0xc9647a);
          lungMatR.color.setHex(0xc9647a);
          edemaMat.opacity = 0.08;
        } else {
          lungMatL.color.setHex(0xd97383);
          lungMatR.color.setHex(0xd97383);
          edemaMat.opacity = 0.0;
        }

        const peepBoost = (peep - 5) * 0.008;
        rightLung.scale.setScalar(baseR + peepBoost + insp * ampR);
        leftLung.scale.setScalar(baseL + peepBoost * 0.5 + insp * ampL);
        diaph.position.y = -1.86 - insp * 0.22;
        airwayGrp.rotation.z = st.pathology === 'pneumothorax' ? -0.14 : 0;

        for (let i = 0; i < pCount; i++) {
          const t = (elapsed * (0.45 + rate * 0.6) + i / pCount) % 1;
          const side = i % 2 === 0 ? 1 : -1;
          if (t < 0.4) {
            const u = t / 0.4;
            M.pos.set(Math.sin(i) * 0.06, 2.2 - u * 1.65, Math.cos(i) * 0.06);
          } else {
            const u = (t - 0.4) / 0.6;
            const spread = side === -1 && st.pathology === 'pneumothorax' ? 0.55 : 1.0;
            M.pos.set(side * (0.15 + u * 1.15 * spread), 0.55 - u * 1.4 + Math.sin(i * 3) * 0.22, Math.cos(i * 2.1) * 0.35);
          }
          M.scale.setScalar(0.65 + insp * 0.55);
          M.mat4.compose(M.pos, M.quat, M.scale);
          particles.setMatrixAt(i, M.mat4);
        }
        particles.instanceMatrix.needsUpdate = true;
      };
    }

    // ========================================================================
    // 2. ER — Trauma Thorax, Ribcage, Deviating Airway, Decompression & Bleed
    // ========================================================================
    else if (specId === 'er') {
      const ribMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6decb, map: boneTex, roughness: 0.45, metalness: 0.06 }));
      const sternumMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd9cfb8, roughness: 0.52, metalness: 0.05 }));
      const airwayMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.1 }));
      const lungMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0xc86474, map: organicTex, roughness: 0.44, clearcoat: 0.35 }));
      const lungInjuredMat = trackMat(lungMat.clone());
      const needleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.25, metalness: 0.72 }));
      const collarMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.4, metalness: 0.12 }));

      // Sternum + 6 pairs of sculpted ribs
      const cageGrp = new THREE.Group();
      const sternum = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 1.55, 8, 16), sternumMat);
      sternum.scale.set(1.15, 1, 0.4);
      sternum.position.set(0, -0.1, 0.96);
      cageGrp.add(sternum);
      for (let i = 0; i < 6; i++) {
        const y = 0.72 - i * 0.34;
        const r = 1.15 + Math.sin((i / 5) * Math.PI) * 0.32;
        const rib = new THREE.Mesh(new THREE.TorusGeometry(r, 0.055, 10, 32, Math.PI * 1.72), ribMat);
        rib.rotation.x = Math.PI / 2 + 0.12;
        rib.rotation.z = -Math.PI * 0.36;
        rib.position.set(0, y, -0.05);
        cageGrp.add(rib);
      }
      tagAnatomy(cageGrp, 'ribcage');
      root.add(cageGrp);

      // Cervical Collar + Trachea
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.62, 0.48, 24, 1, true), collarMat);
      collar.position.set(0, 1.55, 0);
      tagAnatomy(collar, 'collar');
      root.add(collar);

      const trachea = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 1.5, 16), airwayMat);
      trachea.position.set(0, 1.25, 0.04);
      tagAnatomy(trachea, 'airway');
      root.add(trachea);

      // Bilateral Lungs + Central Aorta/Heart core
      const rLung = new THREE.Mesh(new THREE.SphereGeometry(0.75, 22, 18), lungMat);
      rLung.scale.set(0.82, 1.38, 0.72); rLung.position.set(0.72, -0.1, -0.05);
      const lLung = new THREE.Mesh(new THREE.SphereGeometry(0.75, 22, 18), lungInjuredMat);
      lLung.scale.set(0.82, 1.38, 0.72); lLung.position.set(-0.72, -0.1, -0.05);
      tagAnatomy(rLung, 'lungs'); tagAnatomy(lLung, 'pneumo_zone');
      root.add(rLung, lLung);

      // Needle Decompression Catheter (2nd ICS MCL)
      const needleGrp = new THREE.Group();
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.24, 14), needleMat);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.95, 12), trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.15 })));
      shaft.position.y = -0.5;
      needleGrp.add(hub, shaft);
      needleGrp.position.set(-0.82, 0.56, 1.15);
      needleGrp.rotation.x = Math.PI / 2;
      needleGrp.rotation.z = -0.25;
      tagAnatomy(needleGrp, 'decompression');
      root.add(needleGrp);

      // Vascular Hemorrhage / Airway Particles
      const pCount = Math.round(40 * particleScale);
      const bleedParticles = createInstancedParticles(THREE, pCount, 0.05, 0xef4444, 0xdc2626);
      root.add(bleedParticles);

      updateFn = (dt, elapsed, st) => {
        const pulse = Math.sin(elapsed * 4.5) * 0.5 + 0.5;
        const isTension = st.pathology === 'tension_pneumo';
        const isBleed = st.pathology === 'hemorrhage';
        const isAirway = st.pathology === 'airway_obs';

        trachea.rotation.z = isTension ? -0.26 : 0;
        trachea.position.x = isTension ? 0.22 : 0;
        airwayMat.color.setHex(isAirway ? 0xf43f5e : 0x38bdf8);

        lLung.scale.set(isTension ? 0.44 : 0.82 + pulse * 0.05, isTension ? 0.95 : 1.38, 0.72);
        rLung.scale.set(0.82 + pulse * 0.06, 1.38, 0.72);
        lungInjuredMat.color.setHex(isTension ? 0x64748b : (isBleed ? 0x991b1b : 0xc86474));
        needleGrp.visible = isTension;
        needleGrp.position.z = isTension ? (1.02 + Math.sin(elapsed * 2.5) * 0.12) : 1.3;

        bleedParticles.visible = isBleed || isTension;
        for (let i = 0; i < pCount; i++) {
          const t = (elapsed * 1.4 + i / pCount) % 1;
          if (isBleed) {
            M.pos.set(0.55 + t * 1.25, -0.75 + Math.sin(t * Math.PI) * 0.55 - t * 0.9, 0.6 + Math.sin(i * 2.3) * 0.35);
          } else {
            M.pos.set(-0.85 - t * 0.8, 0.56 + Math.sin(i) * 0.15, 1.2 + t * 0.7);
          }
          M.scale.setScalar(isBleed ? 0.85 : 0.55);
          M.mat4.compose(M.pos, M.quat, M.scale);
          bleedParticles.setMatrixAt(i, M.mat4);
        }
        bleedParticles.instanceMatrix.needsUpdate = true;
      };
    }

    // ========================================================================
    // 3. MED-SURG — Bilateral Kidneys, IV Circuit & 4-Layer Wound/Drain Block
    // ========================================================================
    else if (specId === 'medsurg') {
      const kidneyMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0x9f3b49, map: organicTex, roughness: 0.38, clearcoat: 0.42 }));
      const ureterMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6d5b8, roughness: 0.5 }));
      const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe8bfa0, roughness: 0.62 }));
      const dermisMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd67c7c, roughness: 0.55 }));
      const fatMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf4cf6b, roughness: 0.68 }));
      const muscleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8f2d3b, roughness: 0.52 }));
      const drainMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72, roughness: 0.15, clearcoat: 0.85 }));

      // Left & Right Kidneys + Ureters
      const renalGrp = new THREE.Group();
      [-1, 1].forEach((side) => {
        const k = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.52, 12, 20), kidneyMat);
        k.scale.set(0.88, 1.05, 0.62);
        k.position.set(side * 1.12, 0.92, -0.2);
        k.rotation.z = side * -0.18;
        renalGrp.add(k);
        renalGrp.add(makeTube(THREE, [[side * 0.92, 0.8, -0.2], [side * 0.65, 0.15, -0.2], [side * 0.32, -0.5, -0.15]], 0.055, ureterMat));
      });
      tagAnatomy(renalGrp, 'kidneys');
      root.add(renalGrp);

      // Multi-layer Tissue & Pressure Ulcer Wound Cross-Section Platform
      const tissueGrp = new THREE.Group();
      const lMuscle = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.34, 1.55), muscleMat); lMuscle.position.y = -1.62;
      const lFat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 1.55), fatMat); lFat.position.y = -1.31;
      const lDermis = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 1.55), dermisMat); lDermis.position.y = -1.06;
      const lSkin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 1.55), skinMat); lSkin.position.y = -0.88;
      tissueGrp.add(lMuscle, lFat, lDermis, lSkin);
      tagAnatomy(tissueGrp, 'tissue_layers');
      root.add(tissueGrp);

      // Dynamic Wound Crater / Ulcer Zone
      const woundCrater = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.28, 0.58, 24),
        trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0x450a0a, emissiveIntensity: 0.35, roughness: 0.4 }))
      );
      woundCrater.position.set(0, -1.02, 0.15);
      tagAnatomy(woundCrater, 'wound_bed');
      root.add(woundCrater);

      // Jackson-Pratt Surgical Drain Tube + Bulb
      const drainGrp = new THREE.Group();
      drainGrp.add(makeTube(THREE, [[0.35, -0.95, 0.15], [1.15, -0.55, 0.45], [1.62, -1.15, 0.55]], 0.048, drainMat));
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 14), drainMat);
      bulb.scale.set(0.85, 1.15, 0.85);
      bulb.position.set(1.66, -1.48, 0.55);
      drainGrp.add(bulb);
      tagAnatomy(drainGrp, 'jp_drain');
      root.add(drainGrp);

      // Fluid Balance Particles (IV / Urine / Drain)
      const pCount = Math.round(40 * particleScale);
      const fluidParticles = createInstancedParticles(THREE, pCount, 0.048, 0x38bdf8, 0x0284c7);
      root.add(fluidParticles);

      updateFn = (dt, elapsed, st) => {
        const netBal = st.param1 || 0; // mL
        const isOverload = st.pathology === 'overload' || netBal > 800;
        const isDehyd = st.pathology === 'dehydration' || netBal < -500;
        const isStage4 = st.pathology === 'ulcer_stage4';
        const isDrain = st.pathology === 'drain_high';

        const kScale = isOverload ? 1.16 : (isDehyd ? 0.86 : 1.0);
        renalGrp.scale.setScalar(kScale + Math.sin(elapsed * 2.2) * 0.02);
        woundCrater.visible = isStage4 || st.pathology === 'ulcer_stage2';
        woundCrater.scale.set(isStage4 ? 1.32 : 0.82, isStage4 ? 1.25 : 0.45, isStage4 ? 1.22 : 0.82);
        woundCrater.position.y = isStage4 ? -1.16 : -0.92;
        bulb.scale.setScalar(isDrain ? 1.18 + Math.sin(elapsed * 3) * 0.06 : 0.95);

        for (let i = 0; i < pCount; i++) {
          const t = (elapsed * (isOverload ? 1.25 : 0.65) + i / pCount) % 1;
          const side = i % 2 === 0 ? 1 : -1;
          M.pos.set(side * (0.92 - t * 0.6), 0.9 - t * 1.45, -0.18 + Math.sin(i) * 0.08);
          M.scale.setScalar(isDehyd ? 0.45 : (isOverload ? 1.1 : 0.78));
          M.mat4.compose(M.pos, M.quat, M.scale);
          fluidParticles.setMatrixAt(i, M.mat4);
        }
        fluidParticles.instanceMatrix.needsUpdate = true;
      };
    }

    // ========================================================================
    // 4. PEDIATRICS & NICU — Incubator Dome, 460nm Phototherapy & Newborn
    // ========================================================================
    else if (specId === 'peds') {
      const baseMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, map: metalTex, roughness: 0.35, metalness: 0.65 }));
      const mattressMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.8, metalness: 0.02 }));
      const hoodMat = trackMat(new THREE.MeshPhysicalMaterial({
        color: 0xe0f2fe, roughness: 0.08, metalness: 0.05, transparent: true, opacity: isSoftwareGl ? 0.24 : 0.3,
        clearcoat: 1.0, depthWrite: false
      }));
      const skinMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0xf5c2a3, roughness: 0.52, clearcoat: 0.25 }));
      const lampMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.75 }));
      const beamMat = trackMat(new THREE.MeshBasicMaterial({
        color: 0x3b82f6, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
      }));
      const eyeMaskMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.6 }));

      // Incubator Base + Mattress
      const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.42, 1.9), baseMat);
      base.position.y = -1.32;
      const mattress = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.2, 1.56), mattressMat);
      mattress.position.y = -1.0;
      const incGrp = new THREE.Group();
      incGrp.add(base, mattress);
      tagAnatomy(incGrp, 'incubator');
      root.add(incGrp);

      // Sculpted Newborn Figure (Head, Torso, 4 Limbs, Protective Eye Shield)
      const babyGrp = new THREE.Group();
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 22, 18), skinMat);
      head.position.set(-0.78, -0.58, 0);
      const mask = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.56), eyeMaskMat);
      mask.position.set(-0.74, -0.44, 0);
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.65, 12, 18), skinMat);
      torso.rotation.z = Math.PI / 2;
      torso.position.set(0.02, -0.66, 0);
      const diaper = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.27, 0.34, 18), mattressMat);
      diaper.rotation.z = Math.PI / 2;
      diaper.position.set(0.35, -0.66, 0);
      [[-0.22, -0.66, 0.38], [-0.22, -0.66, -0.38], [0.68, -0.68, 0.24], [0.68, -0.68, -0.24]].forEach((p, idx) => {
        const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.34, 8, 12), skinMat);
        limb.rotation.z = idx < 2 ? 0.5 : Math.PI / 2 - 0.25;
        limb.position.set(p[0], p[1], p[2]);
        babyGrp.add(limb);
      });
      babyGrp.add(head, mask, torso, diaper);
      tagAnatomy(babyGrp, 'newborn');
      root.add(babyGrp);

      // Transparent Incubator Acrylic Hood
      const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 2.95, 24, 1, false, 0, Math.PI), hoodMat);
      hood.rotation.z = Math.PI / 2;
      hood.rotation.x = -Math.PI / 2;
      hood.position.set(0, -1.06, 0);
      hood.renderOrder = 4;
      tagAnatomy(hood, 'hood');
      root.add(hood);

      // Overhead 460nm Blue LED Phototherapy Bank + Irradiance Cone
      const lampGrp = new THREE.Group();
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 12), baseMat);
      arm.position.set(1.55, 0.1, -0.7);
      const lampHead = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 0.72), lampMat);
      lampHead.position.set(0, 1.32, 0);
      const ledStrip = new THREE.Mesh(new THREE.PlaneGeometry(1.68, 0.52), trackMat(new THREE.MeshBasicMaterial({ color: 0x60a5fa, side: THREE.DoubleSide })));
      ledStrip.rotation.x = Math.PI / 2;
      ledStrip.position.set(0, 1.23, 0);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 1.28, 2.15, 22, 1, true), beamMat);
      beam.position.set(0, 0.14, 0);
      lampGrp.add(arm, lampHead, ledStrip, beam);
      tagAnatomy(lampGrp, 'phototherapy');
      root.add(lampGrp);

      // Blue Photons
      const pCount = Math.round(44 * particleScale);
      const photons = createInstancedParticles(THREE, pCount, 0.036, 0x60a5fa, 0x3b82f6);
      root.add(photons);

      updateFn = (dt, elapsed, st) => {
        const rr = st.pathology === 'rds' ? 68 : 44;
        const breath = Math.sin(elapsed * (rr / 60) * Math.PI * 2) * 0.5 + 0.5;
        torso.scale.set(1 + breath * (st.pathology === 'rds' ? 0.14 : 0.06), 1, 1 + breath * 0.08);

        const isPhoto = st.pathology === 'jaundice_photo' || (st.param1 && st.param1 >= 14);
        beam.visible = isPhoto;
        photons.visible = isPhoto;
        mask.visible = isPhoto;

        if (st.pathology === 'jaundice_photo') skinMat.color.setHex(0xeab308);
        else if (st.pathology === 'rds') skinMat.color.setHex(0xb8a3c9);
        else if (st.pathology === 'hypothermia') skinMat.color.setHex(0x93c5fd);
        else skinMat.color.setHex(0xf5c2a3);

        if (isPhoto) {
          for (let i = 0; i < pCount; i++) {
            const t = (elapsed * 1.1 + i / pCount) % 1;
            const ang = i * 2.1;
            const rad = 0.25 + t * 0.65;
            M.pos.set(Math.cos(ang) * rad * 1.2, 1.15 - t * 1.8, Math.sin(ang) * rad * 0.55);
            M.scale.setScalar(0.75);
            M.mat4.compose(M.pos, M.quat, M.scale);
            photons.setMatrixAt(i, M.mat4);
          }
          photons.instanceMatrix.needsUpdate = true;
        }
      };
    }

    // ========================================================================
    // 5. OR / PACU — Surgical Field, Scialytic Lamp, Pneumatic Tourniquet
    // ========================================================================
    else if (specId === 'or') {
      const drapeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.78, metalness: 0.02 }));
      const metalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, map: metalTex, roughness: 0.22, metalness: 0.85 }));
      const limbMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0xe6b89c, roughness: 0.52, clearcoat: 0.2 }));
      const cuffMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.42, metalness: 0.15 }));
      const incisionMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xbe123c, emissive: 0x4c0519, emissiveIntensity: 0.35, roughness: 0.35 }));
      const coneMat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xfef9c3, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
      }));

      // Surgical Table + Sterile Drape
      const tableGrp = new THREE.Group();
      const baseTable = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.24, 1.85), metalMat);
      baseTable.position.y = -1.34;
      const drape = new THREE.Mesh(new THREE.BoxGeometry(3.52, 0.16, 1.94), drapeMat);
      drape.position.y = -1.16;
      tableGrp.add(baseTable, drape);
      tagAnatomy(tableGrp, 'sterile_field');
      root.add(tableGrp);

      // Anatomical Limb with Pneumatic Tourniquet Cuff & Surgical Incision
      const limbGrp = new THREE.Group();
      const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 2.1, 14, 24), limbMat);
      limb.rotation.z = Math.PI / 2;
      limb.position.set(0, -0.78, 0);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.54, 24), cuffMat);
      cuff.rotation.z = Math.PI / 2;
      cuff.position.set(-0.78, -0.78, 0);
      const incision = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.72, 6, 12), incisionMat);
      incision.rotation.z = Math.PI / 2;
      incision.position.set(0.36, -0.44, 0);
      limbGrp.add(limb, cuff, incision);
      tagAnatomy(limb, 'surgical_site');
      tagAnatomy(cuff, 'tourniquet');
      tagAnatomy(incision, 'surgical_site');
      root.add(limbGrp);

      // Overhead Scialytic Operating Theater Lamp (6 LED Pods + Focus Cone)
      const lampGrp = new THREE.Group();
      const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.92, 0.24, 28), metalMat);
      dome.position.set(0.2, 1.48, 0);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.34, 12), trackMat(new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.4 })));
      handle.position.set(0.2, 1.24, 0);
      const lightCone = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 1.18, 2.1, 24, 1, true), coneMat);
      lightCone.position.set(0.2, 0.32, 0);
      lampGrp.add(dome, handle, lightCone);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const pod = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), trackMat(new THREE.MeshBasicMaterial({ color: 0xfefce8, side: THREE.DoubleSide })));
        pod.rotation.x = Math.PI / 2;
        pod.position.set(0.2 + Math.cos(a) * 0.46, 1.35, Math.sin(a) * 0.46);
        lampGrp.add(pod);
      }
      tagAnatomy(lampGrp, 'scialytic_lamp');
      root.add(lampGrp);

      // Arterial Flow Particles (stops distal to inflated tourniquet!)
      const pCount = Math.round(32 * particleScale);
      const flow = createInstancedParticles(THREE, pCount, 0.042, 0xef4444, 0xf43f5e);
      root.add(flow);

      updateFn = (dt, elapsed, st) => {
        const mins = st.param1 || 0;
        const inflated = st.pathology === 'tourniquet_safe' || st.pathology === 'ischemia';
        const ischemic = st.pathology === 'ischemia' || mins >= 90;

        cuff.scale.set(1, inflated ? 1.09 : 0.98, inflated ? 1.09 : 0.98);
        cuffMat.color.setHex(ischemic ? 0xdc2626 : (inflated ? 0x0ea5e9 : 0x475569));
        limbMat.color.setHex(ischemic ? 0x9fa8c4 : (inflated ? 0xd7c1b2 : 0xe6b89c));
        lampGrp.rotation.z = Math.sin(elapsed * 0.5) * 0.04;

        for (let i = 0; i < pCount; i++) {
          const t = (elapsed * 0.95 + i / pCount) % 1;
          const maxX = inflated ? -0.92 : 1.15;
          const x = -1.45 + t * (maxX + 1.45);
          M.pos.set(x, -0.78 + Math.sin(i * 2) * 0.08, 0.39);
          M.scale.setScalar(inflated ? 0.72 : 0.9);
          M.mat4.compose(M.pos, M.quat, M.scale);
          flow.setMatrixAt(i, M.mat4);
        }
        flow.instanceMatrix.needsUpdate = true;
      };
    }

    // ========================================================================
    // 6. OB/GYN — Sculpted Uterus Cutaway, Amniotic Sac, Fetus, Placenta, Cord
    // ========================================================================
    else if (specId === 'obgyn') {
      const uterusMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0xc2486c, map: organicTex, roughness: 0.44, clearcoat: 0.35, side: THREE.DoubleSide }));
      const sacMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.24, roughness: 0.1, clearcoat: 0.9, depthWrite: false }));
      const fetusMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0xf4c2a8, roughness: 0.5, clearcoat: 0.2 }));
      const placentaMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x881337, map: organicTex, roughness: 0.58 }));
      const cordMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.32, metalness: 0.08 }));

      // Uterus Shell (Half-open cutaway showing interior) + Cervix Ring
      const uterus = new THREE.Mesh(new THREE.SphereGeometry(1.45, 28, 22, 0, Math.PI * 1.42), uterusMat);
      uterus.scale.set(0.95, 1.18, 0.88);
      uterus.rotation.y = Math.PI * 0.8;
      uterus.position.y = 0.25;
      tagAnatomy(uterus, 'uterus');
      root.add(uterus);

      const cervix = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.12, 14, 24), uterusMat);
      cervix.rotation.x = Math.PI / 2;
      cervix.position.set(0, -1.42, 0);
      tagAnatomy(cervix, 'cervix');
      root.add(cervix);

      // Placenta Disk on Upper Posterior Wall
      const placenta = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.62, 0.24, 24), placentaMat);
      placenta.position.set(0.42, 1.18, -0.58);
      placenta.rotation.x = 0.65;
      tagAnatomy(placenta, 'placenta');
      root.add(placenta);

      // Amniotic Sac
      const sac = new THREE.Mesh(new THREE.SphereGeometry(1.22, 24, 18), sacMat);
      sac.scale.set(0.9, 1.08, 0.82);
      sac.position.y = 0.22;
      sac.renderOrder = 3;
      root.add(sac);

      // Sculpted Fetus in Vertex Position (Head Down)
      const fetusGrp = new THREE.Group();
      const fHead = new THREE.Mesh(new THREE.SphereGeometry(0.38, 22, 18), fetusMat);
      fHead.position.set(0, -0.52, 0.08);
      const fBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.62, 12, 18), fetusMat);
      fBody.position.set(-0.08, 0.22, -0.05);
      fBody.rotation.z = 0.22;
      const fLimb1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.36, 8, 12), fetusMat);
      fLimb1.position.set(0.24, 0.34, 0.22); fLimb1.rotation.z = -0.8;
      const fLimb2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.34, 8, 12), fetusMat);
      fLimb2.position.set(0.22, -0.08, 0.24); fLimb2.rotation.z = 0.7;
      fetusGrp.add(fHead, fBody, fLimb1, fLimb2);
      tagAnatomy(fetusGrp, 'fetus');
      root.add(fetusGrp);

      // Umbilical Cord
      const cord = makeTube(THREE, [[0.38, 1.05, -0.45], [0.52, 0.55, 0.18], [0.18, 0.12, 0.28], [0.02, 0.14, 0.12]], 0.055, cordMat);
      tagAnatomy(cord, 'cord');
      root.add(cord);

      // PPH Bleeding / Fetal Heartbeat Particles
      const pCount = Math.round(36 * particleScale);
      const pphFlow = createInstancedParticles(THREE, pCount, 0.05, 0xe11d48, 0xbe123c);
      root.add(pphFlow);

      updateFn = (dt, elapsed, st) => {
        const fhr = (st.param1 || 140) / 60;
        const dilation = st.param2 || 4; // 0-10 cm
        const isPph = st.pathology === 'pph_atony';
        const isLabor = st.pathology === 'active_labor';
        const isDistress = st.pathology === 'ctg_distress';

        const beat = Math.pow(Math.sin(elapsed * fhr * Math.PI) * 0.5 + 0.5, 4);
        fetusGrp.scale.setScalar(1 + beat * 0.025);
        fetusGrp.position.y = isLabor ? -0.18 : 0.04 + Math.sin(elapsed * 1.1) * 0.04;

        // Cervix dilates dynamically 0..10 cm
        const dilScale = 0.55 + (isLabor ? 1.15 : (dilation / 10) * 1.1);
        cervix.scale.set(dilScale, dilScale, 1);

        // Uterus contracts tightly in labor vs boggy swollen in PPH atony
        const contractWave = isLabor ? Math.sin(elapsed * 1.8) * 0.06 : 0;
        uterus.scale.set(
          (isPph ? 1.14 : 0.95) - contractWave,
          (isPph ? 1.24 : 1.18) - contractWave * 0.6,
          0.88
        );
        uterusMat.color.setHex(isPph ? 0x7f1d1d : (isDistress ? 0x9d174d : 0xc2486c));

        pphFlow.visible = isPph;
        if (isPph) {
          for (let i = 0; i < pCount; i++) {
            const t = (elapsed * 1.2 + i / pCount) % 1;
            M.pos.set(Math.sin(i * 1.7) * 0.28, -1.3 - t * 0.95, Math.cos(i * 2.1) * 0.25);
            M.scale.setScalar(0.85);
            M.mat4.compose(M.pos, M.quat, M.scale);
            pphFlow.setMatrixAt(i, M.mat4);
          }
          pphFlow.instanceMatrix.needsUpdate = true;
        }
      };
    }

    // ========================================================================
    // 7. DIALYSIS — Hollow-Fiber Dialyzer, Peristaltic Pump & Forearm AV Fistula
    // ========================================================================
    else if (specId === 'dialysis') {
      const shellMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: isSoftwareGl ? 0.26 : 0.34, roughness: 0.08, clearcoat: 1.0, depthWrite: false }));
      const capMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0891b2, roughness: 0.32, metalness: 0.35 }));
      const artMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }));
      const venMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35 }));
      const pumpMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, map: metalTex, roughness: 0.3, metalness: 0.78 }));
      const armMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0xe2b89b, roughness: 0.55, clearcoat: 0.15 }));

      // Hollow-Fiber Dialyzer Cartridge (Center)
      const dialyzerGrp = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 2.35, 24), shellMat);
      shell.renderOrder = 3;
      const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.5, 0.28, 24), trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 })));
      topCap.position.y = 1.28;
      const botCap = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.48, 0.28, 24), trackMat(new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35 })));
      botCap.position.y = -1.28;
      dialyzerGrp.add(shell, topCap, botCap);
      // 18 Visible Internal Hollow Blood Fibers
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        const r = i % 2 === 0 ? 0.28 : 0.14;
        const fib = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 2.24, 8), artMat);
        fib.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
        dialyzerGrp.add(fib);
      }
      dialyzerGrp.position.set(0.35, 0.25, 0);
      tagAnatomy(dialyzerGrp, 'dialyzer');
      root.add(dialyzerGrp);

      // Rotating Peristaltic Blood Pump (Left)
      const pumpGrp = new THREE.Group();
      const housing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.09, 14, 28), pumpMat);
      const rotor = new THREE.Group();
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.16), pumpMat);
      const r1 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 16), capMat);
      r1.rotation.x = Math.PI / 2; r1.position.x = 0.42;
      const r2 = r1.clone(); r2.position.x = -0.42;
      rotor.add(bar, r1, r2);
      pumpGrp.add(housing, rotor);
      pumpGrp.position.set(-1.25, 0.45, 0.1);
      tagAnatomy(pumpGrp, 'blood_pump');
      root.add(pumpGrp);

      // Arterial & Venous Extracorporeal Lines
      root.add(makeTube(THREE, [[-1.25, -0.95, 0.2], [-1.25, -0.1, 0.1], [-1.25, 1.0, 0.1], [0.35, 1.48, 0]], 0.052, artMat));
      root.add(makeTube(THREE, [[0.35, -1.48, 0], [0.35, -1.7, 0.18], [-0.45, -1.45, 0.25], [-0.95, -1.2, 0.2]], 0.052, venMat));

      // Anatomical Forearm with Pulsing AV Fistula
      const avGrp = new THREE.Group();
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.65, 10, 18), armMat);
      arm.rotation.z = Math.PI / 2;
      arm.position.set(-0.65, -1.45, 0.2);
      const fistulaVein = makeTube(THREE, [[-1.35, -1.24, 0.34], [-0.85, -1.16, 0.39], [-0.35, -1.22, 0.36], [0.05, -1.28, 0.32]], 0.068, venMat);
      avGrp.add(arm, fistulaVein);
      tagAnatomy(avGrp, 'av_fistula');
      root.add(avGrp);

      // Counter-current Blood (Red down) & Dialysate (Cyan up) Particles
      const pCount = Math.round(44 * particleScale);
      const bloodPts = createInstancedParticles(THREE, pCount, 0.036, 0xf43f5e, 0xe11d48);
      const dialPts = createInstancedParticles(THREE, pCount, 0.032, 0x22d3ee, 0x06b6d4);
      root.add(bloodPts, dialPts);

      updateFn = (dt, elapsed, st) => {
        const qb = (st.param1 || 300) / 300; // Blood pump speed multiplier
        const isClot = st.pathology === 'clot';
        const isHighUf = st.pathology === 'high_uf';
        const isIdh = st.pathology === 'idh';

        const speed = isClot ? 0.18 : (isIdh ? 0.55 : qb * 1.15);
        rotor.rotation.z -= dt * 2.6 * speed;

        // AV Fistula Thrill micro-vibration (absent when clotted!)
        fistulaVein.position.y = isClot ? 0 : Math.sin(elapsed * 32) * 0.012;
        venMat.color.setHex(isClot ? 0x64748b : 0x2563eb);

        for (let i = 0; i < pCount; i++) {
          const tB = (elapsed * 0.7 * speed + i / pCount) % 1;
          const a = i * 1.9;
          M.pos.set(0.35 + Math.cos(a) * 0.22, 1.05 - tB * 2.1, Math.sin(a) * 0.22);
          M.scale.setScalar(isClot ? 0.5 : 0.9);
          M.mat4.compose(M.pos, M.quat, M.scale);
          bloodPts.setMatrixAt(i, M.mat4);

          const tD = (elapsed * (isHighUf ? 1.45 : 0.85) + i / pCount) % 1;
          M.pos.set(0.35 + Math.cos(a + 0.8) * 0.36, -1.05 + tD * 2.1, Math.sin(a + 0.8) * 0.36);
          M.scale.setScalar(isHighUf ? 1.15 : 0.78);
          M.mat4.compose(M.pos, M.quat, M.scale);
          dialPts.setMatrixAt(i, M.mat4);
        }
        bloodPts.instanceMatrix.needsUpdate = true;
        dialPts.instanceMatrix.needsUpdate = true;
      };
    }

    // ========================================================================
    // 8. ONCOLOGY — Titanium Port-a-Cath, Huber Needle, SVC & Immune ANC Field
    // ========================================================================
    else if (specId === 'oncology') {
      const tiMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdbeafe, map: metalTex, roughness: 0.22, metalness: 0.88 }));
      const septumMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0x9333ea, roughness: 0.35, clearcoat: 0.6 }));
      const veinMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0x1d4ed8, transparent: true, opacity: 0.48, roughness: 0.22, clearcoat: 0.7, depthWrite: false }));
      const cathMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe879f9, roughness: 0.28, metalness: 0.1 }));
      const extravMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.0, depthWrite: false }));

      // Implanted Titanium Port-a-Cath Chamber + Silicone Septum
      const portGrp = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.66, 0.38, 28), tiMat);
      const septum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.42, 24), septumMat);
      const outlet = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.35, 14), tiMat);
      outlet.rotation.z = Math.PI / 2; outlet.position.set(0.62, 0, 0);
      portGrp.add(body, septum, outlet);
      portGrp.position.set(-1.05, 0.18, 0.25);
      portGrp.rotation.x = 0.32;
      tagAnatomy(portGrp, 'port_chamber');
      root.add(portGrp);

      // Non-Coring Huber Needle + Infusion Line
      const huberGrp = new THREE.Group();
      huberGrp.add(makeTube(THREE, [[-1.05, 0.25, 0.25], [-1.05, 0.95, 0.42], [-1.75, 1.15, 0.55]], 0.042, tiMat));
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, 0.26), trackMat(new THREE.MeshStandardMaterial({ color: 0xc084fc, roughness: 0.35 })));
      wing.position.set(-1.05, 0.72, 0.36);
      huberGrp.add(wing);
      tagAnatomy(huberGrp, 'huber_needle');
      root.add(huberGrp);

      // Subclavian Vein & Superior Vena Cava (SVC) + Internal Catheter
      const svcGrp = new THREE.Group();
      const svcVein = makeTube(THREE, [[-0.25, 0.72, -0.05], [0.55, 0.68, -0.1], [0.95, 0.15, -0.12], [0.95, -1.35, -0.12]], 0.36, veinMat);
      svcVein.renderOrder = 3;
      const cath = makeTube(THREE, [[-0.45, 0.18, 0.25], [0.15, 0.62, 0.02], [0.75, 0.52, -0.08], [0.95, -0.98, -0.12]], 0.072, cathMat);
      svcGrp.add(svcVein, cath);
      tagAnatomy(svcGrp, 'svc_catheter');
      root.add(svcGrp);

      // Extravasation Tissue Halo
      const extravZone = new THREE.Mesh(new THREE.SphereGeometry(0.88, 22, 18), extravMat);
      extravZone.position.set(-1.05, 0.22, 0.25);
      tagAnatomy(extravZone, 'extravasation');
      root.add(extravZone);

      // Circulating Neutrophils (ANC) & Chemo Agent Particles
      const pCount = Math.round(52 * particleScale);
      const ancCells = createInstancedParticles(THREE, pCount, 0.065, 0x38bdf8, 0x0284c7);
      const chemoPts = createInstancedParticles(THREE, Math.round(28 * particleScale), 0.042, 0xd946ef, 0xa855f7);
      root.add(ancCells, chemoPts);

      updateFn = (dt, elapsed, st) => {
        const anc = st.param1 || 1800;
        const isExtrav = st.pathology === 'extravasation';
        const isNeutropenia = st.pathology === 'neutropenia' || anc < 500;
        const visibleAnc = isNeutropenia ? Math.max(4, Math.floor(pCount * 0.16)) : pCount;

        extravMat.opacity = isExtrav ? (0.38 + Math.sin(elapsed * 4.5) * 0.14) : 0.0;
        extravZone.scale.setScalar(isExtrav ? 1.05 + Math.sin(elapsed * 2.5) * 0.12 : 0.4);

        for (let i = 0; i < pCount; i++) {
          if (i >= visibleAnc) {
            M.scale.setScalar(0.0001);
          } else {
            const ang = elapsed * 0.45 + i * 1.15;
            const rad = 0.95 + (i % 4) * 0.28;
            M.pos.set(0.7 + Math.cos(ang) * rad * 0.55, -0.35 + Math.sin(ang * 1.3 + i) * 0.95, Math.sin(ang) * rad * 0.55);
            M.scale.setScalar(0.85);
          }
          M.mat4.compose(M.pos, M.quat, M.scale);
          ancCells.setMatrixAt(i, M.mat4);
        }
        ancCells.instanceMatrix.needsUpdate = true;

        const cN = chemoPts.count;
        for (let i = 0; i < cN; i++) {
          const t = (elapsed * 0.85 + i / cN) % 1;
          if (isExtrav) {
            const a = i * 2.3;
            M.pos.set(-1.05 + Math.cos(a) * t * 0.85, 0.22 + Math.sin(a) * t * 0.65, 0.25 + Math.sin(i) * t * 0.5);
          } else {
            M.pos.set(-1.05 + t * 2.0, 0.2 + Math.sin(t * Math.PI) * 0.45 - (t > 0.55 ? (t - 0.55) * 2.6 : 0), 0.25 - t * 0.36);
          }
          M.scale.setScalar(0.85);
          M.mat4.compose(M.pos, M.quat, M.scale);
          chemoPts.setMatrixAt(i, M.mat4);
        }
        chemoPts.instanceMatrix.needsUpdate = true;
      };
    }

    // ========================================================================
    // 9. NEUROLOGY & STROKE — 2-Hemisphere Brain, Circle of Willis, MCA Clot & tPA
    // ========================================================================
    else if (specId === 'neuro') {
      const cortexMatL = trackMat(new THREE.MeshPhysicalMaterial({ color: 0xdba0a8, map: cortexTex, roughness: 0.46, clearcoat: 0.32 }));
      const cortexMatR = trackMat(cortexMatL.clone());
      const cerebellumMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc2808b, map: cortexTex, roughness: 0.54 }));
      const stemMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6d4cf, roughness: 0.5 }));
      const arteryMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.35, roughness: 0.32 }));
      const clotMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x450a0a, emissive: 0xdc2626, emissiveIntensity: 0.5, roughness: 0.3 }));
      const penumbraMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.0, depthWrite: false }));

      // Left & Right Cerebral Hemispheres
      const brainGrp = new THREE.Group();
      const leftHemi = new THREE.Mesh(new THREE.SphereGeometry(1.06, 28, 24), cortexMatL);
      leftHemi.scale.set(0.76, 0.94, 1.24); leftHemi.position.set(-0.56, 0.32, 0);
      const rightHemi = new THREE.Mesh(new THREE.SphereGeometry(1.06, 28, 24), cortexMatR);
      rightHemi.scale.set(0.76, 0.94, 1.24); rightHemi.position.set(0.56, 0.32, 0);
      brainGrp.add(leftHemi, rightHemi);
      tagAnatomy(leftHemi, 'left_cortex');
      tagAnatomy(rightHemi, 'right_cortex');
      root.add(brainGrp);

      // Cerebellum + Brainstem
      const cerebL = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 16), cerebellumMat);
      cerebL.scale.set(1.0, 0.72, 0.85); cerebL.position.set(-0.42, -0.58, -0.68);
      const cerebR = cerebL.clone(); cerebR.position.x = 0.42;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 1.15, 18), stemMat);
      stem.position.set(0, -1.02, -0.22); stem.rotation.x = 0.18;
      tagAnatomy(cerebL, 'cerebellum'); tagAnatomy(cerebR, 'cerebellum'); tagAnatomy(stem, 'brainstem');
      root.add(cerebL, cerebR, stem);

      // Circle of Willis & Bilateral MCA/ACA Branches
      const willisGrp = new THREE.Group();
      const willisRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.042, 10, 24), arteryMat);
      willisRing.rotation.x = Math.PI / 2;
      willisRing.position.set(0, -0.22, 0.18);
      willisGrp.add(willisRing);
      willisGrp.add(makeTube(THREE, [[-0.25, -0.22, 0.18], [-0.88, 0.05, 0.25], [-1.35, 0.45, 0.15]], 0.052, arteryMat));
      willisGrp.add(makeTube(THREE, [[0.25, -0.22, 0.18], [0.88, 0.05, 0.25], [1.35, 0.45, 0.15]], 0.052, arteryMat));
      willisGrp.add(makeTube(THREE, [[0, -0.22, 0.48], [0, 0.42, 1.12], [0, 0.96, 0.88]], 0.042, arteryMat));
      tagAnatomy(willisGrp, 'circle_willis');
      root.add(willisGrp);

      // MCA Thrombus Clot + Ischemic Penumbra / Hemorrhage Sphere
      const mcaClot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 14), clotMat);
      mcaClot.position.set(-0.96, 0.12, 0.24);
      tagAnatomy(mcaClot, 'mca_clot');
      root.add(mcaClot);

      const lesionZone = new THREE.Mesh(new THREE.SphereGeometry(0.68, 22, 18), penumbraMat);
      lesionZone.position.set(-0.88, 0.36, 0.18);
      tagAnatomy(lesionZone, 'penumbra');
      root.add(lesionZone);

      // Cerebral Blood Flow / tPA Lysis Particles
      const pCount = Math.round(44 * particleScale);
      const flowPts = createInstancedParticles(THREE, pCount, 0.038, 0x60a5fa, 0x3b82f6);
      root.add(flowPts);

      updateFn = (dt, elapsed, st) => {
        const isStroke = st.pathology === 'stroke_mca';
        const isTpa = st.pathology === 'tpa_lysis';
        const isHem = st.pathology === 'hemorrhage';
        const isIcp = st.pathology === 'high_icp';

        const icpScale = isIcp ? (1.08 + Math.sin(elapsed * 2.4) * 0.025) : 1.0;
        brainGrp.scale.setScalar(icpScale);
        cortexMatL.color.setHex(isStroke ? 0x9fa8c4 : (isHem ? 0xb85c6b : 0xdba0a8));

        mcaClot.visible = isStroke || isTpa;
        if (isTpa) {
          const dissolve = 0.25 + 0.75 * (1 - ((elapsed * 0.25) % 1));
          mcaClot.scale.setScalar(dissolve);
        } else {
          mcaClot.scale.setScalar(1.0);
        }

        if (isStroke) {
          penumbraMat.color.setHex(0xf59e0b);
          penumbraMat.opacity = 0.34 + Math.sin(elapsed * 3.5) * 0.1;
        } else if (isHem) {
          penumbraMat.color.setHex(0xdc2626);
          penumbraMat.opacity = 0.52;
        } else if (isTpa) {
          penumbraMat.color.setHex(0x38bdf8);
          penumbraMat.opacity = 0.24;
        } else {
          penumbraMat.opacity = 0.0;
        }

        for (let i = 0; i < pCount; i++) {
          const t = (elapsed * 0.8 + i / pCount) % 1;
          const side = i % 2 === 0 ? 1 : -1;
          const blocked = side === -1 && isStroke && t > 0.45;
          const u = blocked ? 0.45 : t;
          M.pos.set(side * (0.18 + u * 1.12), -0.2 + u * 0.75, 0.22 + Math.sin(u * Math.PI) * 0.22);
          M.scale.setScalar(isTpa ? 1.05 : 0.75);
          M.mat4.compose(M.pos, M.quat, M.scale);
          flowPts.setMatrixAt(i, M.mat4);
        }
        flowPts.instanceMatrix.needsUpdate = true;
      };
    }

    // ========================================================================
    // 10. ORTHOPEDICS & BURN — Tibia/Fibula, Fascial Compartment, Artery & Burn
    // ========================================================================
    else if (specId === 'ortho') {
      const boneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xede5d2, map: boneTex, roughness: 0.42, metalness: 0.05 }));
      const nailMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, map: metalTex, roughness: 0.2, metalness: 0.9 }));
      const compMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0xc25464, map: organicTex, transparent: true, opacity: 0.56, roughness: 0.48, depthWrite: false }));
      const artMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.35, roughness: 0.3 }));
      const burnMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0x7c2d12, emissiveIntensity: 0.35, roughness: 0.65, transparent: true, opacity: 0.0 }));

      // Tibia (Upper & Lower Segments for Fracture Offset) + Fibula + IM Nail
      const boneGrp = new THREE.Group();
      const tibiaUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 1.55, 20), boneMat);
      tibiaUpper.position.set(0.08, 0.78, 0);
      const tibiaLower = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.29, 1.55, 20), boneMat);
      tibiaLower.position.set(0.08, -0.78, 0);
      const fibula = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 2.95, 14), boneMat);
      fibula.position.set(-0.46, -0.05, -0.14);
      const imNail = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 2.6, 14), nailMat);
      imNail.position.set(0.08, 0, 0);
      boneGrp.add(tibiaUpper, tibiaLower, fibula, imNail);
      tagAnatomy(tibiaUpper, 'tibia_fracture');
      tagAnatomy(tibiaLower, 'tibia_fracture');
      tagAnatomy(imNail, 'fixation');
      root.add(boneGrp);

      // Anterior & Posterior Fascial Muscle Compartments
      const compAnt = new THREE.Mesh(new THREE.CapsuleGeometry(0.48, 1.85, 14, 22), compMat);
      compAnt.position.set(0.22, 0, 0.34);
      compAnt.renderOrder = 3;
      tagAnatomy(compAnt, 'compartment');
      root.add(compAnt);

      // Anterior Tibial Artery (Compressed in Compartment Syndrome!)
      const artery = makeTube(THREE, [[0.14, 1.55, 0.36], [0.22, 0.35, 0.44], [0.2, -0.55, 0.44], [0.16, -1.55, 0.38]], 0.055, artMat);
      tagAnatomy(artery, 'tibial_artery');
      root.add(artery);

      // Burn Thermal Injury Patch
      const burnPatch = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 1.35, 24, 1, true, -0.9, 1.8), burnMat);
      burnPatch.position.set(0.1, 0.1, 0.05);
      tagAnatomy(burnPatch, 'burn_layer');
      root.add(burnPatch);

      // Distal 6P Arterial Pulse Particles
      const pCount = Math.round(30 * particleScale);
      const pulses = createInstancedParticles(THREE, pCount, 0.044, 0xf87171, 0xef4444);
      root.add(pulses);

      updateFn = (dt, elapsed, st) => {
        const isFrac = st.pathology === 'fracture';
        const isComp = st.pathology === 'compartment';
        const isBurn2 = st.pathology === 'burn_2';
        const isBurn3 = st.pathology === 'burn_3';

        tibiaLower.position.x = isFrac ? 0.24 : 0.08;
        tibiaLower.rotation.z = isFrac ? -0.14 : 0;
        imNail.visible = !isFrac;

        compAnt.scale.set(isComp ? 1.38 + Math.sin(elapsed * 3.5) * 0.05 : 1.0, 1.0, isComp ? 1.35 : 1.0);
        compMat.color.setHex(isComp ? 0xdc2626 : 0xc25464);
        compMat.opacity = isComp ? 0.72 : 0.45;
        artery.scale.set(isComp ? 0.45 : 1.0, 1, isComp ? 0.45 : 1.0);

        burnMat.opacity = isBurn3 ? 0.85 : (isBurn2 ? 0.58 : 0.0);
        burnMat.color.setHex(isBurn3 ? 0x451a03 : 0xf97316);

        for (let i = 0; i < pCount; i++) {
          const speed = isComp ? 0.22 : 1.05;
          const t = (elapsed * speed + i / pCount) % 1;
          M.pos.set(0.2, 1.5 - t * 3.0, 0.46);
          M.scale.setScalar(isComp ? 0.45 : 0.9);
          M.mat4.compose(M.pos, M.quat, M.scale);
          pulses.setMatrixAt(i, M.mat4);
        }
        pulses.instanceMatrix.needsUpdate = true;
      };
    }

    // ========================================================================
    // 11. PSYCHIATRY — Limbic System & Magnified Neurotransmitter Synapse
    // ========================================================================
    else if (specId === 'psych') {
      const preMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0x4d7c0f, map: organicTex, roughness: 0.36, clearcoat: 0.55 }));
      const postMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0x0f766e, map: organicTex, roughness: 0.38, clearcoat: 0.55 }));
      const recMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x84cc16, emissive: 0x365314, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.2 }));
      const blockerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0x881337, emissiveIntensity: 0.45, roughness: 0.28 }));
      const limbicMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0xa3e635, transparent: true, opacity: 0.16, roughness: 0.2, depthWrite: false }));

      // Translucent Limbic Halo Ring (Amygdala-Hippocampus Circuit)
      const limbicRing = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.16, 16, 40), limbicMat);
      limbicRing.rotation.x = 0.45;
      tagAnatomy(limbicRing, 'limbic');
      root.add(limbicRing);

      // Presynaptic Axon Terminal Bulb (Top)
      const preGrp = new THREE.Group();
      const axon = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.52, 0.95, 22), preMat);
      axon.position.y = 1.48;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.88, 26, 20), preMat);
      bulb.scale.set(1.15, 0.72, 1.0); bulb.position.y = 0.85;
      preGrp.add(axon, bulb);
      tagAnatomy(preGrp, 'presynaptic');
      root.add(preGrp);

      // Postsynaptic Dendrite Receptor Membrane (Bottom) + 6 Receptor Docks
      const postGrp = new THREE.Group();
      const dendrite = new THREE.Mesh(new THREE.SphereGeometry(0.95, 26, 20), postMat);
      dendrite.scale.set(1.25, 0.65, 1.05); dendrite.position.y = -1.12;
      postGrp.add(dendrite);
      const blockers = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const rec = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.09, 0.26, 14), recMat);
        rec.position.set(Math.cos(a) * 0.62, -0.58, Math.sin(a) * 0.46);
        postGrp.add(rec);
        const blk = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), blockerMat);
        blk.position.set(Math.cos(a) * 0.62, -0.42, Math.sin(a) * 0.46);
        postGrp.add(blk);
        blockers.push(blk);
      }
      tagAnatomy(postGrp, 'receptors');
      root.add(postGrp);

      // Neurotransmitter Vesicles Crossing Synaptic Cleft (Serotonin / Dopamine)
      const pCount = Math.round(48 * particleScale);
      const ntPts = createInstancedParticles(THREE, pCount, 0.06, 0xa3e635, 0x84cc16);
      root.add(ntPts);

      updateFn = (dt, elapsed, st) => {
        const isLow = st.pathology === 'serotonin_low';
        const isSsri = st.pathology === 'ssri_boost';
        const isEps = st.pathology === 'd2_eps';

        limbicRing.rotation.z = elapsed * 0.25;
        blockers.forEach((b) => { b.visible = isEps; });
        const activeCount = isLow ? Math.floor(pCount * 0.24) : (isSsri ? pCount : Math.floor(pCount * 0.65));

        for (let i = 0; i < pCount; i++) {
          if (i >= activeCount) {
            M.scale.setScalar(0.0001);
          } else {
            const t = (elapsed * (isSsri ? 0.55 : 0.85) + i / pCount) % 1;
            const a = i * 2.15;
            const r = 0.22 + (i % 5) * 0.14;
            const y = isSsri ? (0.3 - Math.abs(Math.sin(elapsed * 1.4 + i)) * 0.72) : (0.42 - t * 0.92);
            M.pos.set(Math.cos(a) * r, y, Math.sin(a) * r * 0.8);
            M.scale.setScalar(isSsri ? 1.1 : 0.85);
          }
          M.mat4.compose(M.pos, M.quat, M.scale);
          ntPts.setMatrixAt(i, M.mat4);
        }
        ntPts.instanceMatrix.needsUpdate = true;
      };
    }

    // ========================================================================
    // 12. INFECTIOUS & ISOLATION — Enveloped Pathogen, Negative Pressure HEPA & Sepsis
    // ========================================================================
    else {
      const capsidMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0xb91c1c, map: organicTex, roughness: 0.42, clearcoat: 0.48 }));
      const spikeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfca5a5, emissive: 0x7f1d1d, emissiveIntensity: 0.35, roughness: 0.32 }));
      const hepaMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, map: metalTex, roughness: 0.28, metalness: 0.75 }));
      const barrierMat = trackMat(new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.14, roughness: 0.12, depthWrite: false }));

      // Enveloped Pathogen Core + 24 Sculpted Spike Glycoproteins
      const pathogenGrp = new THREE.Group();
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.72, 3), capsidMat);
      pathogenGrp.add(core);
      const golden = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < 24; i++) {
        const y = 1 - (i / 23) * 2;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = golden * i;
        const dir = new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r).normalize();
        const spike = new THREE.Group();
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.048, 0.28, 8), spikeMat);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), spikeMat);
        cap.position.y = 0.16;
        spike.add(stalk, cap);
        spike.position.copy(dir).multiplyScalar(0.74);
        spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        pathogenGrp.add(spike);
      }
      tagAnatomy(pathogenGrp, 'pathogen');
      root.add(pathogenGrp);

      // Negative-Pressure Isolation Chamber Shield + Overhead HEPA Vent
      const chamber = new THREE.Mesh(new THREE.CylinderGeometry(1.58, 1.58, 2.5, 28, 1, true), barrierMat);
      chamber.renderOrder = 3;
      const hepaVent = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.96, 0.24, 24), hepaMat);
      hepaVent.position.y = 1.48;
      tagAnatomy(chamber, 'isolation_room');
      tagAnatomy(hepaVent, 'hepa_filter');
      root.add(chamber, hepaVent);

      // Aerosol / Negative-Pressure Suction / Sepsis Cytokine Particles
      const pCount = Math.round(52 * particleScale);
      const airPts = createInstancedParticles(THREE, pCount, 0.042, 0x38bdf8, 0x0ea5e9);
      root.add(airPts);

      updateFn = (dt, elapsed, st) => {
        const isAirborne = st.pathology === 'airborne_hepa';
        const isDroplet = st.pathology === 'droplet';
        const isSepsis = st.pathology === 'sepsis';

        pathogenGrp.rotation.y += dt * (isSepsis ? 1.15 : 0.45);
        pathogenGrp.rotation.x = Math.sin(elapsed * 0.7) * 0.2;
        pathogenGrp.scale.setScalar(isSepsis ? 1.15 + Math.sin(elapsed * 4) * 0.06 : 1.0);
        capsidMat.color.setHex(isSepsis ? 0xdc2626 : (isAirborne ? 0x991b1b : 0xb91c1c));
        chamber.visible = isAirborne || st.pathology === 'standard';
        hepaVent.visible = isAirborne || st.pathology === 'standard';

        for (let i = 0; i < pCount; i++) {
          const t = (elapsed * (isSepsis ? 1.25 : 0.72) + i / pCount) % 1;
          const a = i * 2.4;
          if (isAirborne) {
            // Pulled cleanly upward into HEPA negative-pressure exhaust
            const rad = (1 - t * 0.65) * 1.35;
            M.pos.set(Math.cos(a + elapsed) * rad, -1.15 + t * 2.55, Math.sin(a + elapsed) * rad);
          } else if (isDroplet) {
            // Arcs outward and settles quickly (<1.5m)
            M.pos.set(Math.cos(a) * (0.65 + t * 1.15), 0.35 - t * t * 1.8, Math.sin(a) * (0.65 + t * 1.15));
          } else if (isSepsis) {
            // Cytokine storm radial expansion
            const rad = 0.8 + t * 1.35;
            M.pos.set(Math.cos(a) * rad, Math.sin(i * 1.3 + elapsed) * 0.95, Math.sin(a) * rad);
          } else {
            const rad = 1.25;
            M.pos.set(Math.cos(a + elapsed * 0.4) * rad, Math.sin(i + elapsed) * 0.75, Math.sin(a + elapsed * 0.4) * rad);
          }
          M.scale.setScalar(isSepsis ? 1.05 : 0.75);
          M.mat4.compose(M.pos, M.quat, M.scale);
          airPts.setMatrixAt(i, M.mat4);
        }
        airPts.instanceMatrix.needsUpdate = true;
      };
    }

    // Store original materials so X-Ray / Hologram shaders swap cleanly & reversibly
    const meshRecords = [];
    root.traverse((obj) => {
      if (obj.isMesh && !obj.isInstancedMesh && obj !== contactShadow) {
        meshRecords.push({ mesh: obj, origMat: obj.material });
      }
    });

    const xrayMat = createXRayMaterial(THREE, (opts && opts.accentHex) || 0x38bdf8);
    const holoMat = createHologramMaterial(THREE, (opts && opts.accentHex) || 0x2dd4bf);
    disposables.mats.push(xrayMat, holoMat);

    function applyVisualMode(mode) {
      meshRecords.forEach((rec) => {
        if (mode === 'xray') rec.mesh.material = xrayMat;
        else if (mode === 'hologram') rec.mesh.material = holoMat;
        else rec.mesh.material = rec.origMat;
      });
    }

    function updateShaders(elapsed) {
      xrayMat.uniforms.uTime.value = elapsed;
      holoMat.uniforms.uTime.value = elapsed;
      const clipZ = (clipPlanes && clipPlanes[0]) ? clipPlanes[0].constant : 5.0;
      xrayMat.uniforms.uClipZ.value = clipZ;
      holoMat.uniforms.uClipZ.value = clipZ;
    }

    function dispose() {
      root.traverse((obj) => {
        if (obj.geometry) {
          try { obj.geometry.dispose(); } catch (e) {}
        }
      });
      disposables.mats.forEach((m) => { try { m.dispose(); } catch (e) {} });
      disposables.texs.forEach((t) => { try { t.dispose(); } catch (e) {} });
      if (contactShadow.material && contactShadow.material.map) contactShadow.material.map.dispose();
      if (contactShadow.material) contactShadow.material.dispose();
    }

    return {
      group: root,
      update: (dt, elapsed, st) => {
        updateShaders(elapsed);
        updateFn(dt, elapsed, st);
      },
      applyVisualMode,
      dispose
    };
  }

  window.V48Specialty3DModels = {
    version: '48.0',
    buildSpecialtyModel,
    playSpecialtyCue
  };
})();
