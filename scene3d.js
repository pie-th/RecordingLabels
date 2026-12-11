// 3D "other stories" floor — loaded only when that screen opens.
import * as THREE from "three";
THREE.Cache.enabled = true;   // many cards share the same picture

export function createScene({ canvas, cards: CARDS, onFloatChange, onStory, getScale, getView }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0xc7d9ac);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1194 / 834, 0.1, 100);
  camera.position.set(0, 5.6, 6.7);
  camera.lookAt(0, 0.95, -0.5);
  camera.updateMatrixWorld();

  // the canvas fills the whole screen; the 1194×834 design frame keeps exactly the same view
  function resize() {
    const v = getView();
    renderer.setPixelRatio(Math.min(devicePixelRatio * getScale(), 3));
    renderer.setSize(Math.round(v.W), Math.round(v.H), false);
    camera.setViewOffset(1194, 834, -v.ox, -v.oy, v.W, v.H);
    camera.updateProjectionMatrix();
  }
  const toNdc = (sx, sy) => { const v = getView(); return new THREE.Vector2((sx + v.ox) / v.W * 2 - 1, -((sy + v.oy) / v.H * 2 - 1)); };
  resize();

  const W = 1.35, H = 1.2, D = 0.022;
  const geo = new THREE.BoxGeometry(W, H, D);
  const loader = new THREE.TextureLoader();
  const ray = new THREE.Raycaster();
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  // design-pixel point on screen → point on the floor
  function floorAt(sx, sy) {
    ray.setFromCamera(toNdc(sx, sy), camera);
    const p = new THREE.Vector3(); ray.ray.intersectPlane(floor, p); return p;
  }

  const cards = CARDS.map((c, i) => {
    const tex = loader.load(c.img); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const mats = [0x2b2312, 0x2b2312, 0x2b2312, 0x2b2312, null, 0x3d321c].map(col =>
      col === null ? new THREE.MeshBasicMaterial({ map: tex, transparent: true })
                   : new THREE.MeshBasicMaterial({ color: col, transparent: true }));
    const m = new THREE.Mesh(geo, mats);
    const p = floorAt(c.x, c.y);
    const restY = D / 2 + c.layer * 0.003;
    m.userData = {
      id: c.id, i, mats, yaw: c.yaw,
      rest: new THREE.Vector3(p.x, restY, p.z),
      restQ: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, c.yaw, 0, "YXZ")),
    };
    m.visible = false;
    scene.add(m); return m;
  });
  const setOpacity = (c, o) => c.userData.mats.forEach(m => { m.opacity = o; m.transparent = o < 1; m.depthWrite = o >= 1; });

  /* ---------- the fall: cards drop from above and land flat on the floor ---------- */
  let falling = false, floatCard = null;
  function startFall() {
    clearFloat(true); falling = true;
    const t0 = performance.now();
    const order = cards.map((c, i) => i).sort(() => Math.random() - .5);
    order.forEach((ci, n) => {
      const c = cards[ci], u = c.userData;
      u.tw = null; c.visible = true; setOpacity(c, 1);
      const from = new THREE.Vector3(u.rest.x + (Math.random() - .5) * 1.4, 6.5 + Math.random() * 2.5, u.rest.z - .6 + Math.random() * 1.2);
      const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler((Math.random() - .5) * 2.4, Math.random() * 6.28, (Math.random() - .5) * 2.4));
      u.fall = { t0: t0 + n * (3200 / cards.length) + Math.random() * 160, dur: 1150 + Math.random() * 450, from, q0 };
      c.position.copy(from); c.quaternion.copy(q0);
    });
    setTimeout(() => { falling = false; }, 5000);   // clickable after 5s, as in Figma
  }
  function animFall(now) {
    for (const c of cards) {
      const f = c.userData.fall; if (!f) continue;
      let t = (now - f.t0) / f.dur; if (t < 0) continue; if (t > 1) t = 1;
      const u = c.userData;
      // gravity-like drop, then a small soft bounce
      let y;
      if (t < .78) { const k = t / .78; y = f.from.y + (u.rest.y - f.from.y) * k * k; }
      else { const k = (t - .78) / .22; y = u.rest.y + Math.sin(k * Math.PI) * .06 * (1 - k); }
      const h = Math.min(1, t / .78), e = 1 - Math.pow(1 - h, 2);
      c.position.set(f.from.x + (u.rest.x - f.from.x) * e, y, f.from.z + (u.rest.z - f.from.z) * e);
      c.quaternion.slerpQuaternions(f.q0, u.restQ, 1 - Math.pow(1 - Math.min(1, t / .82), 2.4));
      if (t === 1) { u.fall = null; c.position.copy(u.rest); c.quaternion.copy(u.restQ); }
    }
  }

  /* ---------- float a card up to the middle ---------- */
  function floatTarget() { // centre at design (596,309), 313px wide, facing the camera
    const n = toNdc(596, 309);
    const dir = new THREE.Vector3(n.x, n.y, .5).unproject(camera).sub(camera.position).normalize();
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const visH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = (W * 1194 / (313 * visH * (1194 / 834))) / dir.dot(fwd);
    return { pos: camera.position.clone().add(dir.multiplyScalar(d)), q: camera.quaternion.clone() };
  }
  const ioe = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  function tween(c, toP, toQ, ms, done) {
    c.userData.tw = { t0: performance.now(), ms, fromP: c.position.clone(), fromQ: c.quaternion.clone(), toP: toP.clone(), toQ: toQ.clone(), done };
  }
  function animTweens(now) {
    for (const c of cards) {
      const w = c.userData.tw; if (!w) continue;
      const t = Math.min(1, (now - w.t0) / w.ms), k = ioe(t);
      c.position.lerpVectors(w.fromP, w.toP, k); c.quaternion.slerpQuaternions(w.fromQ, w.toQ, k);
      if (t === 1) { c.userData.tw = null; w.done && w.done(); }
    }
  }
  function backToFloor(c, instant) {
    const u = c.userData;
    if (instant) { u.tw = null; c.position.copy(u.rest); c.quaternion.copy(u.restQ); return; }
    tween(c, u.rest, u.restQ, 800);
  }
  function floatUp(c) { floatCard = c; const f = floatTarget(); tween(c, f.pos, f.q, 800); onFloatChange(true); }
  function clearFloat(instant) { if (floatCard) { backToFloor(floatCard, instant); floatCard = null; } onFloatChange(false); }
  function step(dir) {
    if (!floatCard) return;
    const order = [...cards].sort((a, b) => a.userData.rest.x - b.userData.rest.x);
    const old = floatCard, f = floatTarget();
    const side = f.pos.clone().add(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(-dir * 7));
    tween(old, side, f.q, 1250, () => backToFloor(old, true));
    const nxt = order[(order.indexOf(old) + dir + order.length) % order.length];
    floatCard = nxt; tween(nxt, f.pos, f.q, 1250);
  }

  /* ---------- pointer: tap a card, drag the floating card down ---------- */
  let down = null;
  const ndc = e => { const r = canvas.getBoundingClientRect(); return new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); };
  canvas.addEventListener("pointerdown", e => {
    if (falling) return;
    ray.setFromCamera(ndc(e), camera);
    const hit = ray.intersectObjects(cards.filter(c => c.visible))[0];
    down = { x: e.clientX, y: e.clientY, card: hit ? hit.object : null, p0: hit && hit.object === floatCard ? floatCard.position.clone() : null };
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  });
  canvas.addEventListener("pointermove", e => {
    if (!down || !down.p0 || floatCard.userData.tw) return;
    const dy = Math.max(0, (e.clientY - down.y) / getScale());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    floatCard.position.copy(down.p0).addScaledVector(up, -dy * .004);
  });
  const endPointer = e => {
    if (!down) return;
    const s = getScale(), dx = (e.clientX - down.x) / s, dy = (e.clientY - down.y) / s, c = down.card, p0 = down.p0; down = null;
    if (p0 && dy > 60) { slideToListen(); return; }
    if (p0) { const f = floatTarget(); tween(floatCard, f.pos, f.q, 400); return; }
    if (Math.hypot(dx, dy) < 12 && c && c !== floatCard) { if (floatCard) backToFloor(floatCard); floatUp(c); }
  };
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", () => { down = null; });

  function slideToListen() {
    const c = floatCard, f = floatTarget();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    onFloatChange(false);
    tween(c, f.pos.clone().addScaledVector(up, -3.2), f.q, 800, () => {
      floatCard = null; c.visible = false; backToFloor(c, true);
      onStory(c.userData.id);
    });
  }

  let active = false;
  function loop(now) {
    if (active) { animFall(now); animTweens(now); renderer.render(scene, camera); }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  return {
    start() { active = true; startFall(); },
    stop() { active = false; clearFloat(true); },
    step, resize,
  };
}
