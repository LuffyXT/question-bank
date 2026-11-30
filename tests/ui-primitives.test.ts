import assert from "node:assert/strict";
import test from "node:test";
import { createElement as h, isValidElement, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadUi } from "./helpers/ui-module.ts";

const { Button, buttonVariants } = loadUi<typeof import("../components/ui/button.tsx")>("components/ui/button.tsx");
const { Input } = loadUi<typeof import("../components/ui/input.tsx")>("components/ui/input.tsx");
const { Textarea } = loadUi<typeof import("../components/ui/textarea.tsx")>("components/ui/textarea.tsx");
const { NativeSelect, NativeSelectOption } = loadUi<typeof import("../components/ui/native-select.tsx")>("components/ui/native-select.tsx");
const { Checkbox } = loadUi<typeof import("../components/ui/checkbox.tsx")>("components/ui/checkbox.tsx");
const { RadioGroup, RadioGroupItem } = loadUi<typeof import("../components/ui/radio-group.tsx")>("components/ui/radio-group.tsx");
const { Select, SelectTrigger, SelectValue } = loadUi<typeof import("../components/ui/select.tsx")>("components/ui/select.tsx");
const { DialogContent, DialogHeader } = loadUi<typeof import("../components/ui/dialog.tsx")>("components/ui/dialog.tsx");
const { SheetContent, SheetHeader } = loadUi<typeof import("../components/ui/sheet.tsx")>("components/ui/sheet.tsx");
const { PopoverContent } = loadUi<typeof import("../components/ui/popover.tsx")>("components/ui/popover.tsx");
const { AlertDialogContent } = loadUi<typeof import("../components/ui/alert-dialog.tsx")>("components/ui/alert-dialog.tsx");
const { Card, CardContent } = loadUi<typeof import("../components/ui/card.tsx")>("components/ui/card.tsx");
const { Badge } = loadUi<typeof import("../components/ui/badge.tsx")>("components/ui/badge.tsx");
const { Alert, AlertTitle, AlertDescription } = loadUi<typeof import("../components/ui/alert.tsx")>("components/ui/alert.tsx");
const { Table, TableBody, TableRow, TableCell } = loadUi<typeof import("../components/ui/table.tsx")>("components/ui/table.tsx");

type Props = Record<string, unknown> & { children?: ReactNode };
function findSlot(node: ReactNode, slot: string): ReactElement<Props> | undefined {
  if (Array.isArray(node)) {
    for (const item of node) { const found = findSlot(item, slot); if (found) return found; }
  }
  if (!isValidElement<Props>(node)) return;
  return node.props["data-slot"] === slot ? node : findSlot(node.props.children, slot);
}

test("Button preserva type seguro, submit/reset explícitos e asChild como link nativo", () => {
  assert.match(renderToStaticMarkup(h(Button, null, "Salvar")), /type="button"/);
  for (const type of ["submit", "reset"] as const)
    assert.match(renderToStaticMarkup(h(Button, { type }, "Ação")), new RegExp(`type="${type}"`));
  const link = renderToStaticMarkup(h(Button, { asChild: true }, h("a", { href: "/resolver" }, "Resolver")));
  assert.match(link, /^<a /);
  assert.match(link, /href="\/resolver"/);
  assert.doesNotMatch(link, /type="button"|<button/);
});

test("Button encaminha evento, ref, disabled e aria-busy sem nova lógica de ação", () => {
  let clicks = 0;
  const onClick = () => { clicks++; };
  const ref = { current: null };
  const element = Button({ onClick, ref, disabled: true, "aria-busy": true, children: "Salvando" });
  assert.equal(element.props.onClick, onClick);
  assert.equal(element.props.ref, ref);
  assert.equal(element.props.disabled, true);
  assert.equal(element.props["aria-busy"], true);
  assert.equal(clicks, 0, "render não executa a ação");
});

test("variantes e tamanhos públicos de Button continuam disponíveis e className vence no layout", () => {
  const label = "Confirmar/importar as 120 questões selecionadas em revisão";
  for (const variant of ["default", "destructive", "outline", "secondary", "ghost", "link"] as const) {
    for (const size of ["default", "xs", "sm", "lg", "icon", "icon-xs", "icon-sm", "icon-lg"] as const) {
      const html = renderToStaticMarkup(h(Button, { variant, size, className: "w-full" }, label));
      assert.match(html, new RegExp(`data-variant="${variant}"`));
      assert.match(html, new RegExp(`data-size="${size}"`));
      assert.match(html, /w-full/);
      assert.ok(html.includes(label));
    }
  }
  assert.match(buttonVariants({ variant: "default" }), /active:bg-primary-active/);
  assert.doesNotMatch(buttonVariants({ size: "default" }), /(?:^| )h-\d/);
  assert.match(Button({ className: "min-h-12 px-8", children: "Salvar" }).props.className, /min-h-12/);
  assert.doesNotMatch(Button({ className: "min-h-12" }).props.className, /min-h-\[var\(--control-height\)\]/);
});

