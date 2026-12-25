export interface AABB {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface Body {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  onGround: boolean;
}

export const hitN = { x: 0, y: 0, z: 0 };

/** Ray vs AABB. Returns entry distance or -1. Fills hitN with the face normal. */
export function rayAABB(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, b: AABB, maxT: number): number {
  let tmin = 0;
  let tmax = maxT;
  let nx = 0;
  let ny = 0;
  let nz = 0;
  if (Math.abs(dx) < 1e-9) {
    if (ox < b.minX || ox > b.maxX) return -1;
  } else {
    let t1 = (b.minX - ox) / dx;
    let t2 = (b.maxX - ox) / dx;
    let s = -1;
    if (t1 > t2) {
      const t = t1;
      t1 = t2;
      t2 = t;
      s = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = s;
      ny = 0;
      nz = 0;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  if (Math.abs(dy) < 1e-9) {
    if (oy < b.minY || oy > b.maxY) return -1;
  } else {
    let t1 = (b.minY - oy) / dy;
    let t2 = (b.maxY - oy) / dy;
    let s = -1;
    if (t1 > t2) {
      const t = t1;
      t1 = t2;
      t2 = t;
      s = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = 0;
      ny = s;
      nz = 0;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  if (Math.abs(dz) < 1e-9) {
    if (oz < b.minZ || oz > b.maxZ) return -1;
  } else {
    let t1 = (b.minZ - oz) / dz;
    let t2 = (b.maxZ - oz) / dz;
    let s = -1;
    if (t1 > t2) {
      const t = t1;
      t1 = t2;
      t2 = t;
      s = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = 0;
      ny = 0;
      nz = s;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  hitN.x = nx;
  hitN.y = ny;
  hitN.z = nz;
  return tmin;
}

export const worldHit = { t: 0, nx: 0, ny: 0, nz: 0 };

/** Nearest world hit along ray. Returns distance or -1 (also fills worldHit). */
export function rayWorld(cols: AABB[], ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number): number {
  let best = maxT;
  let found = false;
  for (let i = 0; i < cols.length; i++) {
    const t = rayAABB(ox, oy, oz, dx, dy, dz, cols[i], best);
    if (t >= 0 && t < best) {
      best = t;
      found = true;
      worldHit.nx = hitN.x;
      worldHit.ny = hitN.y;
      worldHit.nz = hitN.z;
    }
  }
  // ground plane
  if (dy < -1e-6) {
    const t = -oy / dy;
    if (t >= 0 && t < best) {
      best = t;
      found = true;
      worldHit.nx = 0;
      worldHit.ny = 1;
      worldHit.nz = 0;
    }
  }
  if (!found) return -1;
  worldHit.t = best;
  return best;
}

export function raySphere(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, cx: number, cy: number, cz: number, r: number, maxT: number): number {
  const lx = cx - ox;
  const ly = cy - oy;
  const lz = cz - oz;
  const tca = lx * dx + ly * dy + lz * dz;
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
  if (d2 > r * r) return -1;
  const thc = Math.sqrt(r * r - d2);
  let t = tca - thc;
  if (t < 0) t = tca + thc;
  if (t < 0 || t > maxT) return -1;
  return t;
}

export function rayCylinderY(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, cx: number, cz: number, y0: number, y1: number, r: number, maxT: number): number {
  const px = ox - cx;
  const pz = oz - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-9) return -1;
  const b = 2 * (px * dx + pz * dz);
  const c = px * px + pz * pz - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  let t = (-b - sq) / (2 * a);
  if (t < 0) t = (-b + sq) / (2 * a);
  if (t < 0 || t > maxT) return -1;
  const y = oy + dy * t;
  if (y < y0 || y > y1) return -1;
  return t;
}

const STEP = 0.55;
const GRAV = 20;

function collideXZ(b: Body, radius: number, height: number, cols: AABB[]) {
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    if (b.y + height <= c.minY + 0.001 || b.y + STEP >= c.maxY) continue;
    if (b.x + radius < c.minX || b.x - radius > c.maxX || b.z + radius < c.minZ || b.z - radius > c.maxZ) continue;
    const cx = b.x < c.minX ? c.minX : b.x > c.maxX ? c.maxX : b.x;
    const cz = b.z < c.minZ ? c.minZ : b.z > c.maxZ ? c.maxZ : b.z;
    const dx = b.x - cx;
    const dz = b.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= radius * radius) continue;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      const push = radius - d;
      b.x += (dx / d) * push;
      b.z += (dz / d) * push;
    } else {
      const l = b.x - c.minX;
      const r = c.maxX - b.x;
      const f = b.z - c.minZ;
      const k = c.maxZ - b.z;
      const m = Math.min(l, r, f, k);
      if (m === l) b.x = c.minX - radius;
      else if (m === r) b.x = c.maxX + radius;
      else if (m === f) b.z = c.minZ - radius;
      else b.z = c.maxZ + radius;
    }
  }
}

export function groundAt(x: number, y: number, z: number, radius: number, cols: AABB[]): number {
  let g = 0;
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    if (c.maxY > y + STEP || c.maxY <= g) continue;
    if (x + radius < c.minX || x - radius > c.maxX || z + radius < c.minZ || z - radius > c.maxZ) continue;
    const cx = x < c.minX ? c.minX : x > c.maxX ? c.maxX : x;
    const cz = z < c.minZ ? c.minZ : z > c.maxZ ? c.maxZ : z;
    const dx = x - cx;
    const dz = z - cz;
    if (dx * dx + dz * dz < radius * radius * 0.9) g = c.maxY;
  }
  return g;
}

export function moveBody(b: Body, dt: number, radius: number, height: number, cols: AABB[], bound: number) {
  b.x += b.vx * dt;
  b.z += b.vz * dt;
  collideXZ(b, radius, height, cols);
  collideXZ(b, radius, height, cols);
  if (b.x > bound) b.x = bound;
  if (b.x < -bound) b.x = -bound;
  if (b.z > bound) b.z = bound;
  if (b.z < -bound) b.z = -bound;
  b.vy -= GRAV * dt;
  const prevY = b.y;
  b.y += b.vy * dt;
  // ceiling
  if (b.vy > 0) {
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.minY < prevY + height - 0.05 || c.minY > b.y + height) continue;
      if (b.x + radius < c.minX || b.x - radius > c.maxX || b.z + radius < c.minZ || b.z - radius > c.maxZ) continue;
      b.y = c.minY - height;
      b.vy = 0;
      break;
    }
  }
  const g = groundAt(b.x, b.y, b.z, radius, cols);
  if (b.y <= g + 0.0001) {
    b.y = g;
    if (b.vy < 0) b.vy = 0;
    b.onGround = true;
  } else {
    b.onGround = b.y - g < 0.03 && b.vy <= 0;
  }
}

/** Is a horizontal point free of blocking colliders? */
export function pointFree(x: number, z: number, r: number, cols: AABB[]): boolean {
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    if (c.minY > 1.8 || c.maxY < 0.6) continue;
    if (x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r) return false;
  }
  return true;
}

/** Line of sight between two points through world colliders. */
export function lineOfSight(cols: AABB[], ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (len < 0.01) return true;
  const t = rayWorld(cols, ax, ay, az, dx / len, dy / len, dz / len, len - 0.1);
  return t < 0;
}
