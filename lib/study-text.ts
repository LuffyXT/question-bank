/**
 * Splits long-form question text (statements, passages, comments) into prose and code
 * blocks. Pure and string-only: the caller renders each segment as React text nodes, so
 * code is never interpreted as HTML.
 *
 * A code block is either
 *  - fenced: a line of ``` or ~~~ (optionally followed by a language tag) up to a matching
 *    closing fence; an unclosed fence stays prose;
 *  - indented: lines indented by 4+ spaces or a tab, starting the text or following a blank
 *    line (blank lines inside the run are kept). The common indentation is removed.
 */
export type StudySegment =
  | { kind: "text"; text: string }
  | { kind: "code"; code: string; lang?: string };

const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([\w+#.-]*)[ \t]*$/;
const INDENTED = /^(?: {4}|\t)/;
const isBlank = (line: string) => line.trim() === "";

function dedent(lines: string[]): string[] {
  const widths = lines.filter((line) => !isBlank(line)).map((line) => {
    const lead = /^[ \t]*/.exec(line)![0];
    return lead.replace(/\t/g, "    ").length;
  });
  const cut = Math.min(...widths);
  return lines.map((line) => {
    const expanded = line.replace(/^[ \t]*/, (lead) => lead.replace(/\t/g, "    "));
    return expanded.slice(Math.min(cut, expanded.length - expanded.trimStart().length));
  });
}

export function splitStudyText(input: string | null | undefined): StudySegment[] {
  const text = (input ?? "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  const segments: StudySegment[] = [];
  let prose: string[] = [];
  const flushProse = () => {
    const value = prose.join("\n").replace(/^\n+|\n+$/g, "");
    if (value.trim()) segments.push({ kind: "text", text: value });
    prose = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = FENCE.exec(line);
    if (fence) {
      const marker = fence[1];
      const close = lines.findIndex((candidate, j) => {
        if (j <= i) return false;
        const end = FENCE.exec(candidate);
        return Boolean(end && end[1][0] === marker[0] && end[1].length >= marker.length && !end[2]);
      });
      if (close !== -1) {
        flushProse();
        segments.push({ kind: "code", code: lines.slice(i + 1, close).join("\n"), ...(fence[2] ? { lang: fence[2] } : {}) });
        i = close;
        continue;
      }
    }
    if (INDENTED.test(line) && !isBlank(line) && (i === 0 || isBlank(lines[i - 1]))) {
      let end = i;
      for (let j = i + 1; j < lines.length; j++) {
        if (INDENTED.test(lines[j]) && !isBlank(lines[j])) end = j;
        else if (!isBlank(lines[j])) break;
      }
      flushProse();
      segments.push({ kind: "code", code: dedent(lines.slice(i, end + 1)).join("\n") });
      i = end;
      continue;
    }
    prose.push(line);
  }
  flushProse();
  return segments;
}
