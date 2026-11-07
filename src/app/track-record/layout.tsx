import TopNav from "@/components/TopNav";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Track Record Kedisiplinan — Izin Asrama",
  description:
    "Rekam jejak evaluasi kedisiplinan dan riwayat pembinaan gelara asrama.",
};

export default function TrackRecordLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-paper">
      <TopNav />
      {children}
    </div>
  );
}

