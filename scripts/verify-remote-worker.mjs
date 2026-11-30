// Read-only preflight for the production Worker. Run locally with the shared
// secret in BANCO_QUESTOES_API_SECRET; never send it to a browser or log it.
const base = "https://banco-questoes-db-api.gustavoabreudias86.workers.dev";
const secret = process.env.BANCO_QUESTOES_API_SECRET;
if (!secret) {
  console.error("Defina BANCO_QUESTOES_API_SECRET somente neste terminal.");
  process.exit(2);
}

async function call(path, authorization) {
  const response = await fetch(`${base}/v1/${path}`, {
    headers: authorization ? { Authorization: `Bearer ${authorization}` } : {},
    signal: AbortSignal.timeout(20_000),
  });
  return { status: response.status, body: await response.json() };
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

try {
  const absent = await call("meta");
  const incorrect = await call("meta", "qa-incorrect-credential");
  check(absent.status === 401 && incorrect.status === 401, "A proteção da API falhou.");

  const meta = await call("meta", secret);
  check(meta.status === 200, `A autenticação ou leitura D1 falhou (${meta.status}).`);
  const expected = ["Língua Portuguesa", "Matemática", "Informática", "Direito Administrativo", "Legislação Local"];
  check(JSON.stringify(meta.body.disciplines?.map((entry) => entry.name).sort()) === JSON.stringify(expected.sort()), "As cinco disciplinas não correspondem ao D1 esperado.");
  check(meta.body.topics?.length === 0 && meta.body.subtopics?.length === 0, "O D1 já possui assuntos ou subassuntos.");

  const [questions, attempts, imports, simulations, media] = await Promise.all([
    call("questions?pageSize=1", secret),
    call("attempts?limit=1", secret),
    call("imports", secret),
    call("simulations?limit=1", secret),
    call("media/audit", secret),
  ]);
  for (const [name, result] of Object.entries({ questions, attempts, imports, simulations, media })) {
    check(result.status === 200, `A leitura ${name} falhou (${result.status}).`);
  }
  check(questions.body.total === 0 && attempts.body.total === 0, "O D1 já possui questões ou tentativas.");
  check(imports.body.imports?.length === 0 && simulations.body.simulations?.length === 0, "O D1 já possui importações ou simulados.");

  const sql = await fetch(`${base}/v1/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sql: "SELECT 1" }),
    signal: AbortSignal.timeout(20_000),
  });
  check(sql.status === 404, `Foi encontrada uma rota de SQL genérico (${sql.status}).`);

  console.log(JSON.stringify({
    authentication: "ok", d1: "ok", disciplines: expected.length,
    questions: 0, attempts: 0, imports: 0, simulations: 0,
    r2List: "ok", mediaAudit: media.body,
    arbitrarySqlRoute: "absent", changedData: false,
  }, null, 2));
} catch (error) {
  // Error messages above contain neither Authorization nor response bodies.
  console.error(`Pré-validação falhou: ${error.message}`);
  process.exitCode = 1;
}
