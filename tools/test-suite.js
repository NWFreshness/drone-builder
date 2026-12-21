#!/usr/bin/env node
/* Comprehensive zero-dependency test suite for Drone Lab.

   Covers:
     1. Syntax check of all JS files and inline <script> blocks across src/ and vr/
     2. Data integrity (drones-data.js + ddModel + ddExtent + weight checks)
     3. VR style helpers, multi-material ddCat payloads, boardMesh, shadowMesh, disposeObject
     4. Headless flight simulator physics & logic (src/drone-flight.html via window.__sim)
     5. VR scene behavior (vr/vr-scene.js buildDrone, step visibility, see-through, overrides, spin, dispose)
     6. Assembly page invariants (src/drone-assembly.html)

   Run:
     node tools/test-suite.js
*/
'use strict';

const assert = require('assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

/* ---------- minimal test runner ---------- */
const sections = [];
let currentSection = null;
let totalPass = 0;
let totalFail = 0;

function section(name) {
  currentSection = { name, pass: 0, fail: 0, errors: [] };
  sections.push(currentSection);
  console.log(`\n=== ${name} ===`);
}

async function test(name, fn) {
  try {
    await fn();
    currentSection.pass++;
    totalPass++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    currentSection.fail++;
    totalFail++;
    currentSection.errors.push({ name, message: err && err.message ? err.message : String(err) });
    console.log(`  FAIL  ${name}`);
    console.log(`        ${err && err.message ? err.message : err}`);
  }
}

/* ---------- shared sandbox helpers ---------- */
function makeStubEl() {
  const noop = () => {};
  const ctx2d = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'measureText') return () => ({ width: 20 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop: noop });
      }
      if (prop === 'canvas') return { width: 800, height: 600 };
      return noop;
    },
    set() { return true; },
  });
  const el = {
    tagName: 'DIV',
    dataset: {},
    style: { setProperty: noop, removeProperty: noop },
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    appendChild: noop,
    removeChild: noop,
    insertAdjacentHTML: noop,
    setAttribute: noop,
    getAttribute: () => null,
    addEventListener: noop,
    removeEventListener: noop,
    querySelector: () => el,
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 800, bottom: 48, width: 800, height: 48 }),
    getContext: () => ctx2d,
    children: [],
    childElementCount: 0,
    hidden: true,
    value: '',
    textContent: '',
    innerHTML: '',
    width: 800,
    height: 600,
    clientWidth: 800,
    clientHeight: 600,
  };
  return el;
}

function createDrawingContext(vrMode = false) {
  const noop = () => {};
  const el = makeStubEl();
  const sandbox = {
    console,
    window: { LBL_U: undefined, __ln: {} },
    document: {
      documentElement: el,
      createElement: () => makeStubEl(),
      querySelector: () => makeStubEl(),
      querySelectorAll: () => [],
      getElementById: () => makeStubEl(),
      addEventListener: noop,
    },
    addEventListener: noop,
    requestAnimationFrame: noop,
    localStorage: { getItem: () => null, setItem: noop },
    Math, JSON, Object, Array, String, Number, Date, isFinite, parseFloat, parseInt, Set, Map,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const files = ['src/core.js', 'src/drones-data.js', 'src/drone-draw.js'];
  const src = files.map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n;\n');
  vm.runInContext(src, sandbox, { filename: 'drawing-bundle.js' });
  if (vrMode) vm.runInContext('DD_VR = true', sandbox);
  return sandbox;
}

function extractInlineScripts(htmlPath) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  const blocks = [];
  let match;
  let idx = 0;
  while ((match = re.exec(html)) !== null) {
    const attrs = match[1] || '';
    const code = match[2] || '';
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const typeMatch = attrs.match(/\btype\s*=\s*["']([^"']+)["']/i);
    const type = typeMatch ? typeMatch[1].toLowerCase() : 'text/javascript';
    if (type === 'importmap' || type === 'application/json') continue;
    idx++;
    blocks.push({ index: idx, isModule: type === 'module', code });
  }
  return blocks;
}

