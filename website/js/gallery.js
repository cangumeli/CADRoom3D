import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

const loader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// Input camera as a frustum whose base, `depth` metres along the optical axis,
// shows the input photo.
function makeFrustum(scene, depth) {
  const [[fx, , cx], [, fy, cy]] = scene.K;
  const M = scene.cam_to_world;
  const toWorld = (x, y, z) => new THREE.Vector3(
    M[0][0] * x + M[0][1] * y + M[0][2] * z + M[0][3],
    M[1][0] * x + M[1][1] * y + M[1][2] * z + M[1][3],
    M[2][0] * x + M[2][1] * y + M[2][2] * z + M[2][3],
  );
  const px = (u, v) => toWorld((u - cx) / fx * depth, (v - cy) / fy * depth, depth);
  const W = scene.width, H = scene.height;
  const apex = toWorld(0, 0, 0);
  const tl = px(0, 0), tr = px(W, 0), br = px(W, H), bl = px(0, H);

  const group = new THREE.Group();
  const accent = new THREE.Color(cssVar('--frustum') || '#3070b3');
  const tint = (mat) => { mat.userData.frustumTint = true; return mat; };

  // WebGL lines are always 1px, so use screen-space thick lines.
  const edges = new LineSegmentsGeometry().setPositions(
    [apex, tl, apex, tr, apex, br, apex, bl, tl, tr, tr, br, br, bl, bl, tl]
      .flatMap(p => [p.x, p.y, p.z]));
  group.add(new LineSegments2(edges, tint(new LineMaterial({ color: accent, linewidth: 2.5 }))));

  const dot = new THREE.Mesh(new THREE.SphereGeometry(depth * 0.04, 16, 12),
    tint(new THREE.MeshBasicMaterial({ color: accent })));
  dot.position.copy(apex);
  group.add(dot);

  const sides = new THREE.BufferGeometry().setFromPoints([
    apex, tl, tr, apex, tr, br, apex, br, bl, apex, bl, tl,
  ]);
  group.add(new THREE.Mesh(sides, tint(new THREE.MeshBasicMaterial({
    color: accent, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false,
  }))));

  const base = new THREE.BufferGeometry();
  base.setAttribute('position', new THREE.Float32BufferAttribute(
    [tl, tr, br, tl, br, bl].flatMap(p => [p.x, p.y, p.z]), 3));
  base.setAttribute('uv', new THREE.Float32BufferAttribute(
    [0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0], 2));
  const tex = texLoader.load(scene.image);
  tex.colorSpace = THREE.SRGBColorSpace;
  group.add(new THREE.Mesh(base, new THREE.MeshBasicMaterial({
    map: tex, side: THREE.DoubleSide, transparent: true, opacity: 0.95,
  })));
  return group;
}

class Viewer {
  constructor(el) {
    this.el = el;
    this.canvasWrap = el.querySelector('.viewer-canvas');
    this.status = el.querySelector('.viewer-status');
    this.legend = el.querySelector('.viewer-legend');

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.canvasWrap.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(2, 5, 3);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.5);
    fill.position.set(-3, 2, -4);
    this.scene.add(fill);

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 200);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;

    this.content = null;
    this.token = 0;
    this.visible = false;
    this.home = null;

    new ResizeObserver(() => this.resize()).observe(this.canvasWrap);
    this.resize();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  resize() {
    const w = this.canvasWrap.clientWidth, h = this.canvasWrap.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.content?.traverse(o => o.material?.resolution?.set(w, h));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  loop() {
    requestAnimationFrame(this.loop);
    if (!this.visible) return;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  resetView() {
    if (!this.home) return;
    this.camera.position.copy(this.home.pos);
    this.controls.target.copy(this.home.target);
    this.controls.update();
  }

  async show(sceneInfo) {
    const token = ++this.token;
    this.status.textContent = 'Loading…';
    this.status.hidden = false;
    this.renderLegend(sceneInfo.categories);

    let gltf;
    try {
      gltf = await loader.loadAsync(sceneInfo.glb, (e) => {
        if (token === this.token && e.total) {
          this.status.textContent = `Loading… ${Math.min(100, Math.round(100 * e.loaded / e.total))}%`;
        }
      });
    } catch (err) {
      if (token === this.token) this.status.textContent = 'Could not load this scene.';
      return;
    }
    if (token !== this.token) return;

    if (this.content) {
      this.scene.remove(this.content);
      this.content.traverse(o => {
        o.geometry?.dispose();
        if (o.material) [].concat(o.material).forEach(m => { m.map?.dispose(); m.dispose(); });
      });
    }

    const root = new THREE.Group();
    const mesh = gltf.scene;
    mesh.traverse(o => {
      if (o.isMesh) {
        if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
        o.material.side = THREE.DoubleSide;
        o.material.flatShading = true;
        o.material.needsUpdate = true;
      }
    });
    root.add(mesh);

    const box = new THREE.Box3().setFromObject(mesh);
    const size = box.getSize(new THREE.Vector3()).length() || 1;
    root.add(makeFrustum(sceneInfo, THREE.MathUtils.clamp(size * 0.11, 0.25, 0.9)));
    box.expandByPoint(new THREE.Vector3(0, 0, 0));

    // Start behind, above and to the side of the input camera; on portrait
    // viewers pull back until the room's width fits the horizontal FOV.
    const centre = box.getCenter(new THREE.Vector3());
    const pos = new THREE.Vector3(size * 0.32, size * 0.34, size * 0.48);
    const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) * this.camera.aspect);
    const need = (size / 2) * 0.95 / Math.sin(hfov / 2);
    const dir = pos.clone().sub(centre);
    if (dir.length() < need) pos.copy(centre).addScaledVector(dir.normalize(), need);
    this.home = { pos, target: centre };
    this.camera.near = size / 500;
    this.camera.far = size * 20;
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = size * 0.05;
    this.controls.maxDistance = size * 3;
    this.resetView();

    this.content = root;
    this.scene.add(root);
    this.resize();
    this.status.hidden = true;
  }

  renderLegend(cats) {
    this.legend.replaceChildren(...cats.map(c => {
      const li = document.createElement('li');
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.style.background = c.colour;
      li.append(sw, c.name);
      return li;
    }));
  }

  refreshTheme() {
    const accent = new THREE.Color(cssVar('--frustum'));
    this.content?.traverse(o => {
      if (o.material?.userData.frustumTint) o.material.color.copy(accent);
    });
  }
}

