// Starter demo: replace in each game.
import '@fontsource/fredoka/400.css';
import '@fontsource/fredoka/600.css';
import './engine/styles.css';
import * as THREE from 'three';
import { Stage } from './engine/stage';
import { Shell } from './engine/ui';
import { Tweens } from './engine/tween';
import { Particles } from './engine/particles';
import { runLoop, exposeTestHook } from './engine/loop';
import { audio } from './engine/audio';

const stage = new Stage(document.getElementById('app')!, { background: '#f4ead8' });
const shell = new Shell({ title: 'Starter', ns: 'starter' });
const tweens = new Tweens();
const fx = new Particles(stage.scene);
const ground = new THREE.Mesh(new THREE.CylinderGeometry(5, 5.2, 0.4, 40), new THREE.MeshStandardMaterial({ color: '#cdb38c', roughness: 0.9 }));
ground.position.y = -0.2; ground.receiveShadow = true;
stage.scene.add(ground);
const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), new THREE.MeshStandardMaterial({ color: '#e08a4f', roughness: 0.8 }));
box.position.y = 0.75; box.castShadow = true;
stage.scene.add(box);
stage.setFocus(new THREE.Box3(new THREE.Vector3(-5, 0, -5), new THREE.Vector3(5, 1.5, 5)));
let score = 0;
shell.stat('score', 'Score', 0);
stage.canvas.addEventListener('pointerdown', () => {
  score++; shell.stat('score', 'Score', score); audio.pop(1 + score * 0.05);
  fx.burst(box.position.clone().setY(1.6));
  tweens.add(0.4, (k) => box.scale.setScalar(1 + 0.3 * Math.sin(k * Math.PI)));
});
shell.card('<h2>Starter</h2><p>Tap the box.</p>', [{ label: 'Play', primary: true, id: 'play', onClick: () => {} }]);
exposeTestHook({ state: () => ({ score }) });
runLoop((dt) => { tweens.update(dt); fx.update(dt); box.rotation.y += dt * 0.5; stage.render(); });
