export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

const formats = {
  "image/png": { extension: "png", suffixes: ["png"] },
  "image/jpeg": { extension: "jpg", suffixes: ["jpg", "jpeg"] },
  "image/webp": { extension: "webp", suffixes: ["webp"] },
} as const;

export function validateImage(name: string, mimeType: string, bytes: Uint8Array) {
  const format = formats[mimeType as keyof typeof formats];
  if (!format) return { error: "Use uma imagem PNG, JPG, JPEG ou WEBP." } as const;
  if (!bytes.length) return { error: "A imagem está vazia." } as const;
  if (bytes.length > MAX_IMAGE_BYTES) return { error: "Cada imagem deve ter no máximo 8 MB." } as const;
  const suffix = name.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  if (!suffix || !(format.suffixes as readonly string[]).includes(suffix)) {
    return { error: "A extensão não corresponde ao formato da imagem." } as const;
  }
  const valid = mimeType === "image/png"
    ? bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value)
    : mimeType === "image/jpeg"
      ? bytes.length >= 4 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255
      : bytes.length >= 12 && String.fromCharCode(...bytes.slice(0,4))==="RIFF" && String.fromCharCode(...bytes.slice(8,12))==="WEBP";
  if (!valid) return { error: "A assinatura do arquivo não corresponde ao formato informado." } as const;
  return { extension: format.extension, mimeType } as const;
}
