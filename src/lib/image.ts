"use client";

const BLOCKED_TYPES = new Set(["image/svg+xml"]);
const DEFAULT_MAX_DATA_URL_LEN = 350_000;
const MAX_SOURCE_FILE_BYTES = 15 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;

/**
 * Convertit tout fichier image décodable par le navigateur (JPEG, PNG, WebP, GIF,
 * AVIF, BMP, HEIC/HEIF si supporté…) en data URL compressée sécurisée, en excluant
 * SVG (vecteur scriptable) et en prévenant les fichiers/images surdimensionnés.
 */
export async function fileToDataUrl(
  file: File,
  maxDim = 900,
  quality = 0.72,
  maxDataLen = DEFAULT_MAX_DATA_URL_LEN
): Promise<string> {
  if (file.size <= 0 || file.size > MAX_SOURCE_FILE_BYTES) {
    throw new Error("Fichier image trop volumineux (15 Mo maximum).");
  }
  const mime = (file.type || "").split(";")[0].trim().toLowerCase();
  const fileName = (file.name || "").trim();
  const isSvg = mime.includes("svg") || /\.svgz?$/i.test(fileName) || BLOCKED_TYPES.has(mime);
  const isImageByExt = /\.(jpe?g|png|webp|gif|avif|bmp|tiff?|heic|heif|jfif)$/i.test(fileName);
  if (isSvg || (!mime.startsWith("image/") && !isImageByExt)) {
    throw new Error("Sélectionnez un fichier image valide (JPG, PNG, WebP, AVIF, BMP, GIF…).");
  }

  // Vérification rapide des en-têtes texte (bloque SVG renommé en .jpg/.png)
  const headText = await file.slice(0, 256).text().catch(() => "");
  if (/<svg[\s>]|<!doctype\s+svg/i.test(headText)) {
    throw new Error("Les fichiers SVG ne sont pas autorisés.");
  }

  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Lecture du fichier impossible"));
    reader.readAsDataURL(file);
  });

  if (raw.slice(0, 40).toLowerCase().includes("image/svg+xml")) {
    throw new Error("Les fichiers SVG ne sont pas autorisés.");
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () =>
      reject(new Error("Ce format d'image ne peut pas être décodé sur cet appareil. Essayez JPG, PNG ou WebP."));
    i.src = raw;
  });

  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  if (!natW || !natH || natW * natH > MAX_IMAGE_PIXELS) {
    throw new Error("Résolution d'image excessive ou invalide.");
  }

  const encode = (dim: number, q: number): string => {
    const scale = Math.min(1, dim / Math.max(natW, natH));
    const w = Math.max(1, Math.round(natW * scale));
    const h = Math.max(1, Math.round(natH * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Impossible de traiter l'image");
    // Fond blanc propre pour les PNG/WebP transparents convertis en JPEG
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", q);
  };

  const candidates: Array<[number, number]> = [
    [maxDim, quality],
    [Math.min(maxDim, 760), Math.min(quality, 0.64)],
    [Math.min(maxDim, 640), Math.min(quality, 0.56)],
    [Math.min(maxDim, 520), 0.48],
  ];

  let out = "";
  for (const [dim, q] of candidates) {
    out = encode(dim, q);
    if (out.length <= maxDataLen) return out;
  }

  throw new Error("Image trop volumineuse même après compression.");
}
