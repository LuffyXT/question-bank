import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

export const designCss = readFileSync("app/globals.css", "utf8");
const declarations = (text: string) => Object.fromEntries(
  [...text.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]),
);
export function themeTokens(dark: boolean) {
  const root = declarations(designCss.split(":root {")[1].split("}")[0]);
  const aliases = declarations(designCss.split(":root, .dark {")[1].split("}")[0]);
  const overrides = dark ? declarations(designCss.split(".dark {")[1].split("}")[0]) : {};
  const tokens = { ...root, ...overrides, ...aliases };
  function resolve(name: string, trail: string[] = []): string {
    if (trail.includes(name)) throw new Error(`Cyclic token: ${[...trail, name].join(" → ")}`);
    const value = tokens[name];
    if (!value) throw new Error(`Missing token: ${name}`);
    return value.replace(/var\(--([\w-]+)\)/g, (_, key) => resolve(key, [...trail, name]));
  }
  return Object.fromEntries(Object.keys(tokens).map((name) => [name, resolve(name)]));
}
export function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    if (!/^#[a-f0-9]{6}$/i.test(hex)) throw new Error(`Not an opaque color: ${hex}`);
    const channels = [1, 3, 5].map((position) => parseInt(hex.slice(position, position + 2), 16) / 255)
      .map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  };
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + .05) / (low + .05);
}

// Use the project's existing compiler and its own PostCSS dependency.
const require = createRequire(import.meta.url);
const fromTailwind = createRequire(require.resolve("@tailwindcss/postcss"));
type CssNode = {
  type: string;
  name?: string;
  selector?: string;
  nodes?: CssNode[];
  toString(): string;
};
type CompiledCss = { css: string; root: CssNode & { nodes: CssNode[] } };
type PostcssFactory = (plugins: unknown[]) => {
  process(css: string, options: { from: string }): PromiseLike<CompiledCss>;
};
export const postcss = fromTailwind("postcss") as PostcssFactory;
export async function compiledDesignCss() {
  const tailwind = require("@tailwindcss/postcss");
  return postcss([tailwind({ base: process.cwd(), optimize: false })])
    .process(designCss, { from: `${process.cwd()}/app/globals.css` });
}
