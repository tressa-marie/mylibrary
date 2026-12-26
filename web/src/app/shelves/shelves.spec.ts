import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Shelves } from './shelves';
import { By } from '@angular/platform-browser';
import { MatSelect } from '@angular/material/select';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatSelectHarness } from '@angular/material/select/testing';

describe('Shelves', () => {
  let fixture: ComponentFixture<Shelves>;
  let http: HttpTestingController;
  let element: HTMLElement;
  let dialog: HTMLDialogElement;
  const saved = {
    id: 'shelf-1',
    name: 'Favorites',
    room: 'Study',
    description: 'Books to reread',
    bookIds: [],
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [Shelves],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Shelves);
    await fixture.whenStable();
    element = fixture.nativeElement;
    dialog = element.querySelector('dialog')!;
    // jsdom does not implement native modal-dialog behavior.
    for (const modal of element.querySelectorAll('dialog')) {
      modal.showModal = () => modal.setAttribute('open', '');
      modal.close = () => {
        modal.removeAttribute('open');
        modal.dispatchEvent(new Event('close'));
      };
    }
  });
  afterEach(() => http.verify());

  async function open() {
    element.querySelector<HTMLButtonElement>('.page-header button')!.click();
    await fixture.whenStable();
  }
  async function fill(name = ' Favorites ', room = ' Study ', description = ' Books to reread ') {
    for (const [id, value] of [
      ['shelf-name', name],
      ['shelf-room', room],
      ['shelf-description', description],
    ]) {
      const input = element.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    await fixture.whenStable();
  }
  function save() {
    dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
  }

  const moveButton = () => element.querySelector<HTMLButtonElement>('.move-shelf')!;
  const moveDialog = () => element.querySelector<HTMLDialogElement>('#move-shelf-dialog')!;
  const fromSelect = () =>
    fixture.debugElement.query(By.css('#move-from-shelf')).componentInstance as MatSelect;
  const toSelect = () =>
    fixture.debugElement.query(By.css('#move-to-shelf')).componentInstance as MatSelect;
  const moveSubmit = () => moveDialog().querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const otherShelf = { ...saved, id: 'shelf-2', name: 'Bedroom', room: null, bookIds: ['book-3'] };
  async function openMove() {
    http.expectOne('/api/shelves').flush([{ ...saved, bookIds: ['book-1', 'book-2'] }, otherShelf]);
    await fixture.whenStable();
    moveButton().click();
    await fixture.whenStable();
  }
  async function selectShelf(select: MatSelect, id: string) {
    const option = select.options.find((option) => option.value === id)!;
    if (option.disabled) select.ngControl.control!.setValue(id);
    else {
      const picker = await TestbedHarnessEnvironment.loader(fixture).getHarness(
        MatSelectHarness.with({ selector: '#' + select.id }),
      );
      await picker.clickOptions({ text: option.viewValue });
    }
    await fixture.whenStable();
  }

  it('opens Move Shelf beside Add Shelf with all shelf options and prevents matching selections', async () => {
    await openMove();
    expect(moveButton().previousElementSibling?.textContent).toBe('Add Shelf');
    expect(moveDialog().open).toBe(true);
    expect(moveDialog().textContent).toContain('Move all books from one shelf to another.');
    for (const select of [fromSelect(), toSelect()]) {
      expect(select.options.map((option) => option.value)).toEqual(['', 'shelf-2', 'shelf-1']);
    }
    expect(moveSubmit().disabled).toBe(true);
    await selectShelf(fromSelect(), saved.id);
    expect(toSelect().options.find((option) => option.value === 'shelf-1')!.disabled).toBe(true);
    await selectShelf(toSelect(), otherShelf.id);
    expect(fromSelect().options.find((option) => option.value === 'shelf-2')!.disabled).toBe(true);
    expect(moveSubmit().disabled).toBe(false);
    // Programmatic selection must also be rejected by the form handler.
    await selectShelf(toSelect(), saved.id);
    expect(moveSubmit().disabled).toBe(true);
    moveDialog()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    http.expectNone((request) => request.method === 'POST');
    expect(moveDialog().textContent).toContain('Choose different From and To shelves.');
  });

  it('moves books once, waits for success, and refreshes shelf counts', async () => {
    await openMove();
    await selectShelf(fromSelect(), saved.id);
    await selectShelf(toSelect(), otherShelf.id);
    moveSubmit().click();
    moveSubmit().click();
    const request = http.expectOne('/api/shelves/move-books');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ fromShelfId: saved.id, toShelfId: otherShelf.id });
    await fixture.whenStable();
    expect(moveDialog().open).toBe(true);
    expect(moveSubmit().disabled).toBe(true);
    const cancel = new Event('cancel', { cancelable: true });
    moveDialog().dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    moveDialog().querySelector<HTMLButtonElement>('.close-button')!.click();
    expect(moveDialog().open).toBe(true);
    request.flush({ movedBookCount: 2 });
    http
      .expectOne('/api/shelves')
      .flush([saved, { ...otherShelf, bookIds: ['book-1', 'book-2', 'book-3'] }]);
    await fixture.whenStable();
    expect(moveDialog().open).toBe(false);
    expect(element.textContent).toContain('2 books moved from Favorites to Bedroom.');
    const rows = element.querySelectorAll('tbody tr');
    expect(rows[0].lastElementChild!.textContent).toBe('3');
    expect(rows[1].lastElementChild!.textContent).toBe('0');
  });

  it('cancels without moving books and resets selections next time', async () => {
    await openMove();
    await selectShelf(fromSelect(), saved.id);
    await selectShelf(toSelect(), otherShelf.id);
    moveDialog().querySelector<HTMLButtonElement>('.dialog-actions button[type="button"]')!.click();
    await fixture.whenStable();
    expect(moveDialog().open).toBe(false);
    expect(document.activeElement).toBe(moveButton());
    http.expectNone((request) => request.method === 'POST');
    moveButton().click();
    await fixture.whenStable();
    expect(fromSelect().value).toBe('');
    expect(toSelect().value).toBe('');
  });

  it('preserves shelf choices after failure and allows retry', async () => {
    await openMove();
    await selectShelf(fromSelect(), saved.id);
    await selectShelf(toSelect(), otherShelf.id);
    moveSubmit().click();
    http.expectOne('/api/shelves/move-books').flush({}, { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();
    expect(moveDialog().open).toBe(true);
    expect(moveDialog().textContent).toContain('Your books could not be moved. Please try again.');
    expect(fromSelect().value).toBe(saved.id);
    expect(toSelect().value).toBe(otherShelf.id);
    expect(moveSubmit().disabled).toBe(false);
    moveSubmit().click();
    http.expectOne('/api/shelves/move-books').flush({ movedBookCount: 2 });
    http.expectOne('/api/shelves').flush([saved, otherShelf]);
    await fixture.whenStable();
    expect(moveDialog().open).toBe(false);
  });

  it('requires at least two loaded shelves to move books', async () => {
    expect(moveButton().disabled).toBe(true);
    http.expectOne('/api/shelves').flush([saved]);
    await fixture.whenStable();
    expect(moveButton().disabled).toBe(true);
    moveButton().click();
    expect(moveDialog().open).toBe(false);
  });

  it('loads existing shelves and displays missing fields as dashes', async () => {
    expect(element.textContent).toContain('Loading shelves');
    http
      .expectOne('/api/shelves')
      .flush([{ ...saved, room: null, description: null, bookIds: ['book-1'] }]);
    await fixture.whenStable();
    const row = element.querySelector('tbody tr')!;
    expect(Array.from(row.children, (cell) => cell.textContent?.trim())).toEqual([
      '',
      'Favorites',
      '-',
      '-',
      '1',
    ]);
  });

  it('opens the modal, closes with X, restores focus, and resets the next form', async () => {
    http.expectOne('/api/shelves').flush([]);
    await fixture.whenStable();
    expect(element.textContent).toContain('No shelves yet');
    expect(dialog.open).toBe(false);
    await open();
    expect(dialog.open).toBe(true);
    await fill();
    dialog.querySelector<HTMLButtonElement>('.close-button')!.click();
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(element.querySelector('.page-header button'));
    await open();
    expect(element.querySelector<HTMLInputElement>('#shelf-name')!.value).toBe('');
    http.expectNone((request) => request.method === 'POST');
  });

  it('submits once, keeps the popup open until success, then closes and refreshes shelves', async () => {
    http.expectOne('/api/shelves').flush([]);
    await open();
    await fill();
    save();
    save();
    const request = http.expectOne('/api/shelves');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      name: 'Favorites',
      room: 'Study',
      description: 'Books to reread',
      bookIds: [],
    });
    await fixture.whenStable();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    request.flush(saved);
    http.expectOne('/api/shelves').flush([saved]);
    await fixture.whenStable();
    expect(dialog.open).toBe(false);
    expect(element.querySelector('tbody')!.textContent).toContain('Favorites');
    expect(element.textContent).toContain('Favorites was created.');
  });

  it('rejects a whitespace name without posting', async () => {
    http.expectOne('/api/shelves').flush([]);
    await open();
    await fill('   ');
    save();
    await fixture.whenStable();
    http.expectNone((request) => request.method === 'POST');
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('[role="alert"]')!.textContent).toContain('Enter a shelf name');
  });

  it('preserves fields after validation failure and closes only after a successful retry', async () => {
    http.expectOne('/api/shelves').flush([]);
    await open();
    await fill();
    save();
    http
      .expectOne('/api/shelves')
      .flush(
        { errors: { name: ['Choose another shelf name.'] } },
        { status: 400, statusText: 'Bad Request' },
      );
    await fixture.whenStable();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector<HTMLInputElement>('#shelf-name')!.value).toBe(' Favorites ');
    expect(dialog.querySelector('[role="alert"]')!.textContent).toContain(
      'Choose another shelf name.',
    );
    save();
    http.expectOne('/api/shelves').flush(saved);
    http.expectOne('/api/shelves').flush([saved]);
    await fixture.whenStable();
    expect(dialog.open).toBe(false);
  });

  it('keeps the popup open when the API cannot be reached', async () => {
    http.expectOne('/api/shelves').flush([]);
    await open();
    await fill('Favorites', '', '');
    save();
    const request = http.expectOne('/api/shelves');
    expect(request.request.body.room).toBeNull();
    expect(request.request.body.description).toBeNull();
    request.error(new ProgressEvent('error'));
    await fixture.whenStable();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('[role="alert"]')!.textContent).toContain(
      'Your shelf could not be saved',
    );
    expect(dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
  });

  it('retries loading after a list failure', async () => {
    http.expectOne('/api/shelves').flush({}, { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();
    element.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    http.expectOne('/api/shelves').flush([saved]);
    await fixture.whenStable();
    expect(element.querySelector('tbody')!.textContent).toContain('Favorites');
    expect(element.querySelector('section [role="alert"]')).toBeNull();
  });

  it('prefills the edit dialog and updates shelf details while preserving assigned books', async () => {
    const shelf = { ...saved, bookIds: ['book-1', 'book-2'] };
    http.expectOne('/api/shelves').flush([shelf]);
    await fixture.whenStable();
    element.querySelector<HTMLButtonElement>('.row-edit')!.click();
    await fixture.whenStable();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('h2')!.textContent).toBe('Edit Shelf');
    expect(element.querySelector<HTMLInputElement>('#shelf-name')!.value).toBe(shelf.name);
    expect(element.querySelector<HTMLInputElement>('#shelf-room')!.value).toBe(shelf.room);
    expect(element.querySelector<HTMLTextAreaElement>('#shelf-description')!.value).toBe(
      shelf.description,
    );
    await fill(' New favorites ', ' Bedroom ', ' Updated description ');
    save();
    save();
    const request = http.expectOne('/api/shelves/shelf-1');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({
      name: 'New favorites',
      room: 'Bedroom',
      description: 'Updated description',
      bookIds: shelf.bookIds,
    });
    const updated = { ...shelf, ...request.request.body };
    request.flush(updated);
    http.expectOne('/api/shelves').flush([updated]);
    await fixture.whenStable();
    expect(dialog.open).toBe(false);
    expect(element.querySelector('tbody')!.textContent).toContain('New favorites');
    expect(element.textContent).toContain('New favorites was updated.');
    http.expectNone((request) => request.method === 'POST');
  });

  it('cancels editing without saving, restores focus, and opens a fresh add form', async () => {
    http.expectOne('/api/shelves').flush([saved]);
    await fixture.whenStable();
    const edit = element.querySelector<HTMLButtonElement>('.row-edit')!;
    edit.click();
    await fixture.whenStable();
    await fill('Changed');
    dialog.querySelector<HTMLButtonElement>('.close-button')!.click();
    expect(document.activeElement).toBe(edit);
    expect(element.querySelector('tbody th')!.textContent).toBe('Favorites');
    http.expectNone((request) => request.method === 'PUT');
    await open();
    expect(dialog.querySelector('h2')!.textContent).toBe('Add Shelf');
    expect(element.querySelector<HTMLInputElement>('#shelf-name')!.value).toBe('');
    await fill('New shelf', '', '');
    save();
    const request = http.expectOne('/api/shelves');
    expect(request.request.method).toBe('POST');
    expect(request.request.body.bookIds).toEqual([]);
    request.flush({ ...saved, name: 'New shelf' });
    http.expectOne('/api/shelves').flush([saved]);
    await fixture.whenStable();
  });

  it('retains edited fields after an update fails and allows retrying', async () => {
    http.expectOne('/api/shelves').flush([{ ...saved, room: null, description: null }]);
    await fixture.whenStable();
    element.querySelector<HTMLButtonElement>('.row-edit')!.click();
    await fixture.whenStable();
    expect(element.querySelector<HTMLInputElement>('#shelf-room')!.value).toBe('');
    await fill('Revised shelf', '', '');
    save();
    http.expectOne('/api/shelves/shelf-1').flush({}, { status: 500, statusText: 'Error' });
    await fixture.whenStable();
    expect(dialog.open).toBe(true);
    expect(element.querySelector<HTMLInputElement>('#shelf-name')!.value).toBe('Revised shelf');
    expect(dialog.querySelector('[role="alert"]')!.textContent).toContain(
      'Your shelf could not be saved',
    );
    save();
    const request = http.expectOne('/api/shelves/shelf-1');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body.room).toBeNull();
    expect(request.request.body.description).toBeNull();
    request.flush({ ...saved, name: 'Revised shelf' });
    http.expectOne('/api/shelves').flush([{ ...saved, name: 'Revised shelf' }]);
    await fixture.whenStable();
    expect(dialog.open).toBe(false);
  });
});
