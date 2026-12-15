import '@fontsource/fredoka/400.css';
import '@fontsource/fredoka/600.css';
import './engine/styles.css';
import './game/game.css';
import * as THREE from 'three';
import { Stage } from './engine/stage';
import { Shell } from './engine/ui';
import { Tweens, ease } from './engine/tween';
import { Particles } from './engine/particles';
import { runLoop, exposeTestHook, urlSeed } from './engine/loop';
import { randomSeed } from './engine/rng';
import { audio } from './engine/audio';
import { modelInstance, assetUrl } from './engine/models';
import { Game, NODES, BAYS, JUNCTIONS, DEFAULT_CONFIG, type TurnEvent, type Wood } from './game/rules';
import { buildLog, buildBeaver, woodIcon, WOOD_INFO, LOG_R } from './game/art';
import { lookahead } from './game/bots';

const CFG = DEFAULT_CONFIG;
const WATER_Y = 0.03;
const LOG_Y = WATER_Y + LOG_R * 0.55;

// ------------------------------------------------------------------ shell & HUD
const shell = new Shell({ title: 'Beaver River', ns: 'beaver-river' });
shell.stat('score', 'Score', 0);
shell.stat('turn', 'Turn', 0);
shell.stat('clears', 'Clears', 0);
shell.stat('best', 'Best', shell.store.get('best', 0));

const dock = document.createElement('div');
dock.className = 'dock';
dock.innerHTML = `
  <div class="panel next" aria-label="Next logs"><span class="lbl">Next</span><div class="nx" id="next0"></div><div class="nx" id="next1"></div></div>
  <div class="panel wait" id="wait"><span class="lbl">Waiting</span><b id="wait-n">0/${CFG.bufferCap}</b></div>
  <button class="btn primary" id="btn-advance" aria-label="Advance the river one step (Space)">Advance<kbd>Space</kbd></button>`;
shell.root.appendChild(dock);
const labelLayer = document.createElement('div');
labelLayer.className = 'labels';
shell.root.insertBefore(labelLayer, shell.root.firstChild);
const popLayer = document.createElement('div');
popLayer.className = 'pops';
shell.root.appendChild(popLayer);
const credit = document.createElement('div');
credit.className = 'credit';
credit.innerHTML = 'Beaver model: Poly by Google (CC-BY 3.0) via poly.pizza · Nature props: Kenney (CC0)';
shell.root.appendChild(credit);
const advanceBtn = document.getElementById('btn-advance') as HTMLButtonElement;

// ------------------------------------------------------------------ stage
const stage = new Stage(document.getElementById('app')!, { background: '#e9e4d2', pitch: 50, sunIntensity: 2.1, hemiIntensity: 1.55, shadowSize: 10 });
const insetsFor = () => {
  stage.insets.bottom = dock.getBoundingClientRect().height + 22;
  stage.insets.left = stage.insets.right = 10;
};
insetsFor();
stage.onResize(() => insetsFor());
const focusFor = () => {
  const portrait = window.innerWidth < window.innerHeight * 0.8;
  const hx = portrait ? 4.1 : 5.1;
  stage.focus.set(new THREE.Vector3(-hx, 0, -7.6), new THREE.Vector3(hx, 0.8, 6.1));
};
focusFor();
stage.onResize(() => focusFor());
stage.resize();
const tweens = new Tweens();
const fx = new Particles(stage.scene);
const applyMotion = (r: boolean) => { tweens.reduced = r; fx.reduced = r; };
applyMotion(shell.reducedMotion);
shell.onMotionChange = applyMotion;

// ------------------------------------------------------------------ geometry helpers
const V = (x: number, z: number, y = 0) => new THREE.Vector3(x, y, z);
const P = (n: number) => V(NODES[n].x, NODES[n].z);
const BP = (b: number) => V(BAYS[b].x, BAYS[b].z);
const SPAWN = V(0, -8.4);
const BUF = (i: number) => V(0, -5.75 - i * 0.95);
const SLOT = (b: number, i: number) => V(BAYS[b].x, BAYS[b].z + 0.5 - i * 0.38);
const heading = (d: THREE.Vector3) => Math.atan2(d.x, d.z);
/** Flow heading of logs resting on each node (average of incoming channels). */
const NODE_HEAD = NODES.map((n) => {
  const preds = NODES.filter((m) => m.next.includes(n.id));
  if (!preds.length) return 0;
  const d = new THREE.Vector3();
  for (const m of preds) d.add(P(n.id).sub(P(m.id)).normalize());
  return heading(d);
});
const mat = (c: string, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });

// ------------------------------------------------------------------ static diorama
const grass = mat('#a8c787', 1), dirt = mat('#9b7752', 1);
const ground = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.9, 14.9), [dirt, dirt, grass, dirt, dirt, dirt]);
ground.position.set(0, -0.45, -1.0);
ground.receiveShadow = true;
stage.scene.add(ground);
const table = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), mat('#ddd5bf', 1));
table.rotation.x = -Math.PI / 2; table.position.y = -0.9; table.receiveShadow = true;
stage.scene.add(table);

