import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Library } from './library';
import { OwnedBookService } from '../../services/owned-book.service';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatSelectHarness } from '@angular/material/select/testing';

describe('Library selected book actions', () => {
  let fixture: ComponentFixture<Library>;
  let http: HttpTestingController;
  let element: HTMLElement;
  const books = Array.from({ length: 30 }, (_, index) => ({
    id: `book-${index + 1}`,
    title: `Book ${String(index + 1).padStart(3, '0')}`,
    author: 'Author',
    genres: ['Fantasy'],
    isRead: false,
    rating: null,
    shelfId: 'source',
    shelfLocation: 'Source',
  }));
  const shelves = [
    {
      id: 'source',
      name: 'Source',
      room: null,
      description: null,
      bookIds: books.map((book) => book.id),
    },
    { id: 'destination', name: 'Destination', room: 'Study', description: 'Study', bookIds: [] },
  ];
  const selectedIds = [
    'book-1',
    'book-2',
    'book-3',
    'book-4',
    'book-5',
    'book-26',
    'book-27',
    'book-28',
  ];
  const dialog = () =>
    element.querySelector<HTMLDialogElement>('app-selected-books-dialog dialog')!;
  const submit = () => dialog().querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const cancel = () => dialog().querySelector<HTMLButtonElement>('.secondary')!;
  const action = (name: string) =>
    element.querySelector<HTMLButtonElement>(
      `.selection-actions [aria-label="${name} selected books"]`,
    )!;
  const checkbox = (id: string) =>
    element
      .querySelector(`tbody a[href="/library/books/${id}"]`)!
      .closest('tr')!
      .querySelector<HTMLInputElement>('.book-selection')!;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [Library],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Library);
    await fixture.whenStable();
    element = fixture.nativeElement;
    for (const modal of element.querySelectorAll('dialog')) {
      modal.showModal = () => modal.setAttribute('open', '');
      modal.close = () => {
        modal.removeAttribute('open');
        modal.dispatchEvent(new Event('close'));
      };
    }
    http.expectOne('/api/library/books').flush(books);
    await fixture.whenStable();
  });
  afterEach(() => http.verify());

  async function selectAcrossPages() {
    for (let index = 1; index <= 5; index++) checkbox(`book-${index}`).click();
    element.querySelector<HTMLButtonElement>('[aria-label="Next page"]')!.click();
    await fixture.whenStable();
    for (let index = 26; index <= 28; index++) checkbox(`book-${index}`).click();
    await fixture.whenStable();
  }
  async function chooseDestination() {
    const select = await shelfSelect();
    await select.clickOptions({ text: 'Destination (Study)' });
    await fixture.whenStable();
  }
  function shelfSelect() {
    return TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatSelectHarness.with({ selector: '#selected-books-shelf' }),
    );
  }
  async function openMove() {
    action('Move').click();
    http.expectOne('/api/shelves').flush(shelves);
    await fixture.whenStable();
  }

  it('moves the full selection across pages, updates shelf labels, and clears the selection', async () => {
    await selectAcrossPages();
    await openMove();
    expect(dialog().open).toBe(true);
    expect(dialog().textContent).toContain('Move 8 selected books to a shelf.');
    expect(submit().disabled).toBe(true);
    const select = await shelfSelect();
    await select.open();
    const option = document.querySelector('mat-option app-shelf-label')!;
    expect(option.querySelector('strong')!.textContent).toBe('Destination');
    expect(option.querySelector('span')!.textContent).toBe(' (Study)');
    expect(dialog().contains(option)).toBe(true);
    expect(
      await Promise.all((await select.getOptions()).map((option) => option.getText())),
    ).toEqual(['Select a shelf', 'Destination (Study)', 'Source']);
    await chooseDestination();
    submit().click();
    submit().click();
    const request = http.expectOne('/api/library/books/bulk-move');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ bookIds: selectedIds, shelfId: 'destination' });
    await fixture.whenStable();
    expect(dialog().open).toBe(true);
    expect(submit().disabled).toBe(true);
    const escape = new Event('cancel', { cancelable: true });
    dialog().dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(true);
    request.flush({
      movedBookCount: 8,
      shelfId: 'destination',
      shelfLocation: 'Destination (Study)',
    });
    await fixture.whenStable();
    expect(dialog().open).toBe(false);
    expect(element.textContent).toContain('8 books moved to Destination (Study).');
    expect(element.querySelector('.selection-count')).toBeNull();
    expect(element.querySelector('.selection-actions')).toBeNull();
    for (const id of ['book-26', 'book-27', 'book-28']) {
      expect(checkbox(id).closest('tr')!.textContent).toContain('Destination (Study)');
      expect(checkbox(id).checked).toBe(false);
    }
    expect(checkbox('book-29').closest('tr')!.textContent).toContain('Source');
    expect(element.querySelector('#shelf-summary')!.textContent).toBe('All shelves');
    expect(TestBed.inject(OwnedBookService).totalBooks()).toBe(30);
    http.expectNone('/api/library/books');
  });

  it('cancels move and deletion without changing selections or books', async () => {
    checkbox('book-1').click();
    await fixture.whenStable();
    const moveTrigger = action('Move');
    await openMove();
    await chooseDestination();
    cancel().click();
    await fixture.whenStable();
    expect(dialog().open).toBe(false);
    expect(document.activeElement).toBe(moveTrigger);
    const deleteTrigger = action('Delete');
    deleteTrigger.click();
    await fixture.whenStable();
    expect(dialog().textContent).toContain('Are you sure?');
    expect(dialog().textContent).toContain('Delete 1 selected book from your library?');
    expect(submit().textContent?.trim()).toBe("Yes, I'm sure");
    cancel().click();
    await fixture.whenStable();
    expect(checkbox('book-1').checked).toBe(true);
    expect(document.activeElement).toBe(deleteTrigger);
    expect(TestBed.inject(OwnedBookService).totalBooks()).toBe(30);
    http.expectNone((request) => request.method === 'POST' || request.method === 'DELETE');
  });

  it('deletes only after confirmation, includes offscreen selections, and adjusts the last page', async () => {
    await selectAcrossPages();
    const search = element.querySelector<HTMLInputElement>('#library-search')!;
    search.value = 'Book 030';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(element.querySelectorAll('tbody tr').length).toBe(1);
    action('Delete').click();
    await fixture.whenStable();
    expect(dialog().textContent).toContain('Delete 8 selected books');
    http.expectNone((request) => request.method === 'POST');
    submit().click();
    submit().click();
    const request = http.expectOne('/api/library/books/bulk-delete');
    expect(request.request.body).toEqual({ bookIds: selectedIds });
    expect(TestBed.inject(OwnedBookService).totalBooks()).toBe(30);
    request.flush({ deletedBookCount: 8 });
    await fixture.whenStable();
    expect(dialog().open).toBe(false);
    expect(search.value).toBe('Book 030');
    expect(element.textContent).toContain('8 books deleted from your library.');
    expect(TestBed.inject(OwnedBookService).totalBooks()).toBe(22);
    search.value = '';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(element.querySelectorAll('tbody tr').length).toBe(22);
    expect(element.querySelector('.page-range')!.textContent).toBe('1–22 of 22');
    expect(checkbox('book-6').checked).toBe(false);
    expect(element.querySelector('.selection-actions')).toBeNull();
    http.expectNone('/api/library/books');
  });

  it('returns to the previous page when deletion empties the last page', async () => {
    element.querySelector<HTMLButtonElement>('[aria-label="Last page"]')!.click();
    await fixture.whenStable();
    for (let index = 26; index <= 30; index++) checkbox(`book-${index}`).click();
    await fixture.whenStable();
    action('Delete').click();
    await fixture.whenStable();
    submit().click();
    http.expectOne('/api/library/books/bulk-delete').flush({ deletedBookCount: 5 });
    await fixture.whenStable();
    expect(element.querySelectorAll('tbody tr').length).toBe(25);
    expect(element.querySelector('.page-range')!.textContent).toBe('1–25 of 25');
    expect(element.querySelector('.page-navigation')!.textContent).toContain('Page 1 of 1');
    expect(TestBed.inject(OwnedBookService).totalBooks()).toBe(25);
  });

  it('preserves choices after a failed move and retries without clearing selected books', async () => {
    checkbox('book-1').click();
    await fixture.whenStable();
    await openMove();
    await chooseDestination();
    submit().click();
    http
      .expectOne('/api/library/books/bulk-move')
      .flush({}, { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();
    expect(dialog().open).toBe(true);
    expect(dialog().textContent).toContain(
      'Your selected books could not be moved. Please try again.',
    );
    expect(await (await shelfSelect()).getValueText()).toBe('Destination (Study)');
    expect(checkbox('book-1').checked).toBe(true);
    submit().click();
    http
      .expectOne('/api/library/books/bulk-move')
      .flush({ movedBookCount: 1, shelfId: 'destination', shelfLocation: 'Destination (Study)' });
    await fixture.whenStable();
    expect(dialog().open).toBe(false);
    expect(checkbox('book-1').checked).toBe(false);
  });

  it('preserves selections after a failed delete and allows a confirmed retry', async () => {
    checkbox('book-1').click();
    await fixture.whenStable();
    action('Delete').click();
    await fixture.whenStable();
    submit().click();
    http
      .expectOne('/api/library/books/bulk-delete')
      .flush({}, { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();
    expect(dialog().open).toBe(true);
    expect(dialog().textContent).toContain(
      'Your selected books could not be deleted. Please try again.',
    );
    expect(checkbox('book-1').checked).toBe(true);
    expect(TestBed.inject(OwnedBookService).totalBooks()).toBe(30);
    submit().click();
    http.expectOne('/api/library/books/bulk-delete').flush({ deletedBookCount: 1 });
    await fixture.whenStable();
    expect(TestBed.inject(OwnedBookService).totalBooks()).toBe(29);
    expect(element.querySelector('a[href="/library/books/book-1"]')).toBeNull();
  });

  it('retries loading shelves and prevents moving when no shelves exist', async () => {
    checkbox('book-1').click();
    await fixture.whenStable();
    action('Move').click();
    http.expectOne('/api/shelves').flush({}, { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();
    expect(submit().disabled).toBe(true);
    dialog().querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    http.expectOne('/api/shelves').flush([]);
    await fixture.whenStable();
    expect(dialog().textContent).toContain('No shelves yet. Create a shelf before moving books.');
    expect(submit().disabled).toBe(true);
    cancel().click();
    await fixture.whenStable();
    expect(checkbox('book-1').checked).toBe(true);
    http.expectNone((request) => request.method === 'POST');
  });
});
