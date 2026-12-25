import LobbyApp from "@/components/LobbyApp";

export const dynamic = "force-dynamic";

export default async function LobbyPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <LobbyApp code={code.toUpperCase()} />;
}