const sandM = mat('#d9c79b', 1);
const waterM = new THREE.MeshStandardMaterial({ color: '#7db7d3', roughness: 0.45, metalness: 0 });
const deepM = new THREE.MeshStandardMaterial({ color: '#6aa6c6', roughness: 0.5 });
/** A flat strip from a to b (PlaneGeometry's length runs along Z after the tilt, then the group heads along a→b). */
function strip(a: THREE.Vector3, b: THREE.Vector3, w: number, y: number, m: THREE.Material): void {
  const d = b.clone().sub(a);
  const s = new THREE.Mesh(new THREE.PlaneGeometry(w, d.length()), m);
  s.rotation.x = -Math.PI / 2;
  s.receiveShadow = true;
  const g = new THREE.Group();
  g.add(s);
  g.position.copy(a).add(b).multiplyScalar(0.5).setY(y);
  g.rotation.y = heading(d);
  stage.scene.add(g);
}
function disc(p: THREE.Vector3, r: number, y: number, m: THREE.Material): void {
  const c = new THREE.Mesh(new THREE.CircleGeometry(r, 28), m);
  c.rotation.x = -Math.PI / 2; c.position.copy(p).setY(y); c.receiveShadow = true;
  stage.scene.add(c);
}
interface Edge { a: THREE.Vector3; b: THREE.Vector3 }
const edges: Edge[] = [{ a: V(0, -8.45), b: P(0) }];
for (const n of NODES) for (const t of n.next) edges.push({ a: P(n.id), b: t < 0 ? BP(-1 - t).add(V(0, -0.55)) : P(t) });
for (const e of edges) { strip(e.a, e.b, 1.3, 0.008, sandM); strip(e.a, e.b, 0.98, WATER_Y, waterM); }
for (const n of NODES) { disc(P(n.id), 0.65, 0.008, sandM); disc(P(n.id), 0.49, WATER_Y, waterM); }

// flowing ripple flecks along each channel
const flecks: { m: THREE.Mesh; e: Edge; off: number; len: number }[] = [];
const fleckGeo = new THREE.PlaneGeometry(0.07, 0.32);
for (const e of edges) {
  const len = e.a.distanceTo(e.b);
  for (let k = 0; k < Math.max(1, Math.round(len / 0.9)); k++) for (const side of [-0.24, 0.22]) {
    const m = new THREE.Mesh(fleckGeo, new THREE.MeshBasicMaterial({ color: '#e9f6fb', transparent: true, opacity: 0.5, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    const g = new THREE.Group();
    g.add(m); m.position.x = side;
    g.rotation.y = heading(e.b.clone().sub(e.a));
    stage.scene.add(g);
    flecks.push({ m: g as unknown as THREE.Mesh, e, off: (k * 0.37 + (side > 0 ? 0.5 : 0) + Math.abs(e.a.x) * 0.13) % 1, len });
  }
}

// bays: log pens with fences, slot cradles, a mouth gate
const woodM = mat('#a87b4f'), woodDark = mat('#7d5636'), cradleM = new THREE.MeshStandardMaterial({ color: '#cfe6ef', roughness: 0.6, transparent: true, opacity: 0.55 });
interface BayView { rails: THREE.MeshStandardMaterial; gate: THREE.Group; gateOpen: number; label: HTMLDivElement; beaver: THREE.Group; beaverHop: number; beaverSpin: number; dam: THREE.Group; damCount: number; workPhase: number }
const bayViews: BayView[] = BAYS.map((bay, b) => {
  const c = BP(b);
  const floorSand = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 1.95), sandM);
  floorSand.rotation.x = -Math.PI / 2; floorSand.position.copy(c).setY(0.009); floorSand.receiveShadow = true;
  const floorW = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.7), deepM);
  floorW.rotation.x = -Math.PI / 2; floorW.position.copy(c).setY(WATER_Y + 0.001); floorW.receiveShadow = true;
  stage.scene.add(floorSand, floorW);
  for (let i = 0; i < CFG.bayCap; i++) {
    const cr = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.3), cradleM);
    cr.rotation.x = -Math.PI / 2; cr.position.copy(SLOT(b, i)).setY(WATER_Y + 0.004);
    stage.scene.add(cr);
  }
  const rails = mat('#a87b4f');
  const postGeo = new THREE.CylinderGeometry(0.07, 0.08, 0.42, 8);
  const posts: [number, number][] = [[-0.95, -0.85], [-0.95, 0], [-0.95, 0.9], [0, 0.9], [0.95, 0.9], [0.95, 0], [0.95, -0.85]];
  for (const [x, z] of posts) {
    const p = new THREE.Mesh(postGeo, woodDark);
    p.position.set(c.x + x, z > 0.5 ? 0.1 : 0.21, c.z + z); p.castShadow = true;
    stage.scene.add(p);
  }
  const railGeoZ = new THREE.BoxGeometry(0.07, 0.08, 1.85), railGeoX = new THREE.BoxGeometry(1.95, 0.08, 0.07);
  for (const y of [0.16, 0.34]) {
    for (const x of [-0.95, 0.95]) { const r = new THREE.Mesh(railGeoZ, rails); r.position.set(c.x + x, y, c.z + 0.02); r.castShadow = true; stage.scene.add(r); }
  }
  // a single low front rail so the logs inside stay visible from the camera
  const front = new THREE.Mesh(railGeoX, rails); front.position.set(c.x, 0.13, c.z + 0.9); front.castShadow = true; stage.scene.add(front);
  // mouth gate: hinged on the left post, swings across the mouth while the beaver hauls
  const gate = new THREE.Group();
  gate.position.set(c.x - 0.92, 0.02, c.z - 0.85);
  const plank = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.26, 0.08), woodM);
  plank.position.set(0.92, 0.17, 0); plank.castShadow = true;
  gate.add(plank);
  stage.scene.add(gate);
  const label = document.createElement('div');
  label.className = 'baylabel';
  label.id = `bay-${b}`;
  labelLayer.appendChild(label);
  const beaver = new THREE.Group();
  beaver.position.set(c.x - 0.3, 0, c.z + 1.72);
  stage.scene.add(beaver);
  const dam = new THREE.Group();
  dam.position.set(c.x + 0.7, 0, c.z + 1.66);
  stage.scene.add(dam);
  void bay;
  return { rails, gate, gateOpen: 1, label, beaver, beaverHop: 0, beaverSpin: 0, dam, damCount: 0, workPhase: 0 };
});

