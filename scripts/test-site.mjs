import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

// This separate suite launches Miniflare and builds the external Worker.
// All other tests (including Site adapter and persistence contracts) are included.
const workerIntegration = "worker-integration.test.ts";
const files = readdirSync(new URL("../tests/", import.meta.url))
  .filter((file) => file.endsWith(".test.ts") && file !== workerIntegration)
  .sort().map((file) => `tests/${file}`);
if (!files.length) throw new Error("No Site tests found.");
console.log(`Site: ${files.length} arquivos; integração do Worker separada em npm run test:worker.`);
const result = spawnSync(process.execPath, ["--experimental-strip-types", "--test", ...files], {
  cwd: new URL("../", import.meta.url), stdio: "inherit",
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
