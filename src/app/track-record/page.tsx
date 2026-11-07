import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getAllTrackRecords } from "@/services/track-record.service";
import TrackRecordPengurusView from "@/components/track-record/TrackRecordPengurusView";

export const dynamic = "force-dynamic";

export default async function TrackRecordPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  if (session.user.role !== "PENGURUS") {
    redirect("/beranda");
  }

  const data = await getAllTrackRecords();
  return (
    <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-8">
      <TrackRecordPengurusView data={data} />
    </main>
  );
}
