import * as THREE from "three";
import { pointFree, type AABB } from "./physics";
import type { MapDef } from "@/lib/maps";

export interface V3 {
  x: number;
  y: number;
  z: number;
}

export interface MapData {
  group: THREE.Group;
  colliders: AABB[];
  spawnsA: V3[];
  spawnsB: V3[];
  free: V3[];
  pickups: V3[];
  objectives: V3[];
  extraction: V3;
  size: number;
  sun: THREE.DirectionalLight;
  sky: THREE.Mesh;
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, repeat = 1) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function buildMap(scene: THREE.Scene, def: MapDef, shadows: boolean): MapData {
  const rnd = mulberry(def.seed);
  const R = (a: number, b: number) => a + rnd() * (b - a);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
  const S = def.size;
  const group = new THREE.Group();
  scene.add(group);
  const cols: AABB[] = [];
  const box = new THREE.BoxGeometry(1, 1, 1);
  const matCache = new Map<string, THREE.MeshStandardMaterial>();
  const M = (hex: string, rough = 0.85, metal = 0.05) => {
    const k = hex + rough + metal;
    let m = matCache.get(k);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal });
      matCache.set(k, m);
    }
    return m;
  };
  const glow = (hex: string) => {
    const k = "g" + hex;
    let m = matCache.get(k);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: "#111111", emissive: hex, emissiveIntensity: 2.2 });
      matCache.set(k, m);
    }
    return m;
  };

  const add = (cx: number, y0: number, cz: number, w: number, h: number, d: number, mat: THREE.Material, collide = true, cast = true) => {
    const m = new THREE.Mesh(box, mat);
    m.scale.set(w, h, d);
    m.position.set(cx, y0 + h / 2, cz);
    m.castShadow = cast && shadows;
    m.receiveShadow = true;
    group.add(m);
    if (collide) cols.push({ minX: cx - w / 2, maxX: cx + w / 2, minY: y0, maxY: y0 + h, minZ: cz - d / 2, maxZ: cz + d / 2 });
    return m;
  };

  // ---------- palette per theme ----------
  const pal = {
    harbor: { wall: "#8d9399", roof: "#575d64", cont: ["#b5483a", "#2f5d8a", "#d9a233", "#3f7d4f", "#7a7f85", "#8c4a2f"], crate: "#8b6a3e", conc: "#9aa0a6" },
    desert: { wall: "#c7a46c", roof: "#a98655", cont: ["#b08a52"], crate: "#7a5a35", conc: "#d2b27a" },
    city: { wall: "#2b2f3d", roof: "#1d202b", cont: ["#394057", "#4a3b57"], crate: "#3b3f4f", conc: "#555b6e" },
    arctic: { wall: "#8b5a3c", roof: "#f2f6fa", cont: ["#5b7a99", "#a14d3c", "#4d6b55"], crate: "#6b5a46", conc: "#aab6c2" },
    jungle: { wall: "#6f7b66", roof: "#4f5a49", cont: ["#55624c"], crate: "#6b5232", conc: "#7d8a72" },
    arena: { wall: "#4a5568", roof: "#2d3748", cont: ["#4a5568"], crate: "#2d3a52", conc: "#64748b" },
  }[def.theme];

  // ---------- ground ----------
  const groundTex = canvasTex(
    256,
    (g, s) => {
      g.fillStyle = def.ground;
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < 2600; i++) {
        g.fillStyle = rnd() < 0.5 ? def.ground2 : "rgba(255,255,255,0.05)";
        g.globalAlpha = 0.15 + rnd() * 0.35;
        const r = 1 + rnd() * 3;
        g.fillRect(rnd() * s, rnd() * s, r, r);
      }
      g.globalAlpha = 0.18;
      g.strokeStyle = def.ground2;
      g.lineWidth = 2;
      if (def.theme === "harbor" || def.theme === "city" || def.theme === "arena") {
        g.strokeRect(0, 0, s, s);
        g.beginPath();
        g.moveTo(s / 2, 0);
        g.lineTo(s / 2, s);
        g.moveTo(0, s / 2);
        g.lineTo(s, s / 2);
        g.stroke();
      }
      g.globalAlpha = 1;
    },
    (S * 2 + 40) / 8,
  );
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(S * 2 + 40, S * 2 + 40), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95, metalness: 0 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);
  const far = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ color: def.ground2 }));
  far.rotation.x = -Math.PI / 2;
  far.position.y = -0.05;
  group.add(far);

  // ---------- boundary ----------
  const bw = M(pal.conc, 0.9, 0.05);
  add(0, 0, -S - 0.5, S * 2 + 2, 7, 1, bw);
  add(0, 0, S + 0.5, S * 2 + 2, 7, 1, bw);
  add(-S - 0.5, 0, 0, 1, 7, S * 2 + 2, bw);
  add(S + 0.5, 0, 0, 1, 7, S * 2 + 2, bw);
  add(0, 7, 0, 0.01, 0.01, 0.01, bw, false, false).visible = false;

  // ---------- helpers for props ----------
  const placed: { x: number; z: number; r: number }[] = [];
  const tryPlace = (r: number, attempts = 40) => {
    for (let i = 0; i < attempts; i++) {
      const x = R(-S + r + 3, S - r - 3);
      const z = R(-S + r + 3, S - r - 3);
      if (Math.abs(z) > S - 13 && Math.abs(x) < S * 0.75) continue; // keep spawn zones clear
      if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r + 1.8)) continue;
      placed.push({ x, z, r });
      return { x, z };
    }
    return null;
  };

  const wallX = (x0: number, x1: number, z: number, h: number, mat: THREE.Material, gap?: [number, number], t = 0.4, y0 = 0) => {
    if (!gap) return void add((x0 + x1) / 2, y0, z, x1 - x0, h, t, mat);
    const [g0, g1] = gap;
    if (g0 > x0) add((x0 + g0) / 2, y0, z, g0 - x0, h, t, mat);
    if (x1 > g1) add((g1 + x1) / 2, y0, z, x1 - g1, h, t, mat);
    if (h > 2.6) add((g0 + g1) / 2, y0 + 2.6, z, g1 - g0, h - 2.6, t, mat);
  };
  const wallZ = (z0: number, z1: number, x: number, h: number, mat: THREE.Material, gap?: [number, number], t = 0.4, y0 = 0) => {
    if (!gap) return void add(x, y0, (z0 + z1) / 2, t, h, z1 - z0, mat);
    const [g0, g1] = gap;
    if (g0 > z0) add(x, y0, (z0 + g0) / 2, t, h, g0 - z0, mat);
    if (z1 > g1) add(x, y0, (g1 + z1) / 2, t, h, z1 - g1, mat);
    if (h > 2.6) add(x, y0 + 2.6, (g0 + g1) / 2, t, h - 2.6, g1 - g0, mat);
  };

  const building = (cx: number, cz: number, w: number, d: number, h: number, wallMat: THREE.Material, roofMat: THREE.Material) => {
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const door = (c: number): [number, number] => [c - 1.3, c + 1.3];
    const sides = [rnd() < 0.8, rnd() < 0.8, rnd() < 0.6, rnd() < 0.6];
    if (!sides.some(Boolean)) sides[0] = true;
    wallX(x0, x1, z0, h, wallMat, sides[0] ? door(cx + R(-1, 1)) : undefined);
    wallX(x0, x1, z1, h, wallMat, sides[1] ? door(cx + R(-1, 1)) : undefined);
    wallZ(z0, z1, x0, h, wallMat, sides[2] ? door(cz + R(-1, 1)) : undefined);
    wallZ(z0, z1, x1, h, wallMat, sides[3] ? door(cz + R(-1, 1)) : undefined);
    add(cx, h, cz, w + 0.8, 0.35, d + 0.8, roofMat);
    // interior cover
    add(cx + R(-w / 4, w / 4), 0, cz + R(-d / 4, d / 4), 1.3, 1.1, 1.3, M(pal.crate, 0.8, 0.1));
  };

  const crates = (x: number, z: number) => {
    const m = M(pal.crate, 0.8, 0.05);
    const n = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const s = R(1, 1.5);
      const ox = i * 1.4 - n * 0.7;
      add(x + ox, 0, z + R(-0.3, 0.3), s, s, s, m);
      if (rnd() < 0.4) add(x + ox, s, z, s * 0.8, s * 0.8, s * 0.8, M("#a07f4c", 0.8, 0.05));
    }
  };

  const container = (x: number, z: number) => {
    const rot = rnd() < 0.5;
    const w = rot ? 2.5 : 6.1;
    const d = rot ? 6.1 : 2.5;
    const c = pick(pal.cont);
    add(x, 0, z, w, 2.6, d, M(c, 0.55, 0.35));
    add(x, 2.6, z, w * 0.96, 0.1, d * 0.96, M("#222", 0.8, 0.3), false, false);
    // ribs
    for (let i = -2; i <= 2; i++) {
      if (rot) add(x + (i / 2) * 1.2, 0.1, z + d / 2 + 0.03, 0.12, 2.4, 0.05, M("#1d1d1d", 0.7, 0.4), false, false);
      else add(x + (i * 1.2), 0.1, z + d / 2 + 0.03, 0.12, 2.4, 0.05, M("#1d1d1d", 0.7, 0.4), false, false);
    }
    if (rnd() < 0.35) add(x + R(-0.5, 0.5), 2.7, z + R(-0.5, 0.5), w, 2.6, d, M(pick(pal.cont), 0.55, 0.35));
  };

  const barrier = (x: number, z: number) => {
    const rot = rnd() < 0.5;
    add(x, 0, z, rot ? 3.4 : 0.7, 1.05, rot ? 0.7 : 3.4, M(pal.conc, 0.9, 0.05));
  };

  const pillar = (x: number, z: number, h = R(3.5, 7)) => {
    add(x, 0, z, 1.1, h, 1.1, M(pal.conc, 0.9, 0.05));
    add(x, h, z, 1.5, 0.3, 1.5, M(pal.conc, 0.9, 0.05), false);
  };

  const ruinWall = (x: number, z: number) => {
    const alongX = rnd() < 0.5;
    const m = M(pick([pal.wall, pal.conc]), 0.95, 0.02);
    const segs = 3 + Math.floor(rnd() * 3);
    let off = -segs * 1.2;
    for (let i = 0; i < segs; i++) {
      const h = R(1.2, 3.8);
      const w = R(1.5, 3);
      if (rnd() < 0.8) {
        if (alongX) add(x + off, 0, z, w, h, 0.6, m);
        else add(x, 0, z + off, 0.6, h, w, m);
      }
      off += w + R(0, 1.4);
    }
  };

  const rock = (x: number, z: number) => {
    const s = R(1.2, 2.6);
    const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(s * 0.6, 0), M(def.theme === "arctic" ? "#cfd8e0" : def.theme === "jungle" ? "#5f6a58" : "#8a7a64", 0.95));
    mesh.position.set(x, s * 0.4, z);
    mesh.rotation.set(R(0, 3), R(0, 3), R(0, 3));
    mesh.scale.y = 0.8;
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    group.add(mesh);
    cols.push({ minX: x - s * 0.5, maxX: x + s * 0.5, minY: 0, maxY: s * 0.7, minZ: z - s * 0.5, maxZ: z + s * 0.5 });
  };

  const trees: { x: number; z: number; s: number }[] = [];
  const tree = (x: number, z: number) => {
    const s = R(0.8, 1.35);
    trees.push({ x, z, s });
    cols.push({ minX: x - 0.35 * s, maxX: x + 0.35 * s, minY: 0, maxY: 6 * s, minZ: z - 0.35 * s, maxZ: z + 0.35 * s });
  };

  // windows texture for towers
  let winMat: THREE.MeshStandardMaterial | null = null;
  const windowMat = () => {
    if (winMat) return winMat;
    const tex = canvasTex(256, (g, s) => {
      g.fillStyle = "#05060c";
      g.fillRect(0, 0, s, s);
      const cell = s / 8;
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          if (rnd() < 0.45) {
            g.fillStyle = pick(["#ffd27a", "#7ae7ff", "#ff7ad9", "#fff3c4", "#b69cff"]);
            g.fillRect(x * cell + 6, y * cell + 8, cell - 12, cell - 16);
          } else {
            g.fillStyle = "#0b0e1a";
            g.fillRect(x * cell + 6, y * cell + 8, cell - 12, cell - 16);
          }
        }
    });
    winMat = new THREE.MeshStandardMaterial({ color: "#000000", emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 1.1, roughness: 0.3, metalness: 0.5 });
    // keep texture reference so repeat can be tuned per-face via uv scale
    return winMat;
  };
  const faceWindows = (cx: number, cz: number, w: number, d: number, h: number) => {
    const mk = (pw: number, ph: number, px: number, pz: number, ry: number) => {
      const g = new THREE.PlaneGeometry(pw, ph);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(pw / 4)), uv.getY(i) * Math.max(1, Math.round(ph / 4)));
      const m = new THREE.Mesh(g, windowMat());
      m.position.set(px, ph / 2 + 0.2, pz);
      m.rotation.y = ry;
      group.add(m);
    };
    mk(w * 0.94, h - 0.5, cx, cz + d / 2 + 0.03, 0);
    mk(w * 0.94, h - 0.5, cx, cz - d / 2 - 0.03, Math.PI);
    mk(d * 0.94, h - 0.5, cx + w / 2 + 0.03, cz, Math.PI / 2);
    mk(d * 0.94, h - 0.5, cx - w / 2 - 0.03, cz, -Math.PI / 2);
  };
  const tower = (x: number, z: number) => {
    const w = R(8, 13);
    const d = R(8, 13);
    const h = R(10, 30);
    add(x, 0, z, w, h, d, M(pick(["#2b2f3d", "#232636", "#34384a"]), 0.5, 0.4));
    faceWindows(x, z, w, d, h);
    const neon = pick(["#ff2d95", "#22d3ee", "#a855f7", "#facc15"]);
    add(x, h, z, w + 0.2, 0.25, d + 0.2, glow(neon), false, false);
    return { w, d };
  };

  // ---------- layouts ----------
  const loop = (n: number, r: number, fn: (x: number, z: number) => void) => {
    for (let i = 0; i < n; i++) {
      const p = tryPlace(r);
      if (p) fn(p.x, p.z);
    }
  };
  const wallMat = M(pal.wall, 0.9, 0.05);
  const roofMat = M(pal.roof, 0.8, 0.2);

  if (def.theme === "harbor") {
    loop(3, 8, (x, z) => building(x, z, R(11, 14), R(8, 10), 4.2, wallMat, roofMat));
    loop(15, 4.5, container);
    loop(12, 2.5, crates);
    loop(8, 2, barrier);
  } else if (def.theme === "desert") {
    loop(5, 5, (x, z) => building(x, z, R(7, 10), R(6, 8), 3.4, wallMat, roofMat));
    loop(14, 4, ruinWall);
    loop(8, 2.5, crates);
    loop(10, 1.5, (x, z) => pillar(x, z));
    loop(10, 2, rock);
  } else if (def.theme === "city") {
    loop(13, 9, (x, z) => tower(x, z));
    loop(10, 2.5, barrier);
    loop(6, 2.5, crates);
    loop(2, 4.5, container);
  } else if (def.theme === "arctic") {
    loop(6, 5.5, (x, z) => building(x, z, R(7, 9), R(6, 7), 3.2, wallMat, roofMat));
    loop(40, 1.2, tree);
    loop(8, 2.5, crates);
    loop(4, 4.5, container);
    loop(8, 2, rock);
    loop(5, 2, barrier);
  } else if (def.theme === "jungle") {
    loop(80, 1.2, tree);
    loop(2, 7, (x, z) => {
      // stepped temple (walkable by stepping)
      const m = M(pal.wall, 0.95, 0.02);
      add(x, 0, z, 12, 0.5, 12, m);
      add(x, 0.5, z, 9, 0.5, 9, m);
      add(x, 1.0, z, 6, 0.5, 6, m);
      add(x, 1.5, z, 3, 1.8, 3, m);
    });
    loop(8, 4, ruinWall);
    loop(12, 2, rock);
    loop(4, 2.5, crates);
  } else {
    // arena: symmetric
    const m = M(pal.wall, 0.6, 0.4);
    const accent = glow("#22d3ee");
    add(0, 0, 0, 10, 0.5, 10, m);
    add(0, 0.5, 0, 6, 0.5, 6, m);
    add(0, 1.0, 0, 2.2, 3, 2.2, m);
    add(0, 4.0, 0, 2.6, 0.2, 2.6, accent, false, false);
    const mirrored = (fn: (x: number, z: number) => void, x: number, z: number) => {
      fn(x, z);
      fn(-x, -z);
    };
    for (let i = 0; i < 5; i++) {
      const x = R(-S * 0.7, S * 0.7);
      const z = R(6, S * 0.6);
      mirrored((a, b) => barrier(a, b), x, z);
      mirrored((a, b) => crates(a, b), R(-S * 0.7, S * 0.7), R(5, S * 0.6));
    }
    mirrored((a, b) => pillar(a, b, 5), 12, 10);
    mirrored((a, b) => pillar(a, b, 5), -12, 10);
    mirrored((a, b) => pillar(a, b, 5), 20, -4);
    mirrored((a, b) => container(a, b), 12, 22);
    mirrored((a, b) => container(a, b), -14, 20);
    for (let i = -3; i <= 3; i++) {
      add(i * 9, 0, -S + 1.2, 0.2, 0.06, 6, glow("#22d3ee"), false, false).position.y = 0.04;
      add(i * 9, 0, S - 1.2, 0.2, 0.06, 6, glow("#f43f5e"), false, false).position.y = 0.04;
    }
  }

  // Instanced trees
  if (trees.length) {
    const isPine = def.theme === "arctic";
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 4.5, 7);
    trunkGeo.translate(0, 2.25, 0);
    const trunkMesh = new THREE.InstancedMesh(trunkGeo, M(isPine ? "#4a3626" : "#5a3d26", 0.95), trees.length);
    const layers = isPine ? 3 : 2;
    const foliageGeos = isPine
      ? [0, 1, 2].map((i) => {
          const g = new THREE.ConeGeometry(2.1 - i * 0.55, 2.6, 8);
          g.translate(0, 3.2 + i * 1.5, 0);
          return g;
        })
      : [0, 1].map((i) => {
          const g = new THREE.IcosahedronGeometry(2.2 - i * 0.5, 1);
          g.translate(i * 0.3, 5.2 + i * 1.2, 0);
          return g;
        });
    const foliageColors = isPine ? ["#2e5a3c", "#3b6d4a", "#e9f1f6"] : ["#2f7a3a", "#3c8f44"];
    const foliage = foliageGeos.map((g, i) => new THREE.InstancedMesh(g, M(foliageColors[i % foliageColors.length], 0.9), trees.length));
    const dummy = new THREE.Object3D();
    trees.forEach((t, i) => {
      dummy.position.set(t.x, 0, t.z);
      dummy.rotation.y = rnd() * 6.28;
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);
      foliage.forEach((f) => f.setMatrixAt(i, dummy.matrix));
    });
    [trunkMesh, ...foliage].forEach((m) => {
      m.castShadow = shadows;
      m.receiveShadow = true;
      m.frustumCulled = false;
      group.add(m);
    });
    void layers;
  }

  // ---------- spawns & objectives ----------
  const freeSpot = (xr: [number, number], zr: [number, number], r = 1.2): V3 | null => {
    for (let i = 0; i < 60; i++) {
      const x = R(xr[0], xr[1]);
      const z = R(zr[0], zr[1]);
      if (pointFree(x, z, r, cols)) return { x, y: 0, z };
    }
    return null;
  };
  const spawnsA: V3[] = [];
  const spawnsB: V3[] = [];
  for (let i = 0; i < 10; i++) {
    const a = freeSpot([-S * 0.6, S * 0.6], [-S + 3, -S + 10]);
    const b = freeSpot([-S * 0.6, S * 0.6], [S - 10, S - 3]);
    if (a) spawnsA.push(a);
    if (b) spawnsB.push(b);
  }
  if (!spawnsA.length) spawnsA.push({ x: 0, y: 0, z: -S + 4 });
  if (!spawnsB.length) spawnsB.push({ x: 0, y: 0, z: S - 4 });
  const free: V3[] = [];
  for (let i = 0; i < 40; i++) {
    const p = freeSpot([-S + 3, S - 3], [-S + 3, S - 3], 1.5);
    if (p) free.push(p);
  }
  const pickups: V3[] = [];
  for (let i = 0; i < 10; i++) {
    const p = freeSpot([-S + 5, S - 5], [-S + 5, S - 5], 1.5);
    if (p) pickups.push(p);
  }
  const objectives: V3[] = [];
  for (let i = 0; i < 6; i++) {
    const p = freeSpot([-S * 0.7, S * 0.7], [-S * 0.25, S * 0.75], 2.5);
    if (p && objectives.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > 18)) objectives.push(p);
  }
  const extraction = freeSpot([-6, 6], [S - 10, S - 5], 2.5) ?? { x: 0, y: 0, z: S - 7 };

  // ---------- sky ----------
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(420, 24, 14),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: { top: { value: new THREE.Color(def.skyTop) }, bottom: { value: new THREE.Color(def.skyBottom) } },
      vertexShader: "varying float vY; void main(){ vY = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying float vY; void main(){ float k = pow(clamp(vY,0.0,1.0),0.55); gl_FragColor = vec4(mix(bottom, top, k), 1.0);\n#include <colorspace_fragment>\n}",
    }),
  );
  sky.renderOrder = -10;
  scene.add(sky);
  if (def.night) {
    const n = 500;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = rnd() * Math.PI * 2;
      const ph = Math.acos(rnd() * 0.9 + 0.1);
      pos[i * 3] = 380 * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = 380 * Math.cos(ph);
      pos[i * 3 + 2] = 380 * Math.sin(ph) * Math.sin(th);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(g, new THREE.PointsMaterial({ color: "#ffffff", size: 1.6, sizeAttenuation: false, fog: false }));
    sky.add(stars);
  }

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight(def.skyBottom, def.ground2, def.amb);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(def.sun, def.sunInt);
  sun.position.set(40, 70, 25);
  if (shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -45;
    sc.right = 45;
    sc.top = 45;
    sc.bottom = -45;
    sc.near = 1;
    sc.far = 200;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.05;
  }
  scene.add(sun);
  scene.add(sun.target);

  scene.fog = new THREE.FogExp2(def.fog, def.fogDensity);

  return { group, colliders: cols, spawnsA, spawnsB, free, pickups, objectives, extraction, size: S, sun, sky };
}
