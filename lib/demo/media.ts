// Figuras do Modo Demo: SVG gerado aqui mesmo, sem R2. Cada figura tem fundo
// claro próprio ("papel") e traço escuro, legível nos temas claro e escuro.
// As coordenadas são calculadas a partir dos mesmos números dos enunciados
// (lib/demo/dataset.ts); os testes conferem rótulos e valores.
// Sem alias "@/": o módulo é carregado direto pelo Node nos testes.

export type DemoMediaOwner = "question" | "baseText";

export type DemoMediaDefinition = {
  id: number;
  owner: DemoMediaOwner;
  ownerId: number;
  originalName: string;
  altText: string;
  sortOrder: number;
  svg: string;
};

const INK = "#191a18";
const PAPER = "#fbfaf6";
const ACCENT = "#2b455c";
const WARM = "#a13232";
const FONT = "Georgia, 'Times New Roman', serif";

function frame(width: number, height: number, title: string, body: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${title}">
<title>${title}</title>
<rect x="0" y="0" width="${width}" height="${height}" rx="10" fill="${PAPER}" stroke="#e2dfd7"/>
<g font-family="${FONT}" fill="${INK}" stroke-linecap="round" stroke-linejoin="round">
${body}
</g>
</svg>
`;
}

const round = (value: number) => Math.round(value * 10) / 10;

// ------------------------------------------------------------ graph (passage 1)

/** Arestas do grafo G do texto-base de Algoritmos: origem, destino e peso. */
export const DEMO_GRAPH_EDGES: ReadonlyArray<readonly [string, string, number]> = [
  ["S", "A", 2], ["S", "B", 5], ["B", "A", -4], ["A", "C", 4], ["C", "T", 1], ["B", "T", 9],
];

function weightedGraphSvg(): string {
  const nodes: Record<string, [number, number]> = { S: [80, 210], A: [260, 90], B: [260, 330], C: [450, 90], T: [600, 210] };
  const radius = 24;
  const labelOffset: Record<string, [number, number]> = {
    "S-A": [-14, -14], "S-B": [-14, 22], "B-A": [22, 6], "A-C": [0, -14], "C-T": [18, -10], "B-T": [16, 22],
  };
  const edges = DEMO_GRAPH_EDGES.map(([from, to, weight]) => {
    const [x1, y1] = nodes[from], [x2, y2] = nodes[to];
    const length = Math.hypot(x2 - x1, y2 - y1);
    const ux = (x2 - x1) / length, uy = (y2 - y1) / length;
    const start = [x1 + ux * radius, y1 + uy * radius], end = [x2 - ux * (radius + 4), y2 - uy * (radius + 4)];
    const [dx, dy] = labelOffset[`${from}-${to}`];
    const mx = (x1 + x2) / 2 + dx, my = (y1 + y2) / 2 + dy;
    const negative = weight < 0;
    const text = negative ? `−${Math.abs(weight)}` : String(weight);
    return `<line x1="${round(start[0])}" y1="${round(start[1])}" x2="${round(end[0])}" y2="${round(end[1])}" stroke="${negative ? WARM : INK}" stroke-width="2.4" marker-end="url(#${negative ? "arrow-warm" : "arrow"})"/>
<text x="${round(mx)}" y="${round(my)}" font-size="20" font-weight="700" text-anchor="middle" fill="${negative ? WARM : INK}" data-edge="${from}-${to}">${text}</text>`;
  }).join("\n");
  const circles = Object.entries(nodes).map(([name, [x, y]]) =>
    `<circle cx="${x}" cy="${y}" r="${radius}" fill="#ffffff" stroke="${ACCENT}" stroke-width="2.6"/>
<text x="${x}" y="${y + 7}" font-size="21" font-weight="700" text-anchor="middle" font-style="italic" data-vertex="${name}">${name}</text>`).join("\n");
  const body = `<defs>
<marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${INK}"/></marker>
<marker id="arrow-warm" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${WARM}"/></marker>
</defs>
<text x="30" y="34" font-size="17" font-weight="700">Directed weighted graph G (source S)</text>
${edges}
${circles}
<text x="30" y="392" font-size="15" fill="#5c5c56">Edge B → A has negative weight −4; G contains no directed cycle.</text>`;
  return frame(680, 410, "Directed weighted graph G with vertices S, A, B, C, T", body);
}

// ---------------------------------------------------------- incline (passage 2)

function inclineSvg(): string {
  const angle = Math.PI / 6; // 30°
  const base = { x: 70, y: 340 }, run = 500;
  const top = { x: base.x + run, y: base.y - run * Math.tan(angle) };
  const slope = { x: Math.cos(angle), y: -Math.sin(angle) }; // up the ramp (screen coords)
  const normal = { x: -Math.sin(angle), y: -Math.cos(angle) }; // away from the surface
  const along = 330;
  const contact = { x: base.x + along * slope.x, y: base.y + along * slope.y };
  const center = { x: contact.x + normal.x * 22, y: contact.y + normal.y * 22 };
  const arrow = (to: { x: number; y: number }, color: string, id: string) =>
    `<line x1="${round(center.x)}" y1="${round(center.y)}" x2="${round(to.x)}" y2="${round(to.y)}" stroke="${color}" stroke-width="3" marker-end="url(#${id})"/>`;
  const weightEnd = { x: center.x, y: center.y + 120 };
  const normalEnd = { x: center.x + normal.x * 104, y: center.y + normal.y * 104 };
  const frictionEnd = { x: center.x + slope.x * 92, y: center.y + slope.y * 92 };
  const arc = 70;
  const arcEnd = { x: base.x + arc * Math.cos(angle), y: base.y - arc * Math.sin(angle) };
  const dimOffset = 30;
  const dimStart = { x: base.x + 40 * slope.x - normal.x * dimOffset, y: base.y + 40 * slope.y - normal.y * dimOffset };
  const dimEnd = { x: base.x + 540 * slope.x - normal.x * dimOffset, y: base.y + 540 * slope.y - normal.y * dimOffset };
  const dimMid = { x: (dimStart.x + dimEnd.x) / 2 - normal.x * 18, y: (dimStart.y + dimEnd.y) / 2 - normal.y * 18 };
  const body = `<defs>
<marker id="force-ink" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${INK}"/></marker>
<marker id="force-accent" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${ACCENT}"/></marker>
<marker id="force-warm" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${WARM}"/></marker>
<marker id="dim" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#5c5c56"/></marker>
</defs>
<text x="30" y="34" font-size="17" font-weight="700">Block on a rough incline (free-body diagram)</text>
<polygon points="${base.x},${base.y} ${round(top.x)},${round(top.y)} ${round(top.x)},${base.y}" fill="#efece5" stroke="${INK}" stroke-width="2.4"/>
<line x1="40" y1="${base.y}" x2="640" y2="${base.y}" stroke="${INK}" stroke-width="2"/>
<path d="M${base.x + arc},${base.y} A${arc},${arc} 0 0,0 ${round(arcEnd.x)},${round(arcEnd.y)}" fill="none" stroke="${INK}" stroke-width="1.8"/>
<text x="${base.x + arc + 12}" y="${base.y - 12}" font-size="18" font-style="italic">θ = 30°</text>
<g transform="rotate(-30 ${round(center.x)} ${round(center.y)})"><rect x="${round(center.x - 34)}" y="${round(center.y - 22)}" width="68" height="44" rx="3" fill="#ffffff" stroke="${INK}" stroke-width="2.4"/><text x="${round(center.x)}" y="${round(center.y + 6)}" font-size="16" text-anchor="middle" font-style="italic">m</text></g>
${arrow(weightEnd, INK, "force-ink")}
<text x="${round(weightEnd.x + 10)}" y="${round(weightEnd.y - 4)}" font-size="18" font-style="italic">mg</text>
${arrow(normalEnd, ACCENT, "force-accent")}
<text x="${round(normalEnd.x - 26)}" y="${round(normalEnd.y - 4)}" font-size="18" font-style="italic" fill="${ACCENT}">N</text>
${arrow(frictionEnd, WARM, "force-warm")}
<text x="${round(frictionEnd.x + 8)}" y="${round(frictionEnd.y - 6)}" font-size="18" font-style="italic" fill="${WARM}">fₖ</text>
<line x1="${round(dimStart.x)}" y1="${round(dimStart.y)}" x2="${round(dimEnd.x)}" y2="${round(dimEnd.y)}" stroke="#5c5c56" stroke-width="1.6" marker-start="url(#dim)" marker-end="url(#dim)"/>
<text x="${round(dimMid.x)}" y="${round(dimMid.y)}" font-size="17" text-anchor="middle" transform="rotate(-30 ${round(dimMid.x)} ${round(dimMid.y)})" fill="#5c5c56">d = 5.0 m along the ramp</text>
<text x="400" y="384" font-size="15" fill="#5c5c56">m = 2.0 kg · μₖ = 0.20 · g = 9.8 m/s²</text>`;
  return frame(680, 400, "Free-body diagram of a 2.0 kg block on a 30 degree rough incline", body);
}

// ------------------------------------------------------------- RC circuit (Q115)

function rcCircuitSvg(): string {
  const left = 110, right = 530, topY = 90, bottomY = 320;
  const zig = Array.from({ length: 7 }, (_, index) => `${300 + index * 14 + 7},${topY + (index % 2 ? 12 : -12)}`).join(" ");
  const body = `<text x="30" y="40" font-size="17" font-weight="700">Series RC circuit</text>
<g stroke="${INK}" stroke-width="2.6" fill="none">
<polyline points="${left},${topY + 80} ${left},${topY} 180,${topY}"/>
<line x1="180" y1="${topY}" x2="228" y2="${topY - 26}"/>
<polyline points="236,${topY} 300,${topY}"/>
<polyline points="300,${topY} ${zig} 398,${topY}"/>
<polyline points="398,${topY} ${right},${topY} ${right},${(topY + bottomY) / 2 - 10}"/>
<line x1="${right - 34}" y1="${(topY + bottomY) / 2 - 10}" x2="${right + 34}" y2="${(topY + bottomY) / 2 - 10}"/>
<line x1="${right - 34}" y1="${(topY + bottomY) / 2 + 10}" x2="${right + 34}" y2="${(topY + bottomY) / 2 + 10}"/>
<polyline points="${right},${(topY + bottomY) / 2 + 10} ${right},${bottomY} ${left},${bottomY} ${left},${topY + 140}"/>
<line x1="${left - 34}" y1="${topY + 80}" x2="${left + 34}" y2="${topY + 80}"/>
<line x1="${left - 18}" y1="${topY + 100}" x2="${left + 18}" y2="${topY + 100}" stroke-width="5"/>
<line x1="${left - 34}" y1="${topY + 120}" x2="${left + 34}" y2="${topY + 120}"/>
<line x1="${left - 18}" y1="${topY + 140}" x2="${left + 18}" y2="${topY + 140}" stroke-width="5"/>
</g>
<circle cx="180" cy="${topY}" r="5" fill="${INK}"/><circle cx="236" cy="${topY}" r="5" fill="#ffffff" stroke="${INK}" stroke-width="2.4"/>
<text x="196" y="${topY - 34}" font-size="18" font-style="italic">S</text>
<text x="349" y="${topY - 28}" font-size="18" text-anchor="middle">R = 2.0 kΩ</text>
<text x="${right + 46}" y="${(topY + bottomY) / 2 + 6}" font-size="18">C = 50 μF</text>
<text x="${left - 92}" y="${topY + 116}" font-size="18">12 V</text>
<text x="${left + 42}" y="${topY + 84}" font-size="18" font-weight="700">+</text>
<text x="${left + 42}" y="${topY + 152}" font-size="20" font-weight="700">−</text>
<text x="30" y="372" font-size="15" fill="#5c5c56">Ideal battery; switch S open for t &lt; 0, closed at t = 0; capacitor initially uncharged.</text>`;
  return frame(680, 392, "Series RC circuit: 12 V battery, switch S, 2.0 kilo-ohm resistor and 50 microfarad capacitor", body);
}

// ---------------------------------------------------------- function plot (Q107)

function improperIntegralSvg(): string {
  const px = (x: number) => 70 + x * 92;
  const py = (y: number) => 330 - y * 190;
  const sample = (f: (x: number) => number, from: number, to: number, steps = 120) =>
    Array.from({ length: steps + 1 }, (_, index) => {
      const x = from + ((to - from) * index) / steps;
      return `${round(px(x))},${round(py(f(x)))}`;
    });
  const inverse = sample((x) => 1 / x, 0.68, 6.2);
  const inverseSquare = sample((x) => 1 / (x * x), 0.82, 6.2);
  const shaded = [`${px(1)},${py(0)}`, ...sample((x) => 1 / (x * x), 1, 6.2), `${round(px(6.2))},${py(0)}`].join(" ");
  const ticksX = [1, 2, 3, 4, 5, 6].map((x) => `<line x1="${px(x)}" y1="${py(0)}" x2="${px(x)}" y2="${py(0) + 7}" stroke="${INK}" stroke-width="1.6"/><text x="${px(x)}" y="${py(0) + 26}" font-size="15" text-anchor="middle">${x}</text>`).join("");
  const ticksY = [0.5, 1, 1.5].map((y) => `<line x1="${px(0) - 7}" y1="${py(y)}" x2="${px(0)}" y2="${py(y)}" stroke="${INK}" stroke-width="1.6"/><text x="${px(0) - 12}" y="${py(y) + 5}" font-size="15" text-anchor="end">${y}</text>`).join("");
  const body = `<defs><marker id="axis" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${INK}"/></marker></defs>
<text x="30" y="34" font-size="17" font-weight="700">Graphs of y = 1/x and y = 1/x² for x &gt; 0</text>
<polygon points="${shaded}" fill="${ACCENT}" fill-opacity="0.22" stroke="none" data-shaded="x >= 1 under y = 1/x^2"/>
<line x1="${px(0)}" y1="${py(0)}" x2="${px(6.6)}" y2="${py(0)}" stroke="${INK}" stroke-width="2" marker-end="url(#axis)"/>
<line x1="${px(0)}" y1="${py(0)}" x2="${px(0)}" y2="${py(1.6)}" stroke="${INK}" stroke-width="2" marker-end="url(#axis)"/>
${ticksX}${ticksY}
<text x="${px(6.6) + 6}" y="${py(0) + 5}" font-size="17" font-style="italic">x</text>
<text x="${px(0) - 6}" y="${py(1.6) - 8}" font-size="17" font-style="italic">y</text>
<line x1="${px(1)}" y1="${py(0)}" x2="${px(1)}" y2="${py(1)}" stroke="#5c5c56" stroke-width="1.4" stroke-dasharray="5 5"/>
<polyline points="${inverse.join(" ")}" fill="none" stroke="${WARM}" stroke-width="2.8" data-curve="1/x"/>
<polyline points="${inverseSquare.join(" ")}" fill="none" stroke="${ACCENT}" stroke-width="2.8" data-curve="1/x^2"/>
<text x="${px(2.55)}" y="${py(1 / 2.55) - 12}" font-size="17" fill="${WARM}" font-style="italic">y = 1/x</text>
<text x="${px(1.45)}" y="${py(1 / (1.45 * 1.45)) + 34}" font-size="17" fill="${ACCENT}" font-style="italic">y = 1/x²</text>
<text x="${px(3.6)}" y="${py(0) - 14}" font-size="15" fill="#2b455c">shaded: x ≥ 1, under y = 1/x² (continues to ∞)</text>`;
  return frame(680, 400, "Graphs of y equals 1 over x and y equals 1 over x squared, with the region under 1 over x squared for x at least 1 shaded", body);
}

// ------------------------------------------------------------------- registry

export const DEMO_MEDIA: readonly DemoMediaDefinition[] = [
  { id: 9001, owner: "baseText", ownerId: 1, sortOrder: 0, originalName: "graph-g-weighted-digraph.svg",
    altText: "Directed weighted graph G with vertices S, A, B, C and T. Edges: S to A weight 2, S to B weight 5, B to A weight minus 4, A to C weight 4, C to T weight 1, B to T weight 9.",
    svg: weightedGraphSvg() },
  { id: 9002, owner: "baseText", ownerId: 2, sortOrder: 0, originalName: "incline-free-body-diagram.svg",
    altText: "Free-body diagram of a 2.0 kg block on a ramp inclined at 30 degrees, showing weight mg downward, normal force N perpendicular to the ramp, kinetic friction f_k up the ramp, and a 5.0 m distance along the ramp.",
    svg: inclineSvg() },
  { id: 9003, owner: "question", ownerId: 115, sortOrder: 0, originalName: "series-rc-circuit.svg",
    altText: "Series RC circuit with an ideal 12 V battery, an open switch S, a 2.0 kilo-ohm resistor and an initially uncharged 50 microfarad capacitor.",
    svg: rcCircuitSvg() },
  { id: 9004, owner: "question", ownerId: 107, sortOrder: 0, originalName: "improper-integral-plot.svg",
    altText: "Graphs of y = 1/x and y = 1/x squared for x greater than 0, with the region under y = 1/x squared shaded from x = 1 to the right.",
    svg: improperIntegralSvg() },
];

const encoder = new TextEncoder();
const bytesById = new Map(DEMO_MEDIA.map((item) => [item.id, encoder.encode(item.svg)]));

export function demoMediaBytes(id: number): Uint8Array | null {
  return bytesById.get(id) ?? null;
}

export function demoMediaAsset(item: DemoMediaDefinition) {
  return {
    id: item.id,
    originalName: item.originalName,
    mimeType: "image/svg+xml",
    sizeBytes: bytesById.get(item.id)!.byteLength,
    sortOrder: item.sortOrder,
    altText: item.altText,
  };
}

/** Same contract as listOwnerMedia: active images of one owner, by sort order. */
export function listDemoMedia(owner: string | null, ownerId: number) {
  return DEMO_MEDIA.filter((item) => item.owner === owner && item.ownerId === ownerId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
    .map(demoMediaAsset);
}

/** Binary response for GET /api/media/:id, or null when the id is unknown. */
export function demoMediaResponse(id: number): Response | null {
  const bytes = demoMediaBytes(id);
  if (!bytes) return null;
  const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "image/svg+xml",
      "content-length": String(bytes.byteLength),
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
      // Opened in a new tab (target="_blank"), the SVG is a document: no scripts, no fetches.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
