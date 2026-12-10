import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { File as LocalFile } from "expo-file-system";
import type { DocumentPickerAsset } from "expo-document-picker";

const SUPPORTED_IMAGE_MIME = /^image\/(jpeg|jpg|png|webp|heic|heif)$/i;
const SUPPORTED_IMAGE_EXT = /\.(jpe?g|png|webp|heic|heif)$/i;

export async function prepareUpload(asset: DocumentPickerAsset, document: boolean) {
  const fallbackMime = asset.mimeType || (SUPPORTED_IMAGE_EXT.test(asset.name || "") ? "image/jpeg" : "application/octet-stream");
  const original = {
    file: { uri: asset.uri, name: asset.name, type: fallbackMime } as any,
    name: asset.name,
    cleanup: undefined as undefined | (() => void),
  };
  const isImage = SUPPORTED_IMAGE_MIME.test(asset.mimeType || "") || SUPPORTED_IMAGE_EXT.test(asset.name || "");
  if (!isImage) return original;

  try {
    const { Image } = await import("react-native");
    const size = await Image.getSize(asset.uri);
    const maxEdge = document ? 2048 : 1920;
    const compress = 0.80;
    const actions = Math.max(size.width, size.height) > maxEdge
      ? [{ resize: size.width >= size.height ? { width: maxEdge } : { height: maxEdge } }]
      : [];

    let output = await manipulateAsync(asset.uri, actions, { format: SaveFormat.JPEG, compress });
    let compressed = new LocalFile(output.uri);

    // Keep high-resolution camera ID / document photos comfortably below reverse-proxy & 5 MB KYC limits.
    const targetBytes = document ? 850 * 1024 : 1500 * 1024;
    if (Number.isFinite(compressed.size) && compressed.size > targetBytes) {
      const compactEdge = 1600;
      const compactActions = Math.max(output.width || size.width, output.height || size.height) > compactEdge
        ? [{ resize: (output.width || size.width) >= (output.height || size.height) ? { width: compactEdge } : { height: compactEdge } }]
        : [];
      const secondPass = await manipulateAsync(output.uri, compactActions, { format: SaveFormat.JPEG, compress: 0.68 });
      const secondFile = new LocalFile(secondPass.uri);
      if (Number.isFinite(secondFile.size) && secondFile.size > 0 && secondFile.size < compressed.size) {
        try { compressed.delete(); } catch { /* ignore temp cleanup failure */ }
        output = secondPass;
        compressed = secondFile;
      } else {
        try { secondFile.delete(); } catch { /* ignore temp cleanup failure */ }
      }
    }

    const originalSize = asset.size || (() => { try { return new LocalFile(asset.uri).size; } catch { return 0; } })();
    const mustConvertFormat = /image\/(webp|heic|heif)/i.test(asset.mimeType || "") || /\.(webp|heic|heif)$/i.test(asset.name || "");
    if (!mustConvertFormat && originalSize > 0 && compressed.size >= originalSize && originalSize <= targetBytes) {
      try { compressed.delete(); } catch { /* ignore */ }
      return original;
    }

    const name = (asset.name || "upload").replace(/\.[^.]+$/, "") + ".jpg";
    return {
      file: { uri: output.uri, name, type: "image/jpeg" } as any,
      name,
      cleanup: () => { try { compressed.delete(); } catch { /* ignore */ } },
    };
  } catch {
    return original;
  }
}
