import { getImage } from "astro:assets";
import type { ImageMetadata } from "astro";
import { bodyWidths } from "./body";
import type { RemoteImage } from "./remote";

const thumbWidths = bodyWidths.slice(0, 2);

export const thumbSizes = "(min-width: 64rem) 20rem, (min-width: 40rem) 50vw, 100vw";

export async function cardThumb(image: ImageMetadata): Promise<RemoteImage> {
  if (image.format === "gif" || image.format === "svg") {
    return { src: image.src, width: image.width, height: image.height };
  }
  const widths = thumbWidths.filter((w) => w < image.width);
  const out = await getImage({
    src: image,
    widths: widths.length > 0 ? widths : [image.width],
    format: "webp",
  });
  return {
    src: out.src,
    ...(out.srcSet.attribute ? { srcset: out.srcSet.attribute } : {}),
    width: image.width,
    height: image.height,
  };
}