// junctions: two swinging sluice gates each (one closed across its branch), a ring and a flow arrow
interface GateView { pivot: THREE.Group; closedAng: number; openAng: number; cur: number; band: THREE.MeshStandardMaterial }
interface JunctionView { gates: GateView[]; arrow: THREE.Group; arrowAng: number[]; arrowCur: number; ring: THREE.Mesh; badge: HTMLDivElement; pulse: number }
const arrowShape = new THREE.Shape();
arrowShape.moveTo(0, 0.3); arrowShape.lineTo(0.24, 0.02); arrowShape.lineTo(0.1, 0.02); arrowShape.lineTo(0.1, -0.22);
arrowShape.lineTo(-0.1, -0.22); arrowShape.lineTo(-0.1, 0.02); arrowShape.lineTo(-0.24, 0.02); arrowShape.lineTo(0, 0.3);
const arrowGeo = new THREE.ShapeGeometry(arrowShape);
const arrowM = new THREE.MeshStandardMaterial({ color: '#fff4d6', roughness: 0.7, emissive: '#5a4a20', emissiveIntensity: 0.15 });
const junctionViews: JunctionView[] = JUNCTIONS.map((node, j) => {
  const c = P(node);
  const dirs = NODES[node].next.map((t) => (t < 0 ? BP(-1 - t) : P(t)).sub(c).normalize());
  const gates = dirs.map((d, k) => {
    const other = dirs[1 - k];
    let perp = V(-d.z, d.x);
    if (perp.dot(other) > 0) perp = perp.negate(); // hinge on the outer bank
    const at = c.clone().addScaledVector(d, 0.86);
    const pivot = new THREE.Group();
    pivot.position.copy(at).addScaledVector(perp, 0.52);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.55, 8), woodDark);
    post.position.y = 0.27; post.castShadow = true;
    pivot.add(post);
    const swing = new THREE.Group();
    const plank = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.24, 0.08), woodM);
    plank.position.set(0.52, 0.17, 0); plank.castShadow = true;
    const bandM = mat('#7d5636');
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.1), bandM);
    band.position.set(0.82, 0.17, 0);
    swing.add(plank, band);
    pivot.add(swing);
    stage.scene.add(pivot);
    const across = perp.clone().negate(); // closed: plank spans the channel
    const along = d.clone();              // open: folded against the bank, pointing downstream
    const ang = (v: THREE.Vector3) => Math.atan2(-v.z, v.x);
    return { pivot: swing as THREE.Group, closedAng: ang(across), openAng: ang(along), cur: ang(along), band: bandM };
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.64, 36), new THREE.MeshBasicMaterial({ color: '#fff4d6', transparent: true, opacity: 0.75, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.copy(c).setY(WATER_Y + 0.01);
  stage.scene.add(ring);
  const arrow = new THREE.Group();
  const am = new THREE.Mesh(arrowGeo, arrowM);
  am.rotation.x = -Math.PI / 2; am.position.set(0, 0, 0.6);
  am.rotation.z = Math.PI; // point along +Z of the group
  arrow.add(am);
  arrow.position.copy(c).setY(WATER_Y + 0.02);
  stage.scene.add(arrow);
  const badge = document.createElement('div');
  badge.className = 'jbadge';
  badge.textContent = String(j + 1);
  labelLayer.appendChild(badge);
  return { gates, arrow, arrowAng: dirs.map(heading), arrowCur: heading(dirs[0]), ring, badge, pulse: 0 };
});

