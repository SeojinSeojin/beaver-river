/** Procedural art: wood logs with distinct bark markings, matching HUD icons, and a chibi beaver fallback. */
import * as THREE from 'three';
import type { Wood } from './rules';

export const WOOD_INFO: { name: string; bark: string; mark: string; cap: string; ring: string; hint: string }[] = [
  { name: 'Birch', bark: '#f1ebdf', mark: '#3b332e', cap: '#f3dfa8', ring: '#d9bd78', hint: 'white bark, dark dashes' },
  { name: 'Oak', bark: '#8d6239', mark: '#55381f', cap: '#d8a868', ring: '#a87a44', hint: 'brown bark, long grooves' },
  { name: 'Cherry', bark: '#a8493f', mark: '#f2c9a6', cap: '#e8a58c', ring: '#c0705e', hint: 'red bark, pale rings' },
];

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Side texture: u wraps around the log, v runs along its length. */
function barkTexture(w: Wood): THREE.CanvasTexture {
  const info = WOOD_INFO[w];
  // deterministic jitter so every log of a wood looks the same
  let s = 17 + w * 101;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  return canvasTex(256, 128, (c) => {
    c.fillStyle = info.bark; c.fillRect(0, 0, 256, 128);
    if (w === 0) {
      // birch: short dark horizontal dashes scattered around
      c.fillStyle = info.mark;
      for (let i = 0; i < 26; i++) {
        const x = r() * 256, y = 6 + r() * 116, len = 14 + r() * 26;
        c.beginPath(); c.ellipse(x, y, len / 2, 2.6 + r() * 1.6, 0, 0, Math.PI * 2); c.fill();
      }
    } else if (w === 1) {
      // oak: long dark wavy grooves along the length and a knot
      c.strokeStyle = info.mark; c.lineWidth = 4;
      for (let i = 0; i < 12; i++) {
        const x0 = i * 21.3 + r() * 6;
        c.beginPath(); c.moveTo(x0, 0);
        for (let y = 0; y <= 128; y += 16) c.lineTo(x0 + Math.sin(y * 0.08 + i) * 4, y);
        c.stroke();
      }
      for (const kx of [60, 190]) {
        c.fillStyle = info.mark; c.beginPath(); c.ellipse(kx, 64, 12, 16, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#b48552'; c.beginPath(); c.ellipse(kx, 64, 6, 9, 0, 0, Math.PI * 2); c.fill();
      }
    } else {
      // cherry: glossy red with thin pale rings all the way around
      c.fillStyle = info.mark;
      for (let y = 14; y < 128; y += 22) c.fillRect(0, y, 256, 4);
      c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(0, 0, 256, 10);
    }
  });
}

function capTexture(w: Wood): THREE.CanvasTexture {
  const info = WOOD_INFO[w];
  return canvasTex(64, 64, (c) => {
    c.fillStyle = info.bark; c.fillRect(0, 0, 64, 64);
    c.fillStyle = info.cap; c.beginPath(); c.arc(32, 32, 27, 0, Math.PI * 2); c.fill();
    c.strokeStyle = info.ring; c.lineWidth = 2;
    for (const rr of [8, 15, 22]) { c.beginPath(); c.arc(32, 32, rr, 0, Math.PI * 2); c.stroke(); }
    c.fillStyle = info.ring; c.beginPath(); c.arc(32, 32, 3, 0, Math.PI * 2); c.fill();
  });
}

let mats: THREE.MeshStandardMaterial[][] | null = null;
function woodMats(): THREE.MeshStandardMaterial[][] {
  if (!mats) mats = ([0, 1, 2] as Wood[]).map((w) => {
    const side = new THREE.MeshStandardMaterial({ map: barkTexture(w), roughness: w === 2 ? 0.6 : 0.85 });
    const cap = new THREE.MeshStandardMaterial({ map: capTexture(w), roughness: 0.85 });
    return [side, cap, cap];
  });
  return mats;
}

export const LOG_LEN = 0.74;
export const LOG_R = 0.17;
const logGeo = new THREE.CylinderGeometry(LOG_R, LOG_R, LOG_LEN, 18, 1);
logGeo.rotateX(Math.PI / 2); // axis along +Z
const stubGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.12, 8);

