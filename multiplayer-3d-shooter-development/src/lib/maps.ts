export type Theme = "harbor" | "desert" | "city" | "arctic" | "jungle" | "arena";

export interface MapDef {
  id: string;
  name: string;
  sub: string;
  desc: string;
  theme: Theme;
  size: number; // half extent in meters
  seed: number;
  skyTop: string;
  skyBottom: string;
  fog: string;
  fogDensity: number;
  sun: string;
  sunInt: number;
  amb: number;
  ground: string;
  ground2: string;
  night: boolean;
  thumb: [string, string];
}

export const MAPS: MapDef[] = [
  {
    id: "harbor", name: "ท่าเรือเงียบงัน", sub: "Harbor Yard", theme: "harbor", size: 46, seed: 11,
    desc: "ลานตู้คอนเทนเนอร์และโกดังริมทะเล เส้นทางซับซ้อน เหมาะกับทุกโหมด",
    skyTop: "#3b6ea5", skyBottom: "#cfe3f1", fog: "#b9cfdd", fogDensity: 0.011, sun: "#fff1d6", sunInt: 2.2, amb: 0.45,
    ground: "#585c61", ground2: "#484c50", night: false, thumb: ["#2c5d8f", "#9fb8c8"],
  },
  {
    id: "desert", name: "ซากเมืองทะเลทราย", sub: "Desert Ruins", theme: "desert", size: 52, seed: 23,
    desc: "ซากปรักหักพังกลางทะเลทราย กำแพงดินเผาและเสาหิน ยิงไกลสนุก",
    skyTop: "#d2813a", skyBottom: "#f6d9a2", fog: "#e8c48f", fogDensity: 0.010, sun: "#ffd29b", sunInt: 3.0, amb: 0.6,
    ground: "#c9a465", ground2: "#b58d4f", night: false, thumb: ["#c9772e", "#f0cf8e"],
  },
  {
    id: "city", name: "นีออนซิตี้", sub: "Neon City", theme: "city", size: 50, seed: 37,
    desc: "ตึกระฟ้ายามค่ำคืนกับแสงนีออน ซอกซอยแคบ ปะทะกันระยะกลาง",
    skyTop: "#070b1e", skyBottom: "#2a1a4a", fog: "#150f2e", fogDensity: 0.016, sun: "#8ea2ff", sunInt: 0.9, amb: 0.45,
    ground: "#2a2b33", ground2: "#1f2027", night: true, thumb: ["#1b1042", "#e0338f"],
  },
  {
    id: "arctic", name: "ฐานทัพน้ำแข็ง", sub: "Arctic Outpost", theme: "arctic", size: 48, seed: 51,
    desc: "ฐานวิจัยกลางพายุหิมะ กระท่อมและต้นสนปกคลุมด้วยหิมะ",
    skyTop: "#8aa0b6", skyBottom: "#e6eef5", fog: "#dbe5ee", fogDensity: 0.016, sun: "#ffffff", sunInt: 2.2, amb: 0.75,
    ground: "#eef3f7", ground2: "#d4dde6", night: false, thumb: ["#7d95ad", "#f2f7fb"],
  },
  {
    id: "jungle", name: "ป่าลึกต้องห้าม", sub: "Forbidden Jungle", theme: "jungle", size: 54, seed: 67,
    desc: "ป่าทึบและวิหารโบราณ หมอกจางๆ ศัตรูแอบซุ่มได้ทุกมุม",
    skyTop: "#2d5a3d", skyBottom: "#a9d3a0", fog: "#6f9d74", fogDensity: 0.02, sun: "#fdffd0", sunInt: 2.0, amb: 0.55,
    ground: "#3f6b2f", ground2: "#2f5424", night: false, thumb: ["#1f4a2e", "#8ec07c"],
  },
  {
    id: "arena", name: "สนามประลองนีออน", sub: "Neon Arena", theme: "arena", size: 34, seed: 79,
    desc: "สนามประลองขนาดกลางแบบสมมาตร เหมาะกับ PvP สายแอ็กชั่น",
    skyTop: "#0d1b3a", skyBottom: "#274a7a", fog: "#1a2c52", fogDensity: 0.012, sun: "#bcd2ff", sunInt: 1.8, amb: 0.7,
    ground: "#3a4252", ground2: "#2c3340", night: true, thumb: ["#0f2a5a", "#22d3ee"],
  },
];
export const MAP_MAP: Record<string, MapDef> = Object.fromEntries(MAPS.map((m) => [m.id, m]));

export type ModeId = "story" | "survival" | "tdm" | "ffa" | "range";

export interface ModeDef {
  id: ModeId;
  name: string;
  tag: string;
  desc: string;
  online: boolean;
  icon: string;
}

export const MODES: ModeDef[] = [
  { id: "story", name: "เนื้อเรื่อง", tag: "STORY", desc: "ตามรอยปฏิบัติการเงาตะวัน 6 ภารกิจ พร้อมบทสนทนาและบอสสุดท้าย", online: false, icon: "📖" },
  { id: "survival", name: "เอาชีวิตรอด (PvE)", tag: "SURVIVAL", desc: "ต้านคลื่นศัตรูและซอมบี้ที่ดุเดือดขึ้นเรื่อยๆ เล่นเดี่ยวหรือร่วมมือกับเพื่อน", online: true, icon: "🧟" },
  { id: "tdm", name: "ทีมดัธแมตช์ (PvP)", tag: "TEAM DEATHMATCH", desc: "แบ่งทีมแดง-น้ำเงิน ใครฆ่าครบก่อนชนะ มีบอทช่วยเติมทีม", online: true, icon: "⚔️" },
  { id: "ffa", name: "ดัธแมตช์ทุกคนเป็นศัตรู", tag: "FREE FOR ALL", desc: "ทุกคนเป็นศัตรู ยิงให้ได้แต้มสูงสุดภายในเวลาที่กำหนด", online: true, icon: "💀" },
  { id: "range", name: "สนามฝึกซ้อม", tag: "TRAINING", desc: "ลองปืนและปรับเป้าเล็งกับเป้าซ้อม ไม่มีความเสี่ยง", online: false, icon: "🎯" },
];

export const DIFFICULTIES = [
  { id: "easy", name: "ง่าย", hp: 0.75, dmg: 0.6, acc: 0.6, reward: 0.8 },
  { id: "normal", name: "ปกติ", hp: 1, dmg: 1, acc: 1, reward: 1 },
  { id: "hard", name: "ยาก", hp: 1.35, dmg: 1.4, acc: 1.35, reward: 1.5 },
];
export const DIFF_MAP: Record<string, (typeof DIFFICULTIES)[number]> = Object.fromEntries(DIFFICULTIES.map((d) => [d.id, d]));
