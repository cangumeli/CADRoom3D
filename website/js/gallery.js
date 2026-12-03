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

// One 3D view. Views given the same `shared` camera and orbit target move together.
class Viewer {
  constructor(el, shared = null) {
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

    this.camera = shared?.camera ?? new THREE.PerspectiveCamera(50, 1, 0.01, 200);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    if (shared) this.controls.target = shared.target;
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

  // Loads a scene and returns its bounds, or null if it failed or was superseded.
  // With frame: false the caller places the camera (see frame()).
  async show(sceneInfo, { frame = true } = {}) {
    const token = ++this.token;
    this.status.textContent = 'Loading…';
    this.status.hidden = false;
    if (this.legend) this.renderLegend(sceneInfo.categories);

    let gltf;
    try {
      gltf = await loader.loadAsync(sceneInfo.glb, (e) => {
        if (token === this.token && e.total) {
          this.status.textContent = `Loading… ${Math.min(100, Math.round(100 * e.loaded / e.total))}%`;
        }
      });
    } catch (err) {
      if (token === this.token) this.status.textContent = 'Could not load this scene.';
      return null;
    }
    if (token !== this.token) return null;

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
    if (frame) this.frame(box, size);

    this.content = root;
    this.scene.add(root);
    this.resize();
    this.status.hidden = true;
    return { box, size };
  }

  // zoom > 1 moves the start view closer (object-only scenes need less room around them).
  frame(box, size, zoom = 1) {
    // Start behind, above and to the side of the input camera; on portrait
    // viewers pull back until the room's width fits the horizontal FOV.
    const centre = box.getCenter(new THREE.Vector3());
    const pos = new THREE.Vector3(size * 0.32, size * 0.34, size * 0.48);
    const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) * this.camera.aspect);
    const need = (size / 2) * 0.95 / Math.sin(hfov / 2);
    const dir = pos.clone().sub(centre);
    if (dir.length() < need) pos.copy(centre).addScaledVector(dir.normalize(), need);
    pos.lerp(centre, 1 - 1 / zoom);
    this.home = { pos, target: centre };
    this.camera.near = size / 500;
    this.camera.far = size * 20;
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = size * 0.05;
    this.controls.maxDistance = size * 3;
    this.resetView();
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

// A strip of input-image thumbnails; the selected one is magnified.
function buildThumbs(strip, scenes, onSelect) {
  const buttons = scenes.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'thumb';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-label', `Scene ${i + 1}`);
    b.setAttribute('aria-selected', String(i === 0));
    b.innerHTML = `<img src="${s.image}" alt="" loading="lazy">`;
    b.addEventListener('click', () => select(i));
    strip.appendChild(b);
    return b;
  });
  function select(i) {
    buttons.forEach((b, j) => b.setAttribute('aria-selected', String(i === j)));
    onSelect(i);
    // On narrow screens the strip scrolls; bring the magnified thumbnail into view once it has grown.
    setTimeout(() => {
      const b = buttons[i];
      strip.scrollTo({ left: b.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
    }, 320);
  }
}

// Create WebGL contexts lazily, once `el` is near the viewport, and pause them off-screen.
function whenNear(el, create) {
  let views = null;
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !views) {
      views = create();
      new MutationObserver(() => views.forEach(v => v.refreshTheme()))
        .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
    views?.forEach(v => { v.visible = entry.isIntersecting; });
  }, { rootMargin: '300px 0px' }).observe(el);
}

const RESET_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>';

function buildGallery(scenes, sec) {
  sec.innerHTML = `
    <div class="viewer">
      <div class="viewer-canvas"></div>
      <div class="viewer-status" hidden></div>
      <ul class="viewer-legend"></ul>
      <button class="viewer-reset" type="button" aria-label="Reset view" title="Reset view">${RESET_ICON}</button>
      <p class="viewer-hint">Drag to rotate · scroll to zoom · right-drag to pan</p>
    </div>
    <div class="thumbs" role="tablist" aria-label="Result scenes"></div>`;

  const viewerEl = sec.querySelector('.viewer');
  let viewer = null;
  let current = 0;

  buildThumbs(sec.querySelector('.thumbs'), scenes, (i) => {
    current = i;
    viewer?.show(scenes[i]);
  });

  whenNear(viewerEl, () => {
    viewer = new Viewer(viewerEl);
    sec.querySelector('.viewer-reset').addEventListener('click', () => viewer.resetView());
    viewer.show(scenes[current]);
    return [viewer];
  });
}

