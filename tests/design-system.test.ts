import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { compiledDesignCss, contrast, designCss, themeTokens } from "./helpers/design-theme.ts";

for (const dark of [false, true]) {
  const label = dark ? "escuro" : "claro";
  const tokens = themeTokens(dark);
  test(`Papel/Carbono/Ardósia ${label}: paleta aprovada e aliases sem ciclos`, () => {
    const expected = dark
      ? ["#111211", "#181a18", "#f0efea", "#a0a098", "#2b2d29", "#ecebe4", "#151614", "#212320", "#88a8c4"]
      : ["#f7f6f2", "#ffffff", "#191a18", "#5c5c56", "#e2dfd7", "#1c1e1c", "#fafaf7", "#efece5", "#2b455c"];
    assert.deepEqual(["background", "card", "foreground", "muted-foreground", "border", "primary", "primary-foreground", "secondary", "link"].map((key) => tokens[key]), expected);
    assert.equal(tokens["card-foreground"], tokens.foreground);
    assert.equal(tokens["popover-foreground"], tokens.foreground);
    // Papéis separados: carvão só para ações; ardósia para links, foco e item ativo.
    assert.equal(tokens["sidebar-primary"], tokens.link);
    assert.equal(tokens.ring, tokens.link);
    assert.notEqual(tokens.primary, tokens.link);
    assert.notEqual(tokens.primary, tokens.success);
    assert.notEqual(tokens.secondary, tokens["success-bg"]);
  });
  test(`Papel/Carbono/Ardósia ${label}: texto em superfícies, seleção, feedback e disabled ≥ 4,5:1`, (t) => {
    const pairs: Array<[string, string]> = [];
    for (const surface of ["background", "card", "popover", "secondary", "accent"])
      for (const text of ["foreground", "muted-foreground"]) pairs.push([text, surface]);
    for (const bg of ["primary", "primary-hover", "primary-active"]) pairs.push(["primary-foreground", bg]);
    for (const state of ["success", "error", "warning", "info"]) pairs.push([state, `${state}-bg`]);
    pairs.push(["destructive-foreground", "destructive"], ["destructive-foreground", "destructive-hover"],
      ["destructive-foreground", "destructive-active"], ["disabled-foreground", "disabled-background"],
      ["sidebar-foreground", "sidebar"], ["sidebar-muted", "sidebar"], ["sidebar-accent-foreground", "sidebar-accent"],
      ["primary", "card"], ["primary", "popover"]);
    for (const surface of ["background", "card", "popover", "secondary", "sidebar", "sidebar-accent"]) pairs.push(["link", surface]);
    for (const state of ["success", "error", "warning"]) pairs.push([state, "card"]);
    const results = pairs.map(([fg, bg]) => ({ pair: `${fg}/${bg}`, ratio: contrast(tokens[fg], tokens[bg]) }));
    for (const { pair, ratio } of results) assert.ok(ratio >= 4.5, `${label}: ${pair} = ${ratio.toFixed(3)}`);
    t.diagnostic(`${pairs.length} pares de texto; mínimo ${Math.min(...results.map((r) => r.ratio)).toFixed(3)}:1`);
  });
  test(`Papel/Carbono/Ardósia ${label}: bordas funcionais e foco em todas as superfícies ≥ 3:1`, (t) => {
    const pairs: Array<[string, string]> = [];
    for (const bg of ["background", "card", "popover", "secondary", "accent", "sidebar", "sidebar-accent"])
      for (const fg of ["input", "ring"]) pairs.push([fg, bg]);
    for (const state of ["success", "error", "warning"]) pairs.push([`${state}-border`, "card"], [`${state}-border`, `${state}-bg`]);
    for (const [fg, bg] of pairs) assert.ok(contrast(tokens[fg], tokens[bg]) >= 3, `${label}: ${fg}/${bg}`);
    t.diagnostic(`${pairs.length} pares de controle/foco`);
  });
}

