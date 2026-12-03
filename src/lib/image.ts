"use client";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);
const MAX_DATA_URL_LEN = 350_000;

/**
 * Convertit un fichier image raster en data URL compressée (JPEG redimensionné)
 * en excluant SVG et tout contenu dépassant la limite autorisée.
 */
export async function fileToDataUrl(file: File, maxDim = 900, quality = 0.72): Promise<string> {
  if (!ALLOWED_TYPES.has(file.type.toLowerCase())) {
    throw new Error("Format non autorisé (uniquement JPEG, PNG, WebP ou GIF).");
  }

  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Lecture du fichier impossible"));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("Image invalide ou corrompue"));
    i.src = raw;
  });

  const encode = (dim: number, q: number): string => {
    const scale = Math.min(1, dim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Impossible de traiter l'image");
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", q);
  };

  let out = encode(maxDim, quality);
  if (out.length > MAX_DATA_URL_LEN) {
    out = encode(640, 0.58);
  }
  if (out.length > MAX_DATA_URL_LEN) {
    throw new Error("Image trop volumineuse même après compression.");
  }
  return out;
}
