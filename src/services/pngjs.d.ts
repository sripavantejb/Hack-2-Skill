declare module 'pngjs' {
  export interface PngPixels { width: number; height: number; data: Buffer }
  export class PNG {
    static sync: {
      read(data: Buffer, options?: { checkCRC?: boolean }): PngPixels;
      write(pixels: PngPixels): Buffer;
    };
  }
}
