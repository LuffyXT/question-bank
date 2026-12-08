import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import ts from "typescript";

const require = createRequire(import.meta.url);

// Exercise the actual TSX components with the installed React/Radix packages.
// No production bundler, browser or network. Optional mocks isolate host APIs.
//
// Idioma: a aplicação usa inglês quando não há preferência salva. Os testes de regressão
// anteriores ao i18n procuram textos em português, então este carregador fixa "pt-BR" como
// idioma padrão por omissão. Os testes de i18n passam { locale: "native" } (padrão real da
// aplicação, inglês) ou { locale: "en" }.
export type UiLoaderOptions = { locale?: "en" | "pt-BR" | "native" };
export function createUiLoader(mocks: Record<string, unknown> = {}, { locale = "pt-BR" }: UiLoaderOptions = {}) {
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
      if (id === "@/lib/i18n/default-locale" && locale !== "native") return { DEFAULT_LOCALE: locale };
      // Relative imports with an explicit .ts extension (lib/demo/*, loaded by Node in other tests).
      if (/^\.\.?\//.test(id) && /\.tsx?$/.test(id)) return load(resolve(dirname(filename), id));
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
