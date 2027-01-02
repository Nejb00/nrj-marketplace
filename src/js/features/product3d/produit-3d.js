// Prototype fiche produit 3D (branche feat/produit-3d-prototype).
//
// Pipeline démontré :
//   1. Sculta (moteur Rust headless pour agents IA) génère le modèle 3D
//      du produit en ~0,23 s et l'exporte en GLB (53 Ko).
//   2. Three.js / WebGL l'affiche en 3D interactive dans le navigateur :
//      rotation, zoom, éclairage studio, changement de couleur en direct.
//
// Limites assumées du prototype :
//   - Three.js vient d'un CDN (importmap dans produit-3d.html) pour ne pas
//     toucher package.json / package-lock. En production : dépendance npm
//     "three" chargée en import dynamique, uniquement sur les fiches 3D.
//   - Le GLB est embarqué en base64 (smartphone-model.js). En production :
//     fichiers .glb hébergés dans Supabase Storage, un par template produit.
//   - Produit, prix et lien WhatsApp fictifs : démonstration uniquement.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SMARTPHONE_GLB_B64 } from './smartphone-model.js';

const PALETTE = [
  ['Noir titane', '#23262e'],
  ['Blanc nacré', '#eef0f2'],
  ['Bleu nuit', '#1d3f8f'],
  ['Rouge grenat', '#8f1d2c'],
  ['Or', '#c9a24b'],
];

function showFallback() {
  const el = document.getElementById('p3d-fallback');
  if (el) el.hidden = false;
}

function init() {
  const canvas = document.getElementById('p3d-scene');
  if (!canvas) return;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    showFallback();
    return;
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
  camera.position.set(1.7, 0.7, 2.6);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 1.4;
  controls.minDistance = 1.2;
  controls.maxDistance = 6;
  canvas.addEventListener('pointerdown', () => { controls.autoRotate = false; }, { once: true });

  // Matériaux "corps" du modèle Sculta : ce sont eux qui changent de couleur.
  const bodyMaterials = [];
  const binary = atob(SMARTPHONE_GLB_B64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

  new GLTFLoader().parse(bytes.buffer, '', (gltf) => {
    gltf.scene.traverse((obj) => {
      if (obj.isMesh && obj.material && obj.material.name === 'corps') {
        bodyMaterials.push(obj.material);
      }
    });
    scene.add(gltf.scene);
  }, showFallback);

  const colorsBox = document.getElementById('p3d-colors');
  const colorName = document.getElementById('p3d-color-name');
  PALETTE.forEach(([name, hex], index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'p3d-swatch' + (index === 0 ? ' active' : '');
    btn.style.background = hex;
    btn.title = name;
    btn.setAttribute('aria-label', 'Couleur ' + name);
    btn.addEventListener('click', () => {
      colorsBox.querySelectorAll('.p3d-swatch').forEach((s) => s.classList.remove('active'));
      btn.classList.add('active');
      if (colorName) colorName.textContent = name;
      bodyMaterials.forEach((m) => m.color.set(hex));
    });
    colorsBox.appendChild(btn);
  });

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });
}

init();