test("campos preservam valor, Unicode, validação e callbacks controlados", () => {
  const onChange = () => {};
  const input = Input({ value: "João — 2026", onChange, type: "text", required: true, "aria-invalid": true, id: "title" });
  assert.equal(input.props.value, "João — 2026");
  assert.equal(input.props.onChange, onChange);
  const html = renderToStaticMarkup(input);
  assert.match(html, /required=""/);
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /value="João — 2026"/);
  assert.match(renderToStaticMarkup(h(Input, { type: "file", accept: ".txt", disabled: true })), /type="file".*accept=".txt"/);
});

test("Textarea mantém multilinha e HTML/Markdown literais sem transformação de conteúdo", () => {
  const value = "Título\n\nParágrafo — ação 中文\n**literal** <b>texto</b>\n  código();";
  const element = Textarea({ defaultValue: value, rows: 12, name: "content" });
  assert.equal(element.props.defaultValue, value);
  assert.equal(element.props.rows, 12);
  const html = renderToStaticMarkup(element);
  assert.match(html, /Título\n\nParágrafo — ação 中文\n\*\*literal\*\* &lt;b&gt;texto&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>texto<\/b>/);
});

test("NativeSelect continua select nativo, com name, options e seleção existentes", () => {
  const html = renderToStaticMarkup(h(NativeSelect, { name: "year", defaultValue: "2026", required: true },
    h(NativeSelectOption, { value: "2025" }, "2025"), h(NativeSelectOption, { value: "2026" }, "2026")));
  assert.match(html, /<select[^>]*name="year"/);
  assert.match(html, /value="2026" selected=""/);
  assert.match(html, /data-slot="native-select-icon"/);
});

test("Checkbox Radix preserva estado misto, checado, desabilitado e controle externo", () => {
  for (const [checked, aria] of [[true, "true"], [false, "false"], ["indeterminate", "mixed"]] as const) {
    const html = renderToStaticMarkup(h(Checkbox, { checked, onCheckedChange: () => {}, "aria-label": "Selecionar questão" }));
    assert.match(html, /role="checkbox"/);
    assert.match(html, new RegExp(`aria-checked="${aria}"`));
    assert.match(html, /aria-label="Selecionar questão"/);
  }
  assert.match(renderToStaticMarkup(h(Checkbox, { disabled: true, "aria-label": "Bloqueada" })), /disabled=""/);
});

test("RadioGroup Radix mantém seleção por valor, semântica e suporte de teclado da primitive", () => {
  const html = renderToStaticMarkup(h(RadioGroup, { value: "B", orientation: "vertical", onValueChange: () => {}, "aria-label": "Alternativas" },
    h(RadioGroupItem, { value: "A", "aria-label": "Alternativa A" }),
    h(RadioGroupItem, { value: "B", "aria-label": "Alternativa B" })));
  assert.match(html, /role="radiogroup"/);
  assert.match(html, /role="radio" aria-checked="false"/);
  assert.match(html, /role="radio" aria-checked="true"/);
  assert.match(html, /data-orientation="vertical"/);
  // SSR verifies the contract only; arrow keys require a real browser.
});

test("Select Radix continua controlado e trigger mantém aria e estado disabled", () => {
  const html = renderToStaticMarkup(h(Select, { value: "2026", onValueChange: () => {}, disabled: true },
    h(SelectTrigger, { "aria-label": "Ano" }, h(SelectValue, { placeholder: "Todos os anos" }))));
  assert.match(html, /role="combobox"/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /aria-label="Ano"/);
  assert.match(html, /disabled=""/);
});

