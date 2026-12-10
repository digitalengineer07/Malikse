import type { DocumentPickerAsset } from "@/web/files";

const SUPPORTED_IMAGE_MIME = /^image\/(jpeg|jpg|png|webp|heic|heif)$/i;
const SUPPORTED_IMAGE_EXT = /\.(jpe?g|png|webp|heic|heif)$/i;

export async function prepareUpload(asset: DocumentPickerAsset, document: boolean) {
  const file = asset.file || new File([await (await fetch(asset.uri)).blob()], asset.name, { type: asset.mimeType });
  const original = { file, name: asset.name, cleanup: undefined as undefined | (() => void) };
  if (!SUPPORTED_IMAGE_MIME.test(file.type || "") && !SUPPORTED_IMAGE_EXT.test(file.name || "")) return original;

  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();

    const maxEdge = document ? 2048 : 1920;
    const renderAt = async (edge: number, quality: number) => {
      const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = window.document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
      canvas.width = canvas.height = 0;
      return blob;
    };

    let blob = await renderAt(maxEdge, 0.80);
    const targetBytes = document ? 850 * 1024 : 1500 * 1024;
    if (blob && blob.size > targetBytes) {
      const second = await renderAt(1600, 0.68);
      if (second && second.size < blob.size) blob = second;
    }

    const mustConvertFormat = /image\/(webp|heic|heif)/i.test(file.type || "");
    if (!blob || (!mustConvertFormat && blob.size >= file.size && file.size <= targetBytes)) return original;
    const name = asset.name.replace(/\.[^.]+$/, "") + ".jpg";
    return { file: new File([blob], name, { type: "image/jpeg" }), name, cleanup: undefined };
  } catch {
    return original;
  } finally {
    URL.revokeObjectURL(url);
  }
}
