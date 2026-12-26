import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatSelectHarness } from '@angular/material/select/testing';
import { routes } from '../../../app.routes';
import { SavedOwnedBook } from '../../models/owned-book-api';
import { MatDialog } from '@angular/material/dialog';
import { OwnedBookService } from '../../services/owned-book.service';
import { firstValueFrom } from 'rxjs';

describe('Edit library book', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  const id = 'd81fbd37-49a8-47b9-beff-77223da6c40b';
  const url = `/library/books/${id}/edit`;
  const saved: SavedOwnedBook = {
    id,
    editionId: 'edition-1',
    createdAtUtc: '2026-11-25T12:00:00Z',
    sourceBookId: 'source-volume',
    title: 'Saved Title',
    author: 'Saved Author',
    isbn: '9781784702861',
    description: 'Saved description',
    coverUrl: '/api/books/source-volume/cover',
    format: 'Paperback',
    authorGender: 'female',
    isRead: true,
    isDnf: false,
    wantToSell: true,
    bookCost: 12.99,
    dateAcquired: '2026-01-01',
    dateRead: '2026-02-01',
    dateAdded: '2026-03-04',
    rating: 4.5,
    purchaseLocation: 'Bookshop',
    shelfId: 'shelf-1',
    shelfLocation: 'Favorites (Study)',
    genres: ['Fantasy', 'Adventure'],
    publicationYear: 2020,
    publisher: 'Publisher',
    edition: 'First',
    pageCount: 240,
  };
  const shelves = [
    { id: 'shelf-1', name: 'Favorites', room: 'Study', description: null, bookIds: [id] },
  ];
  const element = () => harness.routeNativeElement!;
  const saveButton = () => element().querySelector<HTMLButtonElement>('button[type="submit"]')!;
  async function enterTitle(title: string) {
    const input = element().querySelector<HTMLInputElement>('#title')!;
    input.value = title;
    input.dispatchEvent(new Event('input'));
    await harness.fixture.whenStable();
  }
  async function openEdit() {
    await harness.navigateByUrl(url);
    http.expectOne('/api/shelves').flush(shelves);
    http.expectOne(`/api/library/books/${id}`).flush(saved);
    await harness.fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter(routes)],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });
  afterEach(() => http.verify());

  const deleteButton = () =>
    element().querySelector<HTMLButtonElement>('.form-actions .delete-book')!;
  const deleteDialog = () => document.querySelector<HTMLElement>('app-delete-book-dialog');
  function dialogButton(text: string) {
    return Array.from(deleteDialog()!.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === text,
    )!;
  }
  async function closeConfirmation(text: string) {
    const closed = firstValueFrom(TestBed.inject(MatDialog).openDialogs[0].afterClosed());
    dialogButton(text).click();
    await closed;
    await harness.fixture.whenStable();
  }

  it('cancels deletion and keeps unsaved edits on the edit page', async () => {
    await openEdit();
    await enterTitle('Unsaved title');
    deleteButton().click();
    await harness.fixture.whenStable();
    expect(deleteDialog()!.textContent).toContain('Are you sure?');
    expect(deleteDialog()!.textContent).toContain('Unsaved title');
    http.expectNone((request) => request.method === 'DELETE');
    await closeConfirmation('Cancel');
    expect(deleteDialog()).toBeNull();
    expect(TestBed.inject(Router).url).toBe(url);
    expect(element().querySelector<HTMLInputElement>('#title')!.value).toBe('Unsaved title');
    expect(deleteButton().disabled).toBe(false);
    http.expectNone((request) => request.method === 'DELETE' || request.method === 'PUT');
  });

  it('deletes exactly once after confirmation and returns to the updated library', async () => {
    const service = TestBed.inject(OwnedBookService);
    service.list().subscribe();
    http.expectOne('/api/library/books').flush([saved]);
    await openEdit();
    expect(deleteButton().textContent?.trim()).toBe('Delete Book');
    expect(deleteButton().nextElementSibling).toBe(saveButton());
    deleteButton().click();
    deleteButton().click();
    await harness.fixture.whenStable();
    expect(document.querySelectorAll('app-delete-book-dialog').length).toBe(1);
    http.expectNone((request) => request.method === 'DELETE');
    await closeConfirmation("Yes, I'm sure");
    const request = http.expectOne(`/api/library/books/${id}`);
    expect(request.request.method).toBe('DELETE');
    expect(service.totalBooks()).toBe(1);
    expect(saveButton().disabled).toBe(true);
    expect(deleteButton().disabled).toBe(true);
    expect(TestBed.inject(Router).url).toBe(url);
    request.flush(null, { status: 204, statusText: 'No Content' });
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/');
    expect(service.totalBooks()).toBe(0);
    http.expectOne('/api/library/books').flush([]);
    await harness.fixture.whenStable();
    expect(deleteDialog()).toBeNull();
  });

  it('dismisses confirmation without deleting', async () => {
    await openEdit();
    deleteButton().click();
    await harness.fixture.whenStable();
    const closed = firstValueFrom(TestBed.inject(MatDialog).openDialogs[0].afterClosed());
    TestBed.inject(MatDialog).closeAll();
    await closed;
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(url);
    expect(deleteDialog()).toBeNull();
    expect(saveButton().disabled).toBe(false);
    http.expectNone((request) => request.method === 'DELETE');
  });

  it('keeps the edit page and permits retry after deletion fails', async () => {
    await openEdit();
    await enterTitle('Unsaved title');
    deleteButton().click();
    await harness.fixture.whenStable();
    await closeConfirmation("Yes, I'm sure");
    http
      .expectOne(`/api/library/books/${id}`)
      .flush({}, { status: 503, statusText: 'Unavailable' });
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(url);
    expect(element().textContent).toContain('Your book could not be deleted. Please try again.');
    expect(element().querySelector<HTMLInputElement>('#title')!.value).toBe('Unsaved title');
    expect(saveButton().disabled).toBe(false);
    deleteButton().click();
    await harness.fixture.whenStable();
    await closeConfirmation("Yes, I'm sure");
    const request = http.expectOne(`/api/library/books/${id}`);
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await harness.fixture.whenStable();
    http.expectOne('/api/library/books').flush([]);
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it('opens the edit form directly from the library row pencil without navigating to details', async () => {
    await harness.navigateByUrl('/');
    http.expectOne('/api/library/books').flush([saved]);
    harness.detectChanges();
    const pencil = element().querySelector<HTMLAnchorElement>('tbody .row-edit')!;
    expect(pencil.getAttribute('href')).toBe(url);
    expect(pencil.getAttribute('aria-label')).toBe('Edit Saved Title');
    expect(pencil.querySelector('svg')).toBeTruthy();
    pencil.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(url);
    http.expectOne('/api/shelves').flush(shelves);
    http.expectOne(`/api/library/books/${id}`).flush(saved);
    await harness.fixture.whenStable();
    expect(saveButton().textContent?.trim()).toBe('Save');
    expect(element().querySelector<HTMLInputElement>('#title')!.value).toBe(saved.title);
  });

  it('opens from the detail page, prefills every field, and PUTs changes before returning to details', async () => {
    await harness.navigateByUrl(`/library/books/${id}`);
    http.expectOne(`/api/library/books/${id}`).flush(saved);
    harness.detectChanges();
    const edit = element().querySelector<HTMLAnchorElement>('.edit-book')!;
    expect(edit.textContent).toBe('Edit Book');
    expect(edit.getAttribute('href')).toBe(url);
    edit.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(url);
    expect(saveButton().disabled).toBe(true);
    http.expectOne('/api/shelves').flush(shelves);
    http.expectOne(`/api/library/books/${id}`).flush(saved);
    await harness.fixture.whenStable();
    expect(saveButton().disabled).toBe(false);
    const fields = {
      title: 'Saved Title',
      author: 'Saved Author',
      isbn: '9781784702861',
      rating: '4.5',
      description: 'Saved description',
      'purchase-location': 'Other',
      'custom-purchase-location': 'Bookshop',
      'publication-year': '2020',
      publisher: 'Publisher',
      edition: 'First',
      format: 'Paperback',
      'page-count': '240',
      'date-added': '2026-03-04',
    };
    for (const [field, value] of Object.entries(fields)) {
      expect(element().querySelector<HTMLInputElement>(`#${field}`)!.value).toBe(value);
    }
    expect(element().querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true);
    const shelfSelect = await TestbedHarnessEnvironment.loader(harness.fixture).getHarness(
      MatSelectHarness.with({ selector: '#shelf-location' }),
    );
    expect(await shelfSelect.getValueText()).toBe('Favorites');
    expect(saveButton().textContent?.trim()).toBe('Save');
    expect(element().querySelectorAll('.selected-genres .genre-pill').length).toBe(2);
    const genreSelect = await TestbedHarnessEnvironment.loader(harness.fixture).getHarness(
      MatSelectHarness.with({ selector: '#genre' }),
    );
    await genreSelect.open();
    const legacy = await genreSelect.getOptions({ text: 'Adventure' });
    expect(await legacy[0].isSelected()).toBe(true);
    await genreSelect.clickOptions({ text: 'Fantasy' });
    await genreSelect.clickOptions({ text: 'Mystery' });
    await genreSelect.close();
    await enterTitle('Edited Title');
    saveButton().click();
    saveButton().click();
    const request = http.expectOne(`/api/library/books/${id}`);
    expect(request.request.method).toBe('PUT');
    const { id: ignoredId, editionId, createdAtUtc, ...editable } = saved;
    expect(request.request.body).toEqual({
      ...editable,
      title: 'Edited Title',
      shelfLocation: 'Favorites',
      genres: ['Adventure', 'Mystery'],
    });
    http.expectNone((req) => req.method === 'POST');
    expect(TestBed.inject(Router).url).toBe(url);
    request.flush({ ...saved, title: 'Edited Title' });
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(`/library/books/${id}`);
    http.expectOne(`/api/library/books/${id}`).flush({ ...saved, title: 'Edited Title' });
    harness.detectChanges();
    expect(element().querySelector('h1')!.textContent).toBe('Edited Title');
  });

  it('saves a changed Date Added without replacing it with today', async () => {
    await openEdit();
    const input = element().querySelector<HTMLInputElement>('#date-added')!;
    input.value = '2025-12-31';
    input.dispatchEvent(new Event('input'));
    await harness.fixture.whenStable();
    saveButton().click();
    const request = http.expectOne(`/api/library/books/${id}`);
    expect(request.request.body.dateAdded).toBe('2025-12-31');
    request.flush({}, { status: 503, statusText: 'Unavailable' });
    await harness.fixture.whenStable();
    expect(input.value).toBe('2025-12-31');
  });

  for (const target of ['unchanged', 'is-read', 'is-dnf']) {
    it(`loads only the DNF checkbox for a DNF book and saves ${target} status`, async () => {
      await harness.navigateByUrl(url);
      http.expectOne('/api/shelves').flush(shelves);
      http.expectOne(`/api/library/books/${id}`).flush({ ...saved, isDnf: true });
      await harness.fixture.whenStable();
      const read = element().querySelector<HTMLInputElement>('#is-read input')!;
      const dnf = element().querySelector<HTMLInputElement>('#is-dnf input')!;
      expect(read.checked).toBe(false);
      expect(dnf.checked).toBe(true);
      if (target !== 'unchanged') {
        element().querySelector<HTMLInputElement>(`#${target} input`)!.click();
        await harness.fixture.whenStable();
      }
      saveButton().click();
      const request = http.expectOne(`/api/library/books/${id}`);
      expect(request.request.body).toMatchObject({
        isRead: target !== 'is-dnf',
        isDnf: target === 'unchanged',
        wantToSell: true,
        bookCost: 12.99,
        dateAcquired: '2026-01-01',
        dateRead: '2026-02-01',
      });
      request.flush({}, { status: 503, statusText: 'Unavailable' });
      await harness.fixture.whenStable();
      expect(read.checked).toBe(target === 'is-read');
      expect(dnf.checked).toBe(target === 'unchanged');
    });
  }

  it('preserves edited input and selected shelf after a failed save, then permits retry', async () => {
    await openEdit();
    await enterTitle('Edited Title');
    saveButton().click();
    http
      .expectOne(`/api/library/books/${id}`)
      .flush(
        { errors: { title: ['Please correct the title.'] } },
        { status: 400, statusText: 'Bad Request' },
      );
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(url);
    expect(element().querySelector<HTMLInputElement>('#title')!.value).toBe('Edited Title');
    expect(element().querySelector('[role="alert"]')!.textContent).toContain(
      'Please correct the title.',
    );
    expect(saveButton().disabled).toBe(false);
    saveButton().click();
    const retry = http.expectOne(`/api/library/books/${id}`);
    expect(retry.request.body).toMatchObject({
      title: 'Edited Title',
      shelfId: 'shelf-1',
      sourceBookId: 'source-volume',
    });
    retry.flush({ ...saved, title: 'Edited Title' });
    await harness.fixture.whenStable();
    http.expectOne(`/api/library/books/${id}`).flush({ ...saved, title: 'Edited Title' });
    harness.detectChanges();
  });

  it('preserves the existing shelf assignment and label if shelf options fail to load', async () => {
    await harness.navigateByUrl(url);
    http.expectOne(`/api/library/books/${id}`).flush(saved);
    http.expectOne('/api/shelves').flush({}, { status: 503, statusText: 'Unavailable' });
    await harness.fixture.whenStable();
    saveButton().click();
    const request = http.expectOne(`/api/library/books/${id}`);
    expect(request.request.body.shelfId).toBe(saved.shelfId);
    expect(request.request.body.shelfLocation).toBe(saved.shelfLocation);
    request.flush({}, { status: 503, statusText: 'Unavailable' });
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(url);
  });

  it('prevents saving a missing book', async () => {
    await harness.navigateByUrl(url);
    http.expectOne('/api/shelves').flush(shelves);
    http.expectOne(`/api/library/books/${id}`).flush({}, { status: 404, statusText: 'Not Found' });
    await harness.fixture.whenStable();
    expect(element().textContent).toContain('This book could not be found');
    expect(saveButton().disabled).toBe(true);
    expect(deleteButton().disabled).toBe(true);
    saveButton().click();
    http.expectNone((req) => req.method === 'PUT' || req.method === 'POST');
  });

  it('allows retrying a failed initial load without submitting incomplete data', async () => {
    await harness.navigateByUrl(url);
    http.expectOne('/api/shelves').flush(shelves);
    http
      .expectOne(`/api/library/books/${id}`)
      .flush({}, { status: 503, statusText: 'Unavailable' });
    await harness.fixture.whenStable();
    expect(saveButton().disabled).toBe(true);
    element().querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    http.expectOne(`/api/library/books/${id}`).flush(saved);
    await harness.fixture.whenStable();
    expect(saveButton().disabled).toBe(false);
    expect(element().querySelector<HTMLInputElement>('#title')!.value).toBe(saved.title);
    http.expectNone((req) => req.method === 'PUT' || req.method === 'POST');
  });
});
