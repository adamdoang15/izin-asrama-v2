import TopNav from "@/components/TopNav";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Absen Sholat — Program Kepulangan",
  description: "Absen sholat 5 waktu harian untuk gelara dan rekap pengurus.",
};

export default function AbsenSholatLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <TopNav />
      {children}
    </div>
  );
}
