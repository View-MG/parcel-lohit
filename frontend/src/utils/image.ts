const maxImageBytes = 5 * 1024 * 1024;
const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

const extractGoogleDriveFileId = (value: string) => {
  const text = value.trim();
  const pathMatch = text.match(/drive\.google\.com\/file\/d\/([^/?#]+)/);
  if (pathMatch?.[1]) return pathMatch[1];

  try {
    const url = new URL(text);
    if (!url.hostname.endsWith("drive.google.com")) return "";
    return url.searchParams.get("id") ?? "";
  } catch {
    return "";
  }
};

export const getDisplayImageUrl = (value: string) => {
  const text = value.trim();
  const fileId = extractGoogleDriveFileId(text);
  if (!fileId) return text;

  return `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w1600`;
};

export const validateImageSelection = (file: File) => {
  if (!allowedTypes.includes(file.type)) {
    return "รองรับเฉพาะ jpg, png และ webp";
  }
  if (file.size > maxImageBytes) {
    return "ไฟล์รูปภาพต้องไม่เกิน 5 MB";
  }
  return "";
};

export const compressImage = async (file: File): Promise<File> => {
  const bitmap = await createImageBitmap(file).catch(() => undefined);
  if (!bitmap) return file;

  const maxSide = 1280;
  const ratio = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * ratio);
  canvas.height = Math.round(bitmap.height * ratio);
  const context = canvas.getContext("2d");
  if (!context) return file;

  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const outputType = file.type === "image/webp" ? "image/webp" : "image/jpeg";
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, outputType, 0.82)
  );

  if (!blob) return file;
  const extension = outputType === "image/webp" ? "webp" : "jpg";
  const nextName = file.name.replace(/\.[^.]+$/, `.${extension}`);
  return new File([blob], nextName, { type: outputType, lastModified: Date.now() });
};
