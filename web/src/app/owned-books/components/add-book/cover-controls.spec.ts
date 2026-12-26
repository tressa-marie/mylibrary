import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AddBook } from './add-book';
import { CoverImageService } from './cover-image';

describe('Book cover controls', () => {
  let fixture: ComponentFixture<AddBook>;
  let http: HttpTestingController;
  let element: HTMLElement;
  const originalCover = '/api/books/source/cover';
  const uploadedCover = 'data:image/jpeg;base64,cropped';
  const prepareCoverImage = vi.fn();
  beforeEach(async () => {
    vi.mocked(prepareCoverImage).mockReset();
    TestBed.configureTestingModule({
      imports: [AddBook],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: CoverImageService, useValue: { prepare: prepareCoverImage } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AddBook);
    await fixture.whenStable();
    http.expectOne('/api/shelves').flush([]);
    fixture.componentInstance.book.title = 'Cover test';
    fixture.componentInstance.book.coverUrl = originalCover;
    await fixture.whenStable();
    element = fixture.nativeElement;
  });
  afterEach(() => http.verify());

  function chooseFile() {
    const input = element.querySelector<HTMLInputElement>('#cover-upload')!;
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File(['image'], 'cover.png', { type: 'image/png' })],
    });
    input.dispatchEvent(new Event('change'));
    return input;
  }

  it('removes the current image, preserves the frame and replacement control, and saves its removal', async () => {
    const frame = element.querySelector('.book-cover-preview');
    element.querySelector<HTMLButtonElement>('[aria-label="Remove cover"]')!.click();
    await fixture.whenStable();
    expect(element.querySelector('.book-cover')).toBeNull();
    expect(element.querySelector('.book-cover-preview')).toBe(frame);
    expect(element.querySelector('.book-cover-placeholder')).toBeTruthy();
    expect(element.querySelector<HTMLButtonElement>('[aria-label="Replace cover"]')!.disabled).toBe(
      false,
    );
    element.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    http.expectOne((request) => request.url.endsWith('/duplicates')).flush([]);
    const request = http.expectOne('/api/library/books');
    expect(request.request.body.coverUrl).toBeNull();
    request.flush({}, { status: 503, statusText: 'Unavailable' });
  });

  it('opens the file picker and saves the cropped cover after processing finishes', async () => {
    const input = element.querySelector<HTMLInputElement>('#cover-upload')!;
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});
    element.querySelector<HTMLButtonElement>('[aria-label="Replace cover"]')!.click();
    expect(click).toHaveBeenCalledOnce();
    let finish!: (image: string) => void;
    vi.mocked(prepareCoverImage).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    chooseFile();
    await fixture.whenStable();
    expect(element.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    expect(element.querySelector<HTMLImageElement>('.book-cover')!.getAttribute('src')).toBe(
      originalCover,
    );
    finish(uploadedCover);
    await Promise.resolve();
    await fixture.whenStable();
    expect(element.querySelector<HTMLImageElement>('.book-cover')!.getAttribute('src')).toBe(
      uploadedCover,
    );
    element.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    http.expectOne((request) => request.url.endsWith('/duplicates')).flush([]);
    const request = http.expectOne('/api/library/books');
    expect(request.request.body.coverUrl).toBe(uploadedCover);
    request.flush({}, { status: 503, statusText: 'Unavailable' });
  });

  it('keeps the original cover if a file is invalid or selection is cancelled', async () => {
    const input = element.querySelector<HTMLInputElement>('#cover-upload')!;
    input.dispatchEvent(new Event('change'));
    expect(prepareCoverImage).not.toHaveBeenCalled();
    vi.mocked(prepareCoverImage).mockRejectedValue(
      new Error('Choose a JPEG, PNG, WebP, or GIF image.'),
    );
    chooseFile();
    await fixture.whenStable();
    expect(element.querySelector('.cover-error')!.textContent).toContain('Choose a JPEG');
    expect(fixture.componentInstance.book.coverUrl).toBe(originalCover);
    expect(fixture.componentInstance.coverProcessing()).toBe(false);
  });
});