function checkSyntaxCode(code, label, isModule) {
  if (isModule) {
    execFileSync(process.execPath, ['--input-type=module', '--check'], {
      input: code,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } else {
    // Parse as classic script without executing
    new vm.Script(code, { filename: label });
  }
}

/* ---------- Flight sim headless harness ---------- */
function createFlightSimContext(searchParams) {
  const noop = () => {};
  const els = new Map();
  const getEl = (id) => {
    if (!els.has(id)) {
      const e = makeStubEl();
      e.id = id;
      e.hidden = true;
      els.set(id, e);
    }
    return els.get(id);
  };
  const listeners = new Map();
  const addListener = (type, fn) => {
    if (!listeners.has(type)) listeners.set(type, []);
    listeners.get(type).push(fn);
  };
  const fire = (type, event) => {
    for (const fn of (listeners.get(type) || [])) fn(event);
  };
  const store = new Map();
  const windowObj = {
    __ln: {},
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    location: { search: searchParams || '?help=0', href: 'http://localhost/drone-flight.html' },
    addEventListener: addListener,
    removeEventListener: noop,
    requestAnimationFrame: () => 0,
    setTimeout: () => 0,
    clearTimeout: noop,
  };
  const sandbox = {
    console,
    window: windowObj,
    document: {
      documentElement: getEl('html'),
      body: getEl('body'),
      title: 'Drone Lab Flight',
      createElement: () => makeStubEl(),
      querySelector: () => makeStubEl(),
      querySelectorAll: () => [],
      getElementById: (id) => getEl(id),
      addEventListener: addListener,
    },
    location: windowObj.location,
    navigator: { getGamepads: () => [] },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
    },
    performance: { now: () => 0 },
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    addEventListener: addListener,
    removeEventListener: noop,
    requestAnimationFrame: () => 0,
    setTimeout: () => 0,
    clearTimeout: noop,
    URLSearchParams,
    Math, JSON, Object, Array, String, Number, Date, isFinite, parseFloat, parseInt, Set, Map,
    AudioContext: undefined,
    webkitAudioContext: undefined,
  };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);

  const shared = ['src/core.js', 'src/drones-data.js', 'src/drone-draw.js']
    .map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n;\n');
  vm.runInContext(shared, sandbox, { filename: 'flight-shared.js' });

  const flightBlocks = extractInlineScripts(path.join(ROOT, 'src/drone-flight.html'));
  assert(flightBlocks.length > 0, 'expected inline <script> in src/drone-flight.html');
  for (const b of flightBlocks) {
    vm.runInContext(b.code, sandbox, { filename: `drone-flight.html#script${b.index}` });
  }

  return {
    sandbox,
    sim: windowObj.__sim,
    fire,
    pressKey(key) {
      fire('keydown', { key, repeat: false, target: { tagName: 'BODY' }, preventDefault: noop });
      fire('keyup', { key, target: { tagName: 'BODY' } });
    },
  };
}