// Side-by-side methods on one frame, sharing one camera so they rotate together.
// zoom > 1 starts closer, for scenes with objects only and no walls around them.
function buildComparison(frames, sec, { zoom = 1 } = {}) {
  const methods = frames[0].methods;
  sec.innerHTML = `
    <div class="compare-grid">
      ${methods.map(m => `
        <figure class="compare-panel${m.key === 'ours' ? ' is-ours' : ''}">
          <figcaption>${m.name}${m.cite ? ` <a class="cite" href="${m.cite.url}" target="_blank" rel="noopener">(${m.cite.text})</a>` : ''}</figcaption>
          <div class="viewer">
            <div class="viewer-canvas"></div>
            <div class="viewer-status" hidden></div>
          </div>
        </figure>`).join('')}
    </div>
    <div class="compare-bar">
      <ul class="compare-legend"></ul>
      <p class="compare-hint">Drag any view to rotate all three · scroll to zoom · right-drag to pan</p>
      <button class="viewer-reset" type="button" aria-label="Reset view" title="Reset view">${RESET_ICON}</button>
    </div>
    <div class="thumbs" role="tablist" aria-label="Comparison scenes"></div>`;

  const panels = [...sec.querySelectorAll('.compare-panel .viewer')];
  const legend = sec.querySelector('.compare-legend');
  let views = null;
  let current = 0;
  let token = 0;

  function renderLegend(frame) {
    const seen = new Map();
    frame.methods.forEach(m => m.categories.forEach(c => seen.set(c.name, c.colour)));
    legend.replaceChildren(...[...seen].map(([name, colour]) => {
      const li = document.createElement('li');
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.style.background = colour;
      li.append(sw, name);
      return li;
    }));
  }

  async function show(i) {
    const t = ++token;
    const frame = frames[i];
    renderLegend(frame);
    const loaded = await Promise.all(views.map((v, k) =>
      v.show({ ...frame, glb: frame.methods[k].glb, categories: [] }, { frame: false })));
    if (t !== token || loaded.some(r => !r)) return;
    // Frame all three on their combined bounds so the shared camera fits each.
    const box = loaded.reduce((b, r) => b.union(r.box), new THREE.Box3());
    const size = Math.max(...loaded.map(r => r.size));
    views.forEach(v => v.frame(box, size, zoom));
  }

  buildThumbs(sec.querySelector('.thumbs'), frames, (i) => {
    current = i;
    if (views) show(i);
  });

  whenNear(sec.querySelector('.compare-grid'), () => {
    const shared = { camera: new THREE.PerspectiveCamera(50, 1, 0.01, 200), target: new THREE.Vector3() };
    views = panels.map(el => new Viewer(el, shared));
    sec.querySelector('.viewer-reset').addEventListener('click', () => views.forEach(v => v.resetView()));
    show(current);
    return views;
  });
}

const BASE = new URL('../', import.meta.url);

function loadManifest(name, host, build) {
  const manifest = new URL(name, BASE);
  const resolve = (path) => new URL(path, manifest).href;
  fetch(manifest)
    .then(r => r.json())
    .then(items => items.map(s => ({
      ...s,
      image: resolve(s.image),
      ...(s.glb && { glb: resolve(s.glb) }),
      ...(s.methods && { methods: s.methods.map(m => ({ ...m, glb: resolve(m.glb) })) }),
    })))
    .then(items => build(items, host))
    .catch(() => { host.textContent = 'Could not load the 3D results.'; });
}

if (/^https?:$/.test(location.protocol)) {
  loadManifest('gallery.json', document.getElementById('gallery'), buildGallery);
  loadManifest('compare.json', document.getElementById('compare'), (f, h) => buildComparison(f, h, { zoom: 1.3 }));
  loadManifest('planes.json', document.getElementById('planes'), (f, h) => buildComparison(f, h, { zoom: 1.6 }));
}
