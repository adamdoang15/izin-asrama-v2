import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { fetchPagedIzin } from "@/services/izin.service";
import type { StatusIzin, IzinRowWithUserJoin, IzinWithSantri } from "@/lib/types";

export const dynamic = "force-dynamic";

function mapRows(data: IzinRowWithUserJoin[]): IzinWithSantri[] {
  return data.map((row) => ({
    ...row,
    nama_santri: row.users?.name ?? "Tidak diketahui",
    kamar: row.users?.kamar ?? null,
    nama_penyetuju: row.approved_by_user?.name ?? null,
  }));
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user || session.user.role !== "PENGURUS") {
      return NextResponse.json({ error: "Tidak diizinkan." }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
    const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") ?? "20") || 20));
    const status = (searchParams.get("status") || undefined) as StatusIzin | undefined;
    const q = (searchParams.get("q") ?? "").trim();

    const listResult = await fetchPagedIzin(page, pageSize, status, q);
    const rows = mapRows(listResult.data);
    const total = listResult.count;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));

    return NextResponse.json({
      rows,
      total,
      totalPages,
      page,
    });
  } catch (error) {
    console.error("[GET /api/admin/izin] Error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil data pengajuan izin." },
      { status: 500 }
    );
  }
}

