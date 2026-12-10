/*
 * komod-kapsula.js — ағаш комод + үстінде қалқып тұрған шыны капсула (Three.js r128)
 * Бастапқы дереккөз: komod-kapsula.html (r160, ES modules) негізінде жобаның
 * r128/глобал-THREE ортасына бейімделген нұсқа (transmission материалы жоқ,
 * colorSpace орнына encoding қолданылады, меншікті renderer/camera/controls жоқ).
 *
 * Қолдану:
 *   const dc = createDresserCapsule(THREE, { anisotropy: 8 });
 *   scene.add(dc.group);
 *   dc.group.position.set(x, 0, z); dc.group.rotation.y = ...;
 *   // анимация циклында: dc.update(dt, time);
 *   // соқтығысу: dc.colliders (топтың жергілікті координатасында)
 *   // капсуланы басу (хат жазу терезесі): dc.capsule — raycaster тексеретін нысан
 */
(function (global) {
  'use strict';

  function createDresserCapsule(THREE, opts) {
    opts = opts || {};
    const root = new THREE.Group();
    root.name = 'DresserCapsule';
    const maxAniso = opts.anisotropy || 8;
    const colliders = [];

    function canvasTex(w, h, draw, repeat) {
      repeat = repeat || [1, 1];
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c);
      t.encoding = THREE.sRGBEncoding;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat[0], repeat[1]);
      t.anisotropy = maxAniso;
      return t;
    }

    function woodTexture(base, vertical) {
      return canvasTex(1024, 1024, (g, w, h) => {
        g.fillStyle = base;
        g.fillRect(0, 0, w, h);
        if (vertical) { g.translate(w, 0); g.rotate(Math.PI / 2); }
        for (let i = 0; i < 320; i++) {
          const y = Math.random() * h;
          const dark = Math.random() < 0.7;
          g.strokeStyle = dark
            ? `rgba(${25 + Math.random() * 25},${12 + Math.random() * 12},6,${0.08 + Math.random() * 0.3})`
            : `rgba(${150 + Math.random() * 40},${95 + Math.random() * 30},${55 + Math.random() * 20},${0.05 + Math.random() * 0.12})`;
          g.lineWidth = 0.6 + Math.random() * 2.8;
          const amp = 2 + Math.random() * 7, f = 0.002 + Math.random() * 0.008, ph = Math.random() * 6.28;
          g.beginPath();
          for (let x = 0; x <= w; x += 8) {
            const yy = y + Math.sin(x * f + ph) * amp + Math.sin(x * f * 3.3 + ph) * amp * 0.3;
            x === 0 ? g.moveTo(x, yy) : g.lineTo(x, yy);
          }
          g.stroke();
        }
        for (let i = 0; i < 1400; i++) {
          g.fillStyle = `rgba(${Math.random() < 0.5 ? '20,10,5' : '170,120,80'},${Math.random() * 0.08})`;
          g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3);
        }
      });
    }

    const corkTex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#b98a58'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2500; i++) {
        const s = Math.random() * 3 + 0.5;
        g.fillStyle = Math.random() < 0.6 ? `rgba(90,55,25,${Math.random() * 0.6})` : `rgba(225,185,135,${Math.random() * 0.5})`;
        g.beginPath(); g.arc(Math.random() * w, Math.random() * h, s, 0, 6.28); g.fill();
      }
    });

    const paperTex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#efe4cf'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 500; i++) {
        g.strokeStyle = `rgba(${180 + Math.random() * 50},${160 + Math.random() * 40},${120 + Math.random() * 40},${Math.random() * 0.35})`;
        g.lineWidth = Math.random() * 1.2;
        const x = Math.random() * w, y = Math.random() * h, a = Math.random() * 6.28, l = 5 + Math.random() * 25;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(170,130,80,0.25)');
      grd.addColorStop(0.15, 'rgba(0,0,0,0)');
      grd.addColorStop(0.85, 'rgba(0,0,0,0)');
      grd.addColorStop(1, 'rgba(170,130,80,0.25)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    });

    const spiralTex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#e9dcc2'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(140,110,70,0.75)'; g.lineWidth = 2.2;
      g.beginPath();
      for (let a = 0; a < Math.PI * 12; a += 0.05) {
        const r = 4 + a * 3.2;
        const x = w / 2 + Math.cos(a) * r, y = h / 2 + Math.sin(a) * r;
        a === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
      }
      g.stroke();
    });

    const glowTex = canvasTex(256, 256, (g, w, h) => {
      const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    });

    const woodMat = new THREE.MeshStandardMaterial({ map: woodTexture('#5b3822'), roughness: 0.62, metalness: 0.0 });
    const woodDark = new THREE.MeshStandardMaterial({ map: woodTexture('#3f2516'), roughness: 0.68 });
    const woodVert = new THREE.MeshStandardMaterial({ map: woodTexture('#5b3822', true), roughness: 0.62 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xb8954d, metalness: 1, roughness: 0.32 });
    const corkMat = new THREE.MeshStandardMaterial({ map: corkTex, roughness: 0.95 });
    const paperMat = new THREE.MeshStandardMaterial({ map: paperTex, roughness: 0.9, side: THREE.DoubleSide });
    const capMat = new THREE.MeshStandardMaterial({ map: spiralTex, roughness: 0.9 });
    const twineMat = new THREE.MeshStandardMaterial({ color: 0x8d6b45, roughness: 1 });
    // r128-де MeshPhysicalMaterial-дің transmission/ior/attenuation қасиеттері жоқ —
    // жобада бұрыннан дәлелденген қарапайым жартылай мөлдір "шыны" тәсілі қолданылды.
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xeaf7f0, metalness: 0.05, roughness: 0.05, transparent: true, opacity: 0.22,
      clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide, depthWrite: false,
    });

    function add(geo, mat, x, y, z, parent) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x || 0, y || 0, z || 0);
      m.castShadow = true; m.receiveShadow = true;
      (parent || root).add(m);
      return m;
    }
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

    // ================== КОМОД ==================
    const dresser = new THREE.Group();
    root.add(dresser);

    const W = 1.0, D = 0.5;
    const LEG_H = 0.25, BODY_Y0 = 0.29, BODY_Y1 = 0.95;
    const BODY_H = BODY_Y1 - BODY_Y0;

    add(box(W - 0.02, BODY_H, D - 0.04), woodDark, 0, BODY_Y0 + BODY_H / 2, -0.01, dresser);
    for (const s of [-1, 1]) {
      add(box(0.03, BODY_H, D - 0.02), woodVert, s * (W / 2 - 0.015), BODY_Y0 + BODY_H / 2, 0, dresser);
      add(box(0.06, BODY_H, 0.03), woodVert, s * (W / 2 - 0.03), BODY_Y0 + BODY_H / 2, D / 2 - 0.005, dresser);
    }
    for (const y of [BODY_Y1 - 0.015, (BODY_Y0 + BODY_Y1) / 2, BODY_Y0 + 0.015]) {
      add(box(W - 0.06, 0.03, 0.03), woodMat, 0, y, D / 2 - 0.005, dresser);
    }

    {
      const tw = 1.08, td = 0.56, r = 0.02;
      const sh = new THREE.Shape();
      sh.moveTo(-tw / 2 + r, -td / 2);
      sh.lineTo(tw / 2 - r, -td / 2); sh.quadraticCurveTo(tw / 2, -td / 2, tw / 2, -td / 2 + r);
      sh.lineTo(tw / 2, td / 2 - r); sh.quadraticCurveTo(tw / 2, td / 2, tw / 2 - r, td / 2);
      sh.lineTo(-tw / 2 + r, td / 2); sh.quadraticCurveTo(-tw / 2, td / 2, -tw / 2, td / 2 - r);
      sh.lineTo(-tw / 2, -td / 2 + r); sh.quadraticCurveTo(-tw / 2, -td / 2, -tw / 2 + r, -td / 2);
      const g = new THREE.ExtrudeGeometry(sh, {
        depth: 0.022, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 4, curveSegments: 6,
      });
      g.rotateX(-Math.PI / 2);
      add(g, woodMat, 0, BODY_Y1 + 0.008, 0, dresser);
      for (const x of [-0.27, 0.0, 0.27]) {
        add(box(0.004, 0.002, td - 0.02), woodDark, x, BODY_Y1 + 0.039, 0, dresser);
      }
    }

    function drawer(cy) {
      const dw = 0.86, dh = 0.27, z = D / 2 + 0.005;
      const grp = new THREE.Group();
      grp.position.set(0, cy, z);
      dresser.add(grp);
      add(box(dw, dh, 0.025), woodDark, 0, 0, 0, grp);
      const b = 0.03, t = 0.016;
      add(box(dw, b, t), woodMat, 0, dh / 2 - b / 2, 0.018, grp);
      add(box(dw, b, t), woodMat, 0, -dh / 2 + b / 2, 0.018, grp);
      add(box(b, dh - 2 * b, t), woodVert, dw / 2 - b / 2, 0, 0.018, grp);
      add(box(b, dh - 2 * b, t), woodVert, -dw / 2 + b / 2, 0, 0.018, grp);
      const ib = 0.006;
      add(box(dw - 2 * b, ib, 0.008), woodMat, 0, dh / 2 - b - ib / 2, 0.014, grp);
      add(box(dw - 2 * b, ib, 0.008), woodMat, 0, -dh / 2 + b + ib / 2, 0.014, grp);
      const handle1 = new THREE.CylinderGeometry(0.006, 0.008, 0.025, 16); handle1.rotateX(Math.PI / 2);
      add(handle1, brassMat, 0, 0, 0.03, grp);
      const knob = add(new THREE.SphereGeometry(0.021, 32, 16), brassMat, 0, 0, 0.048, grp);
      knob.scale.set(1, 1, 0.65);
      return grp;
    }
    drawer(0.785);
    drawer(0.455);

    add(box(1.06, 0.04, 0.54), woodMat, 0, LEG_H + 0.02, 0, dresser);
    add(box(1.04, 0.012, 0.53), woodDark, 0, LEG_H + 0.046, 0, dresser);

    function apronShape(halfW) {
      const s = new THREE.Shape();
      const top = 0, side = -0.045, mid = -0.085;
      s.moveTo(-halfW, top);
      s.lineTo(halfW, top);
      s.lineTo(halfW, side);
      const k = halfW;
      s.bezierCurveTo(k * 0.85, side, k * 0.82, side - 0.025, k * 0.72, side - 0.02);
      s.bezierCurveTo(k * 0.62, side - 0.015, k * 0.6, side + 0.005, k * 0.5, side);
      s.bezierCurveTo(k * 0.35, mid + 0.01, k * 0.15, mid, 0, mid);
      s.bezierCurveTo(-k * 0.15, mid, -k * 0.35, mid + 0.01, -k * 0.5, side);
      s.bezierCurveTo(-k * 0.6, side + 0.005, -k * 0.62, side - 0.015, -k * 0.72, side - 0.02);
      s.bezierCurveTo(-k * 0.82, side - 0.025, -k * 0.85, side, -halfW, side);
      s.lineTo(-halfW, top);
      return s;
    }
    {
      const ex = { depth: 0.02, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 24 };
      const front = new THREE.ExtrudeGeometry(apronShape(0.44), ex);
      add(front, woodMat, 0, LEG_H, D / 2 - 0.04, dresser);
      for (const s of [-1, 1]) {
        const sg = new THREE.ExtrudeGeometry(apronShape(0.19), ex);
        const m = add(sg, woodMat, s * (W / 2 - 0.03), LEG_H, 0, dresser);
        m.rotation.y = s * Math.PI / 2;
      }
      add(box(W - 0.06, 0.03, D - 0.08), woodDark, 0, LEG_H + 0.01, 0, dresser);
    }

    {
      const p = [
        [0.000, 0.000], [0.020, 0.000], [0.026, 0.006], [0.027, 0.016], [0.021, 0.032],
        [0.016, 0.060], [0.015, 0.100], [0.018, 0.140], [0.024, 0.180], [0.031, 0.215],
        [0.034, 0.240], [0.034, LEG_H], [0.000, LEG_H],
      ].map(([r, y]) => new THREE.Vector2(r, y));
      const legGeo = new THREE.LatheGeometry(p, 32);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const leg = add(legGeo, woodVert, sx * (W / 2 - 0.04), 0, sz * (D / 2 - 0.04), dresser);
        leg.rotation.z = sx * 0.04;
        leg.rotation.x = -sz * 0.04;
      }
    }

    colliders.push({ minX: -W / 2 - 0.03, maxX: W / 2 + 0.03, minZ: -D / 2 - 0.03, maxZ: D / 2 + 0.03 });

    // ================== ҚАЛҚЫП ТҰРҒАН КАПСУЛА ==================
    const capsuleRoot = new THREE.Group();
    const capsuleBaseY = 1.38;
    capsuleRoot.position.set(0, capsuleBaseY, 0.02);
    capsuleRoot.scale.setScalar(1.62); // 1.35 * 1.2 — 20%-ға үлкейтілді
    root.add(capsuleRoot);
    const inner = new THREE.Group();
    inner.position.y = -0.2;
    capsuleRoot.add(inner);

    let glassMesh;
    {
      const outer = [
        [0.000, 0.000], [0.070, 0.000], [0.079, 0.004], [0.082, 0.018], [0.082, 0.235],
        [0.079, 0.262], [0.066, 0.292], [0.045, 0.312], [0.032, 0.324], [0.029, 0.336],
        [0.029, 0.368], [0.034, 0.372], [0.035, 0.384], [0.030, 0.388],
      ];
      const innerP = [
        [0.026, 0.386], [0.026, 0.336], [0.029, 0.324], [0.042, 0.310], [0.063, 0.290],
        [0.076, 0.262], [0.0785, 0.235], [0.0785, 0.02], [0.075, 0.008], [0.068, 0.006], [0.0, 0.006],
      ];
      const pts = [...outer, ...innerP].map(([r, y]) => new THREE.Vector2(r, y));
      glassMesh = add(new THREE.LatheGeometry(pts, 64), glassMat, 0, 0, 0, inner);
      glassMesh.castShadow = false;
      glassMesh.renderOrder = 2;
    }

    add(new THREE.CylinderGeometry(0.037, 0.028, 0.065, 32), corkMat, 0, 0.395, 0, inner);

    const scrollGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.215, 32, 1, false);
    const s1 = add(scrollGeo, paperMat, -0.027, 0.118, 0.004, inner);
    s1.material = [paperMat, capMat, capMat];
    s1.rotation.z = 0.04;
    const s2 = add(scrollGeo, paperMat, 0.027, 0.125, -0.004, inner);
    s2.material = [paperMat, capMat, capMat];
    s2.rotation.z = -0.05;
    s2.rotation.y = 1.2;
    for (const [x, ry] of [[-0.027, 0.3], [0.027, -2.4]]) {
      const flap = add(new THREE.CylinderGeometry(0.0275, 0.0275, 0.21, 24, 1, true, 0, 0.9), paperMat, x, 0.12, 0, inner);
      flap.rotation.y = ry;
    }

    {
      const ring = add(new THREE.TorusGeometry(0.056, 0.0028, 8, 64), twineMat, 0, 0.115, 0, inner);
      ring.rotation.x = Math.PI / 2;
      ring.scale.set(1, 0.52, 1);
      const ring2 = ring.clone(); ring2.position.y = 0.121; inner.add(ring2);
      for (const s of [-1, 1]) {
        const loop = add(new THREE.TorusGeometry(0.018, 0.0024, 8, 32), twineMat, s * 0.016, 0.128, 0.034, inner);
        loop.rotation.set(0.2, 0.3 * s, s * 0.9);
        loop.scale.set(1, 1.5, 1);
      }
      add(new THREE.SphereGeometry(0.0055, 12, 8), twineMat, 0, 0.118, 0.034, inner);
      const tail = (pts) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 24, 0.0022, 6), twineMat, 0, 0, 0, inner);
      tail([[0, 0.118, 0.034], [-0.006, 0.095, 0.037], [-0.004, 0.07, 0.036], [-0.01, 0.045, 0.034]]);
      tail([[0, 0.118, 0.034], [0.008, 0.098, 0.037], [0.012, 0.075, 0.036], [0.009, 0.055, 0.035]]);
    }

    for (const y of [0.098, 0.105, 0.112]) {
      const r = add(new THREE.TorusGeometry(0.0845, 0.0028, 8, 96), twineMat, 0, y, 0, inner);
      r.rotation.x = Math.PI / 2;
    }

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, 0.55),
      new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffd89a, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(0, BODY_Y1 + 0.043, 0.02);
    root.add(glow);
    const softShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.4, 0.4),
      new THREE.MeshBasicMaterial({ map: glowTex, color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false })
    );
    softShadow.rotation.x = -Math.PI / 2;
    softShadow.position.set(0, BODY_Y1 + 0.044, 0.02);
    root.add(softShadow);

    const sparkCount = 90;
    const sparkGeo = new THREE.BufferGeometry();
    const sparkPos = new Float32Array(sparkCount * 3);
    const sparkSeed = [];
    for (let i = 0; i < sparkCount; i++) {
      sparkSeed.push({ a: Math.random() * Math.PI * 2, r: 0.12 + Math.random() * 0.22, y: Math.random(), s: 0.2 + Math.random() * 0.6 });
    }
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({
      map: glowTex, color: 0xffd27a, size: 0.03, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    root.add(sparks);

    // Басу үшін көрінбейтін, ыңғайлы үлкен нысан (жіңішке шыныны дәл басу қиын болғандықтан)
    const capsuleHit = new THREE.Mesh(new THREE.SphereGeometry(0.264, 12, 10), new THREE.MeshBasicMaterial({ visible: false })); // капсула 20%-ға үлкейгендіктен басу аймағы да сол бойынша
    capsuleHit.position.copy(capsuleRoot.position);
    root.add(capsuleHit);

    function update(dt, t) {
      const bob = Math.sin(t * 1.4) * 0.045;
      capsuleRoot.position.y = capsuleBaseY + bob;
      capsuleRoot.rotation.y = t * 0.35;
      capsuleRoot.rotation.z = Math.sin(t * 0.9) * 0.06;
      capsuleRoot.rotation.x = Math.cos(t * 0.7) * 0.04;

      const k = 1 - (bob + 0.045) / 0.09;
      softShadow.material.opacity = 0.15 + k * 0.15;
      softShadow.scale.setScalar(1.15 - k * 0.25);
      glow.material.opacity = 0.25 + 0.15 * Math.sin(t * 2.2) * Math.sin(t * 2.2);

      for (let i = 0; i < sparkCount; i++) {
        const p = sparkSeed[i];
        const yy = (p.y + t * p.s * 0.15) % 1;
        const a = p.a + t * p.s;
        sparkPos[i * 3] = Math.cos(a) * p.r;
        sparkPos[i * 3 + 1] = BODY_Y1 + 0.1 + yy * 0.75;
        sparkPos[i * 3 + 2] = Math.sin(a) * p.r + 0.02;
      }
      sparkGeo.attributes.position.needsUpdate = true;
    }

    return { group: root, colliders, update, capsule: capsuleHit };
  }

  global.createDresserCapsule = createDresserCapsule;
})(typeof window !== 'undefined' ? window : globalThis);
