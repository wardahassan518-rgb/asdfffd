/*
 * Osyntha Ledger — left-panel 3D brand scene.
 * A slow, restrained metallic "S" ribbon suspended in a dark graphite
 * environment, with faint orbital lines and drifting network particles.
 * Degrades to a static gradient-text "S" (already visible in the DOM by
 * default) if three.js fails to load, WebGL is unavailable, or the user
 * has requested reduced motion.
 */
(function () {
  'use strict';

  var canvas = document.getElementById('os-hero-canvas');
  var fallback = document.getElementById('os-emblem-fallback');
  var host = document.querySelector('.os-left');
  if (!canvas || !host || !fallback) return;

  if (typeof THREE === 'undefined') {
    canvas.style.display = 'none';
    return;
  }

  var supportsWebGL = (function () {
    try {
      var c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext &&
        (c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch (e) {
      return false;
    }
  })();

  if (!supportsWebGL) {
    canvas.style.display = 'none';
    return;
  }

  var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var mobileQuery = window.matchMedia ? window.matchMedia('(max-width:980px)') : { matches: false };

  function buildConfig() {
    var mobile = mobileQuery.matches;
    var lowPower = (navigator.hardwareConcurrency || 4) <= 4;
    return {
      mobile: mobile,
      dpr: Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2),
      tubularSegments: mobile ? 34 : 64,
      radialSegments: mobile ? 8 : 14,
      ringCount: mobile ? 1 : 3,
      ringSegments: mobile || lowPower ? 48 : 96,
      particleCount: reducedMotion ? 0 : (mobile ? 160 : (lowPower ? 260 : 420))
    };
  }

  var cfg = buildConfig();

  // ---------------------------------------------------------------------
  // renderer / scene / camera
  // ---------------------------------------------------------------------
  var renderer = new THREE.WebGLRenderer({
    canvas: canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'low-power'
  });
  renderer.setPixelRatio(cfg.dpr);
  if ('outputEncoding' in renderer) renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 0, 7.2);

  // ---------------------------------------------------------------------
  // procedural environment map — gives the metal believable reflections
  // without loading an external HDR file
  // ---------------------------------------------------------------------
  (function buildEnvironment() {
    var pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    var c = document.createElement('canvas');
    c.width = 64; c.height = 32;
    var ctx = c.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 0, 32);
    g.addColorStop(0, '#0c1210');
    g.addColorStop(0.34, '#1c2a22');
    g.addColorStop(0.5, '#3d6b4c');
    g.addColorStop(0.53, '#7fce9f');
    g.addColorStop(0.66, '#16211b');
    g.addColorStop(1, '#040605');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 32);

    var envTex = new THREE.CanvasTexture(c);
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    if ('encoding' in envTex) envTex.encoding = THREE.sRGBEncoding;

    scene.environment = pmrem.fromEquirectangular(envTex).texture;
    envTex.dispose();
    pmrem.dispose();
  })();

  // ---------------------------------------------------------------------
  // lights
  // ---------------------------------------------------------------------
  scene.add(new THREE.AmbientLight(0x0a1210, 0.6));

  var key = new THREE.DirectionalLight(0xeaf5ee, 0.85);
  key.position.set(3.2, 3.6, 4.5);
  scene.add(key);

  var rim = new THREE.PointLight(0x2c9059, 5, 14, 2);
  rim.position.set(-3, -1.6, 2.6);
  scene.add(rim);

  var sweep = new THREE.PointLight(0xbfe3cd, 3.6, 10, 2);
  sweep.position.set(2, 1, 3);
  scene.add(sweep);

  // ---------------------------------------------------------------------
  // emblem — a polished ribbon traced along an "S" curve
  // (an original abstraction of the flat S mark used in the brand lockup,
  // not a copy of an asset we don't have access to)
  // ---------------------------------------------------------------------
  var emblemGroup = new THREE.Group();
  scene.add(emblemGroup);

  var sPoints = [
    new THREE.Vector3(0.62, 1.62, 0.05),
    new THREE.Vector3(-0.15, 1.66, 0.18),
    new THREE.Vector3(-0.92, 1.38, 0.08),
    new THREE.Vector3(-1.02, 0.78, -0.10),
    new THREE.Vector3(-0.50, 0.32, -0.02),
    new THREE.Vector3(0.18, 0.12, 0.10),
    new THREE.Vector3(0.62, -0.14, 0.02),
    new THREE.Vector3(0.58, -0.72, -0.08),
    new THREE.Vector3(-0.05, -1.05, 0.02),
    new THREE.Vector3(-0.70, -1.24, 0.12),
    new THREE.Vector3(-1.00, -1.60, 0.02)
  ];
  var sCurve = new THREE.CatmullRomCurve3(sPoints, false, 'catmullrom', 0.35);
  var tubeGeo = new THREE.TubeGeometry(sCurve, cfg.tubularSegments, 0.205, cfg.radialSegments, false);

  var metalMat = new THREE.MeshPhysicalMaterial({
    color: 0x171f1c,
    metalness: 1,
    roughness: 0.26,
    clearcoat: 0.55,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.6,
    emissive: 0x0b2c1c,
    emissiveIntensity: 0.2
  });

  emblemGroup.add(new THREE.Mesh(tubeGeo, metalMat));

  // rounded terminals so the ribbon reads as one machined object
  var capSeg = cfg.mobile ? 14 : 24;
  var capGeo = new THREE.SphereGeometry(0.205, capSeg, capSeg);
  var capStart = new THREE.Mesh(capGeo, metalMat);
  capStart.position.copy(sPoints[0]);
  var capEnd = new THREE.Mesh(capGeo, metalMat);
  capEnd.position.copy(sPoints[sPoints.length - 1]);
  emblemGroup.add(capStart, capEnd);

  emblemGroup.scale.setScalar(1.3);
  emblemGroup.rotation.y = -0.3;

  // ---------------------------------------------------------------------
  // faint orbital rings
  // ---------------------------------------------------------------------
  var ringGroup = new THREE.Group();
  for (var i = 0; i < cfg.ringCount; i++) {
    var radius = 2.15 + i * 0.42;
    var ringMat = new THREE.MeshBasicMaterial({ color: 0x4fbf7d, transparent: true, opacity: 0.14 });
    var ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.006, 8, cfg.ringSegments), ringMat);
    ring.rotation.x = Math.PI / 2 + (i - 1) * 0.5;
    ring.rotation.y = i * 0.7;
    ring.userData.speed = 0.018 + i * 0.006;
    ringGroup.add(ring);
  }
  scene.add(ringGroup);

  // ---------------------------------------------------------------------
  // fine financial-network particles
  // ---------------------------------------------------------------------
  var particles = null;
  if (cfg.particleCount > 0) {
    var geo = new THREE.BufferGeometry();
    var positions = new Float32Array(cfg.particleCount * 3);
    var seeds = new Float32Array(cfg.particleCount);
    for (var p = 0; p < cfg.particleCount; p++) {
      var r = 2.4 + Math.random() * 3.2;
      var theta = Math.random() * Math.PI * 2;
      var phi = Math.acos((Math.random() * 2) - 1);
      positions[p * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[p * 3 + 1] = r * Math.sin(phi) * Math.sin(theta) * 0.7;
      positions[p * 3 + 2] = r * Math.cos(phi) * 0.6 - 1.5;
      seeds[p] = Math.random() * Math.PI * 2;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    var pMat = new THREE.PointsMaterial({
      color: 0x9fe3b8,
      size: cfg.mobile ? 0.02 : 0.016,
      transparent: true,
      opacity: 0.3,
      sizeAttenuation: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    particles = new THREE.Points(geo, pMat);
    particles.userData.seeds = seeds;
    particles.userData.baseY = positions.filter(function (_, idx) { return idx % 3 === 1; });
    scene.add(particles);
  }

  // ---------------------------------------------------------------------
  // resize — framed against the panel's own size, not the window
  // ---------------------------------------------------------------------
  function resize() {
    var w = host.clientWidth || 1;
    var h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    var wide = w / h > 1.55; // short/wide banner on tablet & mobile
    camera.aspect = w / h;
    camera.position.z = wide ? 9.4 : 7.2;
    camera.fov = wide ? 32 : 38;
    camera.updateProjectionMatrix();
  }
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(resize).observe(host);
  } else {
    window.addEventListener('resize', resize);
  }
  resize();

  // ---------------------------------------------------------------------
  // subtle pointer parallax — desktop only, skipped for reduced motion
  // ---------------------------------------------------------------------
  var targetX = 0, targetY = 0;
  if (!reducedMotion && !cfg.mobile) {
    host.addEventListener('pointermove', function (e) {
      var rect = host.getBoundingClientRect();
      targetX = (((e.clientX - rect.left) / rect.width) * 2 - 1) * 0.55;
      targetY = (((e.clientY - rect.top) / rect.height) * 2 - 1) * 0.35;
    });
    host.addEventListener('pointerleave', function () {
      targetX = 0; targetY = 0;
    });
  }

  // ---------------------------------------------------------------------
  // render only while the panel is on-screen and the tab is active
  // ---------------------------------------------------------------------
  var isIntersecting = true;
  if (typeof IntersectionObserver !== 'undefined') {
    new IntersectionObserver(function (entries) {
      isIntersecting = entries[0].isIntersecting;
    }, { threshold: 0.02 }).observe(host);
  }

  var clock = new THREE.Clock();
  var revealed = false;

  function reveal() {
    if (revealed) return;
    revealed = true;
    canvas.classList.add('is-ready');
    fallback.classList.add('is-hidden');
  }

  function frame() {
    // once motion is reduced and one frame has been drawn, stop entirely —
    // no point paying for a render loop that never changes
    if (reducedMotion && revealed) return;

    requestAnimationFrame(frame);
    if (document.hidden || !isIntersecting) return;

    var t = clock.getElapsedTime();
    var dt = Math.min(clock.getDelta(), 0.05);

    if (!reducedMotion) {
      emblemGroup.rotation.y += dt * 0.045;
      emblemGroup.rotation.x = Math.sin(t * 0.09) * 0.05;

      ringGroup.children.forEach(function (ring) {
        ring.rotation.z += dt * ring.userData.speed;
      });

      // slow highlight sweep across the metal surface
      sweep.position.x = Math.sin(t * 0.15) * 3.4;
      sweep.position.y = Math.cos(t * 0.11) * 2.1;

      // very soft periodic green energy pulse, ~14s cycle
      var pulse = (Math.sin(t * (Math.PI * 2 / 14)) + 1) / 2;
      metalMat.emissiveIntensity = 0.16 + pulse * 0.16;
      rim.intensity = 4.2 + pulse * 2;

      if (particles) {
        var pos = particles.geometry.attributes.position;
        var seeds = particles.userData.seeds;
        var baseY = particles.userData.baseY;
        for (var i = 0; i < seeds.length; i++) {
          pos.array[i * 3 + 1] = baseY[i] + Math.sin(t * 0.12 + seeds[i]) * 0.18;
        }
        pos.needsUpdate = true;
        particles.rotation.y += dt * 0.008;
      }

      camera.position.x += (targetX - camera.position.x) * 0.03;
      camera.position.y += (-targetY - camera.position.y) * 0.03;
      camera.lookAt(0, 0, 0);
    }

    renderer.render(scene, camera);
    reveal();
  }

  frame();
})();