/* ---------- MAIN ---------- */
(async () => {
  /* ===== 1. Script Syntax Checks ===== */
  section('1. Script Syntax Checks');

  const jsFiles = [
    'src/core.js',
    'src/drones-data.js',
    'src/drone-draw.js',
    'vr/vr-style.js',
    'vr/vr-scene.js',
    'vr/vr-app.js',
    'tools/svg-snapshot.js',
    'tools/vr-payload-smoke.js',
    'tools/test-suite.js',
  ];
  for (const rel of jsFiles) {
    const full = path.join(ROOT, rel);
    await test(`syntax: ${rel}`, () => {
      assert(fs.existsSync(full), `missing file: ${rel}`);
      execFileSync(process.execPath, ['--check', full], { stdio: ['pipe', 'pipe', 'pipe'] });
    });
  }

  const htmlFiles = [
    'src/drone-lab.html',
    'src/drone-assembly.html',
    'src/drone-flight.html',
    'vr/index.html',
    'vr/self-test.html',
  ];
  for (const rel of htmlFiles) {
    const full = path.join(ROOT, rel);
    await test(`inline <script> syntax: ${rel}`, () => {
      assert(fs.existsSync(full), `missing file: ${rel}`);
      const blocks = extractInlineScripts(full);
      assert(blocks.length > 0, `no inline scripts found in ${rel}`);
      for (const b of blocks) {
        checkSyntaxCode(b.code, `${rel}#script${b.index}`, b.isModule);
      }
    });
  }

  /* ===== 2. Data Integrity ===== */
  section('2. Data Integrity (src/drones-data.js)');

  const drawCtx = createDrawingContext(false);
  const drones = vm.runInContext('DL_DRONES', drawCtx);
  const pals = vm.runInContext('PALS', drawCtx);
  const dlParts = vm.runInContext('DL_PARTS', drawCtx);
  const ready = drones.filter(d => d.geo);

  await test('unique drone IDs and at least 11 ready drones', () => {
    const ids = new Set();
    for (const d of drones) {
      assert(typeof d.id === 'string' && d.id.length > 0, 'drone missing id');
      assert(!ids.has(d.id), `duplicate drone id: ${d.id}`);
      ids.add(d.id);
    }
    assert(ready.length >= 11, `expected >= 11 ready drones, got ${ready.length}`);
  });

  await test('every ready drone has valid geo, wt, fly, facts, and pal in PALS', () => {
    for (const d of ready) {
      assert(d.geo && typeof d.geo === 'object', `${d.id}: missing geo`);
      assert(d.wt && typeof d.wt === 'object', `${d.id}: missing wt`);
      assert(d.fly && typeof d.fly === 'object', `${d.id}: missing fly`);
      assert(d.fly.mass > 0 && Number.isFinite(d.fly.mass), `${d.id}: invalid fly.mass`);
      assert(Array.isArray(d.facts) && d.facts.length > 0, `${d.id}: missing facts`);
      assert(pals[d.pal], `${d.id}: pal '${d.pal}' not in PALS`);
    }
  });

  await test('every part key emitted by ddModel (except arrow/thrust) exists in DL_PARTS', () => {
    const missing = [];
    for (const d of ready) {
      drawCtx.__D = d;
      drawCtx.__opt = { show: () => 1, drop: 0 };
      const m = vm.runInContext('ddModel(__D, __opt)', drawCtx);
      for (const it of m.items) {
        if (it.key === 'arrow' || it.key === 'thrust') continue;
        if (!dlParts[it.key]) missing.push(`${d.id}/${it.key}`);
      }
    }
    assert.strictEqual(missing.length, 0, `unknown part keys: ${[...new Set(missing)].join(', ')}`);
  });

  await test('every ready drone wt sum matches Math.round(D.fly.mass * 1000) within ±5g (and mini <= 249g)', () => {
    const mismatches = [];
    for (const d of ready) {
      const target = Math.round(d.fly.mass * 1000);
      const sum = Object.values(d.wt).reduce((a, b) => a + (Number(b) || 0), 0);
      if (Math.abs(sum - target) > 5) {
        mismatches.push(`${d.id}: wt sum ${sum.toFixed(1)}g vs fly.mass ${target}g (diff ${(sum - target).toFixed(1)}g)`);
      }
      if (d.id === 'mini') {
        assert(target <= 249, `mini fly.mass should be <= 249g, got ${target}g`);
        assert(sum <= 249.5, `mini wt sum should be <= 249g, got ${sum.toFixed(1)}g`);
      }
    }
    assert.strictEqual(mismatches.length, 0, mismatches.join('; '));
  });

  await test('ddExtent(D) returns finite positive { r, h } for every ready drone', () => {
    for (const d of ready) {
      drawCtx.__D = d;
      const ext = vm.runInContext('ddExtent(__D)', drawCtx);
      assert(ext && Number.isFinite(ext.r) && ext.r > 0, `${d.id}: invalid extent.r = ${ext && ext.r}`);
      assert(ext && Number.isFinite(ext.h) && ext.h > 0, `${d.id}: invalid extent.h = ${ext && ext.h}`);
    }
  });

  /* ===== 3. VR Style & Multi-material Payload ===== */
  section('3. VR Style & Multi-material Payload');

  const VS = await import('../vr/vr-style.js');
  const vrCtx = createDrawingContext(true);
  const vrDrones = vm.runInContext('DL_DRONES', vrCtx);

  await test('toneW, step3, mix, and faceNormal produce valid tones & normals', () => {
    const c = VS.mix('#000000', '#ffffff', 0.5);
    assert(typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c), `unexpected mix output: ${c}`);
    const sHi = VS.step3(1, 0.5, -0.5, VS.METAL);
    const sLo = VS.step3(-1, 0.5, -0.5, VS.METAL);
    assert.strictEqual(sHi, VS.METAL.l, 'step3 high should return mat.l');
    assert.strictEqual(sLo, VS.METAL.d, 'step3 low should return mat.d');
    const tTop = VS.toneW([0, 0, 1], VS.METAL, 'in');
    const tBot = VS.toneW([0, 0, -1], VS.METAL, 'in');
    assert.notStrictEqual(tTop, tBot, 'toneW should distinguish top and bottom normals');
    const n = VS.faceNormal([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]]);
    assert(Math.abs(n[2] - 1) < 1e-6, `expected +Z unit normal, got ${JSON.stringify(n)}`);
  });

  await test('facesToGeometry deduplicates shared edges and builds valid triangle geometry', () => {
    const cubeFaces = [
      [[0,0,0],[1,0,0],[1,1,0],[0,1,0]],
      [[0,0,1],[0,1,1],[1,1,1],[1,0,1]],
      [[0,0,0],[0,0,1],[1,0,1],[1,0,0]],
      [[1,0,0],[1,0,1],[1,1,1],[1,1,0]],
      [[1,1,0],[1,1,1],[0,1,1],[0,1,0]],
      [[0,1,0],[0,1,1],[0,0,1],[0,0,0]],
    ];
    const g = VS.facesToGeometry(cubeFaces, VS.METAL, 'in');
    assert(g && g.position && g.color && g.edge, 'facesToGeometry should return { position, color, edge }');
    // 6 quad faces = 12 triangles = 36 vertices (3 floats each = 108)
    assert.strictEqual(g.position.length / 3, 36, 'cube should have 36 vertices');
    // Shared edges between adjacent faces should be deduplicated (12 unique edges, 6 floats each)
    const segPairs = g.edge.length / 6;
    assert(segPairs <= 12 && segPairs > 0, `expected deduplicated cube edges <= 12, got ${segPairs}`);
  });

  await test('multi-material ddCat preserves distinct materials for freestyle motor & bolt module', () => {
    for (const [id, partKey] of [['freestyle', 'motor'], ['bolt', 'module']]) {
      const D = vrDrones.find(d => d.id === id);
      assert(D, `missing drone ${id}`);
      vrCtx.__D = D;
      vrCtx.__opt = { show: () => 1, drop: 0 };
      const m = vm.runInContext('ddModel(__D, __opt)', vrCtx);
      const item = m.items.find(it => it.key === partKey && it.vr);
      assert(item, `missing VR item for ${id}/${partKey}`);
      assert.strictEqual(item.vr.kind, 'group',
        `${id}/${partKey} expected kind='group' preserving sub-part materials, got '${item.vr.kind}'`);
      assert(Array.isArray(item.vr.parts) && item.vr.parts.length > 1,
        `${id}/${partKey} expected > 1 group parts`);

      const grp = VS.partMesh(item.vr);
      const meshes = [];
      const collect = (node) => {
        if (!node) return;
        if (node.isMesh) meshes.push(node);
        if (node.children) for (const c of node.children) collect(c);
      };
      collect(grp);
      assert(meshes.length > 1, `${id}/${partKey} partMesh should produce multiple meshes, got ${meshes.length}`);

      const palettes = new Set(meshes.map(mesh => {
        const col = mesh.geometry.attributes.color;
        if (!col || col.count === 0) return 'none';
        return `${col.getX(0).toFixed(3)},${col.getY(0).toFixed(3)},${col.getZ(0).toFixed(3)}`;
      }));
      assert(palettes.size > 1,
        `${id}/${partKey} meshes should have distinct baked vertex colors, got ${palettes.size}`);
    }
  });

  await test('boardMesh and shadowMesh build valid non-empty geometries', () => {
    const bm = VS.boardMesh([[-150, -120, 0], [150, 120, 60]]);
    assert(bm, 'boardMesh returned falsy');
    const slab = bm.isMesh ? bm : (bm.children && bm.children.find(c => c.isMesh));
    assert(slab, 'boardMesh should contain a slab mesh');
    const slabPos = slab.geometry && slab.geometry.attributes ? slab.geometry.attributes.position : null;
    assert(slabPos && slabPos.count >= 3, 'boardMesh slab geometry should have >= 3 vertices');
    let maxAbsX = 0;
    for (let i = 0; i < slabPos.count; i++) maxAbsX = Math.max(maxAbsX, Math.abs(slabPos.getX(i)));
    assert(maxAbsX > 0.15, `expected boardMesh slab to span beyond ±0.15m in X (using passed bbox, not ±100mm fallback), got max |x|=${maxAbsX.toFixed(4)}`);

    const sm = VS.shadowMesh([[0, 0, 10], [100, 0, 10], [100, 100, 10], [0, 100, 10]], 0);
    assert(sm, 'shadowMesh returned falsy');
    const smMesh = sm.isMesh ? sm : (sm.children && sm.children.find(c => c.isMesh));
    const pos = smMesh && smMesh.geometry ? smMesh.geometry.attributes.position : null;
    assert(pos && pos.count >= 3, 'shadowMesh geometry should have >= 3 vertices');
  });

  await test('disposeObject works without throwing and does not dispose shared materials', () => {
    assert.strictEqual(typeof VS.disposeObject, 'function', 'vr-style.js missing disposeObject export');
    const D = vrDrones.find(d => d.id === 'freestyle');
    vrCtx.__D = D;
    vrCtx.__opt = { show: () => 1, drop: 0 };
    const m = vm.runInContext('ddModel(__D, __opt)', vrCtx);
    const vrItem = m.items.find(it => it.vr);
    const grp = VS.partMesh(vrItem.vr);
    const sharedMat = VS.solidMaterial();
    let matDisposed = false;
    const origDispose = sharedMat.dispose;
    sharedMat.dispose = () => { matDisposed = true; };
    try {
      VS.disposeObject(grp);
      assert.strictEqual(matDisposed, false, 'disposeObject must NOT dispose shared solidMaterial');
    } finally {
      sharedMat.dispose = origDispose;
    }
  });

  /* ===== 4. Flight Simulator Physics & Logic ===== */
  section('4. Flight Simulator Physics & Logic (src/drone-flight.html)');

  await test('buildCraft produces positive foot, rad, and inertia I for all 11 ready drones', () => {
    for (const d of ready) {
      const h = createFlightSimContext(`?d=${d.id}&env=field&help=0`);
      assert.strictEqual(h.sim.drone().id, d.id, `expected drone '${d.id}', got '${h.sim.drone().id}'`);
      const cr = h.sim.craft();
      assert(cr && Number.isFinite(cr.foot) && cr.foot > 0, `${d.id}: invalid foot=${cr && cr.foot}`);
      assert(cr && Number.isFinite(cr.rad) && cr.rad > 0, `${d.id}: invalid rad=${cr && cr.rad}`);
      assert(Array.isArray(cr.I) && cr.I.length === 3 && cr.I.every(v => Number.isFinite(v) && v > 0),
        `${d.id}: invalid inertia I=${JSON.stringify(cr && cr.I)}`);
    }
  });

  await test('freestyle: arming blocked with high throttle in Acro mode, succeeds when low & level', () => {
    const h = createFlightSimContext('?d=freestyle&env=field&help=0');
    assert.strictEqual(h.sim.drone().id, 'freestyle');
    const s = h.sim.state();
    s.mode = 'acro';
    h.sim.stick.L[1] = 0.5;
    h.pressKey('Enter');
    assert.strictEqual(s.armed, false, 'arming should be blocked when throttle is high in acro mode');
    h.sim.stick.L[1] = -1;
    h.pressKey('Enter');
    assert.strictEqual(s.armed, true, 'arming should succeed when throttle is low and craft is level');
  });

  await test('mini: climbing lifts pos[2] above ground and drains battery', () => {
    const h = createFlightSimContext('?d=mini&env=field&help=0');
    assert.strictEqual(h.sim.drone().id, 'mini');
    const s = h.sim.state();
    s.mode = 'gps';
    h.pressKey('Enter');
    assert.strictEqual(s.armed, true, 'mini should arm in gps mode');
    const z0 = s.pos[2];
    const v0 = s.cellV;
    h.sim.stick.L[1] = 0.8;
    for (let i = 0; i < 600; i++) h.sim.step(1 / 240);
    assert(s.pos[2] > z0 + 0.5, `expected mini to climb above ground (z0=${z0.toFixed(2)}, z=${s.pos[2].toFixed(2)})`);
    assert(s.used > 0, `expected battery drain used > 0, got ${s.used}`);
    assert(s.cellV < Math.min(4.2, v0 + 1e-6), `expected cell voltage drop below 4.2V, got ${s.cellV}`);
  });

  await test('ghost (heli): hover in GPS/angle mode maintains stable altitude & low yaw drift', () => {
    const h = createFlightSimContext('?d=ghost&env=field&help=0');
    assert.strictEqual(h.sim.drone().id, 'ghost');
    const s = h.sim.state();
    s.mode = 'gps';
    h.pressKey('Enter');
    assert.strictEqual(s.armed, true, 'ghost should arm');
    // Lift off briefly
    h.sim.stick.L[1] = 0.7;
    for (let i = 0; i < 480; i++) h.sim.step(1 / 240);
    // Hover with centered sticks for 1s
    h.sim.stick.L[0] = 0;
    h.sim.stick.L[1] = 0;
    h.sim.stick.R[0] = 0;
    h.sim.stick.R[1] = 0;
    const zHover = s.pos[2];
    for (let i = 0; i < 240; i++) h.sim.step(1 / 240);
    assert(!s.crashed, `ghost crashed during hover: ${s.crashed}`);
    assert(Math.abs(s.pos[2] - zHover) < 1.5,
      `ghost altitude drifted too far during hover: ${zHover.toFixed(2)} -> ${s.pos[2].toFixed(2)}`);
    assert(Math.abs(s.w[2]) < 0.5,
      `ghost yaw rate too high during hover: |w[2]| = ${Math.abs(s.w[2]).toFixed(3)} rad/s`);
  });

  await test('range bullseye hit sets S.hit.bull === true, freezes drone, and blocks re-arming', () => {
    const h = createFlightSimContext('?d=freestyle&env=range&help=0');
    assert.strictEqual(h.sim.drone().id, 'freestyle');
    const s = h.sim.state();
    s.mode = 'gps';
    h.pressKey('Enter');
    assert.strictEqual(s.armed, true, 'should arm on range');

    // Target board is at x=120, y=0, z=9 (fly toward +X at bullseye height until hit)
    const cr = h.sim.craft();
    s.pos[0] = 119.5 - cr.rad;
    s.pos[1] = 0;
    s.pos[2] = 9;
    s.vel[0] = 8;
    s.vel[1] = 0;
    s.vel[2] = 0;
    for (let i = 0; i < 60 && !s.hit; i++) h.sim.step(1 / 240);

    assert(s.hit && s.hit.bull === true, `expected bullseye hit, got ${JSON.stringify(s.hit)}`);
    assert.strictEqual(s.armed, false, 'bullseye hit should disarm drone');
    const frozenPos = s.pos.slice();
    h.sim.stick.L[1] = -1;
    h.pressKey('Enter');
    assert.strictEqual(s.armed, false, 're-arming must be blocked after bullseye hit');
    h.sim.step(1 / 240);
    assert.deepStrictEqual(s.pos, frozenPos, 'drone must stay frozen after bullseye hit');
  });

  await test('range outer-ring miss sets bull === false, does not log leaderboard, and blocks re-arming', () => {
    const h = createFlightSimContext('?d=freestyle&env=range&help=0');
    assert.strictEqual(h.sim.drone().id, 'freestyle');
    const s = h.sim.state();
    s.mode = 'gps';
    h.pressKey('Enter');
    assert.strictEqual(s.armed, true, 'should arm on range');

    const cr = h.sim.craft();
    s.pos[0] = 119.5 - cr.rad;
    s.pos[1] = 3.0;
    s.pos[2] = 9;
    s.vel[0] = 8;
    s.vel[1] = 0;
    s.vel[2] = 0;
    for (let i = 0; i < 60 && !s.hit; i++) h.sim.step(1 / 240);

    assert(s.hit && s.hit.bull === false && s.hit.off > 1.5,
      `expected outer-ring miss (bull=false, off>1.5), got ${JSON.stringify(s.hit)}`);
    assert.strictEqual(h.sandbox.localStorage.getItem('dl-leaderboard'), null,
      'outer-ring miss must not record a leaderboard entry');
    h.sim.stick.L[1] = -1;
    h.pressKey('Enter');
    assert.strictEqual(s.armed, false, 're-arming must be blocked after outer-ring hit');
  });

  await test('fallback safety: ?d=wing&env=bogus&help=0 falls back to freestyle and field', () => {
    const h = createFlightSimContext('?d=wing&env=bogus&help=0');
    assert.strictEqual(h.sim.drone().id, 'freestyle', 'unready drone should fall back to freestyle');
    const env = h.sandbox.document.getElementById('selEnv').value;
    assert.strictEqual(env, 'field', `bogus env should fall back to 'field', got '${env}'`);
  });

  await test('reset behavior: pressing r after a target hit clears hit, disarms, and resets near spawn', () => {
    const h = createFlightSimContext('?d=freestyle&env=range&help=0');
    assert.strictEqual(h.sim.drone().id, 'freestyle');
    const s = h.sim.state();
    const spawn = s.pos.slice();
    s.mode = 'gps';
    h.pressKey('Enter');
    const cr = h.sim.craft();
    s.pos[0] = 119.5 - cr.rad;
    s.pos[1] = 0;
    s.pos[2] = 9;
    s.vel[0] = 8;
    s.vel[1] = 0;
    s.vel[2] = 0;
    for (let i = 0; i < 60 && !s.hit; i++) h.sim.step(1 / 240);
    assert(s.hit, 'expected target hit before testing reset');

    h.pressKey('r');
    const s2 = h.sim.state();
    assert.strictEqual(s2.hit, null, 'pressing r should clear S.hit');
    assert.strictEqual(s2.armed, false, 'pressing r should leave drone disarmed');
    const dist = Math.hypot(s2.pos[0] - spawn[0], s2.pos[1] - spawn[1], s2.pos[2] - spawn[2]);
    assert(dist < 1, `expected pos reset near spawn ${JSON.stringify(spawn)}, got ${JSON.stringify(s2.pos)}`);
  });

  /* ===== 5. VR Scene Behavior (vr/vr-scene.js) ===== */
  section('5. VR Scene Behavior (vr/vr-scene.js)');

  const noop = () => {};
  const makeStubCanvas = () => ({
    width: 128,
    height: 64,
    getContext: () => ({
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      textBaseline: '',
      measureText: (t) => ({ width: String(t || '').length * 14 }),
      scale: noop,
      beginPath: noop,
      roundRect: noop,
      rect: noop,
      fill: noop,
      stroke: noop,
      fillText: noop,
    }),
  });
  globalThis.window = globalThis.window || { __ln: {} };
  globalThis.document = globalThis.document || { createElement: makeStubCanvas };
  globalThis.DD_VR = true;
  globalThis.DD_O = [0, 0, 0];
  globalThis.DD_T = { r: 0, p: 0, y: 0, zc: 0, lift: 0 };
  globalThis.DD_DZ = [0, 0, 0];
  for (const name of ['DL_DRONES', 'DL_STEPS', 'DL_PARTS', 'ddModel', 'ddExtent']) {
    globalThis[name] = vm.runInContext(name, vrCtx);
  }
  const { buildDrone } = await import('../vr/vr-scene.js');

  await test('buildDrone(D) builds cleanly for all 11 ready drones', () => {
    for (const d of vrDrones.filter(x => x.ready)) {
      const dr = buildDrone(d);
      assert(dr.partCount > 0, `${d.id}: expected partCount > 0, got ${dr.partCount}`);
      assert(dr.stepCount > 0, `${d.id}: expected stepCount > 0, got ${dr.stepCount}`);
      assert(Array.isArray(dr.bbox) && dr.bbox.length === 2, `${d.id}: invalid bbox`);
      for (const pt of dr.bbox) {
        for (const v of pt) assert(Number.isFinite(v), `${d.id}: non-finite bbox value ${v}`);
      }
      dr.dispose();
    }
  });

  await test('freestyle step-by-step build shows inner parts when reached even with xrT = 0', () => {
    const d = vrDrones.find(x => x.id === 'freestyle');
    const dr = buildDrone(d);
    dr.setXR(0);
    const seen = { esc: false, fc: false, wire: false };
    for (let step = 1; step <= dr.stepCount; step++) {
      dr.setStep(step, 1);
      for (const key of ['esc', 'fc', 'wire']) {
        const innerParts = dr.parts.filter(p => p.inner && p.key === key && dr.steps.indexOf(p.step) <= step - 1);
        for (const p of innerParts) {
          assert.strictEqual(p.at.visible, true, `step ${step}: inner part '${key}' must be visible at xrT=0`);
          seen[key] = true;
        }
      }
    }
    assert(seen.esc && seen.fc && seen.wire, `expected to check esc, fc, wire; saw ${JSON.stringify(seen)}`);
    dr.dispose();
  });

  await test('see-through setXR(1) ghosts covers and hides silhouettes; setXR(0) restores both', () => {
    const d = vrDrones.find(x => x.id === 'freestyle');
    const dr = buildDrone(d);
    dr.setStep(dr.stepCount, 1);
    const covers = dr.parts.filter(p => p.cover && p.bodies.length > 0);
    assert(covers.length > 0, 'expected at least one cover part on freestyle');

    dr.setXR(1);
    for (const p of covers) {
      for (const b of p.bodies) {
        assert(b.material.opacity < 0.3, `cover '${p.key}' opacity at xr=1 should be < 0.3, got ${b.material.opacity}`);
        assert.strictEqual(b.material.depthWrite, false, `cover '${p.key}' depthWrite at xr=1 should be false`);
      }
      for (const s of p.sils) {
        assert.strictEqual(s.visible, false, `cover '${p.key}' silhouette at xr=1 should be hidden`);
      }
    }

    dr.setXR(0);
    for (const p of covers) {
      for (const b of p.bodies) {
        assert.strictEqual(b.material.opacity, 1, `cover '${p.key}' opacity at xr=0 should be 1, got ${b.material.opacity}`);
        assert.strictEqual(b.material.depthWrite, true, `cover '${p.key}' depthWrite at xr=0 should be true`);
      }
      for (const s of p.sils) {
        assert.strictEqual(s.visible, true, `cover '${p.key}' silhouette at xr=0 should be visible`);
      }
    }
    dr.dispose();
  });

  await test('ghost labels pill for key motor uses D.partText override (ROTOR HEAD)', () => {
    const d = vrDrones.find(x => x.id === 'ghost');
    const dr = buildDrone(d);
    const keys = dr.labels.keys();
    const motorIdx = keys.indexOf('motor');
    assert(motorIdx >= 0, 'expected motor label key on ghost');
    const pillMesh = dr.labels.layer.children[motorIdx * 2];
    assert(pillMesh && pillMesh.userData, 'expected pill mesh for motor label');
    assert.strictEqual(pillMesh.userData.text, 'ROTOR HEAD',
      `expected ghost motor pill text 'ROTOR HEAD', got '${pillMesh.userData.text}'`);
    dr.dispose();
  });

  await test('ghost setSpin(90) rotates main rotor around Z and tail rotor around Y', () => {
    const d = vrDrones.find(x => x.id === 'ghost');
    const dr = buildDrone(d);
    dr.setSpin(90);
    const mainRotor = dr.parts.find(p => p.key === 'rotor' && Math.abs(p.at.rotation.z) > 1e-4);
    const tailRotor = dr.parts.find(p => p.key === 'tailrotor' && Math.abs(p.at.rotation.y) > 1e-4);
    assert(mainRotor, 'expected ghost main rotor pivot rotation.z to change on setSpin(90)');
    assert(tailRotor, 'expected ghost tail rotor pivot rotation.y to change on setSpin(90)');
    assert(Math.abs(Math.abs(mainRotor.at.rotation.z) - Math.PI / 2) < 1e-4,
      `expected |main rotor rotation.z| == pi/2, got ${mainRotor.at.rotation.z}`);
    assert(Math.abs(tailRotor.at.rotation.y) > Math.abs(mainRotor.at.rotation.z),
      `expected tail rotor |rotation.y| to spin faster than main rotor (${mainRotor.at.rotation.z}), got ${tailRotor.at.rotation.y}`);
    dr.dispose();
  });

  await test('buildDrone().dispose() runs cleanly and does not dispose shared solidMaterial()', () => {
    const d = vrDrones.find(x => x.id === 'freestyle');
    const dr = buildDrone(d);
    const sharedMat = VS.solidMaterial();
    let matDisposed = false;
    const origDispose = sharedMat.dispose;
    sharedMat.dispose = () => { matDisposed = true; };
    try {
      dr.dispose();
      assert.strictEqual(matDisposed, false, 'dispose() must NOT dispose shared solidMaterial()');
    } finally {
      sharedMat.dispose = origDispose;
    }
  });

  /* ===== 6. Assembly Page Invariants (src/drone-assembly.html) ===== */
  section('6. Assembly Page Invariants (src/drone-assembly.html)');

  const assemblyHtml = fs.readFileSync(path.join(ROOT, 'src/drone-assembly.html'), 'utf8');

  await test('src/drone-assembly.html guards !DR.ready', () => {
    assert(/if\s*\(\s*!DR\.ready\s*\)/.test(assemblyHtml),
      'expected src/drone-assembly.html to guard !DR.ready');
  });

  await test('src/drone-assembly.html uses dlPart helper for D.partText override', () => {
    assert(/const\s+dlPart\s*=\s*k\s*=>\s*\(\s*DR\.partText\s*&&\s*DR\.partText\[k\]\s*\)\s*\|\|\s*DL_PARTS\[k\]/.test(assemblyHtml),
      'expected src/drone-assembly.html to define dlPart with DR.partText override');
  });

  await test('src/drone-assembly.html guards dlBuildAll against re-entrancy', () => {
    assert(/function\s+dlBuildAll\s*\([^)]*\)\s*\{[\s\S]{0,200}if\s*\(\s*st\.building\s*\)\s*return/.test(assemblyHtml),
      'expected dlBuildAll to guard against re-entrancy with if (st.building) return');
  });

  await test('src/drone-assembly.html uses Math.round(st.cur.y/(2*Math.PI)) for yaw idle termination', () => {
    assert(/Math\.round\(\s*st\.cur\.y\s*\/\s*\(\s*2\s*\*\s*Math\.PI\s*\)\s*\)/.test(assemblyHtml),
      'expected yaw idle termination to use Math.round(st.cur.y/(2*Math.PI))');
  });

  /* ---------- Summary ---------- */
  console.log('\n=== Summary ===');
  for (const sec of sections) {
    const status = sec.fail === 0 ? 'PASS' : 'FAIL';
    console.log(`  [${status}] ${sec.name}: ${sec.pass} passed, ${sec.fail} failed`);
  }
  console.log(`\nTotal: ${totalPass} passed, ${totalFail} failed`);
  if (totalFail > 0) process.exit(1);
})();
