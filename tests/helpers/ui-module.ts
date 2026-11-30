import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import ts from "typescript";

const require = createRequire(import.meta.url);

// Exercise the actual TSX components with the installed React/Radix packages.
// No production bundler, browser or network. Optional mocks isolate host APIs.
export function createUiLoader(mocks: Record<string, unknown> = {}) {
  const cache = new Map<string, unknown>();
  function load<T>(relativePath: string): T {
    const filename = resolve(relativePath);
    if (cache.has(filename)) return cache.get(filename) as T;
    const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
      fileName: filename,
    });
    const loadedModule = { exports: {} };
    cache.set(filename, loadedModule.exports);
    const localRequire = (id: string) => {
      if (Object.hasOwn(mocks, id)) return mocks[id];
      if (!id.startsWith("@/")) return require(id);
      const path = resolve(id.slice(2));
      return load(existsSync(`${path}.ts`) ? `${path}.ts` : `${path}.tsx`);
    };
    new Function("require", "module", "exports", compiled.outputText)(localRequire, loadedModule, loadedModule.exports);
    cache.set(filename, loadedModule.exports);
    return loadedModule.exports as T;
  }
  return load;
}

export const loadUi = createUiLoader();