// inlet: a wooden flume and two waiting posts per buffer slot
const flume = new THREE.Group();
for (const x of [-0.6, 0.6]) {
  const side = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 3.2), woodM);
  side.position.set(x, 0.12, -6.6); side.castShadow = true;
  flume.add(side);
}
stage.scene.add(flume);
const bufPosts: THREE.MeshStandardMaterial[] = [];
for (let i = 0; i < CFG.bufferCap; i++) {
  const m = mat('#7d5636');
  bufPosts.push(m);
  for (const x of [-0.68, 0.68]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.6, 8), m);
    p.position.copy(BUF(i)).setX(x).setY(0.3); p.castShadow = true;
    stage.scene.add(p);
  }
}

// decor (Kenney Nature Kit, CC0) away from the channels
const FOLIAGE: Record<string, string> = { grass: '#7fa863', leafsDark: '#5b8a57', leafs: '#6f9d5a' };
const DECOR: [string, number, number, number, number?][] = [
  ['tree_pineRoundA', -4.1, -6.9, 1.9], ['tree_oak_fall', 4.0, -6.6, 1.9], ['tree_fat_fall', -3.6, -4.2, 1.4], ['tree_pineRoundA', 3.7, -3.9, 1.6],
  ['plant_bush', -1.7, -6.8, 0.6], ['plant_bushSmall', 1.8, -7.3, 0.45], ['plant_bush', 2.0, -5.2, 0.6], ['flower_yellowA', -1.5, -5.3, 0.35],
  ['flower_purpleA', 1.4, -4.4, 0.3], ['stump_old', -1.6, -3.9, 0.45], ['mushroom_red', 1.95, -3.35, 0.3],
  ['rock_smallA', 0, -0.5, 0.35], ['flower_redA', -0.45, -0.25, 0.3], ['flower_yellowA', 0.5, -0.7, 0.3], ['grass_large', 0.2, 0.0, 0.4],
  ['plant_bushSmall', -4.45, -1.4, 0.45], ['flower_purpleA', 4.45, -1.2, 0.3], ['grass_large', -4.5, 1.6, 0.4], ['rock_smallA', 4.45, 1.9, 0.3],
  ['flower_yellowA', -1.55, 2.2, 0.3], ['flower_redA', 1.5, 2.4, 0.3], ['log_stack', 4.45, 4.9, 0.55, 0.4], ['plant_bushSmall', -4.5, 4.8, 0.45],
];
for (const [name, x, z, size, rot] of DECOR) {
  modelInstance(assetUrl(`nature/${name}.glb`), size, 'y').then((m) => {
    m.position.set(x, 0, z); m.rotation.y = rot ?? (x * 1.7 + z) % 6.28;
    // Kenney's mint foliage is recoloured to sit with the muted grass
    m.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const mm of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[]) {
        const tint = FOLIAGE[mm.name];
        if (tint) mm.color.set(tint);
      }
    });
    stage.scene.add(m);
  }).catch(() => {});
}

// beavers (Poly by Google GLB, CC-BY 3.0); procedural fallback if it cannot load
const BEAVER_YAW = Math.PI / 2;
const beaverModel: Promise<() => THREE.Object3D> = modelInstance(assetUrl('beaver.glb'), 1.3, 'max')
  .then((m) => () => { const c = m.clone(true); return c; })
  .catch(() => () => { const b = buildBeaver(); b.scale.setScalar(0.85); return b; });
void beaverModel.then((make) => bayViews.forEach((v) => {
  const m = make();
  m.rotation.y = BEAVER_YAW;
  v.beaver.add(m);
}));

// dam pieces: a little pile next to each beaver grows with every clear
const damGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.46, 9);
damGeo.rotateZ(Math.PI / 2);
const damM = mat('#e9e1d0');
function damSpot(k: number): THREE.Vector3 {
  const rows = [3, 2, 1];
  let r = 0, i = k % 6;
  while (i >= rows[r]) { i -= rows[r]; r++; }
  const pile = Math.floor(k / 6);
  return V((i - (rows[r] - 1) / 2) * 0.18 + (pile % 2) * 0.05, 0.085 + r * 0.15 + Math.floor(pile / 1) * 0.44, (pile % 2) * -0.06);
}
function addDamPiece(v: BayView, wood: Wood, animate: boolean): void {
  const m = new THREE.Mesh(damGeo, wood === 0 ? damM : new THREE.MeshStandardMaterial({ color: WOOD_INFO[wood].bark, roughness: 0.85 }));
  m.position.copy(damSpot(v.damCount)); m.castShadow = true;
  v.damCount++;
  v.dam.add(m);
  if (animate) { m.scale.setScalar(0.01); void tweens.add(0.45, (k) => m.scale.setScalar(Math.max(0.01, k)), { ease: ease.outBack }); }
}

// ------------------------------------------------------------------ logs
interface LogView { root: THREE.Group; body: THREE.Group; wood: Wood; phase: number; head: number; blocked: boolean }
const logs = new Map<number, LogView>();
const blockMarkM = new THREE.MeshBasicMaterial({ color: '#e0745f', transparent: true, opacity: 0.85, depthWrite: false });
const blockMarkGeo = new THREE.RingGeometry(0.42, 0.5, 28);

