export const defaultGameThemeColor = "#a46b32";

const sampleSize = 64;
const hueStep = 15;
const minimumHueGap = 35;

function hueOf(red: number, green: number, blue: number) {
  const high = Math.max(red, green, blue);
  const range = high - Math.min(red, green, blue);
  if (!range) return 0;
  if (high === red) return (((green - blue) / range + 6) % 6) * 60;
  return high === green ? ((blue - red) / range + 2) * 60 : ((red - green) / range + 4) * 60;
}

/**
 * Up to three colors that stand out on a cover, the strongest first. Vivid pixels weigh more than
 * pale ones, so a logo or a tunic counts even when paper or sky covers most of the picture.
 */
export async function sampleCoverColors(url: string, signal: AbortSignal): Promise<string[]> {
  const response = await fetch(url, {
    credentials: "omit",
    mode: "cors",
    referrerPolicy: "no-referrer",
    signal,
  });
  if (!response.ok) return [];
  const bitmap = await createImageBitmap(await response.blob(), { resizeWidth: sampleSize, resizeHeight: sampleSize });
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = sampleSize;
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    return [];
  }
  try {
    context.drawImage(bitmap, 0, 0);
  } finally {
    bitmap.close();
  }

  const pixels = context.getImageData(0, 0, sampleSize, sampleSize).data;
  const hues = Array.from({ length: 360 / hueStep }, () => ({ weight: 0, red: 0, green: 0, blue: 0 }));
  let total = 0;
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const [red, green, blue, alpha] = pixels.subarray(offset, offset + 4);
    const range = Math.max(red, green, blue) - Math.min(red, green, blue);
    if (alpha < 224 || range < 50) continue;
    const weight = (range / 255) ** 1.5;
    const sample = hues[Math.floor(hueOf(red, green, blue) / hueStep) % hues.length];
    sample.weight += weight;
    sample.red += red * weight;
    sample.green += green * weight;
    sample.blue += blue * weight;
    total += weight;
  }

  const chosen: { hue: number; color: string }[] = [];
  // A hue under 1% of the color on the cover is noise.
  const ranked = hues.filter(({ weight }) => weight > total * 0.01).sort((first, second) => second.weight - first.weight);
  for (const { weight, ...sums } of ranked) {
    const channels = [sums.red, sums.green, sums.blue].map((sum) => Math.round(sum / weight));
    const hue = hueOf(channels[0], channels[1], channels[2]);
    const near = chosen.some((other) => {
      const gap = Math.abs(other.hue - hue);
      return Math.min(gap, 360 - gap) < minimumHueGap;
    });
    if (near) continue;
    chosen.push({ hue, color: "#" + channels.map((channel) => channel.toString(16).padStart(2, "0")).join("") });
    if (chosen.length === 3) break;
  }
  return chosen.map(({ color }) => color);
}