/** A log lying along local +Z. Returns the outer group (position/heading) with the bobbing mesh inside. */
export function buildLog(w: Wood): { root: THREE.Group; body: THREE.Group } {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const m = new THREE.Mesh(logGeo, woodMats()[w]);
  m.castShadow = true;
  body.add(m);
  // a little branch stub makes the logs read as logs, not tubes
  const stub = new THREE.Mesh(stubGeo, woodMats()[w][0]);
  stub.position.set(0.05, LOG_R * 0.9, 0.12);
  stub.rotation.set(0, 0, -0.5);
  body.add(stub);
  root.add(body);
  return { root, body };
}

/** HUD icon: a short log with the same markings and colours as the 3D logs. */
export function woodIcon(w: Wood | null): string {
  if (w === null) {
    return '<svg viewBox="0 0 48 32" aria-hidden="true"><path d="M6 13q5-5 10 0t10 0 10 0 6-2M6 21q5-5 10 0t10 0 10 0 6-2" stroke="#6fa8c8" stroke-width="3" fill="none" stroke-linecap="round"/></svg>';
  }
  const i = WOOD_INFO[w];
  let marks = '';
  if (w === 0) marks = '<rect x="12" y="11" width="7" height="2.6" rx="1.3"/><rect x="24" y="18" width="9" height="2.6" rx="1.3"/><rect x="15" y="21" width="5" height="2.4" rx="1.2"/><rect x="28" y="10" width="5" height="2.4" rx="1.2"/>';
  if (w === 1) marks = '<path d="M8 12h30M8 16h30M8 20h30" stroke="' + i.mark + '" stroke-width="1.8" fill="none"/><ellipse cx="22" cy="16" rx="3" ry="2.4"/>';
  if (w === 2) marks = '<rect x="14" y="8" width="2.4" height="16"/><rect x="22" y="8" width="2.4" height="16"/><rect x="30" y="8" width="2.4" height="16"/>';
  return `<svg viewBox="0 0 48 32" aria-hidden="true"><rect x="5" y="7" width="36" height="18" rx="5" fill="${i.bark}" stroke="#5a4130" stroke-width="1.6"/><g fill="${i.mark}">${marks}</g><ellipse cx="40" cy="16" rx="5" ry="9" fill="${i.cap}" stroke="#5a4130" stroke-width="1.6"/><ellipse cx="40" cy="16" rx="2" ry="4" fill="none" stroke="${i.ring}" stroke-width="1.4"/></svg>`;
}

/** Procedural chibi beaver (used if the GLB fails to load). Faces +Z. */
export function buildBeaver(): THREE.Group {
  const m = (c: string, r = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const fur = m('#8a5a36'), face = m('#c99a6e'), dark = new THREE.MeshBasicMaterial({ color: '#2b1e18' });
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), fur);
  body.scale.set(1, 1.1, 0.95); body.position.y = 0.4; body.castShadow = true; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), fur);
  head.position.set(0, 0.92, 0.05); head.castShadow = true; g.add(head);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), face);
  muzzle.position.set(0, 0.84, 0.27); muzzle.scale.set(1.3, 0.8, 0.8); g.add(muzzle);
  const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.03), m('#fff8e8', 0.6));
  teeth.position.set(0, 0.76, 0.38); g.add(teeth);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), dark);
  nose.position.set(0, 0.89, 0.39); g.add(nose);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), dark);
    eye.position.set(s * 0.11, 0.99, 0.26); g.add(eye);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), fur);
    ear.position.set(s * 0.22, 1.13, 0); g.add(ear);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), face);
    foot.position.set(s * 0.17, 0.05, 0.2); foot.scale.set(1, 0.5, 1.4); g.add(foot);
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.5), m('#5a3d2a', 0.8));
  tail.position.set(0, 0.06, -0.45); tail.rotation.x = -0.2; g.add(tail);
  return g;
}
