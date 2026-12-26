import { Injectable } from '@angular/core';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

@Injectable({ providedIn: 'root' })
export class CoverImageService {
  async prepare(file: File): Promise<string> {
    if (!IMAGE_TYPES.has(file.type)) throw new Error('Choose a JPEG, PNG, WebP, or GIF image.');
    if (file.size > MAX_FILE_BYTES) throw new Error('Choose an image smaller than 10 MB.');

    let image: ImageBitmap;
    try {
      image = await createImageBitmap(file);
    } catch {
      throw new Error('This image could not be opened. Please choose another image.');
    }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 480;
      const context = canvas.getContext('2d');
      if (!context || !image.width || !image.height)
        throw new Error('This image could not be prepared. Please choose another image.');
      const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
      const width = canvas.width / scale;
      const height = canvas.height / scale;
      context.fillStyle = '#fffefa';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(
        image,
        (image.width - width) / 2,
        (image.height - height) / 2,
        width,
        height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      return canvas.toDataURL('image/jpeg', 0.9);
    } catch {
      throw new Error('This image could not be prepared. Please choose another image.');
    } finally {
      image.close();
    }
  }
}
