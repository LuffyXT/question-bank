import { NextRequest, NextResponse } from "next/server";
import { getD1 } from "@/db";
import { removeImportMedia } from "@/lib/server/media";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { action?: unknown; importId?: unknown };
    const db = getD1();
    if (body.action === "clear-logs") {
      const result = await db.prepare("DELETE FROM technical_logs").run();
      return NextResponse.json({ ok: true, removed: Number(result.meta?.changes || 0), message: "Registros técnicos removidos. O histórico de estudo foi preservado." });
    }
    if (body.action === "cleanup-import") {
      const importId = Number(body.importId || 0);
      const current = importId ? await db.prepare(`
        SELECT i.id, i.status,
          (SELECT COUNT(*) FROM import_candidates c WHERE c.import_id=i.id AND c.review_state='Importada') AS confirmed
        FROM imports i WHERE i.id=?
      `).bind(importId).first<{id:number;status:string;confirmed:number}>() : null;
      if (!current) return NextResponse.json({ error: "Importação temporária não encontrada." }, { status: 404 });
      if (Number(current.confirmed) > 0 || ["Importado", "Efetivada"].includes(current.status)) {
        return NextResponse.json({ error: "Esta importação já possui questões efetivadas e não pode ser tratada como staging temporário." }, { status: 409 });
      }
      await removeImportMedia(importId);
      await db.prepare("DELETE FROM imports WHERE id=?").bind(importId).run();
      return NextResponse.json({ ok: true, message: "Importação temporária e seus candidatos foram removidos." });
    }
    return NextResponse.json({ error: "Ação de manutenção inválida." }, { status: 400 });
  } catch (error) {
    console.error("maintenance_failed", error);
    return NextResponse.json({ error: "Não foi possível concluir a manutenção." }, { status: 500 });
  }
}
