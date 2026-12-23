/** Shown when the phone or browser cannot read the chosen file as a photo. */
export const PHOTO_ERROR = "We could not open this photo. Please choose another one.";

/**
 * Makes a photo small enough to upload: a JPEG at most `maxSide` pixels on its
 * longest side. Phone photos are often over 5 MB, more than the server accepts.
 * Browser only. Throws an Error with a message the owner can read.
 */
export async function shrinkImage(
  file: File,
  { maxSide = 1600, quality = 0.82 }: { maxSide?: number; quality?: number } = {}
): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();

    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    if (!longest) throw new Error("empty image");
    const scale = Math.min(1, maxSide / longest);

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    // JPEG has no transparency; without this, clear areas turn black.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );
    if (!blob) throw new Error("no output");

    const name = file.name.replace(/\.[^.]*$/, "") || "photo";
    return new File([blob], `${name}.jpg`, { type: "image/jpeg" });
  } catch {
    throw new Error(PHOTO_ERROR);
  } finally {
    URL.revokeObjectURL(url);
  }
}
