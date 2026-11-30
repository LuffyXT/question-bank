import { NextRequest, NextResponse } from "next/server";
import { getStatistics } from "@/lib/server/statistics";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const statistics = await getStatistics({
      period: params.get("period") || "all",
      from: params.get("from"),
      to: params.get("to"),
      sourceType: params.get("sourceType"),
    });
    return NextResponse.json(statistics);
  } catch (error) {
    console.error("statistics_load_failed", error);
    return NextResponse.json(
      { error: "Não foi possível calcular as estatísticas." },
      { status: 503 },
    );
  }
}