function logView(id: number, wood: Wood, at: THREE.Vector3, head: number): LogView {
  let v = logs.get(id);
  if (!v) {
    const { root, body } = buildLog(wood);
    const mark = new THREE.Mesh(blockMarkGeo, blockMarkM);
    mark.rotation.x = -Math.PI / 2; mark.position.y = -LOG_Y + WATER_Y + 0.012; mark.name = 'mark'; mark.visible = false;
    root.add(mark);
    stage.scene.add(root);
    v = { root, body, wood, phase: (id * 1.37) % 6.28, head, blocked: false };
    logs.set(id, v);
  }
  v.root.position.copy(at).setY(LOG_Y);
  v.head = head; v.root.rotation.y = head;
  return v;
}
function dropLog(id: number): void {
  const v = logs.get(id);
  if (v) { stage.scene.remove(v.root); logs.delete(id); }
}

/** Where every log should rest for the current game state. */
function layout(): Map<number, { p: THREE.Vector3; h: number; wood: Wood }> {
  const out = new Map<number, { p: THREE.Vector3; h: number; wood: Wood }>();
  game.river.forEach((l, n) => { if (l) out.set(l.id, { p: P(n), h: NODE_HEAD[n], wood: l.wood }); });
  game.bays.forEach((b, i) => b.logs.forEach((l, s) => out.set(l.id, { p: SLOT(i, s), h: Math.PI / 2, wood: l.wood })));
  game.buffer.forEach((l, i) => out.set(l.id, { p: BUF(i), h: 0, wood: l.wood }));
  return out;
}
function snapAll(): void {
  const lay = layout();
  for (const id of [...logs.keys()]) if (!lay.has(id)) dropLog(id);
  for (const [id, t] of lay) logView(id, t.wood, t.p, t.h);
  refreshBlocked();
}
function refreshBlocked(): void {
  const blocked = new Set(game.over ? [] : game.blockedNow());
  for (const v of logs.values()) v.blocked = false;
  game.river.forEach((l, n) => { if (l && blocked.has(n)) { const v = logs.get(l.id); if (v) v.blocked = true; } });
  for (const v of logs.values()) { const m = v.root.getObjectByName('mark'); if (m) m.visible = v.blocked; }
}
const shortAng = (a: number, b: number) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
function slide(v: LogView, to: THREE.Vector3, h: number, dur: number, hop = 0, delay = 0): Promise<void> {
  const from = v.root.position.clone(), h0 = v.root.rotation.y, dh = shortAng(h0, h);
  const target = to.clone().setY(LOG_Y);
  return tweens.add(dur, (k) => {
    v.root.position.lerpVectors(from, target, k);
    v.root.position.y += Math.sin(k * Math.PI) * hop;
    v.root.rotation.y = h0 + dh * k;
  }, { ease: ease.inOutSine, delay });
}

// ------------------------------------------------------------------ game state
let game: Game;
let busy = false;
let seedForRetry = 0;

function newGame(seed = urlSeed() ?? randomSeed()): void {
  seedForRetry = seed;
  game = new Game(seed);
  busy = false;
  tweens.clear();
  for (const id of [...logs.keys()]) dropLog(id);
  for (const v of bayViews) { v.dam.clear(); v.damCount = 0; v.beaverHop = 0; v.beaverSpin = 0; }
  snapAll();
  updateHud();
}

function updateHud(): void {
  shell.stat('score', 'Score', game.score.total);
  shell.stat('turn', 'Turn', game.turn);
  shell.stat('clears', 'Clears', game.score.clears);
  game.preview.forEach((w, i) => {
    const el = document.getElementById(`next${i}`)!;
    el.innerHTML = woodIcon(w);
    el.title = w === null ? 'Calm water (no log)' : WOOD_INFO[w].name;
    el.dataset.wood = w === null ? 'calm' : String(w);
  });
  const wait = document.getElementById('wait')!;
  document.getElementById('wait-n')!.textContent = game.buffer.length > CFG.bufferCap ? 'Spill!' : `${game.buffer.length}/${CFG.bufferCap}`;
  wait.classList.toggle('danger', game.buffer.length >= CFG.bufferCap);
  game.bays.forEach((b, i) => {
    const v = bayViews[i];
    const nearlyFull = !b.haul && b.logs.length === CFG.bayCap - 1;
    v.label.className = 'baylabel' + (b.haul ? (b.tidy ? ' full' : ' haul') : nearlyFull ? ' full' : '');
    v.label.innerHTML = b.haul ? `${b.tidy ? 'Tidying' : 'Hauling'} · ${b.haul}` : nearlyFull ? '1 space left' : `${b.logs.length}/${CFG.bayCap}`;
    v.gateOpen = b.haul > 0 ? 0 : 1;
    v.rails.color.set(nearlyFull ? '#c9705a' : '#a87b4f');
  });
  bufPosts.forEach((m, i) => m.color.set(game.buffer.length > i ? (game.buffer.length >= CFG.bufferCap ? '#c9705a' : '#b98a4f') : '#7d5636'));
  advanceBtn.disabled = game.over;
  shell.setHint(game.over ? '' : game.turn === 0 ? 'Tap a gate to switch it, then Advance.' : game.turn < 3 ? 'Three logs of one wood in a pen clear it.' : '');
}