test("Dialog, Sheet e AlertDialog encaminham callbacks de foco/Escape à mesma primitive", () => {
  const onOpenAutoFocus = () => {};
  const onCloseAutoFocus = () => {};
  const onEscapeKeyDown = () => {};
  const callbacks = { onOpenAutoFocus, onCloseAutoFocus, onEscapeKeyDown };
  const cases = [
    [DialogContent({ ...callbacks, children: "Texto" }), "dialog-content"],
    [SheetContent({ ...callbacks, side: "left", children: "Menu" }), "sheet-content"],
    [AlertDialogContent({ ...callbacks, size: "sm", children: "Confirmação" }), "alert-dialog-content"],
  ] as const;
  for (const [tree, slot] of cases) {
    const element = findSlot(tree, slot);
    assert.ok(element, slot);
    for (const [name, callback] of Object.entries(callbacks)) assert.equal(element.props[name], callback, `${slot}/${name}`);
    assert.doesNotMatch(String(element.props.className), /animate-|duration-500/);
  }
});

test("Popover preserva collision/foco e origem Radix, com largura limitada ao viewport", () => {
  const onCloseAutoFocus = () => {};
  const tree = PopoverContent({ side: "bottom", align: "start", sideOffset: 8, avoidCollisions: true, onCloseAutoFocus });
  const content = findSlot(tree, "popover-content");
  assert.ok(content);
  assert.equal(content.props.onCloseAutoFocus, onCloseAutoFocus);
  assert.equal(content.props.avoidCollisions, true);
  assert.equal(content.props.align, "start");
  assert.equal(content.props.sideOffset, 8);
  assert.match(String(content.props.className), /radix-popover-content-transform-origin/);
  assert.match(String(content.props.className), /max-w-\[calc\(100vw-2rem\)\]/);
});

test("fechar tem alvo de 44px e reserva condicional no título, sem alterar showCloseButton", () => {
  const dialog = DialogContent({ children: "Título longo" });
  const close = findSlot(dialog, "dialog-close");
  assert.ok(close);
  assert.match(String(close.props.className), /size-11/);
  assert.equal(findSlot(DialogContent({ showCloseButton: false }), "dialog-close"), undefined);
  assert.match(DialogHeader({}).props.className, /group-has-data-\[slot=dialog-close\]\/dialog-content:pr-10/);
  const sheet = SheetContent({ children: "Navegação" });
  assert.ok(findSlot(sheet, "sheet-close"));
  assert.equal(findSlot(SheetContent({ showCloseButton: false }), "sheet-close"), undefined);
  assert.match(SheetHeader({}).props.className, /group-has-data-\[slot=sheet-close\]\/sheet-content:pr-14/);
});

test("Card, Badge e Alert preservam conteúdos longos, ações e estados sem caixa de altura fixa", () => {
  const label = "Campos de destinatários (Para, Cc e Cco) — revisão de classificação e vínculos";
  const card = renderToStaticMarkup(h(Card, { className: "study-sheet" }, h(CardContent, null, label)));
  assert.ok(card.includes(label));
  assert.doesNotMatch(card, /max-h-|line-clamp|truncate/);
  const badge = renderToStaticMarkup(h(Badge, { asChild: true, variant: "outline" }, h("a", { href: "/questoes" }, "Em revisão")));
  assert.match(badge, /^<a /);
  assert.match(badge, /whitespace-nowrap/);
  const alert = renderToStaticMarkup(h(Alert, { variant: "destructive" }, h(AlertTitle, null, label), h(AlertDescription, null, "Erro: confira o título informado.")));
  assert.match(alert, /role="alert"/);
  assert.match(alert, /tone-error/);
  assert.ok(alert.includes(label));
});

test("Table preserva tabela semântica, data-label, checkbox e dados difíceis completos", () => {
  const label = "Interpretação de textos — relações de sentido e referenciação";
  const rowProps: ComponentProps<typeof TableRow> & { "data-state": string } = { "data-state": "selected" };
  const cell = (label: string, children: ReactNode) => {
    const props: ComponentProps<typeof TableCell> & { "data-label": string } = { "data-label": label };
    return h(TableCell, props, children);
  };
  const html = renderToStaticMarkup(h(Table, { className: "responsive-table" }, h(TableBody, null,
    h(TableRow, rowProps,
      cell("Seleção", h(Checkbox, { checked: true, "aria-label": "Selecionar Q10000" })),
      cell("ID", "Q10000"), cell("Classificação", label)))));
  assert.match(html, /<table /);
  assert.match(html, /<tbody /);
  assert.match(html, /data-state="selected"/);
  assert.match(html, /data-label="Classificação"/);
  assert.ok(html.includes(label));
  assert.match(html, /Q10000/);
});
