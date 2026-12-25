import { NextResponse } from "next/server";
import { createRoom, listRooms, publicInfo } from "@/lib/rooms";
import { cleanName, validId } from "@/lib/profile";
import { MAP_MAP } from "@/lib/maps";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ rooms: listRooms() });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (!validId(body.pid)) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const mode = ["survival", "tdm", "ffa"].includes(body.mode) ? body.mode : "tdm";
  const map = MAP_MAP[body.map] ? body.map : "harbor";
  const diff = ["easy", "normal", "hard"].includes(body.diff) ? body.diff : "normal";
  const room = createRoom({ hostId: body.pid, name: cleanName(body.name), mode, map, diff });
  return NextResponse.json({ room: publicInfo(room) });
}
