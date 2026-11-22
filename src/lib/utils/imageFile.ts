// UG Made — Prepare photos picked from the phone / computer gallery for upload.
// Phone photos are often huge (5–15 MB) or in formats browsers can't show everywhere
// (e.g. iPhone HEIC). We decode the picture in the browser, shrink it to a sensible
// size and save it as a JPEG, so every upload is small, fast and displays everywhere.

const MAX_BYTES = 5 * 1024 * 1024; // Storage limit per photo

function loadWithImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("This photo format can't be opened. Choose a JPG or PNG photo."));
    };
    img.src = url;
  });
}

/**
 * Shrink (longest side ≤ maxSide) and convert a gallery photo to JPEG.
 * Small JPEG/PNG/WebP files that are already fine are uploaded as they are.
 */
export async function prepareImageForUpload(file: File, maxSide = 1600): Promise<File> {
  if (!file.type.startsWith("image/") && !/\.(heic|heif|jpe?g|png|webp)$/i.test(file.name)) {
    throw new Error("Please choose a photo.");
  }

  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    source = await loadWithImageElement(file);
  }

  const w = "naturalWidth" in source ? source.naturalWidth : source.width;
  const h = "naturalHeight" in source ? source.naturalHeight : source.height;
  const scale = Math.min(1, maxSide / Math.max(w, h));

  const alreadyFine = scale === 1 && file.size < 1.5 * 1024 * 1024 && /^image\/(jpeg|png|webp)$/.test(file.type);
  if (alreadyFine) {
    if ("close" in source) source.close();
    return file;
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't process this photo.");
  ctx.fillStyle = "#ffffff"; // transparent PNGs get a white background in JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  if ("close" in source) source.close();

  let quality = 0.85;
  let blob: Blob | null = null;
  while (quality >= 0.5) {
    blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= MAX_BYTES) break;
    quality -= 0.15;
  }
  if (!blob || blob.size > MAX_BYTES) throw new Error("This photo is too large. Try a smaller one.");

  const name = (file.name.replace(/\.[^.]+$/, "") || "photo") + ".jpg";
  return new File([blob], name, { type: "image/jpeg" });
}
