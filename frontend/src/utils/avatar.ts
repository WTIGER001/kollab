const size = 192;

export async function prepareAvatar(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("Choose a PNG, JPEG or WebP image.");
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Choose an image no larger than 5 MB.");
  }

  // Apply camera orientation and crop locally. Only the square thumbnail is uploaded.
  const image = await createImageBitmap(file).catch(() => {
    throw new Error("Could not read this image. Choose another photo.");
  });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not prepare your avatar.");
    const side = Math.min(image.width, image.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size);
    return canvas.toDataURL("image/png").split(",")[1];
  } finally {
    image.close();
  }
}
