import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
function luminance(hex: string) {
  const channels = [1, 3, 5].map((position) => Number.parseInt(hex.slice(position, position + 2), 16) / 255)
    .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
for (const theme of [":root", ".dark"]) {
  test(`contraste de leitura, estados e controles no tema ${theme}`, () => {
    const block = css.split(`${theme} {`)[1].split("}")[0];
    const colors = Object.fromEntries([...block.matchAll(/--([\w-]+): (#[a-f0-9]{6});/g)].map((match) => [match[1], match[2]]));
    const pairs: Array<[string, string, number]> = [
      ["foreground", "background", 4.5], ["foreground", "card", 4.5],
      ["muted-foreground", "background", 4.5], ["muted-foreground", "card", 4.5],
      ["primary-foreground", "primary", 4.5], ["secondary-foreground", "secondary", 4.5],
      ["success", "success-bg", 4.5], ["warning", "warning-bg", 4.5],
      ["error", "error-bg", 4.5], ["info", "info-bg", 4.5],
      ["sidebar-foreground", "sidebar", 4.5], ["sidebar-accent-foreground", "sidebar-accent", 4.5],
      ["input", "card", 3], ["ring", "background", 3],
    ];
    for (const [text, background, threshold] of pairs) {
      assert.ok(colors[text] && colors[background], `${text}/${background}: tokens ausentes`);
      const values = [luminance(colors[text]), luminance(colors[background])].sort((a,b) => a-b);
      const contrast = (values[1]+0.05)/(values[0]+0.05);
      assert.ok(contrast >= threshold, `${text}/${background}: ${contrast.toFixed(2)}:1 < ${threshold}:1`);
    }
  });
}
