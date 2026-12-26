import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { Book } from '../../../search/services/book.service';
import { AddBook } from './add-book';

function shelfPicker(fixture: ComponentFixture<AddBook>) {
  return TestbedHarnessEnvironment.loader(fixture).getHarness(
    MatSelectHarness.with({ selector: '#shelf-location' }),
  );
}

describe('Add book', () => {
  it('fills the form after an asynchronous response with only one book request', async () => {
    const originalUrl = window.location.href;
    window.history.replaceState(null, '', '/add-book?bookId=ADbRywEACAAJ');
    TestBed.configureTestingModule({
      imports: [AddBook],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    const http = TestBed.inject(HttpTestingController);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(AddBook);
    try {
      fixture.detectChanges();
      http.expectOne('/api/shelves').flush([]);
      const request = http.expectOne('/api/books/ADbRywEACAAJ');
      await Promise.resolve();
      const book: Book = {
        id: 'ADbRywEACAAJ',
        title: 'The Starless Sea',
        subtitle: null,
        authors: ['Erin Morgenstern'],
        publicationYear: 2020,
        isbns: ['1784702862', '9781784702861'],
        format: 'Book (binding unspecified)',
        coverUrl: null,
        publisher: 'Vintage',
        description: null,
        pageCount: 498,
        language: 'en',
      };
      request.flush(book);
      // Let Angular schedule rendering; forcing detectChanges here would hide the bug.
      await fixture.whenStable();
      const element: HTMLElement = fixture.nativeElement;
      const expectedFields = {
        title: 'The Starless Sea',
        author: 'Erin Morgenstern',
        isbn: '9781784702861',
        'publication-year': '2020',
        publisher: 'Vintage',
        'page-count': '498',
      };
      for (const [id, value] of Object.entries(expectedFields)) {
        expect(element.querySelector<HTMLInputElement>(`input#${id}`)?.value).toBe(value);
      }
      expect(element.querySelector<HTMLSelectElement>('#format')!.value).toBe('');
      element.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
      http.expectOne((request) => request.url === '/api/library/books/duplicates').flush([]);
      const save = http.expectOne('/api/library/books');
      expect(save.request.method).toBe('POST');
      expect(navigate).not.toHaveBeenCalled();
      expect(save.request.body).toMatchObject({
        sourceBookId: book.id,
        title: book.title,
        author: 'Erin Morgenstern',
        isbn: '9781784702861',
        format: null,
        publicationYear: book.publicationYear,
        publisher: book.publisher,
        pageCount: book.pageCount,
      });
      save.flush({
        ...save.request.body,
        id: 'saved-id',
        editionId: 'edition-id',
        createdAtUtc: '2026-11-25T12:00:00Z',
      });
      await fixture.whenStable();
      expect(element.textContent).toContain('The Starless Sea was added to your library.');
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/search']);
      http.verify();
    } finally {
      fixture.destroy();
      window.history.replaceState(null, '', originalUrl);
    }
  });
});

describe('Add book saving', () => {
  let fixture: ComponentFixture<AddBook>;
  let http: HttpTestingController;
  let originalUrl: string;
  let router: Router;

  beforeEach(async () => {
    originalUrl = window.location.href;
    window.history.replaceState(null, '', '/add-book');
    TestBed.configureTestingModule({
      imports: [AddBook],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(AddBook);
    await fixture.whenStable();
    http.expectOne('/api/shelves').flush([
      { id: 'shelf-2', name: 'Study shelf', room: null, description: null, bookIds: [] },
      { id: 'shelf-1', name: 'Favorites', room: 'Living room', description: null, bookIds: [] },
    ]);
    await fixture.whenStable();
  });

  afterEach(() => {
    http.verify();
    fixture.destroy();
    window.history.replaceState(null, '', originalUrl);
  });

  async function enterTitle(title: string) {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#title');
    input.value = title;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  function submit(noDuplicates = true) {
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button[type="submit"]');
    button.click();
    if (noDuplicates) {
      for (const check of http.match(
        (request) => request.url === '/api/library/books/duplicates',
      )) {
        check.flush([]);
      }
    }
  }

  it('defaults Date Added to the local date, saves a chosen date, and resets it for the next book', async () => {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#date-added');
    expect(input.value).toBe(today);
    expect(fixture.nativeElement.querySelector('.delete-book')).toBeNull();
    await enterTitle('Dated book');
    input.value = '2025-06-15';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    submit();
    const request = http.expectOne('/api/library/books');
    expect(request.request.body.dateAdded).toBe('2025-06-15');
    request.flush({ ...request.request.body, id: 'saved-id' });
    await fixture.whenStable();
    expect(input.value).toBe(today);
  });

  it('requires Date Added before saving', async () => {
    await enterTitle('Dated book');
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#date-added');
    input.value = '';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    submit();
    http.expectNone((request) => request.method === 'POST');
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Enter the date this book was added.');
  });

  const existingBook = {
    id: 'existing-id',
    title: 'Existing title',
    author: 'Saved Author',
    isbn: '9781784702861',
    format: 'Paperback',
    isRead: true,
    rating: 4.5,
    genres: ['Fantasy'],
    shelfLocation: 'Favorites (Study)',
    purchaseLocation: 'Book Loft',
    publisher: 'Saved publisher',
    publicationYear: 2020,
  };
  const duplicateCheck = () =>
    http.expectOne((request) => request.url === '/api/library/books/duplicates');
  const dialog = () => document.querySelector<HTMLElement>('app-duplicate-book-dialog')!;
  function dialogButton(label: string) {
    return Array.from(dialog().querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === label,
    )!;
  }

  it('shows existing book details for duplicates and cancels without losing form entries', async () => {
    await enterTitle('  EXISTING TITLE  ');
    const isbn: HTMLInputElement = fixture.nativeElement.querySelector('#isbn');
    isbn.value = '978-1784702861';
    isbn.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    submit(false);
    submit(false);
    const check = duplicateCheck();
    expect(check.request.method).toBe('GET');
    expect(check.request.params.get('title')).toBe('EXISTING TITLE');
    expect(check.request.params.get('isbn')).toBe('9781784702861');
    http.expectNone((request) => request.method === 'POST');
    check.flush([
      existingBook,
      { ...existingBook, id: 'second-copy', title: 'Another matching copy' },
    ]);
    await fixture.whenStable();
    expect(dialog().textContent).toContain('Are you sure?');
    expect(dialog().querySelectorAll('.existing-book').length).toBe(2);
    for (const text of [
      'Existing title',
      'Saved Author',
      '9781784702861',
      'Paperback',
      '4.5',
      'Favorites (Study)',
      'Fantasy',
      'Book Loft',
    ]) {
      expect(dialog().textContent).toContain(text);
    }
    http.expectNone((request) => request.method === 'POST');
    const closed = firstValueFrom(TestBed.inject(MatDialog).openDialogs[0].afterClosed());
    dialogButton('Cancel').click();
    await closed;
    await fixture.whenStable();
    expect(dialog()).toBeNull();
    expect(fixture.componentInstance.book.title).toBe('  EXISTING TITLE  ');
    expect(fixture.componentInstance.book.isbn).toBe('978-1784702861');
    expect(fixture.componentInstance.saving()).toBe(false);
    expect(router.navigate).not.toHaveBeenCalled();
    http.expectNone((request) => request.method === 'POST');
  });

  it('creates exactly one additional copy only after Add anyway is chosen', async () => {
    await enterTitle('Existing title');
    submit(false);
    duplicateCheck().flush([existingBook]);
    await fixture.whenStable();
    http.expectNone((request) => request.method === 'POST');
    const addAnyway = dialogButton('Add anyway');
    const closed = firstValueFrom(TestBed.inject(MatDialog).openDialogs[0].afterClosed());
    addAnyway.click();
    addAnyway.click();
    await closed;
    await fixture.whenStable();
    const request = http.expectOne('/api/library/books');
    expect(request.request.method).toBe('POST');
    expect(request.request.body.title).toBe('Existing title');
    expect(router.navigate).not.toHaveBeenCalled();
    request.flush({ ...request.request.body, id: 'new-copy-id' });
    await fixture.whenStable();
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith(['/search']);
    expect(dialog()).toBeNull();
  });

  it('does not create a book when duplicate checking fails and allows retry', async () => {
    await enterTitle('Check failure');
    submit(false);
    duplicateCheck().flush({}, { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();
    http.expectNone((request) => request.method === 'POST');
    expect(fixture.componentInstance.book.title).toBe('Check failure');
    expect(fixture.componentInstance.saving()).toBe(false);
    expect(fixture.componentInstance.errorMessage()).toContain('could not be saved');
    submit();
    const request = http.expectOne('/api/library/books');
    request.flush({ ...request.request.body, id: 'saved-id' });
    await fixture.whenStable();
  });

  async function selectValue(id: string, value: string) {
    const select: HTMLSelectElement = fixture.nativeElement.querySelector(`#${id}`);
    select.value = value;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  for (const format of ['Paperback', 'Hardcover']) {
    it(`starts with no format and saves the selected ${format}`, async () => {
      await enterTitle('Format selection');
      const select: HTMLSelectElement = fixture.nativeElement.querySelector('#format');
      expect(select.value).toBe('');
      expect(
        Array.from(select.options)
          .filter((option) => !option.disabled)
          .map((option) => option.value),
      ).toEqual(['Paperback', 'Hardcover']);
      await selectValue('format', format);
      submit();
      const request = http.expectOne('/api/library/books');
      expect(request.request.body.format).toBe(format);
      request.flush({ ...request.request.body, id: 'saved-id' });
      await fixture.whenStable();
    });
  }

  it('offers the purchase locations and saves a selected shop instead of a previous custom value', async () => {
    await enterTitle('Purchase selection');
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('#purchase-location');
    expect(
      Array.from(select.options)
        .filter((option) => !option.disabled)
        .map((option) => option.value),
    ).toEqual([
      'Book of the Month',
      'Book Loft',
      'Blue Couch',
      'Half Priced Books',
      'Storyline',
      'Other',
    ]);
    expect(fixture.nativeElement.querySelector('#custom-purchase-location')).toBeNull();
    await selectValue('purchase-location', 'Other');
    const custom: HTMLInputElement = fixture.nativeElement.querySelector(
      '#custom-purchase-location',
    );
    custom.value = 'A custom bookstore';
    custom.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await selectValue('purchase-location', 'Book Loft');
    expect(fixture.nativeElement.querySelector('#custom-purchase-location')).toBeNull();
    submit();
    const request = http.expectOne('/api/library/books');
    expect(request.request.body.purchaseLocation).toBe('Book Loft');
    request.flush({ ...request.request.body, id: 'saved-id' });
    await fixture.whenStable();
  });

  it('requires a custom location for Other and saves its text, retaining it after a failed save', async () => {
    await enterTitle('Custom purchase');
    await selectValue('purchase-location', 'Other');
    submit();
    await fixture.whenStable();
    http.expectNone('/api/library/books');
    const custom: HTMLInputElement = fixture.nativeElement.querySelector(
      '#custom-purchase-location',
    );
    custom.value = '   ';
    custom.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    submit();
    await fixture.whenStable();
    http.expectNone('/api/library/books');
    custom.value = '  Neighborhood Bookshop  ';
    custom.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    submit();
    const request = http.expectOne('/api/library/books');
    expect(request.request.body.purchaseLocation).toBe('Neighborhood Bookshop');
    request.flush({}, { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();
    expect(custom.value).toBe('  Neighborhood Bookshop  ');
    expect(fixture.componentInstance.purchaseLocationChoice).toBe('Other');
    submit();
    const retry = http.expectOne('/api/library/books');
    expect(retry.request.body.purchaseLocation).toBe('Neighborhood Bookshop');
    retry.flush({ ...retry.request.body, id: 'saved-id' });
    await fixture.whenStable();
    expect(fixture.componentInstance.purchaseLocationChoice).toBe('');
    expect(fixture.nativeElement.querySelector('#custom-purchase-location')).toBeNull();
  });

  for (const scenario of [
    { clicks: ['is-read'], read: true, dnf: false },
    { clicks: ['is-read', 'is-dnf'], read: true, dnf: true },
    { clicks: ['is-dnf', 'is-read'], read: true, dnf: false },
    { clicks: ['is-dnf', 'is-dnf'], read: false, dnf: false },
    { clicks: ['is-read', 'is-read'], read: false, dnf: false },
  ]) {
    it(`keeps reading checkboxes exclusive and saves the correct flags after ${scenario.clicks.join(', ')}`, async () => {
      await enterTitle('Reading status book');
      for (const id of scenario.clicks) {
        fixture.nativeElement.querySelector(`#${id} input`).click();
        await fixture.whenStable();
        expect(
          fixture.nativeElement.querySelectorAll('.reading-choices input:checked').length,
        ).toBeLessThanOrEqual(1);
      }
      expect(fixture.nativeElement.querySelector('#is-read input').checked).toBe(
        scenario.read && !scenario.dnf,
      );
      expect(fixture.nativeElement.querySelector('#is-dnf input').checked).toBe(scenario.dnf);
      submit();
      const request = http.expectOne('/api/library/books');
      expect(request.request.body).toMatchObject({ isRead: scenario.read, isDnf: scenario.dnf });
      request.flush({ ...request.request.body, id: 'saved-id' });
      await fixture.whenStable();
      expect(fixture.nativeElement.querySelectorAll('.reading-choices input:checked').length).toBe(
        0,
      );
    });
  }

  async function genreSelect() {
    return TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatSelectHarness.with({ selector: '#genre' }),
    );
  }

  async function selectGenres(...genres: string[]) {
    const select = await genreSelect();
    await select.open();
    for (const genre of genres) await select.clickOptions({ text: genre });
    await select.close();
  }

  it('offers the colored genre list plus Paranormal in alphabetical order and toggles multiple selections', async () => {
    await enterTitle('My Book');
    const select = await genreSelect();
    expect(await select.isMultiple()).toBe(true);
    await select.open();
    const options = await select.getOptions();
    expect(await Promise.all(options.map((option) => option.getText()))).toEqual([
      'Fantasy',
      'Historical',
      'Horror',
      'LGBT',
      'Literary',
      'Magical Realism',
      'Mystery',
      'Non-fiction',
      'Paranormal',
      'Poetry',
      'Romance',
      'Science Fiction',
      'Thriller',
      'Young Adult',
    ]);
    await select.clickOptions({ text: 'Fantasy' });
    await select.clickOptions({ text: 'Paranormal' });
    await select.close();
    expect(fixture.componentInstance.book.genres).toEqual(['Fantasy', 'Paranormal']);
    expect(fixture.nativeElement.querySelectorAll('.selected-genres .genre-pill').length).toBe(2);
    const paranormal: HTMLElement = fixture.nativeElement.querySelector(
      '.selected-genres .genre-pill:last-child',
    );
    expect(paranormal.style.getPropertyValue('--genre-background')).toBe('#3949ab');
    await selectGenres('Fantasy');
    expect(fixture.componentInstance.book.genres).toEqual(['Paranormal']);
    http.expectNone('/api/library/books');
  });

  it('saves multiple selected genres and retains them after a failed save', async () => {
    await enterTitle('My Book');
    await selectGenres('Romance', 'Paranormal');
    submit();
    const request = http.expectOne('/api/library/books');
    expect(request.request.body.genres).toEqual(['Paranormal', 'Romance']);
    request.flush({}, { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();
    expect(fixture.componentInstance.book.genres).toEqual(['Paranormal', 'Romance']);
    submit();
    const retry = http.expectOne('/api/library/books');
    expect(retry.request.body.genres).toEqual(['Paranormal', 'Romance']);
    retry.flush({ ...retry.request.body, id: 'saved-id' });
    await fixture.whenStable();
    expect(fixture.componentInstance.book.genres).toEqual([]);
  });
  it('rejects whitespace titles without sending a save request', async () => {
    await enterTitle('   ');
    submit();
    await fixture.whenStable();
    http.expectNone('/api/library/books');
    expect(router.navigate).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'Enter a title',
    );
  });

  it('saves metadata once, clears an unread rating, and navigates only after success', async () => {
    await enterTitle('  My Book  ');
    const author: HTMLInputElement = fixture.nativeElement.querySelector('#author');
    author.value = 'An Author';
    author.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    const authorGender = await TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatSelectHarness.with({ selector: 'mat-select[name="authorGender"]' }),
    );
    await authorGender.clickOptions({ text: 'Unknown' });
    await selectGenres('Fantasy');
    const shelf = await shelfPicker(fixture);
    await shelf.open();
    expect(await Promise.all((await shelf.getOptions()).map((option) => option.getText()))).toEqual(
      ['No shelf', 'Favorites', 'Study shelf'],
    );
    await shelf.clickOptions({ text: 'Favorites' });
    await fixture.whenStable();
    fixture.componentInstance.book.rating = 4;
    fixture.componentInstance.bookId = 'source-id';
    submit();
    submit();
    const request = http.expectOne('/api/library/books');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toMatchObject({
      title: 'My Book',
      author: 'An Author',
      authorGender: 'unknown',
      genres: ['Fantasy'],
      shelfId: 'shelf-1',
      shelfLocation: 'Favorites',
      sourceBookId: 'source-id',
      isRead: false,
      rating: null,
    });
    expect(fixture.componentInstance.book.title).toBe('  My Book  ');
    expect(router.navigate).not.toHaveBeenCalled();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('button[type="submit"]').disabled).toBe(true);
    request.flush({
      ...request.request.body,
      id: 'saved-id',
      editionId: 'edition-id',
      createdAtUtc: '2026-10-10T12:00:00Z',
    });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('My Book was added to your library.');
    expect(fixture.nativeElement.querySelector('#title').value).toBe('');
    expect(fixture.componentInstance.bookId).toBeNull();
    expect(fixture.componentInstance.saving()).toBe(false);
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith(['/search']);
    await enterTitle('Second Book');
    submit();
    const second = http.expectOne('/api/library/books');
    expect(second.request.body).toMatchObject({
      title: 'Second Book',
      author: '',
      sourceBookId: null,
      genres: [],
      shelfLocation: null,
      shelfId: null,
    });
    second.flush({ ...second.request.body, id: 'second-id', createdAtUtc: '2026-10-10T12:01:00Z' });
    await fixture.whenStable();
  });

  it('preserves input on validation failure and allows retry', async () => {
    await enterTitle('My Book');
    const shelf = await shelfPicker(fixture);
    await shelf.clickOptions({ text: 'Study shelf' });
    await fixture.whenStable();
    submit();
    http
      .expectOne('/api/library/books')
      .flush(
        { errors: { isbn: ['Enter a valid ISBN.'] } },
        { status: 400, statusText: 'Bad Request' },
      );
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('#title').value).toBe('My Book');
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'Enter a valid ISBN.',
    );
    expect(fixture.componentInstance.saving()).toBe(false);
    expect(router.navigate).not.toHaveBeenCalled();
    expect(fixture.componentInstance.book.shelfId).toBe('shelf-2');
    submit();
    const retry = http.expectOne('/api/library/books');
    expect(retry.request.body.shelfId).toBe('shelf-2');
    retry.flush({ ...retry.request.body, id: 'saved-id', createdAtUtc: '2026-10-10T12:00:00Z' });
    await fixture.whenStable();
    expect(fixture.componentInstance.successMessage()).toContain('added to your library');
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith(['/search']);
  });

  it('keeps entries and enables retry when the library service is unreachable', async () => {
    await enterTitle('My Book');
    submit();
    http.expectOne('/api/library/books').error(new ProgressEvent('error'));
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('#title').value).toBe('My Book');
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'Could not reach the library service',
    );
    expect(fixture.nativeElement.querySelector('button[type="submit"]').disabled).toBe(false);
    expect(fixture.componentInstance.successMessage()).toBe('');
    expect(router.navigate).not.toHaveBeenCalled();
    submit();
    const retry = http.expectOne('/api/library/books');
    retry.flush({
      ...retry.request.body,
      id: 'saved-id',
      editionId: 'edition-id',
      createdAtUtc: '2026-11-25T12:00:00Z',
    });
    await fixture.whenStable();
    expect(fixture.componentInstance.successMessage()).toContain('added to your library');
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith(['/search']);
  });
});

describe('Add book shelf loading', () => {
  let fixture: ComponentFixture<AddBook>;
  let http: HttpTestingController;
  let originalUrl: string;

  beforeEach(async () => {
    originalUrl = window.location.href;
    window.history.replaceState(null, '', '/add-book');
    TestBed.configureTestingModule({
      imports: [AddBook],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AddBook);
    await fixture.whenStable();
  });
  afterEach(() => {
    http.verify();
    fixture.destroy();
    window.history.replaceState(null, '', originalUrl);
  });

  it('shows a loading state, then a no-shelf option and create link for an empty list', async () => {
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).toContain('Loading shelves');
    const select = await shelfPicker(fixture);
    expect(await select.isDisabled()).toBe(true);
    http.expectOne('/api/shelves').flush([]);
    await fixture.whenStable();
    expect(element.textContent).toContain('No shelves yet');
    expect(element.querySelector('a[href="/shelves"]')).toBeTruthy();
    expect(await select.isDisabled()).toBe(false);
    await select.open();
    expect(
      await Promise.all((await select.getOptions()).map((option) => option.getText())),
    ).toEqual(['No shelf']);
    await select.close();
    expect(fixture.componentInstance.book.shelfId).toBeNull();
  });

  it('shows an error and loads options after a successful retry', async () => {
    http.expectOne('/api/shelves').flush({}, { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[role="alert"]')!.textContent).toContain(
      'Shelves could not be loaded',
    );
    element.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    http
      .expectOne('/api/shelves')
      .flush([{ id: 'shelf-1', name: 'Favorites', room: 'Study', description: null, bookIds: [] }]);
    await fixture.whenStable();
    expect(element.querySelector('[role="alert"]')).toBeNull();
    const select = await shelfPicker(fixture);
    expect(await select.isDisabled()).toBe(false);
    await select.open();
    expect(
      await Promise.all((await select.getOptions()).map((option) => option.getText())),
    ).toEqual(['No shelf', 'Favorites']);
    await select.close();
  });
});