const compiled = compiledDesignCss();
test("CSS realmente compilado contém foco sólido, disabled legível e overrides de hover", async () => {
  const { root } = await compiled;
  const focus = root.nodes.flatMap((node) => node.type === "atrule" && node.name === "layer" ? node.nodes ?? [] : [])
    .find((node) => node.type === "rule" && node.selector === ".control-focus");
  assert.ok(focus, "utility de foco não foi emitida");
  assert.match(focus.toString(), /:focus-visible[\s\S]*outline: var\(--focus-width\) solid var\(--ring\)/);
  assert.equal(themeTokens(false)["focus-width"], "2px");
  assert.equal(themeTokens(false)["focus-offset"], "3px");
  const css = root.toString();
  assert.match(css, /\.control-disabled[\s\S]*?background-color: var\(--disabled-background\)/);
  assert.match(css, /\.control-disabled[\s\S]*?:disabled:hover/);
  assert.match(css, /\.control-feedback[\s\S]*?@media \(hover: hover\) and \(pointer: fine\)/);
  assert.match(css, /\.control-feedback[\s\S]*?&:active, &:focus-visible\s*\{\s*transition-duration: 0ms/);
});

test("densidade compacta fica na tabela; leitura mantém geometria e crescimento natural", () => {
  const tokens = themeTokens(false);
  assert.equal(tokens["table-cell-padding-y"], ".75rem");
  assert.equal(tokens["table-text-size"], ".8125rem");
  assert.match(designCss, /\[data-slot="table"\][^}]*tabular-nums/);
  assert.match(designCss, /\.question-reading :is\(\.study-prose, \.answer-content\) \{ max-width: 70ch; \}/);
  assert.match(designCss, /:has\(> \.study-base:first-child\) \{ padding-top: 1rem; \}/);
  assert.match(designCss, /\.study-prose \{[^}]*white-space: pre-wrap/);
  assert.doesNotMatch(designCss.match(/\.answer-option \{[^}]*\}/)?.[0] ?? "", /(?:max-)?height:/);
});

test("touch tablet e mobile mantêm campos de 16px, controles de 44px e zoom livre", () => {
  assert.match(designCss, /@media \(pointer: coarse\)[\s\S]*?min-height: var\(--control-touch-height\)/);
  assert.equal(themeTokens(false)["control-touch-height"], "2.75rem");
  assert.match(designCss, /@media \(pointer: coarse\)[\s\S]*?\[data-slot="native-select"\] \{ font-size: 1rem; \}/);
  assert.doesNotMatch(readFileSync("app/layout.tsx", "utf8"), /userScalable:\s*false|maximumScale:\s*1/);
});

test("títulos usam escala editorial com fontes auto-hospedadas, sem CDN nem seletor global de h1", async () => {
  const css = (await compiled).css;
  assert.match(css, /\.heading-editorial[\s\S]*?font-family: var\(--font-editorial\)/);
  assert.match(css, /\.heading-editorial[\s\S]*?@media \(max-width: 767px\)/);
  assert.equal(themeTokens(false)["heading-size"], "2rem");
  assert.equal(themeTokens(false)["heading-admin-size"], "1.8125rem");
  assert.equal(themeTokens(false)["heading-mobile-size"], "1.75rem");
  assert.doesNotMatch(designCss, /https?:\/\//, "nenhuma fonte ou recurso externo");
  const faces = [...designCss.matchAll(/@font-face \{([^}]*)\}/g)].map((match) => match[1]);
  assert.equal(faces.length, 12);
  // Grego (μ θ π Φ Ω) para enunciados de ciências: um subconjunto por face (serif normal e itálico, sans, mono).
  assert.equal(faces.filter((face) => /unicode-range: U\+0370-0377, [^;]*U\+03A3-03FF;/.test(face) && /-greek\.woff2/.test(face)).length, 4);
  for (const face of faces) {
    assert.match(face, /font-display: swap/);
    const file = face.match(/src: url\("\/(fonts\/source-[a-z0-9-]+\.woff2)"\) format\("woff2"\)/)?.[1];
    assert.ok(file, face);
    assert.equal(readFileSync(`public/${file}`).subarray(0, 4).toString("latin1"), "wOF2", file);
  }
  // Acentos do português (á é í ó ú ã õ ç â ê ô à) ficam no subconjunto latin (U+0000-00FF).
  assert.equal(faces.filter((face) => /unicode-range: U\+0000-00FF/.test(face)).length, 4);
  for (const family of ["Source Serif 4", "Source Sans 3", "Source Code Pro"])
    assert.match(designCss, new RegExp(`--font-[a-z]+: "${family}"`));
  assert.match(readFileSync("components/shell/page-heading.tsx", "utf8"), /<h1 className="heading-editorial"/);
});

test("primitives modificados não reintroduzem delays, transition-all ou animações por teclado", () => {
  for (const name of ["button", "input", "textarea", "select", "checkbox", "radio-group", "dialog", "alert-dialog", "sheet", "popover"]) {
    const source = readFileSync(`components/ui/${name}.tsx`, "utf8");
    assert.doesNotMatch(source, /transition-all|duration-500|data-\[state=.*?\]:animate|setTimeout/, name);
    assert.doesNotMatch(source, /#[0-9a-f]{3,8}\b/i, `${name}: cor fora dos tokens`);
  }
  assert.match(designCss, /@media \(prefers-reduced-motion: reduce\)/);
});
