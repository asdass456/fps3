export type WeaponType = "pistol" | "revolver" | "smg" | "rifle" | "shotgun" | "sniper" | "lmg" | "launcher";

export interface WeaponDef {
  id: string;
  name: string;
  type: WeaponType;
  typeTh: string;
  desc: string;
  price: number;
  level: number;
  damage: number;
  pellets: number;
  rpm: number;
  mag: number;
  reserve: number;
  reload: number;
  spread: number; // degrees (hip)
  adsSpread: number; // degrees (aim)
  recoil: number; // degrees per shot
  range: number; // meters (damage falloff starts at 55%)
  auto: boolean;
  zoom: number; // ADS fov divisor
  speed: number; // movement multiplier
  model: string; // file in /models/guns
  fwd: "x" | "z"; // axis the muzzle points to in the source model
  len: number; // visual length in meters (first person)
  grip: [number, number]; // right hand position fraction of length
  support: [number, number] | null; // left hand
  color: string; // accent color for UI
  splash?: { radius: number; damage: number };
  scope?: boolean;
}

export const WEAPONS: WeaponDef[] = [
  {
    id: "p9", name: "P-9 Compact", type: "pistol", typeTh: "ปืนพก", desc: "ปืนพกมาตรฐาน เชื่อถือได้ ใช้ได้ทุกสถานการณ์",
    price: 0, level: 1, damage: 22, pellets: 1, rpm: 380, mag: 15, reserve: 90, reload: 1.3, spread: 1.6, adsSpread: 0.35,
    recoil: 1.1, range: 60, auto: false, zoom: 1.25, speed: 1.05, model: "pistol", fwd: "x", len: 0.26, grip: [-0.22, -0.22], support: [-0.2, -0.24], color: "#9ca3af",
  },
  {
    id: "eagle", name: "Eagle .50", type: "pistol", typeTh: "ปืนพก", desc: "ปืนพกกระสุนหนัก ยิงน้อยนัดแต่แรงมาก",
    price: 1800, level: 1, damage: 48, pellets: 1, rpm: 210, mag: 8, reserve: 56, reload: 1.6, spread: 1.3, adsSpread: 0.3,
    recoil: 3.0, range: 70, auto: false, zoom: 1.3, speed: 1.02, model: "pistol2", fwd: "x", len: 0.3, grip: [-0.22, -0.22], support: [-0.2, -0.24], color: "#fbbf24",
  },
  {
    id: "rex", name: "Rex .44 Magnum", type: "revolver", typeTh: "ปืนลูกโม่", desc: "ปืนลูกโม่ทรงพลัง ยิงหัวทีเดียวจบ",
    price: 3200, level: 2, damage: 80, pellets: 1, rpm: 125, mag: 6, reserve: 42, reload: 2.4, spread: 1.0, adsSpread: 0.2,
    recoil: 5.0, range: 90, auto: false, zoom: 1.35, speed: 1.0, model: "revolver", fwd: "x", len: 0.32, grip: [-0.25, -0.25], support: [-0.22, -0.27], color: "#f97316",
  },
  {
    id: "hornet", name: "Hornet SMG", type: "smg", typeTh: "ปืนกลมือ", desc: "ยิงเร็ว คล่องตัว เหมาะกับการประชิดตัว",
    price: 0, level: 1, damage: 17, pellets: 1, rpm: 800, mag: 30, reserve: 210, reload: 1.7, spread: 2.4, adsSpread: 0.9,
    recoil: 0.85, range: 45, auto: true, zoom: 1.35, speed: 1.08, model: "smg", fwd: "x", len: 0.5, grip: [-0.15, -0.2], support: [0.18, -0.08], color: "#34d399",
  },
  {
    id: "mamba", name: "Mamba MP", type: "smg", typeTh: "ปืนกลมือ", desc: "ปืนกลมือแม็กใหญ่ ควบคุมแรงสะท้อนง่าย",
    price: 3500, level: 1, damage: 20, pellets: 1, rpm: 720, mag: 35, reserve: 245, reload: 1.8, spread: 2.2, adsSpread: 0.8,
    recoil: 0.8, range: 50, auto: true, zoom: 1.4, speed: 1.06, model: "smg2", fwd: "x", len: 0.55, grip: [-0.15, -0.2], support: [0.2, -0.08], color: "#22d3ee",
  },
  {
    id: "raven", name: "Raven AR-7", type: "rifle", typeTh: "ปืนไรเฟิล", desc: "ปืนไรเฟิลอัตโนมัติ สมดุลทั้งระยะใกล้และไกล",
    price: 0, level: 1, damage: 27, pellets: 1, rpm: 600, mag: 30, reserve: 180, reload: 2.0, spread: 2.2, adsSpread: 0.45,
    recoil: 1.2, range: 100, auto: true, zoom: 1.6, speed: 1.0, model: "ar1", fwd: "x", len: 0.85, grip: [-0.12, -0.18], support: [0.22, -0.06], color: "#a3e635",
  },
  {
    id: "stinger", name: "Stinger C-4", type: "rifle", typeTh: "ปืนไรเฟิล", desc: "คาร์ไบน์ยิงเร็ว แม่นยำ รีโหลดไว",
    price: 5500, level: 3, damage: 30, pellets: 1, rpm: 700, mag: 30, reserve: 210, reload: 1.8, spread: 2.0, adsSpread: 0.4,
    recoil: 1.1, range: 100, auto: true, zoom: 1.7, speed: 1.0, model: "ar2", fwd: "x", len: 0.88, grip: [-0.12, -0.18], support: [0.22, -0.06], color: "#60a5fa",
  },
  {
    id: "phantom", name: "Phantom BP", type: "rifle", typeTh: "ปืนบูลพัพ", desc: "บูลพัพกะทัดรัด แรงสะท้อนต่ำ ดาเมจสูง",
    price: 7500, level: 5, damage: 34, pellets: 1, rpm: 650, mag: 28, reserve: 196, reload: 1.9, spread: 1.8, adsSpread: 0.3,
    recoil: 0.9, range: 120, auto: true, zoom: 1.8, speed: 1.0, model: "bullpup", fwd: "x", len: 0.74, grip: [-0.05, -0.2], support: [0.2, -0.06], color: "#c084fc",
  },
  {
    id: "hammer", name: "Hammer 12G", type: "shotgun", typeTh: "ปืนลูกซอง", desc: "ลูกซองปั๊มแอคชั่น ทำลายล้างในระยะใกล้",
    price: 4500, level: 2, damage: 11, pellets: 9, rpm: 75, mag: 6, reserve: 42, reload: 2.6, spread: 4.2, adsSpread: 3.2,
    recoil: 5.5, range: 32, auto: false, zoom: 1.2, speed: 0.97, model: "shotgun", fwd: "x", len: 1.0, grip: [-0.15, -0.14], support: [0.15, -0.1], color: "#f87171",
  },
  {
    id: "boomstick", name: "Boomstick", type: "shotgun", typeTh: "ลูกซองสั้น", desc: "ลูกซองลำกล้องตัด 2 นัด ฆ่าได้ในนัดเดียวระยะใกล้",
    price: 6500, level: 4, damage: 15, pellets: 12, rpm: 110, mag: 2, reserve: 30, reload: 2.1, spread: 6.5, adsSpread: 5.0,
    recoil: 7.0, range: 24, auto: false, zoom: 1.15, speed: 1.0, model: "sawedoff", fwd: "x", len: 0.62, grip: [-0.2, -0.2], support: [0.1, -0.12], color: "#fb7185",
  },
  {
    id: "longshot", name: "Longshot S1", type: "sniper", typeTh: "ปืนซุ่มยิง", desc: "สไนเปอร์โบลต์แอคชั่น ซูมไกล ยิงหัวตายทันที",
    price: 6000, level: 4, damage: 105, pellets: 1, rpm: 58, mag: 5, reserve: 30, reload: 2.8, spread: 5.0, adsSpread: 0.05,
    recoil: 4.5, range: 260, auto: false, zoom: 4.0, speed: 0.9, model: "sniper", fwd: "x", len: 1.15, grip: [-0.12, -0.16], support: [0.15, -0.08], color: "#38bdf8", scope: true,
  },
  {
    id: "eclipse", name: "Eclipse AMR", type: "sniper", typeTh: "ปืนต่อต้านวัตถุ", desc: "สไนเปอร์ทำลายล้าง ดาเมจสูงสุดในเกม",
    price: 12000, level: 8, damage: 150, pellets: 1, rpm: 48, mag: 5, reserve: 25, reload: 3.2, spread: 6.0, adsSpread: 0.03,
    recoil: 6.0, range: 320, auto: false, zoom: 6.0, speed: 0.85, model: "sniper2", fwd: "x", len: 1.25, grip: [-0.12, -0.16], support: [0.15, -0.08], color: "#818cf8", scope: true,
  },
  {
    id: "titan", name: "Titan LMG", type: "lmg", typeTh: "ปืนกลเบา", desc: "ปืนกลแม็ก 100 นัด ถล่มได้ไม่ต้องหยุด",
    price: 9000, level: 6, damage: 28, pellets: 1, rpm: 740, mag: 100, reserve: 300, reload: 4.6, spread: 3.0, adsSpread: 1.0,
    recoil: 1.0, range: 110, auto: true, zoom: 1.5, speed: 0.88, model: "lmg", fwd: "z", len: 0.95, grip: [-0.05, -0.2], support: [0.2, -0.08], color: "#facc15",
  },
  {
    id: "havoc", name: "Havoc RPG", type: "launcher", typeTh: "จรวดอาร์พีจี", desc: "จรวดระเบิดวงกว้าง กวาดศัตรูเป็นกลุ่ม",
    price: 15000, level: 10, damage: 120, pellets: 1, rpm: 40, mag: 1, reserve: 8, reload: 3.4, spread: 0.6, adsSpread: 0.2,
    recoil: 8, range: 200, auto: false, zoom: 1.4, speed: 0.82, model: "rocket", fwd: "z", len: 1.05, grip: [0.0, -0.22], support: [0.2, -0.1], color: "#ef4444", splash: { radius: 6.5, damage: 170 },
  },
];

export const WEAPON_MAP: Record<string, WeaponDef> = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));
export const STARTER_OWNED = ["p9", "hornet", "raven"];
export const STARTER_LOADOUT = ["raven", "p9", "hornet"];

export function xpForLevel(level: number): number {
  return 120 + (level - 1) * 80;
}

export function levelFromXp(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let rest = xp;
  while (rest >= xpForLevel(level) && level < 60) {
    rest -= xpForLevel(level);
    level++;
  }
  return { level, into: rest, need: xpForLevel(level) };
}
