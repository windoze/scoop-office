// File drags can omit the MIME type. Detect the image format from its bytes.
export async function officeImageBlob(file) {
  if (!(file instanceof Blob) || !file.size || file.size > 16 * 1024 * 1024)
    throw new Error("请选择不超过 16 MiB 的 PNG、JPEG 或 WebP 图片");
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const matches = (signature, offset = 0) => signature.every((byte, i) => header[i + offset] === byte);
  if (matches([82, 73, 70, 70]) && matches([87, 69, 66, 80], 8)) {
    // Office image parts need a portable representation of a WebP drop.
    const image = await createImageBitmap(file);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("无法转换 WebP 图片");
      context.drawImage(image, 0, 0);
      const png = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      if (!png?.size || png.size > 16 * 1024 * 1024) throw new Error("转码后图片过大");
      return png;
    } finally { image.close(); }
  }
  const mime = matches([137, 80, 78, 71, 13, 10, 26, 10]) ? "image/png"
    : matches([255, 216, 255]) ? "image/jpeg" : "";
  if (!mime) throw new Error("请选择 PNG、JPEG 或 WebP 图片");
  return file.slice(0, file.size, mime);
}

// The workbook and presentation exporters both expect image data URLs.
export async function readOfficeImage(file) {
  const blob = await officeImageBlob(file);
  const src = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
  } catch {
    throw new Error("无法解码图片");
  }
  return { src, width: image.naturalWidth, height: image.naturalHeight };
}