function pop(at: THREE.Vector3, text: string, big = false): void {
  const p = stage.toScreen(at);
  const el = document.createElement('div');
  el.className = big ? 'pop big' : 'pop'; el.textContent = text;
  el.style.left = `${p.x}px`; el.style.top = `${p.y}px`;
  popLayer.appendChild(el);
  setTimeout(() => el.remove(), 1000);
}

function toggle(j: number): void {
  if (busy || game.over || shell.modalOpen) return;
  game.toggle(j);
  junctionViews[j].pulse = 1;
  audio.tap(0.9 + j * 0.08);
  audio.thud(0.6);
  refreshBlocked();
}

async function advance(): Promise<void> {
  if (busy || game.over || shell.modalOpen) return;
  busy = true;
  shell.setHint('');
  const ev = game.advance();
  await animate(ev);
  snapAll();
  busy = false;
  updateHud();
  if (game.over) endGame();
}

async function animate(ev: TurnEvent[]): Promise<void> {
  // phase 1: the river moves one step, all at once
  const moves: Promise<void>[] = [];
  let entered = 0;
  for (const e of ev) {
    if (e.kind === 'move') {
      const v = logs.get(e.log.id);
      if (v) moves.push(slide(v, P(e.to), NODE_HEAD[e.to], 0.42));
    } else if (e.kind === 'enter') {
      const v = logs.get(e.log.id);
      if (v) moves.push(slide(v, SLOT(e.bay, e.slot), Math.PI / 2, 0.5, 0.35));
      entered++;
    } else if (e.kind === 'blocked') {
      const v = logs.get(e.log.id);
      if (v) { const p0 = v.root.position.clone(); moves.push(tweens.add(0.3, (k) => { v.root.position.copy(p0).addScaledVector(V(Math.sin(v.head), Math.cos(v.head)), Math.sin(k * Math.PI) * 0.06); })); }
    }
  }
  if (moves.length) audio.splash();
  await Promise.all(moves);
  if (entered) audio.thud(1);
  // phase 2: clears, combo, reopen
  const clears = ev.filter((e) => e.kind === 'clear');
  await Promise.all(clears.map(async (e, idx) => {
    if (e.kind !== 'clear') return;
    const v = bayViews[e.bay];
    audio.chime(4 + idx, game.score.clears);
    audio.chirp(1.1, 3);
    v.beaverHop = 1; v.beaverSpin = 1;
    const target = v.dam.position.clone().add(V(0, -0.3, 0.6));
    target.y = 0.5;
    fx.burst(BP(e.bay).setY(0.6), { count: 16, colors: [WOOD_INFO[e.wood].bark, WOOD_INFO[e.wood].cap, '#ffffff'], speed: 2, up: 3.2, size: 0.12, shape: 'star', life: 0.8 });
    pop(BP(e.bay).setY(1.1), `+${e.points}`, true);
    await Promise.all(e.logs.map((l, i) => {
      const lv = logs.get(l.id);
      if (!lv) return Promise.resolve();
      const from = lv.root.position.clone();
      return tweens.add(0.55, (k) => {
        lv.root.position.lerpVectors(from, target, k);
        lv.root.position.y = from.y + Math.sin(k * Math.PI) * 1.1;
        lv.root.scale.setScalar(1 - 0.75 * k);
        lv.body.rotation.z = k * 4;
      }, { delay: i * 0.08, ease: ease.inOutSine }).then(() => dropLog(l.id));
    }));
    addDamPiece(v, e.wood, true);
    audio.pop(1.3);
  }));
  // a full mixed pen: the beaver tosses the logs onto the bank (no points)
  await Promise.all(ev.map(async (e) => {
    if (e.kind !== 'tidy') return;
    const v = bayViews[e.bay];
    audio.invalid();
    v.beaverHop = 1;
    shell.toast("Pen full! The beaver tidies it out");
    await Promise.all(e.logs.map((l, i) => {
      const lv = logs.get(l.id);
      if (!lv) return Promise.resolve();
      const from = lv.root.position.clone();
      const to = from.clone().add(V((i - 1.5) * 0.6, 0, 1.6)); to.y = from.y;
      return tweens.add(0.5, (k) => {
        lv.root.position.lerpVectors(from, to, k);
        lv.root.position.y = from.y + Math.sin(k * Math.PI) * 0.8;
        lv.root.scale.setScalar(1 - k);
      }, { delay: i * 0.06, ease: ease.inOutSine }).then(() => dropLog(l.id));
    }));
  }));
  for (const e of ev) {
    if (e.kind === 'combo') {
      audio.win();
      shell.toast(`Double clear! +${e.points}`);
      pop(V(0, 3.4, 1.2), `Combo +${e.points}`, true);
    } else if (e.kind === 'reopen') {
      audio.pop(0.8);
    }
  }
  // remaining bay logs slide together
  const lay = layout();
  const settle: Promise<void>[] = [];
  game.bays.forEach((b) => b.logs.forEach((l) => {
    const v = logs.get(l.id), t = lay.get(l.id);
    if (v && t && v.root.position.distanceTo(t.p.clone().setY(LOG_Y)) > 0.01) settle.push(slide(v, t.p, t.h, 0.25));
  }));
  // phase 3: the inlet
  const arrive = ev.find((e) => e.kind === 'arrive');
  if (arrive && arrive.kind === 'arrive' && arrive.log) logView(arrive.log.id, arrive.log.wood, SPAWN, 0);
  for (const [id, t] of lay) {
    const v = logs.get(id);
    if (!v || game.bays.some((b) => b.logs.some((l) => l.id === id))) continue;
    if (v.root.position.distanceTo(t.p.clone().setY(LOG_Y)) > 0.01) settle.push(slide(v, t.p, t.h, 0.36));
  }
  if (arrive && arrive.kind === 'arrive' && arrive.log) audio.splash();
  await Promise.all(settle);
  if (game.buffer.length >= CFG.bufferCap && !game.over) { audio.invalid(); shell.toast('The inlet is backing up!'); }
  const over = ev.find((e) => e.kind === 'over');
  if (over) await tweens.wait(0.35);
}

