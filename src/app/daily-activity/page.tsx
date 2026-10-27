import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getDailyActivityData } from "@/services/daily-activity.service";
import DailyActivityClient from "@/components/daily-activity/DailyActivityClient";

type SearchParams = Promise<{
  week?: string;
  month?: string;
  date?: string;
  gelara?: string;
}>;

export default async function DailyActivityPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  const params = await searchParams;
  const isPengurus = session.user.role === "PENGURUS";
  const userName = session.user.name || "";

  const data = await getDailyActivityData({
    weekId: params.week,
    monthId: params.month,
    date: params.date,
    gelara: isPengurus ? params.gelara : undefined,
  });

  if (!isPengurus) {
    const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const userKey = clean(userName);
    const isMe = (name: string) => {
      const k = clean(name);
      return Boolean(userKey && (k === userKey || k.includes(userKey) || userKey.includes(k)));
    };

    data.gelaraSummaries = data.gelaraSummaries.filter((s) => isMe(s.namaGelara));
    const matchedName = data.gelaraSummaries[0]?.namaGelara || userName;
    data.allGelaraNames = matchedName ? [matchedName] : [];
    data.absentActivities = data.absentActivities.filter((a) => isMe(a.namaGelara));
    data.kelasStatistikBulanan = [];
    data.kelasStatistikMingguan = [];
  }

  return (
    <DailyActivityClient
      initialData={data}
      userRole={session.user.role}
      userName={userName || "Gelara"}
    />
  );
}
