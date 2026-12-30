/**
 * Makes a photo small enough to send (browser only). Phone photos have far more pixels
 * than a website can show; the server makes the final sizes.
 */
const LONGEST = 2400;
const ENOUGH = 1_500_000;
const LIMIT = 4_200_000;

export class PhotoError extends Error {}

export async function shrinkPhoto(file: File): Promise<File> {
  if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name)) return file;
  if (!file.type.startsWith("image/") && !/\.(jpe?g|png|webp|avif|gif|hei[cf])$/i.test(file.name)) throw new PhotoError(`${file.name} is not a picture.`);
  if (file.size <= ENOUGH && !/hei[cf]/i.test(file.type + file.name)) return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new PhotoError(`${file.name} can't be opened here. Save it as JPG or PNG and try again.`);
  }
  const mayBeClear = /png|webp|avif|gif/.test(file.type);
  try {
    for (let longest = LONGEST; longest >= 900; longest = Math.round(longest * 0.75)) {
      const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) break;
      context.imageSmoothingQuality = "high";
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const draw = (type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.9));
      let blob = await draw("image/webp");
      // Some browsers can't write WebP and answer with a PNG: fine for cut-outs, too big for photos.
      if (blob && blob.type !== "image/webp" && !mayBeClear) blob = await draw("image/jpeg");
      if (blob && blob.size <= LIMIT) {
        const ending = blob.type === "image/webp" ? "webp" : blob.type === "image/jpeg" ? "jpg" : "png";
        return new File([blob], file.name.replace(/\.[^.]+$/, "") + `.${ending}`, { type: blob.type });
      }
    }
  } finally {
    bitmap.close();
  }
  if (file.size <= LIMIT) return file;
  throw new PhotoError(`${file.name} is too large. Please use a picture under 4 MB.`);
}
