"use client";

import "./history.css";

import { useEffect, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { getMeta } from "@/lib/client-meta";
import { PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { Attempt, Discipline } from "@/lib/types";

const resultStyles: Record<string, string> = {
  ACERTO: "tone-success",
  "ACERTO SEGURO": "tone-success",
  "ACERTO COM DÚVIDA": "tone-warning",
  "ACERTO POR CHUTE": "tone-warning",
  ERRO: "tone-error",
  BRANCO: "tone-neutral",
};

export function HistoryTable() {
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [disciplines, setDisciplines] = useState<Discipline[]>([]);
  const [discipline, setDiscipline] = useState("all");
  const [result, setResult] = useState("all");
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [pending, setPendingState] = useState<{mode:"selected"|"filtered"|"all";ids?:number[];count:number;disciplineId:number|null;result:string|null}|null>(null);
  const [deleting, setDeleting] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    getMeta()
      .then((payload) => setDisciplines(payload.disciplines || []));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams({ limit: "100", offset: String(page * 100) });
    if (discipline !== "all") params.set("disciplineId", discipline);
    if (result !== "all") params.set("result", result);
    fetch(`/api/attempts?${params}`, { cache: "no-store" })
      .then(async (response) => {
        const payload = (await response.json()) as { attempts?: Attempt[]; total?: number; error?: string };
        if (!response.ok) throw new Error(payload.error);
        if(page>0&&Number(payload.total||0)<=page*100){setPage(Math.max(0,Math.ceil(Number(payload.total||0)/100)-1));return;}
        setAttempts(payload.attempts || []);
        setTotal(Number(payload.total || 0));
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Não foi possível carregar o histórico."))
      .finally(() => setLoading(false));
  }, [discipline, result, page, revision]);

  function setPending(value:{mode:"selected"|"filtered"|"all";ids?:number[];count:number}|null){
    // Keep the confirmed scope even if the live filters change before sending.
    setPendingState(value ? {...value,disciplineId:discipline==="all"?null:Number(discipline),result:result==="all"?null:result} : null);
  }

  async function removePending(){
    if(!pending||deleting)return;
    setDeleting(true);
    try{
      const response=await fetch("/api/attempts",{method:"DELETE",headers:{"content-type":"application/json"},body:JSON.stringify({mode:pending.mode,ids:pending.ids,disciplineId:pending.disciplineId,result:pending.result,expectedCount:pending.count})});
      const payload=await response.json() as {error?:string;message?:string};
      if(!response.ok)throw new Error(payload.error||"Não foi possível excluir o histórico.");
      toast.success(payload.message||"Histórico atualizado.");
      setSelectedIds([]);setPending(null);setLoading(true);setError("");setRevision((value)=>value+1);
      window.dispatchEvent(new Event("bank-study-changed"));
    }catch(reason){toast.error(reason instanceof Error?reason.message:"Não foi possível excluir o histórico.");setLoading(true);setRevision((value)=>value+1);}
    finally{setDeleting(false);}
  }
  const visibleIds=attempts.map((attempt)=>attempt.id);
  const allVisible=visibleIds.length>0&&visibleIds.every((id)=>selectedIds.includes(id));

  return (
    <div data-history="">
      <PageHeading
        eyebrow="Estudo"
        title="Histórico de respostas"
        description="Consulte as tentativas registradas, suas respostas e os resultados ao longo do tempo."
      />

      <section className="history-filters" aria-labelledby="history-filters-title">
        <header className="history-section-heading"><h2 id="history-filters-title">Consultar tentativas</h2><p>Filtre por disciplina atual da questão e pelo resultado registrado.</p></header>
        <div className="history-filter-controls">
          <div><Label htmlFor="history-discipline">Disciplina atual</Label>
          <Select value={discipline} onValueChange={(value) => { setLoading(true); setError(""); setDiscipline(value); setPage(0); setSelectedIds([]); }}>
            <SelectTrigger id="history-discipline" aria-label="Filtrar por disciplina"><SelectValue /></SelectTrigger>
            <SelectContent data-history-select="">
              <SelectItem value="all">Todas as disciplinas</SelectItem>
              {disciplines.map((item) => <SelectItem key={item.id} value={String(item.id)}>{item.name}</SelectItem>)}
            </SelectContent>
          </Select></div>
          <div><Label htmlFor="history-result">Resultado registrado</Label>
          <Select value={result} onValueChange={(value) => { setLoading(true); setError(""); setResult(value); setPage(0); setSelectedIds([]); }}>
            <SelectTrigger id="history-result" aria-label="Filtrar por resultado"><SelectValue /></SelectTrigger>
            <SelectContent data-history-select="">
              <SelectItem value="all">Todos os resultados</SelectItem>
              {['ACERTO', 'ACERTO SEGURO', 'ACERTO COM DÚVIDA', 'ACERTO POR CHUTE', 'ERRO', 'BRANCO', 'SEM GABARITO'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
            </SelectContent>
          </Select></div>
          <Button variant="ghost" onClick={() => { if (discipline === "all" && result === "all" && page === 0) return; setLoading(true); setError(""); setDiscipline("all"); setResult("all"); setPage(0); setSelectedIds([]); }}><RotateCcw /> Limpar filtros</Button>
        </div>
        {!loading&&!error?<p className="history-count" role="status"><strong>{total}</strong> {total===1?"tentativa encontrada":"tentativas encontradas"}<span>Até 100 por página · horário de Brasília</span></p>:null}
      </section>

      {!loading&&!error&&(total>0||discipline!=="all"||result!=="all")?<section className="history-management" aria-label="Gerenciar registros do histórico">
        {selectedIds.length?<><span className="history-selection-count">{selectedIds.length} selecionada(s) entre páginas</span><Button variant="outline" onClick={()=>setPending({mode:"selected",ids:[...selectedIds],count:selectedIds.length})} disabled={deleting}><Trash2 /> Excluir selecionadas</Button><Button variant="ghost" onClick={()=>setSelectedIds([])}>Desmarcar todas</Button></>:null}
        {(discipline!=="all"||result!=="all")&&total>0?<Button variant="outline" onClick={()=>setPending({mode:"filtered",count:total})} disabled={deleting}>Limpar {total} resultado(s) filtrado(s)</Button>:null}
        <Button variant="ghost" className="history-delete-all" onClick={async()=>{const response=await fetch("/api/attempts?limit=1",{cache:"no-store"});if(!response.ok){toast.error("Não foi possível conferir o Histórico.");return;}const payload=await response.json() as {total:number};if(payload.total>0)setPending({mode:"all",count:payload.total});else toast.info("O Histórico já está vazio.");}} disabled={deleting}>Limpar todo o histórico</Button>
      </section>:null}

      <section className="history-records" aria-labelledby="history-records-title" aria-busy={loading}>
        <header className="history-section-heading"><h2 id="history-records-title">Tentativas registradas</h2><p>Da mais recente para a mais antiga. Cada tentativa mantém sua própria resposta e resultado.</p></header>
        {loading ? <div className="history-loading"><p role="status">Carregando tentativas…</p><Skeleton className="history-loading-placeholder" aria-hidden="true" /></div> : error ? (
          <div className="history-error" role="alert"><h3>Não foi possível carregar o histórico</h3><p>{error}</p></div>
        ) : attempts.length ? (
          <>
            <div className="history-page-selection"><label className="history-checkbox-target" htmlFor="history-select-page"><Checkbox id="history-select-page" aria-label="Selecionar tentativas desta página" checked={allVisible?true:visibleIds.some((id)=>selectedIds.includes(id))?"indeterminate":false} onCheckedChange={(checked)=>setSelectedIds((current)=>checked?[...new Set([...current,...visibleIds])]:current.filter((id)=>!visibleIds.includes(id)))} /><span>Selecionar esta página</span></label><p>{attempts.length} {attempts.length===1?"registro recebido":"registros recebidos"}</p></div>
            <div className="history-list">
              {attempts.map((attempt) => (
                <article key={attempt.id} className="history-entry" data-attempt-id={attempt.id} aria-labelledby={`history-attempt-${attempt.id}`}>
                  <header className="history-entry-heading">
                    <label className="history-checkbox-target" htmlFor={`history-select-${attempt.id}`}><Checkbox id={`history-select-${attempt.id}`} aria-label={`Selecionar tentativa ${attempt.id}`} checked={selectedIds.includes(attempt.id)} onCheckedChange={(checked)=>setSelectedIds((current)=>checked?[...current,attempt.id]:current.filter((id)=>id!==attempt.id))}/><span id={`history-attempt-${attempt.id}`}>Tentativa {attempt.id}</span></label>
                    <time dateTime={attempt.answeredAt}>{formatDate(attempt.answeredAt)}</time>
                    <span className="history-origin">{attempt.sessionType??"Tipo não informado"}{attempt.simulationId!=null?<span> · Simulado #{attempt.simulationId}</span>:null}</span>
                    <Button variant="ghost" size="sm" className="history-delete-entry" aria-label={`Excluir tentativa ${attempt.id}`} onClick={()=>setPending({mode:"selected",ids:[attempt.id],count:1})}><Trash2 /> Excluir</Button>
                  </header>
                  <div className="history-entry-body">
                    <div className="history-question">
                      <h3><a href={`/questoes/${attempt.questionId}/editar`} className="history-question-link control-focus"><span className="history-question-id">Questão {attempt.questionId}</span><span className="history-excerpt">{attempt.statement??"Enunciado não disponibilizado nesta resposta."}</span></a></h3>
                      <p className="history-classification"><span>Classificação atual da questão:</span> {attempt.disciplineName??"Disciplina não informada"} · {attempt.topicName||"Assunto não informado"}</p>
                    </div>
                    <dl className="history-outcome">
                      <div><dt>Resposta registrada</dt><dd>{attempt.selectedOption || "—"}</dd></div>
                      <div><dt>Certeza</dt><dd>{attempt.confidence}</dd></div>
                      <div className="history-result-field"><dt>Resultado</dt><dd><span className={`history-result ${resultStyles[attempt.result] || ""}`}>{attempt.result}</span></dd></div>
                    </dl>
                  </div>
                  {attempt.statement?<details className="history-statement"><summary>Ler enunciado completo</summary><p>{attempt.statement}</p></details>:null}
                </article>
              ))}
            </div>
          </>
        ) : (
          <div className="history-empty"><h3>{discipline!=="all"||result!=="all"?"Nenhuma tentativa com estes filtros":"Nenhuma tentativa encontrada"}</h3><p>{discipline!=="all"||result!=="all"?"Altere ou limpe os filtros para consultar os demais registros.":"Resolva questões para começar seu histórico."}</p><Button asChild><a href="/resolver">Resolver questões</a></Button></div>
        )}
      </section>
      {!loading&&!error&&total > 100 ? <nav className="history-pagination" aria-label="Páginas do histórico"><Button variant="outline" disabled={page === 0} onClick={() => { setLoading(true); setPage((value) => Math.max(0, value - 1)); }}>Anterior</Button><span>Página {page + 1} de {Math.ceil(total / 100)}</span><Button variant="outline" disabled={(page + 1) * 100 >= total} onClick={() => { setLoading(true); setPage((value) => value + 1); }}>Próxima</Button></nav> : null}
      <AlertDialog open={!!pending} onOpenChange={(open)=>{if(!open&&!deleting)setPending(null);}}><AlertDialogContent data-history-dialog=""><AlertDialogHeader><AlertDialogTitle>Excluir {pending?.count} tentativa(s)?</AlertDialogTitle><AlertDialogDescription>Esta ação remove permanentemente os registros escolhidos do Histórico, do Caderno de erros e das estatísticas de estudo. Resultados salvos nos próprios simulados permanecem.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel><AlertDialogAction disabled={deleting} onClick={(event)=>{event.preventDefault();void removePending();}} className="bg-[var(--error)] text-[var(--error-bg)]">Excluir {pending?.count}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}

function formatDate(value: string) {
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(normalized));
}
