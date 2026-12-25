import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { players } from "@/db/schema";
import { getOrCreate, toDto, validId } from "@/lib/profile";
import { WEAPON_MAP, levelFromXp } from "@/lib/weapons";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (!validId(body.id)) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const row = await getOrCreate(body.id);
  const w = WEAPON_MAP[String(body.weaponId)];
  if (!w) return NextResponse.json({ error: "ไม่พบอาวุธ" }, { status: 404 });

  if (body.action === "buy") {
    if (row.owned.includes(w.id)) return NextResponse.json({ error: "คุณมีอาวุธนี้แล้ว" }, { status: 400 });
    if (levelFromXp(row.xp).level < w.level) return NextResponse.json({ error: `ต้องเลเวล ${w.level} ขึ้นไป` }, { status: 400 });
    if (row.coins < w.price) return NextResponse.json({ error: "เหรียญไม่พอ" }, { status: 400 });
    const upd = await db
      .update(players)
      .set({ coins: row.coins - w.price, owned: [...row.owned, w.id], updatedAt: new Date() })
      .where(eq(players.id, row.id))
      .returning();
    return NextResponse.json({ profile: toDto(upd[0]) });
  }

  if (body.action === "equip") {
    if (!row.owned.includes(w.id)) return NextResponse.json({ error: "ยังไม่ได้ซื้ออาวุธนี้" }, { status: 400 });
    const slot = Math.max(0, Math.min(2, Number(body.slot) || 0));
    const loadout = [...row.loadout];
    while (loadout.length < 3) loadout.push(loadout[0] ?? "p9");
    // if already equipped in another slot, swap
    const existing = loadout.indexOf(w.id);
    if (existing >= 0 && existing !== slot) loadout[existing] = loadout[slot];
    loadout[slot] = w.id;
    const upd = await db.update(players).set({ loadout, updatedAt: new Date() }).where(eq(players.id, row.id)).returning();
    return NextResponse.json({ profile: toDto(upd[0]) });
  }

  return NextResponse.json({ error: "bad action" }, { status: 400 });
}
