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
    let size: { width: number; height: number } | null = null;
    try {
      const { Image } = await import("react-native");
      size = await Image.getSize(asset.uri);
    } catch {
      // Android content:// or HEIC URIs can reject Image.getSize; let manipulateAsync decode instead.
    }
    const maxEdge = document ? 2048 : 1920;
    const compress = document ? 0.85 : 0.80;
    const actions =
      size && Math.max(size.width, size.height) > maxEdge
        ? [{ resize: size.width >= size.height ? { width: maxEdge } : { height: maxEdge } }]
        : [];

    let output = await manipulateAsync(asset.uri, actions, { format: SaveFormat.JPEG, compress });
    if (!size && Math.max(output.width || 0, output.height || 0) > maxEdge) {
      const resized = await manipulateAsync(
        output.uri,
        [{ resize: output.width >= output.height ? { width: maxEdge } : { height: maxEdge } }],
        { format: SaveFormat.JPEG, compress },
      );
      try { new LocalFile(output.uri).delete(); } catch { /* ignore */ }
      output = resized;
    }
    let compressed = new LocalFile(output.uri);

    // Keep high-resolution camera ID / document photos crisp while comfortably under 10 MB KYC limits.
    const targetBytes = document ? 1500 * 1024 : 1500 * 1024;
    if (Number.isFinite(compressed.size) && compressed.size > targetBytes) {
      const compactEdge = 1600;
      const curW = output.width || size?.width || 0;
      const curH = output.height || size?.height || 0;
      const compactActions = Math.max(curW, curH) > compactEdge
        ? [{ resize: curW >= curH ? { width: compactEdge } : { height: compactEdge } }]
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
