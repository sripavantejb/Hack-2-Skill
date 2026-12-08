import { PNG } from 'pngjs';
import type { PngPixels } from 'pngjs';
import type { BoundingBox } from '../domain/types';
import type { EvidenceImage } from './gemini';
import { ReportSubmissionError } from './reportSubmissionError';

export const MAX_EVIDENCE_EDGE = 1024;
export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;
const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** Checks dimensions before decompression and returns a clean, metadata-free PNG for Gemini. */
export function decodeEvidence(data: string): { image: EvidenceImage; pixels: PngPixels; histogram: number[] } {
  const raw = Buffer.from(data, 'base64');
  if (raw.length < 33 || raw.length > MAX_EVIDENCE_BYTES || !raw.subarray(0, 8).equals(SIGNATURE)
    || raw.readUInt32BE(8) !== 13 || raw.toString('ascii', 12, 16) !== 'IHDR'
    || raw[24] !== 8 || (raw[25] !== 2 && raw[25] !== 6)
    || raw[26] !== 0 || raw[27] !== 0 || raw[28] !== 0) {
    throw new ReportSubmissionError('Choose a readable item photo.');
  }
  const width = raw.readUInt32BE(16);
  const height = raw.readUInt32BE(20);
  if (!width || !height || width > MAX_EVIDENCE_EDGE || height > MAX_EVIDENCE_EDGE) {
    throw new ReportSubmissionError('The photo dimensions exceed the intake limit.');
  }
  try {
    const pixels = PNG.sync.read(raw, { checkCRC: true });
    const histogram = new Array<number>(64).fill(0);
    for (let offset = 0; offset < pixels.data.length; offset += 4) {
      const alpha = (pixels.data[offset + 3] ?? 0) / 255;
      for (let channel = 0; channel < 3; channel += 1) {
        const index = offset + channel;
        pixels.data[index] = Math.round((pixels.data[index] ?? 0) * alpha + 255 * (1 - alpha));
      }
      pixels.data[offset + 3] = 255;
      const r = (pixels.data[offset] ?? 0) >> 6;
      const g = (pixels.data[offset + 1] ?? 0) >> 6;
      const b = (pixels.data[offset + 2] ?? 0) >> 6;
      const bin = r * 16 + g * 4 + b;
      histogram[bin] = (histogram[bin] ?? 0) + 1;
    }
    const image: EvidenceImage = { mimeType: 'image/png', data: PNG.sync.write(pixels).toString('base64') };
    return { image, pixels, histogram: histogram.map((count) => count / (width * height)) };
  } catch {
    throw new ReportSubmissionError('Choose a readable item photo.');
  }
}

/** Removes identifying pixels before averaging the affected regions into a blurred derivative. */
export function blurEvidence(pixels: PngPixels, boxes: readonly BoundingBox[]): Buffer {
  const { width, height } = pixels;
  const data = Buffer.from(pixels.data);
  for (const box of boxes) {
    const margin = 12;
    const left = Math.max(0, Math.floor(box.x * width) - margin);
    const top = Math.max(0, Math.floor(box.y * height) - margin);
    const right = Math.min(width, Math.ceil((box.x + box.width) * width) + margin);
    const bottom = Math.min(height, Math.ceil((box.y + box.height) * height) + margin);
    for (let y = top; y < bottom; y += 1) {
      for (let x = left; x < right; x += 1) {
        const offset = (y * width + x) * 4;
        data[offset] = 59;
        data[offset + 1] = 56;
        data[offset + 2] = 53;
        data[offset + 3] = 255;
      }
    }
  }
  // Soften the surroundings as well, in case they contain fine text the model missed.
  const radius = Math.max(5, Math.ceil(Math.max(width, height) / 65));
  const horizontal = blurPass(data, width, height, radius, false);
  return PNG.sync.write({ width, height, data: blurPass(horizontal, width, height, radius, true) });
}

function blurPass(input: Buffer, width: number, height: number, radius: number, vertical: boolean): Buffer {
  const output = Buffer.alloc(input.length, 255);
  const runs = vertical ? width : height;
  const length = vertical ? height : width;
  const stride = vertical ? width * 4 : 4;
  const diameter = 2 * radius + 1;
  const clamp = (value: number): number => Math.max(0, Math.min(length - 1, value));
  for (let run = 0; run < runs; run += 1) {
    const start = vertical ? run * 4 : run * width * 4;
    for (let channel = 0; channel < 3; channel += 1) {
      const offset = start + channel;
      const pixel = (n: number): number => input[offset + clamp(n) * stride] ?? 0;
      let sum = 0;
      for (let n = -radius; n <= radius; n += 1) sum += pixel(n);
      for (let n = 0; n < length; n += 1) {
        output[offset + n * stride] = Math.round(sum / diameter);
        sum += pixel(n + radius + 1) - pixel(n - radius);
      }
    }
  }
  return output;
}
