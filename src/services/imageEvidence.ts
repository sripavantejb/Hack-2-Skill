import { imageInputSchema } from '../domain/schemas';
import { ReportSubmissionError } from './reportSubmissionError';

const MAX_PIXELS = 24_000_000;
const SAMPLE_SIZE = 48;

/** Describes a JPEG, PNG or WebP locally without producing a public copy of the photo. */
export async function describeImage(file: File): Promise<number[]> {
  const image = await openEvidence(file);
  try {
    if (image.width * image.height > MAX_PIXELS) throw new ReportSubmissionError('Choose a photo under 24 megapixels.');
    const canvas = document.createElement('canvas');
    canvas.width = SAMPLE_SIZE;
    canvas.height = SAMPLE_SIZE;
    const context = canvas.getContext('2d');
    if (!context) throw new ReportSubmissionError('Photo processing is unavailable in this browser.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    const { data } = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    const counts = Array.from({ length: 64 }, () => 0);
    for (let pixel = 0; pixel < data.length; pixel += 4) {
      const bin = ((data[pixel] ?? 0) >> 6) * 16 + ((data[pixel + 1] ?? 0) >> 6) * 4 + ((data[pixel + 2] ?? 0) >> 6);
      counts[bin] = (counts[bin] ?? 0) + 1;
    }
    return counts.map((count) => count / (SAMPLE_SIZE ** 2));
  } finally {
    image.close();
  }
}

function matchesMime(bytes: Uint8Array, mime: string): boolean {
  const prefix = (...signature: number[]): boolean => signature.every((byte, index) => bytes[index] === byte);
  if (mime === 'image/jpeg') return prefix(0xff, 0xd8, 0xff);
  if (mime === 'image/png') return prefix(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  return prefix(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45
    && bytes[10] === 0x42 && bytes[11] === 0x50;
}

/** Resizes, re-encodes and strips metadata from a photo before it leaves the browser. */
export async function encodeEvidence(file: File): Promise<string> {
  const image = await openEvidence(file);
  try {
    if (image.width * image.height > MAX_PIXELS) throw new ReportSubmissionError('Choose a photo under 24 megapixels.');
    const imageScale = Math.min(1, 1024 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * imageScale));
    canvas.height = Math.max(1, Math.round(image.height * imageScale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new ReportSubmissionError('Photo processing is unavailable in this browser.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const encoded = canvas.toDataURL('image/png').split(',')[1];
    if (!encoded) throw new ReportSubmissionError('The selected photo could not be prepared.');
    return encoded;
  } finally {
    image.close();
  }
}

async function openEvidence(file: File): Promise<ImageBitmap> {
  if (!imageInputSchema.safeParse(file).success) {
    throw new ReportSubmissionError('Choose a JPEG, PNG or WebP photo up to 8 MB.');
  }
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!matchesMime(header, file.type)) throw new ReportSubmissionError('The selected photo does not match its file type.');
  if (typeof createImageBitmap !== 'function') throw new ReportSubmissionError('Photo processing is unavailable in this browser.');
  return createImageBitmap(file).catch(() => {
    throw new ReportSubmissionError('This photo could not be opened. Choose a different image.');
  });
}
