// The drop box (USER-INPUT-01/02/03), rebuilt in 3D so it stays sharp and can animate.
// Two canvases: the box sits UNDER the dark overlay, the card flies ABOVE it.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export function createDropBox({ canvasBack, canvasFront, getScale, cardImg, stickerImg }) {
  const mk = (c) => {
    const r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.setClearColor(0x000000, 0);
    return r;
  };
  const rBack = mk(canvasBack), rFront = mk(canvasFront);
  let dirty = 3;                       // redraw only when something changed (saves the iPad's GPU)
  function resize() {
    for (const r of [rBack, rFront]) { r.setPixelRatio(Math.min(devicePixelRatio * getScale(), 2)); r.setSize(1194, 834, false); }
    dirty = 3;
  }
  resize();

  // camera fitted to the box position in the Figma frame
  const camera = new THREE.PerspectiveCamera(22, 1194 / 834, 0.1, 100);
  camera.position.set(-1.145, 0.443, 4.772);
  camera.lookAt(0.268, 0.646, -1.153);
  camera.updateMatrixWorld();

  /* ---------- box (back canvas) ---------- */
  const back = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(rBack);
  back.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight(0xffffff, 1.1); key.position.set(2.5, 3, 4); back.add(key);
  back.add(new THREE.AmbientLight(0xffffff, 0.25));

  const shell = new THREE.MeshStandardMaterial({ color: 0xc2c7d6, roughness: 0.38, metalness: 0.0 });
  const group = new THREE.Group(); back.add(group);
  const mainGeo = new RoundedBoxGeometry(1.0, 1.17, 0.95, 6, 0.06);
  const compGeo = new RoundedBoxGeometry(0.2, 0.62, 0.97, 6, 0.045);
  const main = new THREE.Mesh(mainGeo, shell); main.position.set(0, 0.585, 0); group.add(main);
  const comp = new THREE.Mesh(compGeo, shell); comp.position.set(-0.585, 0.31, 0.01); group.add(comp);
  const slot = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.004, 0.84), new THREE.MeshBasicMaterial({ color: 0x2a2010 }));
  slot.position.set(-0.6, 0.621, 0.01); group.add(slot);

  const loader = new THREE.TextureLoader();
  const stTex = loader.load(stickerImg, () => { dirty = 3; }); stTex.colorSpace = THREE.SRGBColorSpace; stTex.anisotropy = 8;
  const sticker = new THREE.Mesh(new THREE.PlaneGeometry(0.87, 0.627),
    new THREE.MeshBasicMaterial({ map: stTex, transparent: true, depthWrite: false }));
  sticker.position.set(0, 0.726, 0.4765); group.add(sticker);

  /* ---------- card (front canvas) + invisible copies of the box so the slot hides it ---------- */
  const front = new THREE.Scene();
  const fGroup = new THREE.Group(); front.add(fGroup);
  const occ = new THREE.MeshBasicMaterial({ colorWrite: false });
  const oMain = new THREE.Mesh(mainGeo, occ); oMain.position.copy(main.position); oMain.renderOrder = 0; fGroup.add(oMain);
  const oComp = new THREE.Mesh(compGeo, occ); oComp.position.copy(comp.position); oComp.renderOrder = 0; fGroup.add(oComp);
  const cTex = loader.load(cardImg, () => { dirty = 3; }); cTex.colorSpace = THREE.SRGBColorSpace; cTex.anisotropy = 8;
  const CW = 0.8, CH = 0.8 * 1200 / 1350;
  const card = new THREE.Mesh(new THREE.PlaneGeometry(CW, CH),
    new THREE.MeshBasicMaterial({ map: cTex, side: THREE.DoubleSide }));
  card.renderOrder = 1;
  const LOW = new THREE.Vector3(-0.6, 0.9 - CH / 2, 0.02), HIGH = new THREE.Vector3(-0.6, 1.23 - CH / 2, 0.02);
  const slotQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0));
  fGroup.add(card);

  // pose that makes the card fill the writing card on screen (651px wide, centred at 597.5,417.5)
  function screenPose() {
    const dir = new THREE.Vector3(597.5 / 1194 * 2 - 1, -(417.5 / 834 * 2 - 1), .5).unproject(camera).sub(camera.position).normalize();
    const visH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const dAxis = CW * 1194 / (651 * visH * camera.aspect);     // distance along the view axis
    const d = dAxis / dir.dot(fwd);
    return { pos: camera.position.clone().add(dir.multiplyScalar(d)), q: camera.quaternion.clone() };
  }

  /* ---------- animation ---------- */
  let anim = null, visible = false;
  const easeDrop = (t) => { // gentle drop with a small settle
    if (t < .7) { const k = t / .7; return 1 - Math.pow(1 - k, 3) * 1.0 - 0; }
    const k = (t - .7) / .3; return 1 + Math.sin(k * Math.PI) * 0.018 * (1 - k);
  };
  const ioe = (t) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  function setGroupY(y) { group.position.y = y; fGroup.position.y = y; }

  function reset() {
    setGroupY(3.2); card.visible = true;
    card.position.copy(LOW); card.quaternion.copy(slotQ);
    dirty = 3;
  }
  function drop(ms = 1400) {
    reset(); visible = true;
    return run(ms, (t) => setGroupY(3.2 * (1 - easeDrop(t))));
  }
  function rise(ms = 600) {
    return run(ms, (t) => card.position.lerpVectors(LOW, HIGH, t));
  }
  function flyOut(ms = 1600) {
    // card is moved out of the group into world space, then: up out of the slot → turn → to the middle
    const startW = card.getWorldPosition(new THREE.Vector3());
    const startQ = card.getWorldQuaternion(new THREE.Quaternion());
    fGroup.remove(card); front.add(card); card.position.copy(startW); card.quaternion.copy(startQ);
    const lift = startW.clone().add(new THREE.Vector3(0, 0.42, 0.12));
    const end = screenPose();
    const mid = lift.clone().lerp(end.pos, 0.45).add(new THREE.Vector3(-0.12, 0.08, 0));
    return run(ms, (t) => {
      const k = ioe(t);
      if (k < 0.3) card.position.lerpVectors(startW, lift, k / 0.3);
      else { // quadratic curve lift → mid → end
        const u = (k - 0.3) / 0.7, a = lift.clone().lerp(mid, u), b = mid.clone().lerp(end.pos, u);
        card.position.copy(a.lerp(b, u));
      }
      const r = Math.min(1, Math.max(0, (k - 0.15) / 0.85));
      card.quaternion.slerpQuaternions(startQ, end.q, r);
    }).then(() => { front.remove(card); fGroup.add(card); card.visible = false; });
  }
  function run(ms, step) {
    return new Promise((res) => { anim = { t0: performance.now(), ms, step, res }; });
  }
  function hide() { visible = false; anim = null; }

  function loop(now) {
    if (anim) {
      const t = Math.min(1, (now - anim.t0) / anim.ms);
      anim.step(t);
      if (t === 1) { const r = anim.res; anim = null; dirty = 3; r(); }
    }
    if (visible && (anim || dirty > 0)) { rBack.render(back, camera); rFront.render(front, camera); if (!anim) dirty--; }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  reset();
  return { drop, rise, flyOut, hide, resize, ready: Promise.resolve() };
}
