export type ExtractedFile = {
  name: string;
  type: string;
  size: number;
  hash: string;
  text: string;
  notes: string | null;
  hasVisual: boolean;
  visuals?: Array<{kind:"question"|"baseText";number:string;dataUrl:string}>;
};

export function docxStructuralOwner(marker:string):{kind:"question"|"baseText";number:string}|null{
  const question=marker.trim().match(/^#\s*QUEST(?:Ã|A)O\s+(\d{1,6})\s*$/i);
  if(question)return {kind:"question",number:question[1]};
  const base=marker.trim().match(/^#\s*TEXTO[ -]BASE\s+(\d{1,6})\s*$/i);
  return base?{kind:"baseText",number:base[1]}:null;
}

async function hashFile(file: File) {
  const subtle = window.crypto?.subtle;
  if (!subtle) return "";
  const digest = await subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function extractPdf(file: File) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const document = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages: string[] = [];
  let hasVisual = false;
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const operators = await page.getOperatorList();
    hasVisual ||= operators.fnArray.some((operator) => [
      pdfjs.OPS.paintImageMaskXObject,
      pdfjs.OPS.paintImageXObject,
      pdfjs.OPS.paintInlineImageXObject,
      pdfjs.OPS.paintSolidColorImageMask,
    ].includes(operator));
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) =>
        "str" in item ? `${item.str}${item.hasEOL ? "\n" : " "}` : "",
      )
      .join("")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/\s+([,.;:!?])/g, "$1")
      .trim();
    pages.push(pageText);
  }
  return { text: pages.join("\n\n").trim(), hasVisual };
}

async function extractDocx(file: File) {
  const mammoth = await import("mammoth");
  const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  const document = new DOMParser().parseFromString(result.value, "text/html");
  const blocks: string[] = [];
  const visuals: NonNullable<ExtractedFile["visuals"]> = [];
  let owner:{kind:"question"|"baseText";number:string}|null=null;
  for (const node of Array.from(document.body.children)) {
    const marker=node.textContent?.trim()||"";
    owner=docxStructuralOwner(marker)??owner;
    for(const image of Array.from(node.querySelectorAll("img"))){
      const src=image.getAttribute("src")||"";
      // Só anexa figuras isoladas dentro de um bloco explicitamente delimitado.
      // Imagens em alternativas ou parágrafos mistos continuam na revisão manual.
      if(owner && !marker && /^data:image\/(png|jpeg|webp);base64,/i.test(src) && src.length<=11_200_000){
        visuals.push({...owner,dataUrl:src});
      }
    }
    if (node.tagName === "OL") {
      Array.from(node.children).forEach((item, index) => {
        blocks.push(`${String.fromCharCode(65 + index)}) ${item.textContent?.trim() || ""}`);
      });
    } else if (node.tagName === "UL") {
      Array.from(node.children).forEach((item) => {
        blocks.push(`- ${item.textContent?.trim() || ""}`);
      });
    } else {
      const value = node.textContent?.trim();
      if (value) blocks.push(value);
    }
  }
  return {
    text: blocks.join("\n").trim(),
    hasVisual: Boolean(document.querySelector("img,svg,canvas")) || result.messages.some((message) => /image/i.test(message.message)),
    visuals,
    notes: result.messages.length
      ? `${result.messages.length} aviso(s) durante a leitura do DOCX.`
      : null,
  };
}

export async function extractFile(file: File): Promise<ExtractedFile> {
  const lowerName = file.name.toLocaleLowerCase("pt-BR");
  let text = "";
  let notes: string | null = null;
  let hasVisual = false;
  let visuals:ExtractedFile["visuals"];

  if (file.type.startsWith("text/") || lowerName.endsWith(".txt")) {
    try { text = new TextDecoder("utf-8", {fatal:true}).decode(await file.arrayBuffer()); }
    catch { throw new Error(`${file.name}: codificação inválida. Salve o TXT em UTF-8 e tente novamente.`); }
  } else if (
    file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    lowerName.endsWith(".docx")
  ) {
    const result = await extractDocx(file);
    text = result.text;
    notes = result.notes;
    hasVisual = result.hasVisual;
    visuals = result.visuals;
  } else if (file.type === "application/pdf" || lowerName.endsWith(".pdf")) {
    const result = await extractPdf(file);
    text = result.text;
    hasVisual = result.hasVisual;
    if (!text) {
      notes = "PDF sem camada de texto detectável; pode ser necessário OCR e revisão manual.";
    }
  } else {
    throw new Error(`${file.name}: formato não permitido. Use TXT, PDF ou DOCX.`);
  }

  return {
    name: file.name,
    type: file.type || "application/octet-stream",
    size: file.size,
    hash: await hashFile(file),
    text,
    notes,
    hasVisual,
    visuals,
  };
}