function endGame(): void {
  const best = shell.store.get('best', 0);
  const total = game.score.total;
  const record = total > best;
  if (record) shell.store.set('best', total);
  shell.stat('best', 'Best', Math.max(best, total));
  if (record && total > 0) audio.win(); else audio.lose();
  for (const v of bayViews) v.beaverHop = record ? 1 : 0;
  const s = game.score;
  const combo = s.total - s.clears * CFG.clearPts - s.delivered * CFG.deliverPts;
  const why = game.reason === 'overflow' ? 'Too many logs piled up at the inlet.' : 'The river jammed: no gate setting can move a log.';
  setTimeout(() => {
    shell.card(`<h2>${game.reason === 'overflow' ? 'The inlet overflowed' : 'Log jam!'}</h2>
      <p>${why}</p>
      <div class="big" id="final-score">${total}</div>
      <p class="breakdown">${s.clears} clears × ${CFG.clearPts} · ${s.delivered} logs × ${CFG.deliverPts}${combo ? ` · combos +${combo}` : ''}</p>
      <p>${game.turn} turns on the river</p>
      ${record && total > 0 ? '<p class="record">New best!</p>' : `<p>Best: ${best}</p>`}
      <p class="seed">Seed ${game.seed}</p>`, [
      { label: 'Same river', primary: true, id: 'btn-retry', onClick: () => newGame(seedForRetry) },
      { label: 'New river', id: 'btn-again', onClick: () => newGame(randomSeed()) },
    ]);
  }, tweens.reduced ? 150 : 650);
}

function showRules(first: boolean): void {
  shell.card(`<h2>Beaver River</h2>
    <p>Tap the wooden gates to steer floating logs, then press <b>Advance</b>. Three logs of the same wood in a pen clear it for the beaver.</p>
    <div class="legend">${([0, 1, 2] as Wood[]).map((w) => `<span>${woodIcon(w)}<b>${WOOD_INFO[w].name}</b><small>${WOOD_INFO[w].hint}</small></span>`).join('')}</div>
    <ul>
      <li>Every log moves one step per turn. A log stops if the spot ahead is taken (red ring).</li>
      <li>Pens hold ${CFG.bayCap}. After a clear the beaver hauls for ${CFG.haulTurns} turns and the pen is closed.</li>
      <li>If a pen fills up with no three alike, the beaver tidies it out: no points, and the pen is closed for ${CFG.tidyTurns} turns.</li>
      <li>Two pens clearing on the same turn earn a combo bonus.</li>
      <li>Game over when more than ${CFG.bufferCap} logs wait at the inlet, or the river jams.</li>
    </ul>
    <p class="keys">Keys: <b>1 2 3</b> gates · <b>Space</b> advance · <b>R</b> restart</p>`, [{ label: first ? 'Start the river' : 'Back to the river', primary: true, id: 'play', onClick: () => {} }]);
}
shell.onHelp = () => showRules(false);
shell.onRestart = () => newGame(randomSeed());

// ------------------------------------------------------------------ input
advanceBtn.onclick = () => { audio.unlock(); advanceBtn.blur(); void advance(); };
function junctionAt(clientX: number, clientY: number): number {
  const p = stage.pointOnPlane(clientX, clientY, 0);
  if (!p) return -1;
  let best = -1, bd = 1.05;
  JUNCTIONS.forEach((n, j) => { const d = P(n).distanceTo(p.setY(0)); if (d < bd) { bd = d; best = j; } });
  return best;
}
stage.canvas.addEventListener('pointerdown', (e) => {
  const j = junctionAt(e.clientX, e.clientY);
  if (j >= 0) { audio.unlock(); toggle(j); }
});
stage.canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  stage.canvas.style.cursor = junctionAt(e.clientX, e.clientY) >= 0 ? 'pointer' : 'default';
});
window.addEventListener('keydown', (e) => {
  if (shell.modalOpen || e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === ' ' || k === 'spacebar') {
    if ((e.target as HTMLElement)?.tagName === 'BUTTON') return; // the focused button handles it
    e.preventDefault(); void advance();
  } else if (k === '1' || k === '2' || k === '3') toggle(Number(k) - 1);
  else if (k === 'r') newGame(randomSeed());
  else if (k === 'h' || k === '?') showRules(false);
});

