import assert from "node:assert/strict";
import test, { after, afterEach } from "node:test";
import { bankEnv, bankDocument as d, click, closeBank, el, mountBank, select, button } from "./helpers/bank-dom.ts";

afterEach(closeBank);
after(() => bankEnv.cleanup());
const text = () => d.querySelector("#test-root")!.textContent ?? "";

// Em inglês, a tela mostra rótulos traduzidos, mas o filtro e a ação em lote continuam
// enviando os valores canônicos gravados no D1 ("Anulada", "Em revisão").
test("i18n Banco: rótulos em inglês enviam os valores canônicos à API", async () => {
  const h = await mountBank({ locale: "en" });
  assert.match(text(), /Annulled/);
  assert.doesNotMatch(text(), /Anulada|questão\(ões\)|Ações/);

  await select("Filter by status", "Under Review");
  const last = new URL(h.requests.filter((request) => !request.init?.method && request.url.startsWith("/api/questions?")).at(-1)!.url, "https://fixture.test");
  assert.equal(last.searchParams.get("status"), "Em revisão");

  await click(el('[aria-label="Select question 401"]'));
  await select("Bulk action", "Status: Annulled");
  await button("Apply to selected only");
  assert.match(h.confirmations.at(-1)!, /^Annul 1 selected question\?/);
  assert.deepEqual(h.requests.filter((request) => request.init?.method).map((request) => request.body), [{ ids: [401], action: "status", value: "Anulada" }]);
});
