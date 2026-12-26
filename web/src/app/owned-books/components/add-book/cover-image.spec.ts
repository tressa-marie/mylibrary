import { vi } from 'vitest';
import { CoverImageService } from './cover-image';

const prepareCoverImage = (file: File) => new CoverImageService().prepare(file);

describe('prepareCoverImage', () => {
  const drawImage = vi.fn();
  const close = vi.fn();
  let decode: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    drawImage.mockReset();
    close.mockReset();
    decode = vi.fn().mockResolvedValue({ width: 1200, height: 800, close });
    vi.stubGlobal('createImageBitmap', decode);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/jpeg;base64,prepared',
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('center-crops a wide image to a 320 by 480 JPEG cover', async () => {
    const file = new File(['image'], 'wide.png', { type: 'image/png' });
    expect(await prepareCoverImage(file)).toBe('data:image/jpeg;base64,prepared');
    const args = drawImage.mock.calls[0];
    expect(args[1]).toBeCloseTo(333.333333);
    expect(args[2]).toBe(0);
    expect(args[3]).toBeCloseTo(533.333333);
    expect(args.slice(4)).toEqual([800, 0, 0, 320, 480]);
    expect(HTMLCanvasElement.prototype.toDataURL).toHaveBeenCalledWith('image/jpeg', 0.9);
    expect(close).toHaveBeenCalledOnce();
  });

  it('crops vertically for a tall image without changing the output dimensions', async () => {
    decode.mockResolvedValue({ width: 400, height: 1200, close });
    await prepareCoverImage(new File(['image'], 'tall.jpg', { type: 'image/jpeg' }));
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 300, 400, 600, 0, 0, 320, 480);
  });

  it('rejects unsupported and oversized files before decoding', async () => {
    await expect(
      prepareCoverImage(new File(['text'], 'bad.svg', { type: 'image/svg+xml' })),
    ).rejects.toThrow('Choose a JPEG, PNG, WebP, or GIF image.');
    await expect(
      prepareCoverImage(
        new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'large.jpg', { type: 'image/jpeg' }),
      ),
    ).rejects.toThrow('Choose an image smaller than 10 MB.');
    expect(decode).not.toHaveBeenCalled();
  });

  it('reports unreadable images and releases decoded images if conversion fails', async () => {
    const file = new File(['image'], 'broken.png', { type: 'image/png' });
    decode.mockRejectedValueOnce(new Error('decode failed'));
    await expect(prepareCoverImage(file)).rejects.toThrow('This image could not be opened.');
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    await expect(prepareCoverImage(file)).rejects.toThrow('This image could not be prepared.');
    expect(close).toHaveBeenCalledOnce();
  });
});
