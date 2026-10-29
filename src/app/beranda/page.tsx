import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { BerandaSantri } from "@/components/beranda/BerandaSantri";
import { BerandaPengurus } from "@/components/beranda/BerandaPengurus";

type SearchParams = Promise<{ page?: string; status?: string; q?: string }>;

export default async function BerandaPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  return session.user.role === "PENGURUS" ? (
    <BerandaPengurus searchParams={searchParams} />
  ) : (
    <BerandaSantri userId={Number(session.user.id)} />
  );
}
