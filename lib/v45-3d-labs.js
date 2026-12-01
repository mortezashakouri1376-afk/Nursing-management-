/* ============================================================================
 * Cardiac Ward Pro v45 — Two Dedicated Three.js 3D Clinical Studios:
 * 1. 3D Interactive CCU Ward Digital Twin (#tab-ccu3d) synced with V37_WARD_BEDS
 * 2. 3D Lung, Cardiogenic Pulmonary Edema & Ventilator / ABG Lab (#tab-lung3d)
 * Architecture:
 * - Uses shared window.V45ThreeCore (single Three.js ESM cache, adaptive DPR,
 *   software-WebGL fenceSync frame pacer, Single-Active WebGL Coordinator)
 * - 100% procedural geometries, CanvasTextures (sRGB) & RoomEnvironment PBR
 * ============================================================================ */
(function () {
  'use strict';

  const Core = window.CardiacCore;
  const esc = (Core && Core.escHtml) ? Core.escHtml : (s) => String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  function mountTabSibling(id) {
    let el = document.getElementById('tab-' + id);
    if (el) return el;
    el = document.createElement('div');
    el.id = 'tab-' + id;
    el.className = 'container';
    const anchor = document.getElementById('tab-pump') || document.getElementById('tab-accreditation') || document.getElementById('tab-settings');
    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(el, anchor.nextSibling);
    } else {
      document.body.appendChild(el);
    }
    return el;
  }

  function getSceneBgHex() {
    const t = document.documentElement.getAttribute('data-v41-theme') || 'clinical-night';
    if (t === 'pearl-light') return 0xdde9f6;
    if (t === 'cardiac-emerald') return 0x051714;
    if (t === 'oled-night') return 0x03060d;
    return 0x071122;
  }

  // ==========================================================================
  // STUDIO A: 3D INTERACTIVE CCU WARD DIGITAL TWIN (#tab-ccu3d)
  // ==========================================================================
  const DEMO_CCU_BEDS = [
    { id: 'b1', bedNo: 'تخت ۱', name: 'آقای رضایی (۶۲س)', dx: 'Anterior STEMI (Post-PCI LAD)', hr: 94, bp: '116/72', spo2: 96, risk: 'warn', territory: 'anterior_lad' },
    { id: 'b2', bedNo: 'تخت ۲', name: 'خانم کریمی (۷۱س)', dx: 'ادم حاد ریه کاردیوژنیک (CHF)', hr: 118, bp: '188/106', spo2: 88, risk: 'danger', territory: 'extensive_lmca' },
    { id: 'b3', bedNo: 'تخت ۳', name: 'آقای محمدی (۵۵س)', dx: 'Inferior MI + بلوک AV درجه ۲', hr: 48, bp: '96/60', spo2: 95, risk: 'warn', territory: 'inferior_rca' },
    { id: 'b4', bedNo: 'تخت ۴', name: 'خانم احمدی (۶۴س)', dx: 'AFib کنترل‌شده — آماده ترخیص', hr: 76, bp: '124/78', spo2: 98, risk: 'ok', territory: 'normal' },
    { id: 'b5', bedNo: 'تخت ۵', name: 'آقای حسینی (۶۸س)', dx: 'شوک کاردیوژنیک — انفوزیون نوراپی‌نفرین', hr: 126, bp: '84/52', spo2: 90, risk: 'danger', territory: 'anterior_lad' },
    { id: 'b6', bedNo: 'تخت ۶', name: 'خانم صادقی (۵۹س)', dx: 'NSTEMI / آنژیوگرافی صبح فردا', hr: 82, bp: '134/82', spo2: 97, risk: 'ok', territory: 'lateral_lcx' }
  ];

  function loadLiveCcuBeds() {
    try {
      const raw = Core ? Core.safeJsonParse(localStorage.getItem('V37_WARD_BEDS'), []) : JSON.parse(localStorage.getItem('V37_WARD_BEDS') || '[]');
      if (Array.isArray(raw) && raw.length) {
        return raw.slice(0, 8).map((b, i) => {
          const hr = Number(b.hr) || 78;
          const spo2 = Number(b.spo2) || 96;
          const sbp = Number(String(b.bp || '120/80').split('/')[0]) || 120;
          const risk = (hr >= 120 || hr <= 48 || spo2 <= 90 || sbp <= 90 || sbp >= 180 || Number(b.news2) >= 5)
            ? 'danger'
            : ((hr >= 100 || spo2 <= 93 || Number(b.news2) >= 3) ? 'warn' : 'ok');
          const dxLow = String(b.dx || b.diagnosis || '').toLowerCase();
          const territory = /lad|anter|قدامی/.test(dxLow) ? 'anterior_lad'
            : (/rca|infer|تحتانی/.test(dxLow) ? 'inferior_rca'
              : (/lcx|later|جانبی/.test(dxLow) ? 'lateral_lcx' : (risk === 'danger' ? 'anterior_lad' : 'normal')));
          return {
            id: b.id || ('bed-' + (i + 1)),
            bedNo: b.bedNo || ('تخت ' + (i + 1)),
            name: b.name || ('بیمار تخت ' + (i + 1)),
            dx: b.dx || b.diagnosis || 'پایش مداوم CCU',
            hr,
            bp: b.bp || '120/76',
            spo2,
            risk,
            territory,
            isLive: true
          };
        });
      }
    } catch (e) {}
    return DEMO_CCU_BEDS.map((b) => ({ ...b, isLive: false }));
  }

  function makeMonitorScreenTexture(THREE, bed) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 144;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#040a14';
    ctx.fillRect(0, 0, 256, 144);

    const accent = bed.risk === 'danger' ? '#f43f5e' : (bed.risk === 'warn' ? '#f59e0b' : '#10b981');
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 256, 22);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(bed.bedNo + '  HR:' + bed.hr, 10, 16);

    // ECG mini-trace
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 8; x < 165; x += 3) {
      const u = ((x / 52) % 1);
      const peak = Math.exp(-Math.pow((u - 0.4) / 0.06, 2)) * 34 - Math.exp(-Math.pow((u - 0.48) / 0.04, 2)) * 12;
      const y = 78 - peak;
      if (x === 8) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Big numeric vitals
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 24px monospace';
    ctx.fillText(String(bed.spo2) + '%', 176, 74);
    ctx.fillStyle = '#fca5a5';
    ctx.font = 'bold 19px monospace';
    ctx.fillText(String(bed.bp), 152, 118);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const ccu3d = {
    mounted: false,
    initialized: false,
    running: false,
    beds: [],
    selectedIdx: -1,
    THREE: null,
    renderer: null,
    scene: null,
    camera: null,
    controls: null,
    frameHandle: null,
    bedGroups: [],
    clickTargets: [],
    raycaster: null,
    pointer: null,
    camAnim: null,
    phase: 0,
    lastTs: 0
  };

  function renderCcu3dShell() {
    const root = mountTabSibling('ccu3d');
    ccu3d.beds = loadLiveCcuBeds();
    const critCnt = ccu3d.beds.filter((b) => b.risk === 'danger').length;
    const isLiveData = ccu3d.beds.some((b) => b.isLive);

    root.innerHTML = ''
      + '<div class="v45-shell">'
      + '  <div class="v45-header">'
      + '    <div>'
      + '      <h2 class="v45-title">دوقلوی دیجیتال سه‌بعدی بخش CCU (3D Ward Map)</h2>'
      + '      <p class="v45-sub">نمای سه‌بعدی تعاملی تخت‌ها، ایستگاه پرستاری و ترالی احیا؛ روی هر تخت کلیک کنید تا زوم و مانیتورینگ آن باز شود</p>'
      + '    </div>'
      + '    <div class="v45-meta-line">'
      + '      <span>تخت‌های فعال: <b class="v45-num">' + ccu3d.beds.length + '</b></span>'
      + '      <span>·</span>'
      + '      <span style="color:' + (critCnt ? 'var(--v45-danger)' : 'var(--v45-ok)') + ';font-weight:800;">' + (critCnt ? (critCnt + ' تخت بحرانی') : 'همه تخت‌ها پایدار') + '</span>'
      + '      <span>·</span>'
      + '      <span>' + (isLiveData ? 'متصل به داده‌های زنده بخش' : 'نمای آموزشی (۶ تخت نمونه)') + '</span>'
      + '    </div>'
      + '  </div>'
      + '  <div class="v45-3d-stage">'
      + '    <div class="v45-3d-canvas-host" id="v45Ccu3dHost"></div>'
      + '    <div class="v45-3d-top-hud">'
      + '      <div class="v45-hud-strip"><span>بخش مراقبت‌های ویژه قلب (CCU)</span><span style="opacity:.4;">|</span><span style="color:#34d399;">برای چرخش بکشید · روی تخت ضربه بزنید</span></div>'
      + '      <button type="button" class="v45-btn" style="min-height:38px;" data-v45-quality-btn id="v45CcuQualityBtn">کیفیت ۳D: ' + (window.V45ThreeCore ? window.V45ThreeCore.qualityLabelFa(window.V45ThreeCore.getQualityConfig().mode) : 'خودکار') + '</button>'
      + '    </div>'
      + '    <div class="v45-bed-inspector" id="v45CcuBedInspector"></div>'
      + '    <div class="v45-3d-dock-wrap" id="v45CcuDockWrap">'
      + '      <button type="button" class="v42-dock-toggle" id="v45CcuDockToggle">▾ مخفی‌سازی کنترل‌ها</button>'
      + '      <div class="v45-3d-dock">'
      + '        <button type="button" class="v42-dock-pill active" data-ccu-cam="overview">نمای کلی بخش</button>'
      + '        <button type="button" class="v42-dock-pill" data-ccu-cam="station">ایستگاه پرستاری</button>'
      + '        <button type="button" class="v42-dock-pill" data-ccu-cam="corridor">راهروی تخت‌ها</button>'
      + '        <button type="button" class="v42-dock-pill is-danger" id="v45CcuFocusCrit">زوم روی تخت بحرانی</button>'
      + '        <button type="button" class="v42-dock-pill is-google" id="v45CcuRefreshBtn">همگام‌سازی زنده تخت‌ها</button>'
      + '      </div>'
      + '    </div>'
      + '  </div>'
      + '  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;" id="v45CcuBedStrip">'
      + ccu3d.beds.map((b, idx) => {
          const border = b.risk === 'danger' ? 'rgba(244,63,94,0.55)' : (b.risk === 'warn' ? 'rgba(245,158,11,0.5)' : 'var(--v45-border)');
          const stTxt = b.risk === 'danger' ? 'بحرانی' : (b.risk === 'warn' ? 'پایش نزدیک' : 'پایدار');
          return '<button type="button" class="v45-card" data-ccu-pick="' + idx + '" style="text-align:right;cursor:pointer;border-color:' + border + ';padding:12px;">'
            + '<div style="display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:13.5px;">'
            + '  <span>' + esc(b.bedNo) + ' — ' + esc(b.name) + '</span>'
            + '  <span style="font-size:11.5px;color:' + (b.risk === 'danger' ? 'var(--v45-danger)' : (b.risk === 'warn' ? 'var(--v45-warn)' : 'var(--v45-ok)')) + ';">' + stTxt + '</span>'
            + '</div>'
            + '<div style="font-size:12px;color:var(--v45-muted);margin:4px 0 6px;">' + esc(b.dx) + '</div>'
            + '<div class="v45-meta-line v45-num"><span>HR ' + b.hr + '</span><span>·</span><span>BP ' + esc(b.bp) + '</span><span>·</span><span>SpO2 ' + b.spo2 + '%</span></div>'
            + '</button>';
        }).join('')
      + '  </div>'
      + '</div>';

    document.getElementById('v45CcuQualityBtn').onclick = () => {
      if (window.V45ThreeCore) window.V45ThreeCore.cycleQualityMode();
    };
    const dockWrap = document.getElementById('v45CcuDockWrap');
    const dockTgl = document.getElementById('v45CcuDockToggle');
    dockTgl.onclick = () => {
      const col = dockWrap.classList.toggle('collapsed');
      dockTgl.textContent = col ? '▴ نمایش کنترل‌ها' : '▾ مخفی‌سازی کنترل‌ها';
    };

    root.querySelectorAll('[data-ccu-cam]').forEach((btn) => {
      btn.onclick = () => setCcuCameraPreset(btn.getAttribute('data-ccu-cam'));
    });
    root.querySelectorAll('[data-ccu-pick]').forEach((btn) => {
      btn.onclick = () => focusCcuBed(Number(btn.getAttribute('data-ccu-pick')));
    });
    document.getElementById('v45CcuFocusCrit').onclick = () => {
      const idx = ccu3d.beds.findIndex((b) => b.risk === 'danger');
      focusCcuBed(idx >= 0 ? idx : 0);
    };
    document.getElementById('v45CcuRefreshBtn').onclick = () => {
      disposeCcu3d();
      renderCcu3dShell();
      initCcu3dScene();
    };
  }

  function showCcuBedInspector(idx) {
    ccu3d.selectedIdx = idx;
    const card = document.getElementById('v45CcuBedInspector');
    const bed = ccu3d.beds[idx];
    if (!card || !bed) return;
    const stTxt = bed.risk === 'danger' ? 'وضعیت بحرانی — اقدام فوری' : (bed.risk === 'warn' ? 'نیازمند پایش نزدیک' : 'وضعیت پایدار');
    card.innerHTML = ''
      + '<div style="display:flex;justify-content:space-between;align-items:center;">'
      + '  <strong style="font-size:14px;">' + esc(bed.bedNo) + ' · ' + esc(bed.name) + '</strong>'
      + '  <button type="button" class="v42-dock-pill" id="v45CloseCcuInsp" style="min-height:28px;">✕</button>'
      + '</div>'
      + '<div style="font-size:12.5px;color:' + (bed.risk === 'danger' ? '#fb7185' : (bed.risk === 'warn' ? '#fbbf24' : '#34d399')) + ';font-weight:700;">' + stTxt + '</div>'
      + '<div style="font-size:12.5px;opacity:.9;">' + esc(bed.dx) + '</div>'
      + '<div class="v45-meta-line v45-num" style="color:inherit;font-weight:700;">'
      + '  <span>HR ' + bed.hr + '</span><span>·</span><span>BP ' + esc(bed.bp) + '</span><span>·</span><span>SpO2 ' + bed.spo2 + '%</span>'
      + '</div>'
      + '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">'
      + '  <button type="button" class="v42-dock-pill active" id="v45JumpHeart">نمایش قلب ۳D این بیمار</button>'
      + '  <button type="button" class="v42-dock-pill" id="v45JumpPump">پمپ سرنگ</button>'
      + '  <button type="button" class="v42-dock-pill" id="v45JumpWard">اتاق فرمان CCU</button>'
      + '</div>';
    card.classList.add('visible');

    document.getElementById('v45CloseCcuInsp').onclick = () => card.classList.remove('visible');
    document.getElementById('v45JumpHeart').onclick = () => {
      if (window.V42Heart && typeof window.V42Heart.openStudio === 'function') {
        window.V42Heart.openStudio('ecg');
        if (window.V42Heart.setTerritory && bed.territory) {
          window.V42Heart.setTerritory(bed.territory);
        }
      }
    };
    document.getElementById('v45JumpPump').onclick = () => {
      if (window.V45Pump) window.V45Pump.loadPatientPreset(bed.risk === 'danger' ? 'cardiogenic_shock' : 'acs_chestpain');
    };
    document.getElementById('v45JumpWard').onclick = () => {
      if (typeof window.switchTab === 'function') window.switchTab('new');
    };
  }

  function setCcuCameraPreset(name) {
    if (!ccu3d.THREE) return;
    const THREE = ccu3d.THREE;
    const map = {
      overview: { pos: [0, 9.2, 11.4], target: [0, 0.4, 0] },
      station: { pos: [0, 3.8, 5.2], target: [0, 0.8, 0.2] },
      corridor: { pos: [-7.5, 3.6, 4.5], target: [2.2, 0.8, -1.6] }
    };
    const p = map[name] || map.overview;
    ccu3d.camAnim = { pos: new THREE.Vector3(...p.pos), target: new THREE.Vector3(...p.target) };
    document.querySelectorAll('[data-ccu-cam]').forEach((b) => b.classList.toggle('active', b.getAttribute('data-ccu-cam') === name));
  }

  function focusCcuBed(idx) {
    const grp = ccu3d.bedGroups[idx];
    if (!grp || !ccu3d.THREE) return;
    const THREE = ccu3d.THREE;
    const wp = grp.position;
    const zSign = wp.z >= 0 ? 1 : -1;
    ccu3d.camAnim = {
      pos: new THREE.Vector3(wp.x, 3.3, wp.z - zSign * 3.4),
      target: new THREE.Vector3(wp.x, 0.9, wp.z)
    };
    showCcuBedInspector(idx);
  }

  async function initCcu3dScene() {
    const host = document.getElementById('v45Ccu3dHost');
    if (!host || !window.V45ThreeCore) return;
    if (ccu3d.initialized && ccu3d.renderer) {
      resumeCcu3d();
      return;
    }

    let deps;
    try {
      deps = await window.V45ThreeCore.loadThree(false);
    } catch (e) {
      host.innerHTML = '<div style="padding:24px;color:#fca5a5;">بارگذاری موتور سه‌بعدی ناموفق بود.</div>';
      return;
    }

    const { THREE, OrbitControls, RoomEnvironment } = deps;
    const cfg = window.V45ThreeCore.getQualityConfig();
    ccu3d.THREE = THREE;

    const renderer = new THREE.WebGLRenderer({
      antialias: cfg.antialias,
      powerPreference: 'high-performance'
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(cfg.dpr);
    renderer.shadowMap.enabled = cfg.shadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgHex = getSceneBgHex();
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.024);

    if (RoomEnvironment) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        pmrem.dispose();
      } catch (e) {}
    }

    const w = Math.max(300, host.clientWidth || 720);
    const h = Math.max(300, host.clientHeight || 460);
    renderer.setSize(w, h, false);

    const camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 80);
    camera.position.set(0, 9.2, 11.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !cfg.isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minDistance = 3.2;
    controls.maxDistance = 22;
    controls.target.set(0, 0.4, 0);
    controls.addEventListener('start', () => { ccu3d.camAnim = null; });

    // Balanced 3-Point Architectural Lighting
    scene.add(new THREE.HemisphereLight(0xcbe8ff, 0x1e293b, 0.85));
    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.45);
    keyLight.position.set(8, 14, 9);
    keyLight.castShadow = cfg.shadows;
    if (cfg.shadows) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -12; keyLight.shadow.camera.right = 12;
      keyLight.shadow.camera.top = 12; keyLight.shadow.camera.bottom = -12;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rimLight.position.set(-10, 6, -8);
    scene.add(rimLight);

    // 1) Ward Floor + Clinical Grid + Perimeter Walls
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x102033, roughness: 0.55, metalness: 0.18 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(19, 0.16, 13), floorMat);
    floor.position.set(0, -0.08, 0);
    floor.receiveShadow = cfg.shadows;
    scene.add(floor);

    const grid = new THREE.GridHelper(18, 18, 0x38bdf8, 0x1e3a5f);
    grid.position.y = 0.02;
    grid.material.opacity = 0.25;
    grid.material.transparent = true;
    scene.add(grid);

    // 2) Central Nurses' Command Station + Dual Monitors + Red Crash Cart
    const station = new THREE.Group();
    const deskMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.36, metalness: 0.25 });
    const topMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.15 });
    const deskBase = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, 0.92, 24), deskMat);
    deskBase.position.y = 0.46;
    const deskTop = new THREE.Mesh(new THREE.CylinderGeometry(1.92, 1.92, 0.08, 24), topMat);
    deskTop.position.y = 0.95;
    station.add(deskBase, deskTop);

    // Central Telemetry Monitors
    const monMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.65 });
    const scrMat = new THREE.MeshBasicMaterial({ color: 0x06b6d4 });
    [-0.65, 0.65].forEach((mx) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.48, 0.06), monMat);
      m.position.set(mx, 1.32, 0);
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.40), scrMat);
      s.position.set(mx, 1.32, 0.036);
      station.add(m, s);
    });
    station.position.set(0, 0, 0.55);
    scene.add(station);

    // Emergency Red Code 99 Crash Cart next to station
    const cart = new THREE.Group();
    const cartRed = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.32, metalness: 0.38 });
    const cartBody = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.95, 0.56), cartRed);
    cartBody.position.y = 0.52;
    const defibTop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.32), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.25 }));
    defibTop.position.set(0, 1.12, 0);
    cart.add(cartBody, defibTop);
    cart.position.set(2.85, 0, 0.55);
    scene.add(cart);

    // 3) Procedural 8-Part CCU Motorized Beds synced with live bed data
    ccu3d.bedGroups = [];
    ccu3d.clickTargets = [];
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.82, roughness: 0.25 });
    const mattMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78, metalness: 0.02 });
    const blanketMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.75, metalness: 0.05 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.22, roughness: 0.12, metalness: 0.1, depthWrite: false });
    const headwallMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 });

    const count = ccu3d.beds.length;
    const perRow = Math.ceil(count / 2);
    ccu3d.beds.forEach((bed, idx) => {
      const isBackRow = idx < perRow;
      const col = isBackRow ? idx : (idx - perRow);
      const xSpacing = 4.3;
      const xOffset = (col - (perRow - 1) / 2) * xSpacing;
      const zPos = isBackRow ? -4.1 : 4.2;

      const bg = new THREE.Group();
      bg.position.set(xOffset, 0, zPos);
      if (!isBackRow) bg.rotation.y = Math.PI;

      // Motorized bed base & frame
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.34, 2.35), steelMat);
      frame.position.y = 0.42;
      frame.castShadow = cfg.shadows;
      const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.22, 2.22), mattMat);
      mattress.position.y = 0.68;
      const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.24, 1.48), blanketMat);
      blanket.position.set(0, 0.71, 0.32);
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.14, 0.44), mattMat);
      pillow.position.set(0, 0.84, -0.78);

      // Headwall O2/Suction Rail & Overhead Telemetry Monitor
      const headwall = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.2, 0.18), headwallMat);
      headwall.position.set(0, 1.1, -1.32);

      const scrTex = makeMonitorScreenTexture(THREE, bed);
      const monBox = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.62, 0.08), monMat);
      monBox.position.set(0.82, 1.72, -1.16);
      const monFace = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.54), new THREE.MeshBasicMaterial({ map: scrTex }));
      monFace.position.set(0.82, 1.72, -1.11);

      // IV Infusion Pole beside bed
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.0, 10), steelMat);
      pole.position.set(-0.96, 1.0, -0.65);

      // Status Glow Beacon Ring on Floor (Emerald / Amber / Crimson)
      const glowHex = bed.risk === 'danger' ? 0xf43f5e : (bed.risk === 'warn' ? 0xf59e0b : 0x10b981);
      const statusRingMat = new THREE.MeshBasicMaterial({ color: glowHex, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
      const statusRing = new THREE.Mesh(new THREE.RingGeometry(1.38, 1.52, 32), statusRingMat);
      statusRing.rotation.x = -Math.PI / 2;
      statusRing.position.set(0, 0.03, 0);
      bg.userData.statusRingMat = statusRingMat;
      bg.userData.risk = bed.risk;

      // Translucent Glass Partition between bays
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.1, 2.8), glassMat);
      glass.position.set(2.12, 1.05, -0.1);

      // Clickable invisible proxy box for effortless touch raycasting
      const proxy = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 2.2, 2.9),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      proxy.position.set(0, 1.0, -0.1);
      proxy.userData.bedIdx = idx;
      ccu3d.clickTargets.push(proxy);

      bg.add(frame, mattress, blanket, pillow, headwall, monBox, monFace, pole, statusRing, glass, proxy);
      scene.add(bg);
      ccu3d.bedGroups.push(bg);
    });

    ccu3d.renderer = renderer;
    ccu3d.scene = scene;
    ccu3d.camera = camera;
    ccu3d.controls = controls;
    ccu3d.raycaster = new THREE.Raycaster();
    ccu3d.pointer = new THREE.Vector2();
    ccu3d.initialized = true;

    // Click/Tap Raycasting on CCU Beds
    let downX = 0; let downY = 0;
    renderer.domElement.addEventListener('pointerdown', (ev) => { downX = ev.clientX; downY = ev.clientY; });
    renderer.domElement.addEventListener('pointerup', (ev) => {
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 10) return;
      const rect = renderer.domElement.getBoundingClientRect();
      ccu3d.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ccu3d.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      ccu3d.raycaster.setFromCamera(ccu3d.pointer, camera);
      const hits = ccu3d.raycaster.intersectObjects(ccu3d.clickTargets, false);
      if (hits.length) {
        const bIdx = hits[0].object.userData.bedIdx;
        if (typeof bIdx === 'number') focusCcuBed(bIdx);
      }
    });

    window.addEventListener('resize', () => {
      if (!ccu3d.running || !ccu3d.renderer) return;
      const hEl = document.getElementById('v45Ccu3dHost');
      if (!hEl) return;
      const nw = Math.max(280, hEl.clientWidth);
      const nh = Math.max(280, hEl.clientHeight);
      ccu3d.camera.aspect = nw / nh;
      ccu3d.camera.updateProjectionMatrix();
      ccu3d.renderer.setSize(nw, nh, false);
    });

    window.V45ThreeCore.registerScene('ccu-3d', { pause: pauseCcu3d, resume: resumeCcu3d });
    resumeCcu3d();
  }

  function stepCcu3d() {
    if (!ccu3d.running || !ccu3d.renderer || document.hidden) {
      ccu3d.running = false;
      return;
    }
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.008, (now - ccu3d.lastTs) / 1000));
    ccu3d.lastTs = now;
    ccu3d.phase += dt;

    // Subtle critical bed alert breathing on floor halo
    for (let i = 0; i < ccu3d.bedGroups.length; i++) {
      const bg = ccu3d.bedGroups[i];
      if (bg.userData.risk === 'danger' && bg.userData.statusRingMat) {
        bg.userData.statusRingMat.opacity = 0.45 + Math.abs(Math.sin(ccu3d.phase * 3.8)) * 0.50;
      }
    }

    if (ccu3d.camAnim) {
      const k = 1 - Math.exp(-6.0 * dt);
      ccu3d.camera.position.lerp(ccu3d.camAnim.pos, k);
      ccu3d.controls.target.lerp(ccu3d.camAnim.target, k);
      if (ccu3d.camera.position.distanceTo(ccu3d.camAnim.pos) < 0.05) ccu3d.camAnim = null;
    }

    ccu3d.controls.update();
    ccu3d.renderer.render(ccu3d.scene, ccu3d.camera);
    ccu3d.frameHandle = window.V45ThreeCore.scheduleNextFrame(ccu3d.renderer, window.V45ThreeCore.isSoftwareGl, stepCcu3d);
  }

  function resumeCcu3d() {
    if (!ccu3d.initialized || ccu3d.running) return;
    if (window.V45ThreeCore) window.V45ThreeCore.claimActive('ccu-3d');
    const hEl = document.getElementById('v45Ccu3dHost');
    if (hEl && ccu3d.renderer) {
      const nw = Math.max(280, hEl.clientWidth);
      const nh = Math.max(280, hEl.clientHeight);
      ccu3d.camera.aspect = nw / nh;
      ccu3d.camera.updateProjectionMatrix();
      ccu3d.renderer.setSize(nw, nh, false);
    }
    ccu3d.running = true;
    ccu3d.lastTs = performance.now();
    stepCcu3d();
  }

  function pauseCcu3d() {
    ccu3d.running = false;
    if (window.V45ThreeCore) {
      window.V45ThreeCore.cancelScheduledFrame(ccu3d.frameHandle);
      ccu3d.frameHandle = null;
      window.V45ThreeCore.releaseActive('ccu-3d');
    }
  }

  function disposeCcu3d() {
    pauseCcu3d();
    if (ccu3d.renderer) {
      try { ccu3d.renderer.dispose(); } catch (e) {}
    }
    ccu3d.renderer = null;
    ccu3d.scene = null;
    ccu3d.initialized = false;
  }

  // ==========================================================================
  // STUDIO B: 3D LUNG, CARDIOGENIC PULMONARY EDEMA & VENTILATOR/ABG LAB (#tab-lung3d)
  // ==========================================================================
  const lungState = {
    mounted: false,
    initialized: false,
    running: false,
    mode: 'AC-VC', // 'AC-VC' | 'SIMV' | 'CPAP' | 'O2'
    fio2: 50,      // %
    peep: 8,       // cmH2O
    rr: 18,        // /min
    vt: 460,       // mL
    edema: 45,     // 0..100 %
    showRibs: true,
    THREE: null,
    renderer: null,
    scene: null,
    camera: null,
    controls: null,
    frameHandle: null,
    leftLungGroup: null,
    rightLungGroup: null,
    edemaLeft: null,
    edemaRight: null,
    diaphragm: null,
    ribGroup: null,
    breathPhase: 0,
    lastTs: 0,
    waveTimer: 0
  };

  function computeLiveAbg() {
    // Physiological Ventilator + Pulmonary Edema ABG Model
    const mv = (lungState.rr * lungState.vt) / 1000; // Minute ventilation L/min (normal ~7.2)
    const edemaFrac = lungState.edema / 100;
    const peepRecruit = Math.min(0.62, (lungState.peep / 18) * 0.58);
    const effShunt = Math.max(0.02, edemaFrac * (1 - peepRecruit));

    // PaCO2 inversely proportional to effective alveolar ventilation
    const deadSpaceFactor = 1 + edemaFrac * 0.25;
    const paco2 = Math.max(22, Math.min(82, (40 * (7.2 / Math.max(2.6, mv))) * deadSpaceFactor));

    // Simplified Alveolar Gas Equation -> PaO2
    const pao2Alveolar = (lungState.fio2 / 100) * 713 - (paco2 / 0.8);
    const pao2 = Math.max(38, Math.min(420, pao2Alveolar * (1 - effShunt * 0.78)));

    // Henderson-Hasselbalch pH (HCO3 slight metabolic drop in severe cardiogenic edema)
    const hco3 = Math.max(15, Math.min(32, 24 - edemaFrac * 3.8));
    const ph = Math.max(7.05, Math.min(7.62, 6.1 + Math.log10(hco3 / (0.03 * paco2))));

    // Oxyhemoglobin dissociation approximation for SpO2
    const spo2 = Math.max(66, Math.min(100, Math.round(100 / (1 + Math.pow(27 / Math.max(18, pao2), 2.75)))));
    const pfRatio = Math.round(pao2 / (lungState.fio2 / 100));

    let interp = 'تبادل گازی و تعادل اسید-باز در محدوده طبیعی.';
    let tone = 'is-ok';
    if (ph < 7.35 && paco2 > 45) {
      interp = 'اسیدوز تنفسی (هیپوونتیلاسیون / احتباس CO2) — افزایش RR یا حجم جاری (Vt) و بررسی راه هوایی.';
      tone = 'is-danger';
    } else if (ph < 7.35 && hco3 < 22) {
      interp = 'اسیدوز متابولیک ناشی از هیپوپرفیوژن / ادم ریه شدید — بهبود همودینامیک و اکسیژناسیون.';
      tone = 'is-danger';
    } else if (ph > 7.45 && paco2 < 35) {
      interp = 'آلکالوز تنفسی (هیپرونتیلاسیون) — کاهش RR یا Vt ونتیلاتور جهت جلوگیری از کاهش جریان خون مغزی.';
      tone = 'is-warn';
    } else if (pfRatio < 200 || spo2 < 90) {
      interp = 'هیپوکسمی شدید (P/F = ' + pfRatio + ') ناشی از شانت آلوئولی ادم ریه — افزایش PEEP/FiO2 و درمان دیورتیک/وازودیلاتور!';
      tone = 'is-danger';
    } else if (pfRatio < 300) {
      interp = 'اختلال متوسط اکسیژناسیون (P/F = ' + pfRatio + ') — پایش مداوم SpO2 و تنظیم PEEP.';
      tone = 'is-warn';
    }

    return { ph, paco2, pao2, hco3, spo2, pfRatio, mv, interp, tone };
  }

  function syncLungAbgHud() {
    const a = computeLiveAbg();
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('v45AbgPh', a.ph.toFixed(2));
    set('v45AbgPco2', a.paco2.toFixed(0) + ' mmHg');
    set('v45AbgPo2', a.pao2.toFixed(0) + ' mmHg');
    set('v45AbgHco3', a.hco3.toFixed(1) + ' mEq');
    set('v45AbgSpo2', a.spo2 + '%');
    set('v45AbgPf', String(a.pfRatio));
    set('v45LungHudTxt', lungState.mode + ' · PEEP ' + lungState.peep + ' · FiO2 ' + lungState.fio2 + '% · ادم ' + lungState.edema + '%');

    const interpEl = document.getElementById('v45AbgInterp');
    if (interpEl) {
      interpEl.className = 'v45-alert-banner ' + a.tone;
      interpEl.textContent = 'تفسیر زنده ABG (MV = ' + a.mv.toFixed(1) + ' L/min): ' + a.interp;
    }

    const phCell = document.getElementById('v45CellPh');
    if (phCell) phCell.className = 'v45-abg-cell ' + ((a.ph < 7.35 || a.ph > 7.45) ? 'is-bad' : '');
    const spo2Cell = document.getElementById('v45CellSpo2');
    if (spo2Cell) spo2Cell.className = 'v45-abg-cell ' + (a.spo2 < 90 ? 'is-bad' : (a.spo2 < 94 ? 'is-warn' : ''));
  }

  function drawVentWaveform() {
    const c = document.getElementById('v45VentWaveCanvas');
    if (!c || !lungState.running) return;
    const rect = c.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width || 420));
    const h = Math.max(95, Math.round(rect.height || 108));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = c.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#040a16';
    ctx.fillRect(0, 0, w, h);

    // PEEP baseline line
    const peepY = h - 14 - (lungState.peep / 38) * (h - 28);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, peepY); ctx.lineTo(w, peepY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Airway Pressure Paw(t) waveform
    const pip = lungState.peep + (lungState.vt / 38) + (lungState.edema * 0.14);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let x = 0; x < w; x += 2) {
      const u = ((lungState.breathPhase + (x / w) * 2.4) % 1 + 1) % 1;
      let paw = lungState.peep;
      if (u < 0.34) {
        paw = lungState.peep + (pip - lungState.peep) * Math.sin((u / 0.34) * (Math.PI / 2));
      } else if (u < 0.44) {
        paw = lungState.peep + (pip - lungState.peep) * 0.82; // Inspiratory plateau
      } else {
        paw = lungState.peep + (pip - lungState.peep) * 0.82 * Math.exp(-(u - 0.44) * 6.5);
      }
      const y = h - 14 - (Math.min(40, paw) / 40) * (h - 26);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.font = '700 11px monospace';
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText('Paw (cmH2O)  PIP:' + Math.round(pip) + '  PEEP:' + lungState.peep, 10, 16);
  }

  function renderLungShell() {
    const root = mountTabSibling('lung3d');
    root.innerHTML = ''
      + '<div class="v45-shell">'
      + '  <div class="v45-header">'
      + '    <div>'
      + '      <h2 class="v45-title">آزمایشگاه سه‌بعدی ریه، ادم حاد ریه و ونتیلاتور / ABG</h2>'
      + '      <p class="v45-sub">شبیه‌سازی سه‌بعدی انبساط ریه، تجمع مایع ادم حاد ریه کاردیوژنیک، مدهای ونتیلاتور و محاسبه لحظه‌ای گازهای خون شریانی (ABG)</p>'
      + '    </div>'
      + '    <div style="display:flex;flex-wrap:wrap;gap:8px;">'
      + '      <button type="button" class="v45-btn is-ok" id="v45LungTreatBtn">درمان اورژانسی ادم ریه (لازیکس + TNG + CPAP)</button>'
      + '    </div>'
      + '  </div>'
      + '  <div style="display:flex;flex-wrap:wrap;gap:8px;">'
      + '    <button type="button" class="v45-btn" data-lung-preset="healthy">بیمار سالم</button>'
      + '    <button type="button" class="v45-btn active" data-lung-preset="chf_edema">ادم حاد ریه کاردیوژنیک (CHF)</button>'
      + '    <button type="button" class="v45-btn" data-lung-preset="copd">COPD تشدیدیافته (هیپرکاپنی)</button>'
      + '    <button type="button" class="v45-btn" data-lung-preset="ards">ARDS شدید (هیپوکسمی مقاوم)</button>'
      + '  </div>'
      + '  <div class="v45-grid-2">'
      + '    <div class="v45-3d-stage">'
      + '      <div class="v45-3d-canvas-host" id="v45Lung3dHost"></div>'
      + '      <div class="v45-3d-top-hud">'
      + '        <div class="v45-hud-strip v45-num" id="v45LungHudTxt">AC-VC · PEEP 8 · FiO2 50%</div>'
      + '        <button type="button" class="v45-btn" style="min-height:38px;" data-v45-quality-btn id="v45LungQualBtn">کیفیت ۳D: ' + (window.V45ThreeCore ? window.V45ThreeCore.qualityLabelFa(window.V45ThreeCore.getQualityConfig().mode) : 'خودکار') + '</button>'
      + '      </div>'
      + '      <div class="v45-3d-dock-wrap">'
      + '        <div class="v45-3d-dock">'
      + '          <button type="button" class="v42-dock-pill active" data-lung-mode="AC-VC">AC-VC</button>'
      + '          <button type="button" class="v42-dock-pill" data-lung-mode="SIMV">SIMV</button>'
      + '          <button type="button" class="v42-dock-pill" data-lung-mode="CPAP">CPAP / BiPAP</button>'
      + '          <button type="button" class="v42-dock-pill" data-lung-mode="O2">ماسک اکسیژن</button>'
      + '          <button type="button" class="v42-dock-pill active" id="v45LungRibsBtn">قفسه سینه: نمایان</button>'
      + '        </div>'
      + '      </div>'
      + '    </div>'
      + '    <div style="display:flex;flex-direction:column;gap:14px;">'
      + '      <div class="v45-card">'
      + '        <h3 class="v45-card-title"><span>تنظیمات ونتیلاتور و شدت ادم ریه</span></h3>'
      + '        <div style="display:flex;flex-direction:column;gap:10px;">'
      + '          <div class="v45-slider-row"><span>FiO2 اکسیژن</span><input type="range" id="v45SlFio2" min="21" max="100" value="' + lungState.fio2 + '"><b class="v45-num" id="v45ValFio2">' + lungState.fio2 + '%</b></div>'
      + '          <div class="v45-slider-row"><span>PEEP فشار مثبت</span><input type="range" id="v45SlPeep" min="0" max="18" value="' + lungState.peep + '"><b class="v45-num" id="v45ValPeep">' + lungState.peep + ' cmH2O</b></div>'
      + '          <div class="v45-slider-row"><span>تعداد تنفس (RR)</span><input type="range" id="v45SlRr" min="8" max="32" value="' + lungState.rr + '"><b class="v45-num" id="v45ValRr">' + lungState.rr + ' /m</b></div>'
      + '          <div class="v45-slider-row"><span>حجم جاری (Vt)</span><input type="range" id="v45SlVt" min="300" max="720" step="10" value="' + lungState.vt + '"><b class="v45-num" id="v45ValVt">' + lungState.vt + ' mL</b></div>'
      + '          <div class="v45-slider-row"><span style="color:var(--v45-danger);font-weight:700;">شدت ادم حاد ریه</span><input type="range" id="v45SlEdema" min="0" max="100" value="' + lungState.edema + '"><b class="v45-num" id="v45ValEdema">' + lungState.edema + '%</b></div>'
      + '        </div>'
      + '        <div class="v45-divider"></div>'
      + '        <div class="v45-vent-wave-wrap"><canvas id="v45VentWaveCanvas" aria-label="منحنی فشار راه هوایی ونتیلاتور"></canvas></div>'
      + '      </div>'
      + '      <div class="v45-card">'
      + '        <h3 class="v45-card-title"><span>نتیجه زنده ABG و اکسیژناسیون</span></h3>'
      + '        <div class="v45-abg-grid">'
      + '          <div class="v45-abg-cell" id="v45CellPh"><div class="v45-kpi-lbl">pH</div><div class="v45-kpi-big v45-num" id="v45AbgPh">7.38</div></div>'
      + '          <div class="v45-abg-cell"><div class="v45-kpi-lbl">PaCO2</div><div class="v45-kpi-big v45-num" id="v45AbgPco2">40</div></div>'
      + '          <div class="v45-abg-cell"><div class="v45-kpi-lbl">PaO2</div><div class="v45-kpi-big v45-num" id="v45AbgPo2">88</div></div>'
      + '          <div class="v45-abg-cell"><div class="v45-kpi-lbl">HCO3</div><div class="v45-kpi-big v45-num" id="v45AbgHco3">24</div></div>'
      + '          <div class="v45-abg-cell" id="v45CellSpo2"><div class="v45-kpi-lbl">SpO2</div><div class="v45-kpi-big v45-num" id="v45AbgSpo2" style="color:#38bdf8;">96%</div></div>'
      + '          <div class="v45-abg-cell"><div class="v45-kpi-lbl">P/F Ratio</div><div class="v45-kpi-big v45-num" id="v45AbgPf">280</div></div>'
      + '        </div>'
      + '        <div style="margin-top:10px;" class="v45-alert-banner is-ok" id="v45AbgInterp">در حال محاسبه...</div>'
      + '      </div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    const bindSlider = (id, valId, key, suffix) => {
      const el = document.getElementById(id);
      const out = document.getElementById(valId);
      if (!el) return;
      el.oninput = () => {
        lungState[key] = Number(el.value);
        if (out) out.textContent = el.value + suffix;
        syncLungAbgHud();
      };
    };
    bindSlider('v45SlFio2', 'v45ValFio2', 'fio2', '%');
    bindSlider('v45SlPeep', 'v45ValPeep', 'peep', ' cmH2O');
    bindSlider('v45SlRr', 'v45ValRr', 'rr', ' /m');
    bindSlider('v45SlVt', 'v45ValVt', 'vt', ' mL');
    bindSlider('v45SlEdema', 'v45ValEdema', 'edema', '%');

    document.getElementById('v45LungQualBtn').onclick = () => {
      if (window.V45ThreeCore) window.V45ThreeCore.cycleQualityMode();
    };
    document.getElementById('v45LungRibsBtn').onclick = () => {
      lungState.showRibs = !lungState.showRibs;
      if (lungState.ribGroup) lungState.ribGroup.visible = lungState.showRibs;
      const b = document.getElementById('v45LungRibsBtn');
      b.classList.toggle('active', lungState.showRibs);
      b.textContent = lungState.showRibs ? 'قفسه سینه: نمایان' : 'قفسه سینه: مخفی';
    };

    root.querySelectorAll('[data-lung-mode]').forEach((b) => {
      b.onclick = () => {
        lungState.mode = b.getAttribute('data-lung-mode');
        root.querySelectorAll('[data-lung-mode]').forEach((x) => x.classList.toggle('active', x === b));
        syncLungAbgHud();
      };
    });

    const applyLungPreset = (p) => {
      const presets = {
        healthy: { mode: 'O2', fio2: 21, peep: 5, rr: 14, vt: 500, edema: 0 },
        chf_edema: { mode: 'CPAP', fio2: 60, peep: 10, rr: 24, vt: 420, edema: 68 },
        copd: { mode: 'SIMV', fio2: 32, peep: 6, rr: 11, vt: 380, edema: 15 },
        ards: { mode: 'AC-VC', fio2: 90, peep: 14, rr: 26, vt: 360, edema: 86 }
      };
      const cfg = presets[p] || presets.chf_edema;
      Object.assign(lungState, cfg);
      const syncIn = (id, vid, val, suf) => {
        const e = document.getElementById(id); if (e) e.value = String(val);
        const o = document.getElementById(vid); if (o) o.textContent = val + suf;
      };
      syncIn('v45SlFio2', 'v45ValFio2', cfg.fio2, '%');
      syncIn('v45SlPeep', 'v45ValPeep', cfg.peep, ' cmH2O');
      syncIn('v45SlRr', 'v45ValRr', cfg.rr, ' /m');
      syncIn('v45SlVt', 'v45ValVt', cfg.vt, ' mL');
      syncIn('v45SlEdema', 'v45ValEdema', cfg.edema, '%');
      root.querySelectorAll('[data-lung-mode]').forEach((x) => x.classList.toggle('active', x.getAttribute('data-lung-mode') === cfg.mode));
      root.querySelectorAll('[data-lung-preset]').forEach((x) => x.classList.toggle('active', x.getAttribute('data-lung-preset') === p));
      syncLungAbgHud();
    };

    root.querySelectorAll('[data-lung-preset]').forEach((b) => {
      b.onclick = () => applyLungPreset(b.getAttribute('data-lung-preset'));
    });

    document.getElementById('v45LungTreatBtn').onclick = () => {
      lungState.mode = 'CPAP';
      lungState.peep = Math.min(14, Math.max(10, lungState.peep + 3));
      lungState.fio2 = Math.max(60, lungState.fio2);
      lungState.edema = Math.max(8, lungState.edema - 36);
      const syncIn = (id, vid, val, suf) => {
        const e = document.getElementById(id); if (e) e.value = String(val);
        const o = document.getElementById(vid); if (o) o.textContent = val + suf;
      };
      syncIn('v45SlPeep', 'v45ValPeep', lungState.peep, ' cmH2O');
      syncIn('v45SlFio2', 'v45ValFio2', lungState.fio2, '%');
      syncIn('v45SlEdema', 'v45ValEdema', lungState.edema, '%');
      root.querySelectorAll('[data-lung-mode]').forEach((x) => x.classList.toggle('active', x.getAttribute('data-lung-mode') === 'CPAP'));
      syncLungAbgHud();
    };

    syncLungAbgHud();
  }

  function createLungAlveolarTexture(THREE) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#f4a5b5');
    g.addColorStop(0.6, '#d97a8f');
    g.addColorStop(1, '#b85c75');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(136, 19, 55, 0.24)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 65; i++) {
      const x = (i * 47) % 256;
      const y = (i * 83) % 256;
      ctx.beginPath();
      ctx.arc(x, y, 8 + (i % 10), 0, Math.PI * 2);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  async function initLung3dScene() {
    const host = document.getElementById('v45Lung3dHost');
    if (!host || !window.V45ThreeCore) return;
    if (lungState.initialized && lungState.renderer) {
      resumeLung3d();
      return;
    }

    let deps;
    try {
      deps = await window.V45ThreeCore.loadThree(false);
    } catch (e) {
      host.innerHTML = '<div style="padding:24px;color:#fca5a5;">بارگذاری موتور سه‌بعدی ریه ناموفق بود.</div>';
      return;
    }

    const { THREE, OrbitControls, RoomEnvironment } = deps;
    const cfg = window.V45ThreeCore.getQualityConfig();
    lungState.THREE = THREE;

    const renderer = new THREE.WebGLRenderer({ antialias: cfg.antialias, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(cfg.dpr);
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgHex = getSceneBgHex();
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.045);

    if (RoomEnvironment) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        pmrem.dispose();
      } catch (e) {}
    }

    const w = Math.max(280, host.clientWidth || 520);
    const h = Math.max(300, host.clientHeight || 460);
    renderer.setSize(w, h, false);

    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 60);
    camera.position.set(0, 0.35, 6.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !cfg.isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 3.2;
    controls.maxDistance = 12;

    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95));
    const keyL = new THREE.DirectionalLight(0xfff1e6, 1.55);
    keyL.position.set(4, 6, 7);
    scene.add(keyL);
    const rimL = new THREE.DirectionalLight(0x38bdf8, 0.75);
    rimL.position.set(-5, 3, -4);
    scene.add(rimL);

    const rootGrp = new THREE.Group();
    scene.add(rootGrp);

    // 1) Ringed Trachea & Bifurcating Main Bronchi
    const trachMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.12 });
    const trachea = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 1.55, 20), trachMat);
    trachea.position.set(0, 1.55, -0.05);
    rootGrp.add(trachea);
    for (let i = 0; i < 9; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.022, 8, 20), trachMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0.92 + i * 0.15, -0.05);
      rootGrp.add(ring);
    }
    const rBronch = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.85, 14), trachMat);
    rBronch.position.set(-0.36, 0.62, -0.05); rBronch.rotation.z = -0.82;
    const lBronch = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.92, 14), trachMat);
    lBronch.position.set(0.38, 0.58, -0.05); lBronch.rotation.z = 0.88;
    rootGrp.add(rBronch, lBronch);

    // 2) Dual Sculpted Multi-Lobed Lungs (Translucent Outer Parenchyma + Inner Pulmonary Edema Fluid)
    const lungTex = createLungAlveolarTexture(THREE);
    const lungMat = new THREE.MeshPhysicalMaterial({
      map: lungTex,
      roughness: 0.34,
      metalness: 0.02,
      clearcoat: 0.55,
      clearcoatRoughness: 0.25,
      transparent: true,
      opacity: 0.72,
      depthWrite: false
    });

    const edemaMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.42,
      roughness: 0.16,
      metalness: 0.05,
      transparent: true,
      opacity: 0.78
    });

    function buildLungSide(isLeft) {
      const side = isLeft ? 1 : -1;
      const g = new THREE.Group();
      g.position.set(side * 0.92, -0.15, 0);

      const upper = new THREE.Mesh(new THREE.SphereGeometry(0.68, 28, 22), lungMat);
      upper.scale.set(0.84, 1.18, 0.86);
      upper.position.set(0, 0.45, 0);

      const lower = new THREE.Mesh(new THREE.SphereGeometry(0.76, 28, 22), lungMat);
      lower.scale.set(0.95, 1.15, 0.92);
      lower.position.set(side * 0.08, -0.42, 0.04);

      g.add(upper, lower);
      if (!isLeft) {
        const mid = new THREE.Mesh(new THREE.SphereGeometry(0.54, 22, 18), lungMat);
        mid.scale.set(0.88, 0.76, 0.86);
        mid.position.set(-0.08, -0.02, 0.22);
        g.add(mid);
      }

      // Alveolar Edema Fluid Volume rising from lung base
      const fluid = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.62, 1.15, 22), edemaMat);
      fluid.position.set(side * 0.04, -0.95, 0.04);
      g.add(fluid);
      return { group: g, fluid };
    }

    const rSide = buildLungSide(false);
    const lSide = buildLungSide(true);
    lungState.rightLungGroup = rSide.group;
    lungState.leftLungGroup = lSide.group;
    lungState.edemaRight = rSide.fluid;
    lungState.edemaLeft = lSide.fluid;
    rootGrp.add(rSide.group, lSide.group);

    // 3) Animated Dome Diaphragm beneath both lungs
    const diaMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55, metalness: 0.08, side: THREE.DoubleSide });
    const diaphragm = new THREE.Mesh(new THREE.SphereGeometry(1.78, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.34), diaMat);
    diaphragm.scale.set(1.05, 0.52, 0.74);
    diaphragm.position.set(0, -1.78, 0);
    lungState.diaphragm = diaphragm;
    rootGrp.add(diaphragm);

    // 4) Semi-translucent Procedural Ribcage & Sternum
    const ribGroup = new THREE.Group();
    const ribMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.38, metalness: 0.15, transparent: true, opacity: 0.32 });
    const sternum = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.05, 0.09), ribMat);
    sternum.position.set(0, 0.02, 1.04);
    ribGroup.add(sternum);

    for (let r = 0; r < 6; r++) {
      const y = 0.85 - r * 0.36;
      const radX = 1.48 + Math.sin((r / 5) * Math.PI) * 0.46;
      const radZ = 0.88 + Math.sin((r / 5) * Math.PI) * 0.24;
      [-1, 1].forEach((side) => {
        const crv = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, y, -radZ * 0.95),
          new THREE.Vector3(side * radX, y - 0.14, 0),
          new THREE.Vector3(side * 0.12, y - 0.10, radZ)
        ]);
        const rib = new THREE.Mesh(new THREE.TubeGeometry(crv, 20, 0.042, 8, false), ribMat);
        ribGroup.add(rib);
      });
    }
    lungState.ribGroup = ribGroup;
    rootGrp.add(ribGroup);

    lungState.renderer = renderer;
    lungState.scene = scene;
    lungState.camera = camera;
    lungState.controls = controls;
    lungState.initialized = true;

    window.V45ThreeCore.registerScene('lung-3d', { pause: pauseLung3d, resume: resumeLung3d });
    resumeLung3d();
  }

  function stepLung3d() {
    if (!lungState.running || !lungState.renderer || document.hidden) {
      lungState.running = false;
      return;
    }
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.008, (now - lungState.lastTs) / 1000));
    lungState.lastTs = now;

    // Breath cycle driven directly by Ventilator RR!
    lungState.breathPhase = (lungState.breathPhase + dt * (lungState.rr / 60)) % 1;
    const u = lungState.breathPhase;
    // Inspiration 0..0.38, passive expiration 0.38..1.0
    const insp = u < 0.38
      ? Math.sin((u / 0.38) * (Math.PI / 2))
      : Math.exp(-(u - 0.38) * 4.5);

    const peepBase = 1.0 + (lungState.peep / 18) * 0.09;
    const vtAmp = ((lungState.vt - 250) / 500) * 0.14;
    const stiffness = 1 - (lungState.edema / 100) * 0.32;
    const s = peepBase + insp * vtAmp * stiffness;

    if (lungState.leftLungGroup && lungState.rightLungGroup) {
      lungState.leftLungGroup.scale.set(s, 1 + (s - 1) * 0.85, s);
      lungState.rightLungGroup.scale.set(s, 1 + (s - 1) * 0.85, s);
    }
    if (lungState.diaphragm) {
      lungState.diaphragm.position.y = -1.78 - insp * 0.24;
    }

    // Pulmonary Edema fluid level scales with edema% & decreases slightly with higher PEEP
    const effEdema = Math.max(0, (lungState.edema / 100) * (1 - (lungState.peep / 24) * 0.28));
    [lungState.edemaLeft, lungState.edemaRight].forEach((fl) => {
      if (!fl) return;
      fl.visible = effEdema > 0.03;
      const fh = Math.max(0.05, effEdema * 1.45);
      fl.scale.set(1, fh, 1);
      fl.position.y = -1.16 + fh * 0.56;
    });

    lungState.controls.update();
    lungState.renderer.render(lungState.scene, lungState.camera);
    lungState.frameHandle = window.V45ThreeCore.scheduleNextFrame(lungState.renderer, window.V45ThreeCore.isSoftwareGl, stepLung3d);
  }

  function resumeLung3d() {
    if (!lungState.initialized || lungState.running) return;
    if (window.V45ThreeCore) window.V45ThreeCore.claimActive('lung-3d');
    const hEl = document.getElementById('v45Lung3dHost');
    if (hEl && lungState.renderer) {
      const nw = Math.max(280, hEl.clientWidth);
      const nh = Math.max(280, hEl.clientHeight);
      lungState.camera.aspect = nw / nh;
      lungState.camera.updateProjectionMatrix();
      lungState.renderer.setSize(nw, nh, false);
    }
    lungState.running = true;
    lungState.lastTs = performance.now();
    stepLung3d();
    if (!lungState.waveTimer) {
      lungState.waveTimer = window.setInterval(drawVentWaveform, 55);
    }
  }

  function pauseLung3d() {
    lungState.running = false;
    if (lungState.waveTimer) { window.clearInterval(lungState.waveTimer); lungState.waveTimer = 0; }
    if (window.V45ThreeCore) {
      window.V45ThreeCore.cancelScheduledFrame(lungState.frameHandle);
      lungState.frameHandle = null;
      window.V45ThreeCore.releaseActive('lung-3d');
    }
  }

  window.V45Ccu3D = {
    open: () => {
      if (!ccu3d.mounted) {
        ccu3d.mounted = true;
        renderCcu3dShell();
      }
      initCcu3dScene();
    },
    pause: pauseCcu3d,
    getSummary: () => {
      const beds = loadLiveCcuBeds();
      return { total: beds.length, critical: beds.filter((b) => b.risk === 'danger').length };
    }
  };

  window.V45Lung3D = {
    open: () => {
      if (!lungState.mounted) {
        lungState.mounted = true;
        renderLungShell();
      }
      initLung3dScene();
    },
    pause: pauseLung3d,
    getSummary: () => ({ mode: lungState.mode, edema: lungState.edema, peep: lungState.peep })
  };

  function preMount3dLabs() {
    mountTabSibling('ccu3d');
    mountTabSibling('lung3d');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', preMount3dLabs);
  } else {
    preMount3dLabs();
  }
})();
