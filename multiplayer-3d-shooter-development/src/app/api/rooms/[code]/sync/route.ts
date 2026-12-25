import { NextResponse } from "next/server";
import { getRoom, publicInfo, pushEvents } from "@/lib/rooms";
import { validId } from "@/lib/profile";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const { code } = await ctx.params;
  const room = getRoom(code);
  if (!room) return NextResponse.json({ error: "gone" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  if (!validId(body.pid)) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const pid: string = body.pid;
  const me = room.players.get(pid);
  if (!me) return NextResponse.json({ error: "not in room" }, { status: 404 });

  me.lastSeen = Date.now();
  if (body.state && typeof body.state === "object") me.state = body.state;
  if (pid === room.hostId && Array.isArray(body.bots)) room.bots = body.bots.slice(0, 80);
  pushEvents(room, pid, body.events);

  const since = Number(body.since) || 0;
  const events = room.events.filter((e) => e.id > since && e.from !== pid);
  const others: Record<string, unknown> = {};
  for (const p of room.players.values()) {
    if (p.id !== pid && p.state) others[p.id] = { ...p.state, n: p.name, tm: p.team };
  }
  return NextResponse.json({
    room: publicInfo(room),
    players: others,
    bots: pid === room.hostId ? undefined : room.bots,
    events,
    cursor: room.nextEvent,
    now: Date.now(),
  });
}