exposeTestHook({
  state: () => ({
    seed: game.seed, turn: game.turn, score: game.score.total, clears: game.score.clears, combos: game.score.combos, delivered: game.score.delivered,
    over: game.over, reason: game.reason, busy, modal: shell.modalOpen, gates: game.gates.slice(),
    river: game.river.map((l) => (l ? l.wood : null)), bays: game.bays.map((b) => ({ woods: b.logs.map((l) => l.wood), haul: b.haul })),
    buffer: game.buffer.length, preview: game.preview.slice(), logMeshes: logs.size, best: shell.store.get('best', 0),
  }),
  junctionScreen: (j: number) => stage.toScreen(P(JUNCTIONS[j])),
  suggest: () => lookahead(game),
});

// ------------------------------------------------------------------ loop
newGame();
showRules(true);
const tmp = new THREE.Vector3();
runLoop((dt, time) => {
  tweens.update(dt);
  fx.update(dt);
  const still = tweens.reduced;
  const follow = (cur: number, target: number, rate: number) => (still ? target : cur + shortAng(cur, target) * Math.min(1, dt * rate));
  for (const v of logs.values()) {
    v.body.position.y = still ? 0 : Math.sin(time * 2.1 + v.phase) * 0.025;
    v.body.rotation.z = (v.body.rotation.z % (Math.PI * 2)) * 0.9 + (still ? 0 : Math.sin(time * 1.6 + v.phase) * 0.06) * 0.1;
  }
  junctionViews.forEach((jv, j) => {
    const g = game.gates[j];
    jv.gates.forEach((gv, k) => {
      gv.cur = follow(gv.cur, k === g ? gv.openAng : gv.closedAng, 12);
      gv.pivot.rotation.y = gv.cur;
      gv.band.color.set(k === g ? '#7d5636' : '#d0654c');
    });
    jv.arrowCur = follow(jv.arrowCur, jv.arrowAng[g], 14);
    jv.arrow.rotation.y = jv.arrowCur;
    jv.pulse = Math.max(0, jv.pulse - dt * 3);
    const s = 1 + jv.pulse * 0.25 + (still ? 0 : Math.sin(time * 3 + j) * 0.03);
    jv.ring.scale.setScalar(s);
    const sp = stage.toScreen(tmp.copy(P(JUNCTIONS[j])).add(V(0.62, -0.55, 0)));
    jv.badge.style.left = `${sp.x}px`; jv.badge.style.top = `${sp.y}px`;
  });
  bayViews.forEach((v, b) => {
    const target = v.gateOpen ? -Math.PI / 2 : 0;
    v.gate.rotation.y = still ? target : v.gate.rotation.y + (target - v.gate.rotation.y) * Math.min(1, dt * 8);
    v.beaverHop = Math.max(0, v.beaverHop - dt * 1.6);
    v.beaverSpin = Math.max(0, v.beaverSpin - dt * 1.6);
    const hauling = game.bays[b].haul > 0;
    v.workPhase += dt * (hauling ? 9 : 2);
    const hop = still ? 0 : Math.abs(Math.sin(v.beaverHop * Math.PI * 2)) * 0.45 * v.beaverHop;
    v.beaver.position.y = hop;
    v.beaver.rotation.y = still ? 0 : (1 - v.beaverSpin) * 0 + v.beaverSpin * Math.PI * 2 + (hauling ? Math.sin(v.workPhase) * 0.25 : Math.sin(time * 0.7 + b) * 0.12);
    const sq = still ? 0 : (hauling ? Math.sin(v.workPhase) * 0.05 : Math.sin(time * 2 + b) * 0.02);
    v.beaver.scale.set(1 + sq, 1 - sq, 1 + sq);
    const lp = stage.toScreen(tmp.copy(BP(b)).add(V(0, 1.02, 0.15)));
    v.label.style.left = `${lp.x}px`; v.label.style.top = `${lp.y}px`;
  });
  for (const f of flecks) {
    const t = still ? f.off : (time * 0.55 / f.len + f.off) % 1;
    (f.m as unknown as THREE.Group).position.lerpVectors(f.e.a, f.e.b, t).setY(WATER_Y + 0.006);
    const m = ((f.m as unknown as THREE.Group).children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
    m.opacity = 0.45 * Math.sin(t * Math.PI);
  }
  const danger = game.buffer.length >= CFG.bufferCap && !game.over;
  if (danger && !still) bufPosts.forEach((m) => m.emissive.setRGB(0.35 * (0.5 + 0.5 * Math.sin(time * 8)), 0.05, 0));
  else bufPosts.forEach((m) => m.emissive.setRGB(0, 0, 0));
  stage.render();
});