function buildGallery(scenes, sec) {
  sec.innerHTML = `
    <div class="viewer">
      <div class="viewer-canvas"></div>
      <div class="viewer-status" hidden></div>
      <ul class="viewer-legend"></ul>
      <button class="viewer-reset" type="button" aria-label="Reset view" title="Reset view">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>
      </button>
      <p class="viewer-hint">Drag to rotate · scroll to zoom · right-drag to pan</p>
    </div>
    <div class="inputs">
      <button class="inputs-arrow" type="button" data-step="-1" aria-label="Previous scene"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button>
      <div class="inputs-track" aria-label="Input images"></div>
      <button class="inputs-arrow" type="button" data-step="1" aria-label="Next scene"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></button>
    </div>
    <div class="thumbs" role="tablist" aria-label="Result scenes"></div>`;

  const viewerEl = sec.querySelector('.viewer');
  const thumbs = sec.querySelector('.thumbs');
  const track = sec.querySelector('.inputs-track');
  let viewer = null;
  let current = 0;

  const buttons = scenes.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'thumb';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-label', `Scene ${i + 1}`);
    b.innerHTML = `<img src="${s.image}" alt="" loading="lazy">`;
    b.addEventListener('click', () => select(i));
    thumbs.appendChild(b);
    return b;
  });

  track.innerHTML = scenes.map((s, i) =>
    `<img src="${s.image}" alt="Input image of scene ${i + 1}" loading="lazy">`).join('');

  let target = null, targetTimer;
  function select(i, fromTrack = false) {
    if (i === current && fromTrack) return;
    current = i;
    buttons.forEach((b, j) => b.setAttribute('aria-selected', String(i === j)));
    if (!fromTrack) {
      target = i;
      clearTimeout(targetTimer);
      targetTimer = setTimeout(() => { target = null; }, 1000);
      track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' });
    }
    viewer?.show(scenes[i]);
  }
  const step = (d) => select((current + d + scenes.length) % scenes.length);
  sec.querySelectorAll('.inputs-arrow').forEach(a =>
    a.addEventListener('click', () => step(Number(a.dataset.step))));

  // The input strip scrolls by swipe, trackpad or mouse wheel; the scene follows once it settles.
  let settle;
  track.addEventListener('scroll', () => {
    clearTimeout(settle);
    settle = setTimeout(() => {
      const i = Math.round(track.scrollLeft / track.clientWidth);
      if (target !== null) { if (i === target) target = null; return; }
      select(i, true);
    }, 120);
  }, { passive: true });
  let wheelLock = false;
  track.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    const d = Math.sign(e.deltaY);
    if (current + d < 0 || current + d >= scenes.length) return;
    e.preventDefault();
    if (wheelLock) return;
    wheelLock = true;
    setTimeout(() => { wheelLock = false; }, 450);
    step(d);
  }, { passive: false });
  buttons.forEach((b, j) => b.setAttribute('aria-selected', String(j === 0)));

  // Create the WebGL context lazily, once the gallery is near the viewport.
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !viewer) {
      viewer = new Viewer(viewerEl);
      new MutationObserver(() => viewer.refreshTheme())
        .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      sec.querySelector('.viewer-reset').addEventListener('click', () => viewer.resetView());
      viewer.show(scenes[current]);
    }
    if (viewer) viewer.visible = entry.isIntersecting;
  }, { rootMargin: '300px 0px' }).observe(viewerEl);
}

const MANIFEST = new URL('../gallery.json', import.meta.url);
const resolve = (path) => new URL(path, MANIFEST).href;

const host = document.getElementById('gallery');
if (/^https?:$/.test(location.protocol)) {
  fetch(MANIFEST)
    .then(r => r.json())
    .then(scenes => scenes.map(s => ({ ...s, glb: resolve(s.glb), image: resolve(s.image) })))
    .then(scenes => buildGallery(scenes, host))
    .catch(() => { host.textContent = 'Could not load the results gallery.'; });
}
