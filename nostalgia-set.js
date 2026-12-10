/*
 * nostalgia-set.js — «Ностальгия» 3D жиынтығы (Three.js r128+)
 * Ретро теледидар + радио-тұғыр, кеңестік «книжка» диван, шай үстелі (шәйнек, кеселер, мандариндер),
 * гирляндалы шырша, кеңестік кілем.
 *
 * Қолдану:
 *   const set = createNostalgiaSet(THREE, { quality: 'high' });
 *   scene.add(set.group);              // бастапқы нүкте — кілемнің ортасы, еденде; ТД −Z жақта, диван +Z жақта
 *   set.group.position.set(x, 0, z);   // қалаған жерге қой, rotation.y арқылы бұр
 *   // анимация циклында:
 *   set.update(dt, time);              // гирлянда жыпылықтайды, ТД экраны жанады
 *   set.colliders                      // [{minX,maxX,minZ,maxZ}] — топтың жергілікті координатасында
 *   set.setScreenSource(videoElement)  // ТД экранына видео қою (міндетті емес)
 */
(function (global) {
  'use strict';

  function createNostalgiaSet(THREE, opts) {
    opts = opts || {};
    const HQ = opts.quality !== 'low';
    const root = new THREE.Group();
    root.name = 'NostalgiaSet';
    const updaters = [];
    const colliders = [];
    const maxAniso = opts.anisotropy || 8;

    // ------------------------------------------------------------------
    // Көмекші функциялар
    // ------------------------------------------------------------------
    const rand = (function (seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; })(opts.seed || 1979);
    function canvasTex(w, h, draw, rx, ry, srgb) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx || 1, ry || 1);
      t.anisotropy = maxAniso;
      t.encoding = srgb === false ? THREE.LinearEncoding : THREE.sRGBEncoding;
      return t;
    }
    function noise(c, w, h, n, a0, a1, sz) {
      for (let i = 0; i < n; i++) {
        const v = rand() < .5 ? 0 : 255;
        c.fillStyle = `rgba(${v},${v},${v},${a0 + rand() * (a1 - a0)})`;
        const s = (sz || 1) * (.5 + rand());
        c.fillRect(rand() * w, rand() * h, s, s);
      }
    }
    function blobs(c, w, h, n, rgb, a, r0, r1) {
      for (let i = 0; i < n; i++) {
        const x = rand() * w, y = rand() * h, r = r0 + rand() * (r1 - r0);
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
        c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
    }
    // дөңгелек бұрышты қорап (box → сфералық бұрыштар)
    function roundedBox(w, h, d, r, seg) {
      seg = seg || 4;
      const g = new THREE.BoxGeometry(w, h, d, seg * 2, seg * 2, seg * 2);
      const p = g.attributes.position, v = new THREE.Vector3(), inner = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const c = new THREE.Vector3(Math.max(-inner.x, Math.min(inner.x, v.x)), Math.max(-inner.y, Math.min(inner.y, v.y)), Math.max(-inner.z, Math.min(inner.z, v.z)));
        const dlt = v.clone().sub(c);
        if (dlt.lengthSq() > 1e-12) { dlt.normalize().multiplyScalar(r); v.copy(c).add(dlt); }
        p.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals();
      return g;
    }
    function mesh(geo, mat, x, y, z, parent) {
      const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0);
      m.castShadow = true; m.receiveShadow = true; (parent || root).add(m); return m;
    }
    function rodBetween(a, b, r0, r1, mat, parent, seg) {
      const A = new THREE.Vector3().fromArray(a), B = new THREE.Vector3().fromArray(b), d = B.clone().sub(A);
      const m = mesh(new THREE.CylinderGeometry(r1 == null ? r0 : r1, r0, d.length(), seg || 12), mat, 0, 0, 0, parent);
      m.position.copy(A).add(B).multiplyScalar(.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      return m;
    }
    function phys(o) { try { return new THREE.MeshPhysicalMaterial(o); } catch (e) { return new THREE.MeshStandardMaterial(o); } }

    // ------------------------------------------------------------------
    // Материалдар (процедуралық текстуралар)
    // ------------------------------------------------------------------
    // Ағаш шпон: тік/көлденең талшық, кеуектер, лак
    function woodTextures(base, dark, light, horizontal) {
      const draw = (c, w, h, bump) => {
        c.fillStyle = bump ? '#808080' : base; c.fillRect(0, 0, w, h);
        for (let i = 0; i < 130; i++) {
          const y = rand() * h, amp = 2 + rand() * 6, fr = .004 + rand() * .01, ph = rand() * 6;
          c.strokeStyle = bump ? `rgba(0,0,0,${.05 + rand() * .2})` : (rand() < .6 ? dark : light);
          c.globalAlpha = bump ? 1 : .08 + rand() * .22; c.lineWidth = .6 + rand() * 2.4;
          c.beginPath();
          for (let x = 0; x <= w; x += 8) { const yy = y + Math.sin(x * fr + ph) * amp + Math.sin(x * fr * 3.1) * amp * .3; x ? c.lineTo(x, yy) : c.moveTo(x, yy); }
          c.stroke();
        }
        c.globalAlpha = 1;
        for (let i = 0; i < 500; i++) { c.fillStyle = bump ? 'rgba(0,0,0,.35)' : 'rgba(40,18,6,.25)'; c.fillRect(rand() * w, rand() * h, 2 + rand() * 4, .8); }
        if (!bump) blobs(c, w, h, 14, '60,25,8', .12, 40, 160);
      };
      const mk = (bump) => {
        const t = canvasTex(512, 512, (c, w, h) => draw(c, w, h, bump), 1, 1, !bump);
        if (!horizontal) { t.center.set(.5, .5); t.rotation = Math.PI / 2; }
        return t;
      };
      return { map: mk(false), bump: mk(true) };
    }
    const teakT = woodTextures('#a4521f', '#5b2a0c', '#c97a3e', true);
    const walnutT = woodTextures('#5a3420', '#2e180c', '#7d4d30', true);
    const legT = woodTextures('#6b3d22', '#331a0c', '#8f5a35', false);
    const teak = phys({ map: teakT.map, bumpMap: teakT.bump, bumpScale: .0015, roughness: .38, clearcoat: .7, clearcoatRoughness: .18 });
    const walnut = phys({ map: walnutT.map, bumpMap: walnutT.bump, bumpScale: .0015, roughness: .4, clearcoat: .6, clearcoatRoughness: .2 });
    const legWood = phys({ map: legT.map, bumpMap: legT.bump, bumpScale: .001, roughness: .45, clearcoat: .4, clearcoatRoughness: .3 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe4e6ea, metalness: 1, roughness: .14 });
    const brushedT = canvasTex(64, 256, (c, w, h) => { c.fillStyle = '#6a6a6a'; c.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { const v = 70 + rand() * 90 | 0; c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(0, rand() * h, w, 1); } }, 1, 2, false);
    const alu = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 1, roughness: .32, roughnessMap: brushedT });
    const blackPlastic = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: .55 });
    // Велюр (диван): түк, ромб жаккард, тозу
    const velT = canvasTex(512, 512, (c, w, h) => {
      c.fillStyle = '#3d4a2c'; c.fillRect(0, 0, w, h);
      blobs(c, w, h, 50, '25,32,18', .25, 20, 90); blobs(c, w, h, 30, '95,110,70', .14, 20, 80);
      c.strokeStyle = 'rgba(120,135,90,.22)'; c.lineWidth = 3;
      for (let i = -8; i < 16; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64 + h, h); c.stroke(); c.beginPath(); c.moveTo(i * 64 + h, 0); c.lineTo(i * 64, h); c.stroke(); }
      for (let y = 32; y < h; y += 64) for (let x = 32; x < w; x += 64) { c.fillStyle = 'rgba(140,150,100,.18)'; c.beginPath(); c.arc(x + ((y / 64) % 2) * 0, y, 6, 0, 7); c.fill(); }
      noise(c, w, h, 6000, .03, .09, 1);
    }, 3, 2);
    const velBump = canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#808080'; c.fillRect(0, 0, w, h); noise(c, w, h, 4000, .05, .15, 1); }, 6, 4, false);
    const velour = phys({ map: velT, bumpMap: velBump, bumpScale: .0025, roughness: .95, sheen: new THREE.Color(0x8fa070) });
    // Тоқылған плед («бабушкин квадрат»)
    const plaidT = canvasTex(512, 512, (c, w, h) => {
      const cols = ['#b2352b', '#e3b23c', '#2f6b8f', '#5b8c3a', '#e9dfc9', '#7a3b6e'];
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const s = 64, ox = x * s, oy = y * s;
        c.fillStyle = '#2a2420'; c.fillRect(ox, oy, s, s);
        for (let k = 0; k < 4; k++) { c.fillStyle = cols[Math.floor(rand() * cols.length)]; const m = 6 + k * 7; c.fillRect(ox + m, oy + m, s - 2 * m, s - 2 * m); }
        c.strokeStyle = 'rgba(0,0,0,.35)'; c.strokeRect(ox + 2, oy + 2, s - 4, s - 4);
      }
      for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(255,255,255,${rand() * .07})`; c.fillRect(rand() * w, rand() * h, 2, 1); }
    }, 1, 1);
    const plaidMat = new THREE.MeshStandardMaterial({ map: plaidT, bumpMap: velBump, bumpScale: .004, roughness: 1, side: THREE.DoubleSide });

    // ------------------------------------------------------------------
    // 1) КЕҢЕСТІК КІЛЕМ (еденде)
    // ------------------------------------------------------------------
    if (opts.carpet !== false) {
    const CW = 3.0, CD = 2.2;
    const carpetT = canvasTex(1024, 1536, (c, w, h) => {
      const red = '#8a1a1c', navy = '#1d2440', cream = '#e8d6b0', black = '#1a1012', gold = '#c98f3a', rose = '#c4474a';
      c.fillStyle = red; c.fillRect(0, 0, w, h);
      // ұсақ гүл өрнегі (алаң)
      for (let y = 20; y < h; y += 46) for (let x = 20; x < w; x += 46) {
        const o = (y / 46 % 2) * 23; c.fillStyle = rand() < .5 ? 'rgba(29,36,64,.55)' : 'rgba(232,214,176,.35)';
        c.beginPath(); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; c.ellipse(x + o + Math.cos(a) * 5, y + Math.sin(a) * 5, 4, 2, a, 0, 7); } c.fill();
      }
      // жиектер
      const band = (m, wd, col) => { c.fillStyle = col; c.fillRect(m, m, w - 2 * m, wd); c.fillRect(m, h - m - wd, w - 2 * m, wd); c.fillRect(m, m, wd, h - 2 * m); c.fillRect(w - m - wd, m, wd, h - 2 * m); };
      band(0, 70, navy); band(14, 6, cream); band(56, 6, cream); band(70, 22, red); band(92, 4, black); band(100, 10, cream); band(110, 4, black);
      // сыртқы жиектегі розеткалар
      const ros = (x, y, r) => { c.save(); c.translate(x, y); for (let k = 0; k < 8; k++) { c.rotate(Math.PI / 4); c.fillStyle = k % 2 ? cream : rose; c.beginPath(); c.ellipse(r * .55, 0, r * .45, r * .18, 0, 0, 7); c.fill(); } c.fillStyle = gold; c.beginPath(); c.arc(0, 0, r * .22, 0, 7); c.fill(); c.restore(); };
      for (let x = 60; x < w - 40; x += 70) { ros(x, 35, 18); ros(x, h - 35, 18); }
      for (let y = 100; y < h - 80; y += 70) { ros(35, y, 18); ros(w - 35, y, 18); }
      // ирек (зигзаг) ішкі жолақ
      c.strokeStyle = gold; c.lineWidth = 3; c.beginPath();
      for (let x = 70; x <= w - 70; x += 12) c.lineTo(x, 81 + ((x / 12) % 2 ? -6 : 6)); c.stroke();
      c.beginPath(); for (let x = 70; x <= w - 70; x += 12) c.lineTo(x, h - 81 + ((x / 12) % 2 ? -6 : 6)); c.stroke();
      // орталық медальон
      const cx = w / 2, cy = h / 2;
      const poly = (r, col, n, rot) => { c.fillStyle = col; c.beginPath(); for (let k = 0; k < n; k++) { const a = rot + k * 2 * Math.PI / n, rr = k % 2 ? r * .82 : r; c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 1.25); } c.closePath(); c.fill(); };
      poly(300, black, 16, 0); poly(286, cream, 16, 0); poly(270, navy, 16, 0); poly(210, red, 12, .26); poly(196, cream, 8, 0); poly(176, navy, 8, Math.PI / 8); poly(120, rose, 12, 0); poly(80, cream, 8, 0);
      ros(cx, cy, 60); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; ros(cx + Math.cos(a) * 150, cy + Math.sin(a) * 190, 22); }
      // бұрыштағы ширек медальондар
      [[130, 130], [w - 130, 130], [130, h - 130], [w - 130, h - 130]].forEach(([x, y]) => { c.save(); c.beginPath(); c.rect(120, 120, w - 240, h - 240); c.clip(); c.fillStyle = navy; c.beginPath(); c.arc(x, y, 150, 0, 7); c.fill(); c.fillStyle = cream; c.beginPath(); c.arc(x, y, 120, 0, 7); c.fill(); c.fillStyle = red; c.beginPath(); c.arc(x, y, 104, 0, 7); c.fill(); ros(x + (x < w / 2 ? 50 : -50), y + (y < h / 2 ? 50 : -50), 26); c.restore(); });
      // түк және тозу
      noise(c, w, h, 15000, .03, .1, 1.3);
      blobs(c, w, h, 10, '0,0,0', .07, 80, 260);
      const g = c.createRadialGradient(cx, cy, 50, cx, cy, h * .6); g.addColorStop(0, 'rgba(255,230,200,.06)'); g.addColorStop(1, 'rgba(0,0,0,.12)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    }, 1, 1);
    const pileBump = canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#808080'; c.fillRect(0, 0, w, h); noise(c, w, h, 5000, .08, .25, 1); }, 10, 10, false);
    const carpetGrp = new THREE.Group(); carpetGrp.scale.setScalar(opts.carpetScale || 1); root.add(carpetGrp);
    const carpet = mesh(new THREE.BoxGeometry(CW, .012, CD), [
      new THREE.MeshStandardMaterial({ color: 0x5a1416, roughness: 1 }), new THREE.MeshStandardMaterial({ color: 0x5a1416, roughness: 1 }),
      new THREE.MeshStandardMaterial({ map: carpetT, bumpMap: pileBump, bumpScale: .004, roughness: 1 }), new THREE.MeshStandardMaterial({ color: 0x2a0c0c, roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: 0x5a1416, roughness: 1 }), new THREE.MeshStandardMaterial({ color: 0x5a1416, roughness: 1 })], 0, .006, .15, carpetGrp);
    carpetT.center.set(.5, .5); carpetT.rotation = Math.PI / 2; // ұзын жағы X бойымен
    // шашақтар (кілемнің қысқа шеттерінде)
    {
      const n = HQ ? 140 : 60, fr = new THREE.InstancedMesh(new THREE.CylinderGeometry(.0025, .002, .07, 4), new THREE.MeshStandardMaterial({ color: 0xe6d8bc, roughness: 1 }), n * 2), o = new THREE.Object3D();
      let k = 0;
      [-1, 1].forEach(sx => { for (let i = 0; i < n; i++) { o.position.set(sx * (CW / 2 + .03), .004, .15 - CD / 2 + .02 + i * (CD - .04) / (n - 1)); o.rotation.set(Math.PI / 2 + (rand() - .5) * .2, 0, Math.PI / 2 * sx + (rand() - .5) * .5); o.updateMatrix(); fr.setMatrixAt(k++, o.matrix); } });
      fr.receiveShadow = true; carpetGrp.add(fr);
    }
    }

    // ------------------------------------------------------------------
    // 2) РЕТРО ТЕЛЕДИДАР + РАДИО-ТҰҒЫР (−Z жақта, +Z-ке қарайды)
    // ------------------------------------------------------------------
    const tv = new THREE.Group(); tv.position.set(0, 0, -2.35); tv.scale.setScalar(opts.tvScale || 1); root.add(tv);
    {
      // аяқтар (сыртқа ашылған, конус)
      const SW = .58, SD = .36, LH = .26, SH = .2;
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
        rodBetween([sx * (SW / 2 - .05), LH, sz * (SD / 2 - .05)], [sx * (SW / 2 + .02), 0, sz * (SD / 2 + .03)], .017, .011, legWood, tv, 14);
        mesh(new THREE.CylinderGeometry(.012, .012, .02, 12), new THREE.MeshStandardMaterial({ color: 0xb8913f, metalness: .9, roughness: .3 }), sx * (SW / 2 + .018), .01, sz * (SD / 2 + .028), tv);
      });
      // радио-тұғыр қорабы
      mesh(roundedBox(SW, SH, SD, .012, 3), walnut, 0, LH + SH / 2, 0, tv);
      mesh(roundedBox(SW + .02, .018, SD + .02, .008, 2), walnut, 0, LH + SH + .009, 0, tv);
      // қара алдыңғы панель + хром рамка
      const panelT = canvasTex(512, 160, (c, w, h) => {
        c.fillStyle = '#121212'; c.fillRect(0, 0, w, h); noise(c, w, h, 4000, .02, .06, 1);
        // радио шкаласы
        c.fillStyle = '#2a2a24'; c.fillRect(40, 30, w - 80, 34); c.strokeStyle = '#8b8b80'; c.lineWidth = 2; c.strokeRect(40, 30, w - 80, 34);
        c.strokeStyle = '#d6cfb4'; c.lineWidth = 1;
        for (let x = 50; x < w - 50; x += 6) { c.beginPath(); c.moveTo(x, 36); c.lineTo(x, x % 30 < 6 ? 50 : 44); c.stroke(); }
        c.fillStyle = '#d6cfb4'; c.font = '10px sans-serif'; ['ДВ', 'СВ', 'КВ', 'УКВ'].forEach((s, i) => c.fillText(s, 60 + i * 110, 60));
        c.fillStyle = '#c83a2a'; c.fillRect(250, 32, 2, 30);
        c.fillStyle = '#9a9a92'; c.font = '9px sans-serif'; c.fillText('ГРОМКОСТЬ', 36, 140); c.fillText('ТЕМБР', 120, 140); c.fillText('ДИАПАЗОН', 230, 140); c.fillText('НАСТРОЙКА', 400, 140);
        c.strokeStyle = '#6d6d68'; c.lineWidth = 2; c.beginPath(); c.moveTo(40, 90); c.lineTo(w - 40, 90); c.stroke();
      }, 1, 1);
      const pnl = mesh(new THREE.PlaneGeometry(SW - .05, SH - .045), new THREE.MeshStandardMaterial({ map: panelT, roughness: .55 }), 0, LH + SH / 2, SD / 2 + .0015, tv);
      const fr = mesh(new THREE.BoxGeometry(SW - .045, .004, .004), chrome, 0, LH + SH - .02, SD / 2 + .002, tv); mesh(fr.geometry, chrome, 0, LH + .022, SD / 2 + .002, tv);
      [[-.21, .07], [-.14, .07], [.0, .075], [.19, .08]].forEach(([x, rr], i) => {
        const k = mesh(new THREE.CylinderGeometry(i < 2 ? .013 : .017, i < 2 ? .015 : .019, .018, 28), chrome, x, LH + .05, SD / 2 + .009, tv); k.rotation.x = Math.PI / 2;
        mesh(new THREE.CylinderGeometry(.004, .004, .02, 8), blackPlastic, x, LH + .05, SD / 2 + .01, tv).rotation.x = Math.PI / 2;
      });

      // теледидар корпусы
      const TW = .64, TH = .46, TD = .42, ty = LH + SH + .018 + TH / 2;
      const shell = new THREE.Group(); shell.position.set(0, ty, -.01); tv.add(shell);
      // ағаш қабық (ішінен ойылған бет алдыңғы рамамен жабылады)
      mesh(roundedBox(TW, TH, TD, .045, 5), teak, 0, 0, 0, shell);
      // алдыңғы бет: қара ішкі ойық + күміс безел
      const fW = TW - .05, fH = TH - .05;
      mesh(roundedBox(fW, fH, .02, .025, 3), alu, 0, 0, TD / 2 - .002, shell);
      // экран айналасындағы терең қара ойық
      mesh(roundedBox(.46, .36, .02, .03, 3), new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: .8 }), -.065, 0, TD / 2 + .001, shell);
      const scrW = .44, scrH = .34, scrX = -.065;
      // безел (алюминий рама): сыртқы контур - ішкі тесік
      const bz = new THREE.Shape(), rr = .035, bw = scrW + .05, bh = scrH + .05;
      const rrect = (s, w, h, r, hole) => { s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2); };
      rrect(bz, bw, bh, rr + .01); const hole = new THREE.Path(); rrect(hole, scrW, scrH, rr); bz.holes.push(hole);
      const bezel = mesh(new THREE.ExtrudeGeometry(bz, { depth: .01, bevelEnabled: true, bevelThickness: .005, bevelSize: .005, bevelSegments: 3, curveSegments: 10 }), new THREE.MeshStandardMaterial({ color: 0x8e9196, metalness: 1, roughness: .28, roughnessMap: brushedT }), scrX, 0, TD / 2 + .006, shell);
      // кинескоп экраны: дөңес шыны
      const sg = new THREE.PlaneGeometry(scrW, scrH, 32, 24), sp = sg.attributes.position;
      for (let i = 0; i < sp.count; i++) { const x = sp.getX(i) / (scrW / 2), y = sp.getY(i) / (scrH / 2); sp.setZ(i, .028 * (1 - x * x * .9) * (1 - y * y * .9)); }
      sg.computeVertexNormals();
      // экран мазмұны: жылы ескі хабар (қар, жұлдыздар, «С Новым годом!»), сканжолдар
      const scv = document.createElement('canvas'); scv.width = 512; scv.height = 384; const sc = scv.getContext('2d');
      const scrTex = new THREE.CanvasTexture(scv); scrTex.encoding = THREE.sRGBEncoding;
      const flakes = Array.from({ length: 120 }, () => [rand() * 512, rand() * 384, .5 + rand() * 1.8, .3 + rand() * .9]);
      let videoSrc = null;
      function drawScreen(t) {
        sc.fillStyle = '#0d1418'; sc.fillRect(0, 0, 512, 384);
        if (videoSrc && videoSrc.readyState >= 2) {
          const s = Math.max(512 / videoSrc.videoWidth, 384 / videoSrc.videoHeight), w = videoSrc.videoWidth * s, h = videoSrc.videoHeight * s;
          sc.filter = 'grayscale(.35) sepia(.25) contrast(1.05)'; sc.drawImage(videoSrc, (512 - w) / 2, (384 - h) / 2, w, h); sc.filter = 'none';
        } else {
          const g = sc.createLinearGradient(0, 0, 0, 384); g.addColorStop(0, '#20344a'); g.addColorStop(1, '#5a6f7a'); sc.fillStyle = g; sc.fillRect(0, 0, 512, 384);
          sc.fillStyle = '#e9eef2'; sc.beginPath(); sc.moveTo(0, 330); for (let x = 0; x <= 512; x += 32) sc.lineTo(x, 315 + Math.sin(x * .03) * 10); sc.lineTo(512, 384); sc.lineTo(0, 384); sc.fill();
          sc.fillStyle = '#f2e6c8'; sc.font = 'italic 700 44px Georgia, serif'; sc.textAlign = 'center'; sc.fillText('С Новым годом!', 256, 150);
          sc.font = '18px Georgia, serif'; sc.fillText('1 9 7 9', 256, 186);
          flakes.forEach(f => { f[1] += f[3] * .9; f[0] += Math.sin(t + f[1] * .02) * .3; if (f[1] > 384) { f[1] = -4; f[0] = rand() * 512; } sc.fillStyle = 'rgba(255,255,255,.85)'; sc.beginPath(); sc.arc(f[0], f[1], f[2], 0, 7); sc.fill(); });
        }
        // кинескоп әсері: сканжолдар, виньетка, жыпылықтау
        sc.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < 384; y += 3) sc.fillRect(0, y, 512, 1);
        const v = sc.createRadialGradient(256, 192, 120, 256, 192, 330); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.7)'); sc.fillStyle = v; sc.fillRect(0, 0, 512, 384);
        sc.fillStyle = `rgba(255,255,255,${.015 + Math.random() * .03})`; sc.fillRect(0, 0, 512, 384);
        scrTex.needsUpdate = true;
      }
      drawScreen(0);
      const screenMat = phys({ map: scrTex, emissive: 0xffffff, emissiveMap: scrTex, emissiveIntensity: .55, roughness: .08, clearcoat: 1, clearcoatRoughness: .05, color: 0x9aa3a6 });
      mesh(sg, screenMat, scrX, 0, TD / 2 + .005, shell);
      // оң жақтағы басқару бағаны: 2 тұтқа + жапсырма + динамик торы
      const colX = TW / 2 - .085;
      mesh(roundedBox(.1, fH - .04, .01, .01, 2), new THREE.MeshStandardMaterial({ color: 0x222222, roughness: .5, metalness: .2 }), colX, 0, TD / 2 + .006, shell);
      [[.11, .028], [.03, .024]].forEach(([y, r]) => {
        const k = new THREE.Group(); k.position.set(colX, y, TD / 2 + .012); shell.add(k);
        mesh(new THREE.CylinderGeometry(r + .004, r + .006, .006, 32), alu, 0, 0, 0, k).rotation.x = Math.PI / 2;
        const body = mesh(new THREE.CylinderGeometry(r, r, .024, 40), chrome, 0, 0, .014, k); body.rotation.x = Math.PI / 2;
        const ridges = new THREE.InstancedMesh(new THREE.BoxGeometry(.003, .003, .022), chrome, 30), o = new THREE.Object3D();
        for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2; o.position.set(Math.cos(a) * r, Math.sin(a) * r, .014); o.rotation.set(0, 0, a); o.updateMatrix(); ridges.setMatrixAt(i, o.matrix); }
        ridges.rotation.z = 0; k.add(ridges);
        mesh(new THREE.CylinderGeometry(r * .7, r * .7, .003, 32), new THREE.MeshStandardMaterial({ color: 0xbfc3c8, metalness: 1, roughness: .25 }), 0, 0, .027, k).rotation.x = Math.PI / 2;
        mesh(new THREE.BoxGeometry(.003, r * .9, .002), blackPlastic, 0, r * .3, .029, k);
      });
      const lbl = canvasTex(128, 32, (c, w, h) => { c.fillStyle = '#222'; c.fillRect(0, 0, w, h); c.fillStyle = '#cfc8b0'; c.font = '600 14px sans-serif'; c.textAlign = 'center'; c.fillText('КАНАЛ · ЯРКОСТЬ', w / 2, 21); }, 1, 1);
      mesh(new THREE.PlaneGeometry(.08, .02), new THREE.MeshStandardMaterial({ map: lbl, roughness: .5 }), colX, -.02, TD / 2 + .012, shell);
      const slats = new THREE.InstancedMesh(new THREE.BoxGeometry(.004, .14, .006), new THREE.MeshStandardMaterial({ color: 0x3a3a3a, metalness: .5, roughness: .4 }), 16), so = new THREE.Object3D();
      for (let i = 0; i < 16; i++) { so.position.set(colX - .036 + i * .0048, -.12, TD / 2 + .013); so.updateMatrix(); slats.setMatrixAt(i, so.matrix); }
      shell.add(slats);
      mesh(new THREE.PlaneGeometry(.082, .145), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 }), colX, -.12, TD / 2 + .0105, shell);
      // антенна
      const ant = new THREE.Group(); ant.position.set(.17, TH / 2, -.08); shell.add(ant);
      mesh(new THREE.CylinderGeometry(.016, .02, .02, 20), chrome, 0, .01, 0, ant);
      const a1 = rodBetween([0, .015, 0], [-.14, .2, -.02], .0045, .004, chrome, ant, 10);
      rodBetween([-.14, .2, -.02], [-.27, .37, -.04], .0035, .003, chrome, ant, 10);
      mesh(new THREE.SphereGeometry(.0055, 12, 8), chrome, -.27, .372, -.04, ant);
      // артқы жағы: желдеткіш саңылаулары
      for (let i = 0; i < 9; i++) mesh(new THREE.BoxGeometry(.4, .008, .004), new THREE.MeshStandardMaterial({ color: 0x0e0905, roughness: 1 }), 0, -.12 + i * .03, -TD / 2 - .001, shell);
      // экран жарығы бөлмеге
      const tvLight = new THREE.PointLight(0x9fc4ff, .35, 2.4, 2); tvLight.position.set(scrX, 0, TD / 2 + .25); shell.add(tvLight);
      let acc = 0;
      updaters.push((dt, t) => { acc += dt; if (acc > 1 / 24) { acc = 0; drawScreen(t); } tvLight.intensity = .3 + Math.random() * .08; });
      const tvS = opts.tvScale || 1;
      colliders.push({ minX: -.36 * tvS, maxX: .36 * tvS, minZ: -2.35 - .27 * tvS, maxZ: -2.35 + .27 * tvS });
      root.userData.setScreenSource = (v) => { videoSrc = v; };
    }

    // ------------------------------------------------------------------
    // 3) КЕҢЕСТІК «КНИЖКА» ДИВАН (+Z жақта, −Z-ке қарайды)
    // ------------------------------------------------------------------
    const sofa = new THREE.Group(); sofa.position.set(0, 0, 1.45); sofa.rotation.y = Math.PI; sofa.scale.setScalar(opts.sofaScale || 1); if (opts.sofa !== false) root.add(sofa);
    const W = 1.9, D = .86, SH = .44;
    if (opts.sofa !== false) {
      // ағаш негіз + аяқтар
      mesh(roundedBox(W - .1, .12, D - .12, .02, 2), walnut, 0, .14, .02, sofa);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => rodBetween([sx * (W / 2 - .12), .09, sz * (D / 2 - .12)], [sx * (W / 2 - .1), 0, sz * (D / 2 - .1)], .022, .015, legWood, sofa, 14));
      // отырғыш — біртұтас «книжка» тақтасы (ортасында саңылау жоқ)
      const IW = W - .28;
      mesh(roundedBox(IW, .16, D - .2, .045, 6), velour, 0, SH - .06, .07, sofa);
      {
        const pts = []; for (let i = 0; i <= 40; i++) pts.push(new THREE.Vector3(-IW / 2 + .05 + i * (IW - .1) / 40, SH + .02, .07 + (D - .2) / 2 - .01));
        mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, .006, 6, false), velour, 0, 0, 0, sofa);
      }
      // арқалық — біртұтас, сәл артқа қисайған, түймелі қапталған жастық
      const backT = new THREE.Group(); backT.position.set(0, SH, -D / 2 + .12); backT.rotation.x = -.16; sofa.add(backT);
      {
        const g = roundedBox(IW, .46, .2, .07, 6), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i), x = p.getX(i); if (z > 0) p.setZ(i, z + .02 * Math.cos(y * 6) * (.7 + .3 * Math.cos(x * 7.5))); }
        g.computeVertexNormals();
        mesh(g, velour, 0, .23, 0, backT);
        for (let r = 0; r < 2; r++) for (let q = 0; q < 7; q++) mesh(new THREE.SphereGeometry(.012, 12, 8), velour, (q - 3) * (IW - .2) / 6, .14 + r * .2, .122, backT).scale.z = .5;
      }
      // арқа жақтағы тұтас қаптама панель
      mesh(roundedBox(W - .26, .5, .06, .025, 3), velour, 0, SH + .2, -D / 2 + .05, sofa).rotation.x = -.12;
      // қолтырғыштар: жұмсақ + ағаш қақпақ
      [-1, 1].forEach(sx => {
        // кеңестік диванға тән жылтыр ағаш бүйір панелі
        const sp = new THREE.Shape(); const hd = (D - .02) / 2;
        sp.moveTo(-hd, 0); sp.lineTo(hd, 0); sp.lineTo(hd, .5); sp.quadraticCurveTo(hd, .64, hd - .1, .64); sp.lineTo(-hd + .12, .7); sp.quadraticCurveTo(-hd, .72, -hd, .6); sp.closePath();
        const pg = new THREE.ExtrudeGeometry(sp, { depth: .05, bevelEnabled: true, bevelThickness: .012, bevelSize: .012, bevelSegments: 3, curveSegments: 12 });
        pg.translate(0, 0, -.025); pg.rotateY(Math.PI / 2);
        mesh(pg, teak, sx * (W / 2 - .03), .06, 0, sofa);
        // ішкі жағындағы жұмсақ қаптама
        mesh(roundedBox(.08, .3, D - .2, .035, 3), velour, sx * (W / 2 - .1), .5, .02, sofa);
      });
      // сәндік жастықтар
      [[-.62, .2], [.66, -.25]].forEach(([x, ry], i) => {
        const g = roundedBox(.38, .38, .12, .06, 5), p = g.attributes.position;
        for (let k = 0; k < p.count; k++) { const xx = p.getX(k), yy = p.getY(k), zz = p.getZ(k); const f = 1 - Math.pow(Math.max(Math.abs(xx), Math.abs(yy)) / .19, 2) * .55; p.setZ(k, zz * f); }
        g.computeVertexNormals();
        const pm = new THREE.MeshStandardMaterial({ map: i ? plaidT : velT, roughness: 1 });
        const m = mesh(g, pm, x, SH + .2, -.12, sofa); m.rotation.set(-.35, ry, ry * .4);
      });
      // плед — қолтырғыштың үстінен асып ілініп тұр (матаның қатпарлары)
      {
        const ax = -(W / 2 - .07);
        const path = new THREE.CatmullRomCurve3([[ax + .2, .47], [ax + .1, .6], [ax, .655], [ax - .085, .61], [ax - .1, .42], [ax - .095, .18]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
        const NT = 60, NU = 28, WZ = .5, pos = [], uv = [], idx = [];
        for (let i = 0; i <= NT; i++) {
          const t = i / NT, p = path.getPointAt(t), tg = path.getTangentAt(t), nrm = new THREE.Vector3(-tg.y, tg.x, 0);
          for (let j = 0; j <= NU; j++) {
            const u = j / NU, z = (u - .5) * WZ, f = Math.sin(u * Math.PI * 5 + t * 2) * .012 * (t > .55 ? 1.6 : .4) + .012;
            pos.push(p.x + nrm.x * f, p.y + nrm.y * f + (t > .8 ? Math.sin(u * Math.PI * 3) * .015 : 0), z + (t > .6 ? Math.sin(t * 9 + u * 4) * .01 : 0));
            uv.push(u, t * 1.6);
          }
        }
        for (let i = 0; i < NT; i++) for (let j = 0; j < NU; j++) { const a0 = i * (NU + 1) + j, b0 = a0 + NU + 1; idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
        mesh(g, plaidMat, 0, 0, .05, sofa);
        // шашақтар
        const fN = 40, fr = new THREE.InstancedMesh(new THREE.CylinderGeometry(.002, .002, .05, 4), new THREE.MeshStandardMaterial({ color: 0xe3b23c, roughness: 1 }), fN), fo = new THREE.Object3D();
        const pe = path.getPointAt(1);
        for (let i = 0; i < fN; i++) { fo.position.set(pe.x, pe.y - .025, .05 + (i / (fN - 1) - .5) * WZ); fo.rotation.set((rand() - .5) * .3, 0, (rand() - .5) * .3); fo.updateMatrix(); fr.setMatrixAt(i, fo.matrix); }
        sofa.add(fr);
      }
    }
    if (opts.sofa !== false) {
      const sS = opts.sofaScale || 1;
      colliders.push({ minX: -W / 2 * sS, maxX: W / 2 * sS, minZ: 1.45 - D / 2 * sS, maxZ: 1.45 + D / 2 * sS });
    }

    // ------------------------------------------------------------------
    // 4) ШАЙ ҮСТЕЛІ + шәйнек, кеселер, мандариндер, шілтер майлық
    // ------------------------------------------------------------------
    const table = new THREE.Group(); table.position.set(0, 0, -.35); table.scale.setScalar(opts.tableScale || 1); if (opts.table !== false) root.add(table);
    const tW = .92, tD = .52, tH = .46;
    if (opts.table !== false) {
      mesh(roundedBox(tW, .035, tD, .016, 3), walnut, 0, tH - .0175, 0, table);
      mesh(roundedBox(tW - .08, .02, tD - .08, .01, 2), walnut, 0, .14, 0, table);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
        rodBetween([sx * (tW / 2 - .07), tH - .035, sz * (tD / 2 - .07)], [sx * (tW / 2 - .045), 0, sz * (tD / 2 - .045)], .02, .012, legWood, table, 16);
      });
      // шілтер майлық (ажурлы, мөлдір тесіктері бар)
      const lace = canvasTex(512, 512, (c, w, h) => {
        c.clearRect(0, 0, w, h); c.translate(w / 2, h / 2); c.strokeStyle = 'rgba(250,246,236,1)'; c.fillStyle = 'rgba(250,246,236,1)';
        c.lineWidth = 3; for (let r = 30; r < 240; r += 26) { c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); }
        for (let k = 0; k < 48; k++) { c.save(); c.rotate(k * Math.PI / 24); c.beginPath(); c.moveTo(20, 0); c.lineTo(240, 0); c.stroke(); for (let r = 60; r < 240; r += 52) { c.beginPath(); c.arc(r, 0, 9, 0, 7); c.stroke(); } c.restore(); }
        for (let k = 0; k < 36; k++) { c.save(); c.rotate(k * Math.PI / 18); c.beginPath(); c.arc(238, 0, 14, -1.6, 1.6); c.fill(); c.restore(); }
        c.beginPath(); c.arc(0, 0, 26, 0, 7); c.fill();
      }, 1, 1);
      const doily = mesh(new THREE.CircleGeometry(.24, 64), new THREE.MeshStandardMaterial({ map: lace, transparent: true, alphaTest: .35, roughness: 1, side: THREE.DoubleSide }), -.08, tH + .002, 0, table); doily.rotation.x = -Math.PI / 2;
      // фарфор (ақ, кобальт тор, алтын жиек)
      const porT = canvasTex(256, 128, (c, w, h) => { c.fillStyle = '#f7f5f0'; c.fillRect(0, 0, w, h); c.strokeStyle = '#1f3c8f'; c.lineWidth = 2; for (let x = -h; x < w + h; x += 16) { c.beginPath(); c.moveTo(x, 18); c.lineTo(x + 60, 78); c.stroke(); c.beginPath(); c.moveTo(x + 60, 18); c.lineTo(x, 78); c.stroke(); } c.fillStyle = '#c9a24a'; c.fillRect(0, 10, w, 6); c.fillRect(0, 80, w, 4); for (let x = 8; x < w; x += 16) { c.beginPath(); c.arc(x, 48, 2.5, 0, 7); c.fill(); } }, 2, 1);
      const porcelain = phys({ map: porT, roughness: .18, clearcoat: 1, clearcoatRoughness: .05, side: THREE.DoubleSide });
      const goldM = new THREE.MeshStandardMaterial({ color: 0xd4a64a, metalness: 1, roughness: .2 });
      // шәйнек
      const tp = new THREE.Group(); tp.position.set(-.08, tH, 0); table.add(tp);
      const prof = [[0, 0], [.045, 0], [.06, .01], [.075, .04], [.078, .07], [.07, .1], [.055, .118], [.038, .124], [0, .125]].map(([r, y]) => new THREE.Vector2(r, y));
      mesh(new THREE.LatheGeometry(prof, 48), porcelain, 0, 0, 0, tp);
      mesh(new THREE.TorusGeometry(.038, .003, 8, 40), goldM, 0, .123, 0, tp).rotation.x = Math.PI / 2;
      mesh(new THREE.SphereGeometry(.04, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), porcelain, 0, .122, 0, tp).scale.y = .45;
      mesh(new THREE.SphereGeometry(.011, 16, 10), goldM, 0, .145, 0, tp);
      mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[.06, .04, 0], [.1, .07, 0], [.125, .115, 0]].map(a => new THREE.Vector3(...a))), 20, .011, 12, false), porcelain, 0, 0, 0, tp);
      const hdl = mesh(new THREE.TorusGeometry(.04, .007, 10, 24, Math.PI * 1.2), porcelain, -.075, .075, 0, tp); hdl.rotation.z = Math.PI * .4;
      // кеселер мен табақшалар
      [[.18, .1], [.3, -.1]].forEach(([x, z]) => {
        const cg = new THREE.Group(); cg.position.set(x, tH, z); table.add(cg);
        mesh(new THREE.LatheGeometry([[0, 0], [.06, .002], [.068, .01], [.07, .012]].map(([r, y]) => new THREE.Vector2(r, y)), 40), porcelain, 0, 0, 0, cg);
        mesh(new THREE.TorusGeometry(.069, .0015, 6, 40), goldM, 0, .012, 0, cg).rotation.x = Math.PI / 2;
        const cup = [[0, .005], [.024, .005], [.03, .012], [.04, .04], [.045, .062], [.043, .062], [.038, .04], [.026, .014], [0, .013]].map(([r, y]) => new THREE.Vector2(r, y));
        mesh(new THREE.LatheGeometry(cup, 40), porcelain, 0, 0, 0, cg);
        mesh(new THREE.TorusGeometry(.044, .0018, 6, 40), goldM, 0, .062, 0, cg).rotation.x = Math.PI / 2;
        mesh(new THREE.CircleGeometry(.038, 32), new THREE.MeshStandardMaterial({ color: 0x7a2a08, roughness: .05, metalness: .1 }), 0, .05, 0, cg).rotation.x = -Math.PI / 2;
        const ch = mesh(new THREE.TorusGeometry(.014, .004, 8, 16, Math.PI * 1.3), porcelain, .046, .037, 0, cg); ch.rotation.z = -Math.PI * .65;
      });
      // хрусталь ваза + мандариндер
      const crystal = phys({ color: 0xf4f8ff, metalness: 0, roughness: .02, transparent: true, opacity: .38, clearcoat: 1, side: THREE.DoubleSide });
      const vz = new THREE.Group(); vz.position.set(.27, tH, .14); table.add(vz);
      const vprof = [[0, 0], [.04, 0], [.035, .02], [.02, .03], [.07, .07], [.1, .1], [.098, .102]].map(([r, y]) => new THREE.Vector2(r, y));
      const vg = new THREE.LatheGeometry(vprof, 24); mesh(vg, crystal, 0, 0, 0, vz);
      const tgT = canvasTex(128, 64, (c, w, h) => { c.fillStyle = '#e8741a'; c.fillRect(0, 0, w, h); blobs(c, w, h, 30, '255,170,60', .3, 4, 14); for (let i = 0; i < 1500; i++) { c.fillStyle = `rgba(150,60,0,${rand() * .3})`; c.beginPath(); c.arc(rand() * w, rand() * h, .8, 0, 7); c.fill(); } }, 1, 1);
      const tgBump = canvasTex(128, 64, (c, w, h) => { c.fillStyle = '#888'; c.fillRect(0, 0, w, h); for (let i = 0; i < 1500; i++) { c.fillStyle = 'rgba(0,0,0,.5)'; c.beginPath(); c.arc(rand() * w, rand() * h, .9, 0, 7); c.fill(); } }, 1, 1, false);
      const tang = new THREE.MeshStandardMaterial({ map: tgT, bumpMap: tgBump, bumpScale: .002, roughness: .45 });
      [[0, .085, 0], [.045, .095, .03], [-.04, .095, .03], [.0, .1, -.05], [.02, .14, .0], [-.03, .1, -.03]].forEach(([x, y, z], i) => {
        const t = mesh(new THREE.SphereGeometry(.033, 24, 16), tang, x, y, z, vz); t.scale.y = .82; t.rotation.set(rand(), rand(), rand());
        mesh(new THREE.CylinderGeometry(.003, .004, .006, 6), new THREE.MeshStandardMaterial({ color: 0x3b5a1e }), x, y + .028, z, vz);
      });
      const peel = mesh(new THREE.SphereGeometry(.035, 16, 8, 0, Math.PI * .7, 0, Math.PI * .5), tang, .32, tH + .004, -.14, table); peel.rotation.x = Math.PI; peel.scale.y = .3;
    }
    if (opts.table !== false) {
      const tS = opts.tableScale || 1;
      colliders.push({ minX: -tW / 2 * tS, maxX: tW / 2 * tS, minZ: -.35 - tD / 2 * tS, maxZ: -.35 + tD / 2 * tS });
    }

    // ------------------------------------------------------------------
    // 5) ШЫРША — ойыншықтар, мишура, түрлі-түсті шамдар гирляндасы, қызыл жұлдыз
    // ------------------------------------------------------------------
    const tree = new THREE.Group(); tree.position.set(2.7, 0, 1.75); tree.scale.setScalar(opts.treeScale || 1); root.add(tree);
    if (opts.tree !== false) {
      const TH = 1.95, BASE = .32;
      // тұғыр: ақ мақта «қар» және шелек
      mesh(new THREE.CylinderGeometry(.16, .13, .22, 28), new THREE.MeshStandardMaterial({ color: 0x8a1f1a, roughness: .5, metalness: .3 }), 0, .11, 0, tree);
      const cot = new THREE.Group(); tree.add(cot);
      const cotton = new THREE.MeshStandardMaterial({ color: 0xf8f8f4, roughness: 1 });
      for (let i = 0; i < 18; i++) { const a = rand() * 7, r = .1 + rand() * .22; const s = mesh(new THREE.SphereGeometry(.06 + rand() * .05, 12, 8), cotton, Math.cos(a) * r, .2 + rand() * .06, Math.sin(a) * r, cot); s.scale.y = .45; }
      // діңі
      mesh(new THREE.CylinderGeometry(.018, .045, TH - .05, 10), new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: .9 }), 0, (TH - .05) / 2 + .15, 0, tree);
      // ішкі қараңғы конус (бос жерлерді толтырады)
      mesh(new THREE.ConeGeometry(.5, TH - .35, 16, 6, true), new THREE.MeshStandardMaterial({ color: 0x0e2412, roughness: 1, side: THREE.DoubleSide }), 0, BASE + (TH - .35) / 2, 0, tree);
      // қылқан текстурасы: орталық бұтақ + көп қылқандар (мөлдір фон)
      const needleT = canvasTex(256, 128, (c, w, h) => {
        c.clearRect(0, 0, w, h);
        // негізгі бұтақ және жанама бұтақшалар
        const twig = (x0, y0, x1, y1, lw) => { c.strokeStyle = '#4a3420'; c.lineWidth = lw; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
        twig(0, h / 2, w * .96, h / 2, 2.5);
        const subs = [];
        for (let x = 30; x < w * .8; x += 26) { const sd = (x / 26) % 2 ? -1 : 1, L = (1 - x / w) * 48; subs.push([x, h / 2, x + L * .8, h / 2 + sd * L * .55]); twig(x, h / 2, x + L * .8, h / 2 + sd * L * .55, 1.4); }
        const needlesOn = (x0, y0, x1, y1, n, scale) => {
          for (let i = 0; i < n; i++) {
            const t = rand(), x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, len = (6 + rand() * 9) * scale * (1 - t * .5), dir = Math.atan2(y1 - y0, x1 - x0), side = rand() < .5 ? -1 : 1, ang = dir + side * (.6 + rand() * .7);
            const g = 60 + rand() * 70 | 0; c.strokeStyle = `rgb(${14 + rand() * 22 | 0},${g},${26 + rand() * 30 | 0})`; c.lineWidth = .9 + rand() * .9;
            c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); c.stroke();
          }
        };
        needlesOn(0, h / 2, w * .96, h / 2, 380, 1.25);
        subs.forEach(s => needlesOn(s[0], s[1], s[2], s[3], 70, .9));
        // жаңа өскіндер (ашық жасыл ұштар)
        for (let i = 0; i < 40; i++) { const x = w * .75 + rand() * w * .2, y = h / 2 + (rand() - .5) * 14; c.strokeStyle = 'rgba(110,160,70,.8)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 5, y + (rand() - .5) * 8); c.stroke(); }
      }, 1, 1);
      const needleM = new THREE.MeshStandardMaterial({ map: needleT, alphaTest: .35, transparent: false, side: THREE.DoubleSide, roughness: .85 });
      needleM.alphaToCoverage = true;
      // бұтақ = екі қиылысқан жазықтық
      const sprigG = (() => {
        const a = new THREE.PlaneGeometry(1, .5), b = new THREE.PlaneGeometry(1, .5); b.rotateX(Math.PI / 2);
        a.translate(.5, 0, 0); b.translate(.5, 0, 0);
        const g = new THREE.BufferGeometry(), pos = [], uv = [], idx = []; let off = 0;
        [a, b].forEach(q => { const p = q.attributes.position.array, u = q.attributes.uv.array, ix = q.index.array; for (let i = 0; i < p.length; i++) pos.push(p[i]); for (let i = 0; i < u.length; i++) uv.push(u[i]); for (let i = 0; i < ix.length; i++) idx.push(ix[i] + off); off += p.length / 3; });
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
      })();
      const whorls = HQ ? 32 : 12, perW = HQ ? 16 : 8;
      const sprigs = new THREE.InstancedMesh(sprigG, needleM, whorls * perW * 4), o = new THREE.Object3D();
      let n = 0;
      const radiusAt = (y) => Math.max(.06, .62 * (1 - (y - BASE) / (TH - BASE)) + .04);
      for (let w = 0; w < whorls; w++) {
        const y = BASE + .05 + w / whorls * (TH - BASE - .2), R = radiusAt(y);
        for (let k = 0; k < perW; k++) {
          const a = k / perW * Math.PI * 2 + w * .7 + rand() * .3;
          for (let s = 0; s < 4; s++) {
            const len = R * (s === 0 ? 1.02 : .45 + rand() * .35), droop = -.18 - rand() * .25 + (s ? .1 : 0), off = s === 0 ? .04 : .25 + rand() * .45;
            const aa = a + (s ? (rand() - .5) * .9 : 0);
            o.position.set(Math.cos(aa) * R * off, y + (rand() - .5) * .07, Math.sin(aa) * R * off);
            o.rotation.set(rand() * Math.PI, -aa, droop, 'YZX'); o.scale.set(len, .45 + R * .45, .45 + R * .45);
            o.updateMatrix(); sprigs.setMatrixAt(n++, o.matrix);
          }
        }
      }
      sprigs.count = n; sprigs.castShadow = true; tree.add(sprigs);
      // гирлянда шамдары (спираль бойымен)
      const bulbsN = HQ ? 70 : 40, bulbG = new THREE.SphereGeometry(.013, 10, 8);
      const cols = [0xff3b30, 0x2ee06b, 0x3a7bff, 0xffc21a, 0xff5ad1];
      const bulbs = [];
      for (let i = 0; i < bulbsN; i++) {
        const t = i / bulbsN, y = BASE + .12 + t * (TH - BASE - .3), R = radiusAt(y) * .92, a = t * Math.PI * 2 * 6.5;
        const m = new THREE.MeshBasicMaterial({ color: cols[i % cols.length], toneMapped: false });
        const b = mesh(bulbG, m, Math.cos(a) * R, y, Math.sin(a) * R, tree); b.scale.y = 1.4; b.castShadow = false;
        bulbs.push({ m, base: new THREE.Color(cols[i % cols.length]), ph: rand() * 7, grp: i % 3 });
      }
      // сым
      const wirePts = []; for (let i = 0; i <= 260; i++) { const t = i / 260, y = BASE + .12 + t * (TH - BASE - .3), R = radiusAt(y) * .9, a = t * Math.PI * 2 * 6.5; wirePts.push(new THREE.Vector3(Math.cos(a) * R, y - .006, Math.sin(a) * R)); }
      mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePts), 600, .0022, 4, false), new THREE.MeshStandardMaterial({ color: 0x0d2a10, roughness: .6 }), 0, 0, 0, tree);
      const treeGlow = new THREE.PointLight(0xffc88a, .7, 3.2, 2); treeGlow.position.set(0, 1.0, .35); tree.add(treeGlow);
      updaters.push((dt, t) => {
        const phase = Math.floor(t / 1.6) % 3;
        bulbs.forEach(b => { const on = b.grp === phase ? .25 : 1; const f = on * (.85 + .15 * Math.sin(t * 6 + b.ph)); b.m.color.copy(b.base).multiplyScalar(f * 1.6); });
        treeGlow.intensity = .55 + .12 * Math.sin(t * 2.2);
      });
      // кеңестік шыны ойыншықтар
      const bauble = (r, color, stripe) => {
        const t = stripe ? canvasTex(128, 64, (c, w, h) => { c.fillStyle = stripe[0]; c.fillRect(0, 0, w, h); c.fillStyle = stripe[1]; c.fillRect(0, h * .42, w, h * .16); for (let x = 0; x < w; x += 16) { c.beginPath(); c.arc(x + 8, h * .3, 3, 0, 7); c.arc(x, h * .7, 3, 0, 7); c.fill(); } }, 1, 1) : null;
        return new THREE.MeshStandardMaterial({ color: t ? 0xffffff : color, map: t, metalness: .85, roughness: .12 });
      };
      const bm = [bauble(0, 0xc0141c), bauble(0, 0xd8a83a), bauble(0, 0xc9cdd4), bauble(0, 0x1f4fb0), bauble(0, 0x1e7a3c), bauble(0, 0, ['#b0101a', '#f1e3c0']), bauble(0, 0, ['#1a3f99', '#e8e8e8']), bauble(0, 0, ['#c99a2e', '#7a0c12'])];
      for (let i = 0; i < (HQ ? 34 : 20); i++) {
        const y = BASE + .2 + rand() * (TH - BASE - .5), R = radiusAt(y) * (.78 + rand() * .1), a = rand() * Math.PI * 2, r = .028 + rand() * .022;
        const g = new THREE.Group(); g.position.set(Math.cos(a) * R, y, Math.sin(a) * R); tree.add(g);
        mesh(new THREE.SphereGeometry(r, 24, 16), bm[i % bm.length], 0, -r, 0, g);
        mesh(new THREE.CylinderGeometry(r * .28, r * .28, r * .35, 12), new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 1, roughness: .3 }), 0, .002, 0, g);
      }
      // мұз сүңгілер
      const icicleM = phys({ color: 0xdfe9ff, metalness: .6, roughness: .05, clearcoat: 1 });
      for (let i = 0; i < 10; i++) { const y = BASE + .3 + rand() * (TH - BASE - .7), R = radiusAt(y) * .8, a = rand() * Math.PI * 2; const ic = mesh(new THREE.ConeGeometry(.012, .12, 8), icicleM, Math.cos(a) * R, y - .06, Math.sin(a) * R, tree); ic.rotation.x = Math.PI; }
      // мишура (күміс спираль, «түкті»)
      const tinsel = new THREE.MeshStandardMaterial({ color: 0xd8dde6, metalness: 1, roughness: .25 });
      const strandN = HQ ? 2200 : 900, strands = new THREE.InstancedMesh(new THREE.BoxGeometry(.0015, .03, .0015), tinsel, strandN), so = new THREE.Object3D();
      for (let i = 0; i < strandN; i++) {
        const t = i / strandN, y = BASE + .22 + t * (TH - BASE - .5), R = radiusAt(y) * .96 + .01, a = -t * Math.PI * 2 * 3.2 + 1.3;
        so.position.set(Math.cos(a) * R + (rand() - .5) * .02, y + (rand() - .5) * .02, Math.sin(a) * R + (rand() - .5) * .02);
        so.rotation.set(rand() * 7, rand() * 7, rand() * 7); so.updateMatrix(); strands.setMatrixAt(i, so.matrix);
      }
      tree.add(strands);
      // қызыл жұлдыз (ұшар бас)
      const st = new THREE.Shape(); for (let k = 0; k < 10; k++) { const a = Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? .035 : .085; k ? st.lineTo(Math.cos(a) * r, Math.sin(a) * r) : st.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      const starM = phys({ color: 0xc8101c, roughness: .12, clearcoat: 1, emissive: 0x7a0008, emissiveIntensity: .6 });
      const star = mesh(new THREE.ExtrudeGeometry(st, { depth: .02, bevelEnabled: true, bevelThickness: .008, bevelSize: .008, bevelSegments: 3 }), starM, 0, TH + .12, -.01, tree);
      mesh(new THREE.ConeGeometry(.018, .14, 12), new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 1, roughness: .25 }), 0, TH + .02, 0, tree);
      updaters.push((dt, t) => { star.rotation.y = Math.sin(t * .4) * .35; });
      // сыйлықтар
      [[.3, .05, .2, 0xb3121f, 0xe8c05a], [-.25, .07, .28, 0x1f4f9a, 0xe8e8e8], [.05, .045, .4, 0x2f7a3a, 0xc9a24a]].forEach(([x, hh, z, c1, c2], i) => {
        const s = .14 + i * .03;
        mesh(roundedBox(s, hh * 2, s, .006, 2), new THREE.MeshStandardMaterial({ color: c1, roughness: .55 }), x, hh, z, tree);
        mesh(new THREE.BoxGeometry(s + .004, hh * 2 + .004, .022), new THREE.MeshStandardMaterial({ color: c2, roughness: .4, metalness: .3 }), x, hh, z, tree);
        mesh(new THREE.BoxGeometry(.022, hh * 2 + .004, s + .004), new THREE.MeshStandardMaterial({ color: c2, roughness: .4, metalness: .3 }), x, hh, z, tree);
        const bow = mesh(new THREE.TorusGeometry(.025, .007, 8, 16), new THREE.MeshStandardMaterial({ color: c2, roughness: .4, metalness: .3 }), x, hh * 2 + .015, z, tree); bow.rotation.y = .7;
      });
      const trS = opts.treeScale || 1;
      colliders.push({ minX: 2.7 - .5 * trS, maxX: 2.7 + .5 * trS, minZ: 1.75 - .5 * trS, maxZ: 1.75 + .5 * trS });
    }

    return {
      group: root,
      colliders,
      update(dt, t) { for (const f of updaters) f(dt, t); },
      setScreenSource(v) { root.userData.setScreenSource && root.userData.setScreenSource(v); }
    };
  }

  global.createNostalgiaSet = createNostalgiaSet;
})(typeof window !== 'undefined' ? window : globalThis);
