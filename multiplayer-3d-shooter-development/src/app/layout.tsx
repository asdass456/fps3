import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Shadow Sun — เกมยิงปืน 3D ออนไลน์",
  description: "เกมยิงปืนมุมมองบุคคลที่หนึ่ง เล่นได้ทั้งมือถือและคอม มีโหมดเนื้อเรื่อง PvE PvP ร้านค้าอาวุธ และเล่นกับเพื่อน",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#070b13",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="th">
      <body className="antialiased">{children}</body>
    </html>
  );
}
