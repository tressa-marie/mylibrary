import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  Injector,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { LibraryBookSummary, SavedOwnedBook } from '../../models/owned-book-api';
import { OwnedBookService } from '../../services/owned-book.service';
import { GenreColor } from '../../../shared/genre-color';
import { MarkReadDialog } from './mark-read-dialog';
import { SelectedBooksDialog, SelectedBooksChange } from './selected-books-dialog';
import { Shelf, ShelfService } from '../../../shelves/shelf.service';
import { ShelfLabel } from '../../../shelves/shelf-label.component';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { finalize, Subscription } from 'rxjs';
import { LibraryGrid } from './library-grid';

type SortField = 'title' | 'author' | 'shelfLocation' | 'rating';
type FilterKey = 'genre' | 'read' | 'shelf';
type FilterSelections = Record<FilterKey, string[]>;

@Component({
  selector: 'app-library',
  imports: [
    RouterLink,
    FormsModule,
    GenreColor,
    MarkReadDialog,
    SelectedBooksDialog,
    ShelfLabel,
    MatSelectModule,
    MatTooltipModule,
    LibraryGrid,
  ],
  templateUrl: './library.html',
  styleUrl: './library.scss',
})
export class Library implements OnInit {
  private readonly service = inject(OwnedBookService);
  private readonly shelfService = inject(ShelfService);
  private readonly injector = inject(Injector);
  private shelfRequest?: Subscription;
  protected readonly editingShelfBookId = signal<string | null>(null);
  protected readonly destinationShelves = signal<Shelf[]>([]);
  protected readonly shelfDescriptions = signal(new Map<string, string>());
  protected readonly shelvesLoading = signal(false);
  protected readonly shelfSaving = signal(false);
  protected readonly shelfError = signal('');
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly books = signal<LibraryBookSummary[]>([]);
  protected readonly view = signal<'list' | 'grid'>('list');
  protected readonly selectedBookIds = signal<ReadonlySet<string>>(new Set());
  protected readonly searchQuery = signal('');
  protected readonly activeSearch = computed(() => {
    const query = this.searchQuery().trim().toLocaleLowerCase();
    return query.length >= 3 ? query : '';
  });
  protected readonly readMessage = signal('');
  protected readonly pageSize = signal(25);
  protected readonly pageIndex = signal(0);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly appliedFilters = signal<FilterSelections>({ genre: [], read: [], shelf: [] });
  protected readonly draftSelection = signal<string[]>([]);
  protected readonly openFilter = signal<FilterKey | null>(null);
  protected readonly genreOptions = computed(() =>
    this.filterOptions(this.books().flatMap((book) => book.genres ?? [])),
  );
  protected readonly shelfOptions = computed(() =>
    this.filterOptions(this.books().map((book) => book.shelfLocation)),
  );
  protected readonly filters = computed(() => [
    {
      key: 'genre' as const,
      label: 'Genre',
      allLabel: 'All genres',
      options: [{ value: '', label: 'No genre' }, ...this.genreOptions()],
    },
    {
      key: 'read' as const,
      label: 'Read status',
      allLabel: 'All books',
      options: [
        { value: 'read', label: 'Read' },
        { value: 'unread', label: 'Unread' },
      ],
    },
    {
      key: 'shelf' as const,
      label: 'Shelf',
      allLabel: 'All shelves',
      options: [{ value: '', label: 'No shelf' }, ...this.shelfOptions()],
    },
  ]);
  protected readonly hasFilters = computed(() =>
    this.filters().some((filter) =>
      filter.options.some((option) => !this.appliedFilters()[filter.key].includes(option.value)),
    ),
  );
  private readonly filteredBooks = computed(() => {
    const query = this.activeSearch();
    return this.books().filter(
      (book) =>
        (!query ||
          (book.title ?? '').toLocaleLowerCase().includes(query) ||
          (book.author ?? '').toLocaleLowerCase().includes(query)) &&
        (book.genres.length ? book.genres : ['']).some((genre) =>
          this.appliedFilters().genre.includes(this.filterValue(genre)),
        ) &&
        this.appliedFilters().read.includes(book.isRead ? 'read' : 'unread') &&
        this.appliedFilters().shelf.includes(this.filterValue(book.shelfLocation)),
    );
  });
  protected readonly sortField = signal<SortField>('title');
  protected readonly sortDirection = signal<'ascending' | 'descending'>('ascending');
  private readonly collator = new Intl.Collator(undefined, { sensitivity: 'base' });
  protected readonly sortedBooks = computed(() => {
    const field = this.sortField();
    const direction = this.sortDirection() === 'ascending' ? 1 : -1;
    const value = (book: LibraryBookSummary): string | number | null =>
      field === 'rating'
        ? book.isRead
          ? (book.rating ?? null)
          : null
        : (field === 'title'
            ? book.title?.trim().replace(/^(?:a|an|the)\s+/i, '')
            : book[field]?.trim()) || null;
    return [...this.filteredBooks()].sort((a, b) => {
      const left = value(a);
      const right = value(b);
      // Missing values stay at the bottom in either direction.
      if (left === null) return right === null ? 0 : 1;
      if (right === null) return -1;
      const comparison =
        typeof left === 'number' && typeof right === 'number'
          ? left - right
          : this.collator.compare(String(left), String(right));
      return comparison * direction;
    });
  });
  protected readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.sortedBooks().length / this.pageSize())),
  );
  protected readonly pageStart = computed(() => this.pageIndex() * this.pageSize());
  protected readonly pageEnd = computed(() =>
    Math.min(this.pageStart() + this.pageSize(), this.sortedBooks().length),
  );
  protected readonly pagedBooks = computed(() =>
    this.sortedBooks().slice(this.pageStart(), this.pageEnd()),
  );
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');

  ngOnInit() {
    this.loadBooks();
    this.shelfService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (shelves) => this.updateShelfDescriptions(shelves),
        error: () => {},
      });
  }

  private updateShelfDescriptions(shelves: Shelf[]) {
    this.shelfDescriptions.set(
      new Map(shelves.map((shelf) => [shelf.id, shelf.description?.trim() || ''])),
    );
  }

  protected onBookRead(saved: SavedOwnedBook) {
    this.books.update((books) =>
      books.map((book) =>
        book.id === saved.id ? { ...book, ...saved, genres: saved.genres ?? [] } : book,
      ),
    );
    this.pageIndex.set(Math.min(this.pageIndex(), this.pageCount() - 1));
    this.readMessage.set(`${saved.title || 'Your book'} was marked as read.`);
  }

  protected onSelectionCompleted(change: SelectedBooksChange, clearSelection = true) {
    const ids = new Set(change.bookIds);
    const includedAll = new Set(
      this.filters()
        .filter((filter) =>
          filter.options.every((option) =>
            this.appliedFilters()[filter.key].includes(option.value),
          ),
        )
        .map((filter) => filter.key),
    );
    this.books.update((books) =>
      change.action === 'delete'
        ? books.filter((book) => !ids.has(book.id))
        : books.map((book) =>
            ids.has(book.id)
              ? { ...book, shelfId: change.shelfId, shelfLocation: change.shelfLocation }
              : book,
          ),
    );
    this.appliedFilters.update((previous) => {
      const next = { ...previous };
      for (const filter of this.filters()) {
        const available = filter.options.map((option) => option.value);
        next[filter.key] = includedAll.has(filter.key)
          ? available
          : previous[filter.key].filter((value) => available.includes(value));
      }
      return next;
    });
    if (clearSelection)
      this.selectedBookIds.update(
        (selected) => new Set([...selected].filter((id) => !ids.has(id))),
      );
    this.pageIndex.set(Math.min(this.pageIndex(), this.pageCount() - 1));
    const count = change.action === 'delete' ? change.deletedBookCount : change.movedBookCount;
    this.readMessage.set(
      `${count} ${count === 1 ? 'book' : 'books'} ${
        change.action === 'delete'
          ? 'deleted from your library'
          : `moved to ${change.shelfLocation}`
      }.`,
    );
  }

  protected editShelf(book: LibraryBookSummary) {
    if (this.shelfSaving() || this.editingShelfBookId() === book.id) return;
    this.shelfRequest?.unsubscribe();
    this.editingShelfBookId.set(book.id);
    this.shelfError.set('');
    this.destinationShelves.set([]);
    this.shelvesLoading.set(true);
    this.shelfRequest = this.shelfService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (shelves) => {
          this.updateShelfDescriptions(shelves);
          this.destinationShelves.set([...shelves].sort((a, b) => a.name.localeCompare(b.name)));
          this.shelvesLoading.set(false);
          if (!shelves.length) {
            this.shelfError.set('Create a shelf before moving this book.');
            this.cancelShelfEdit();
            return;
          }
          afterNextRender(
            () => {
              this.element.nativeElement.querySelector<HTMLElement>('.shelf-select')?.focus();
            },
            { injector: this.injector },
          );
        },
        error: () => {
          this.shelvesLoading.set(false);
          this.shelfError.set('Could not load shelves. Double-click the shelf to try again.');
          this.cancelShelfEdit();
        },
      });
  }

  protected cancelShelfEdit() {
    if (this.shelfSaving()) return;
    this.shelfRequest?.unsubscribe();
    this.editingShelfBookId.set(null);
  }

  protected setView(view: 'list' | 'grid') {
    this.cancelShelfEdit();
    this.view.set(view);
  }

  protected moveToShelf(book: LibraryBookSummary, shelfId: string) {
    if (this.shelfSaving() || this.shelvesLoading()) return;
    if (shelfId === book.shelfId) {
      this.cancelShelfEdit();
      return;
    }
    if (!this.destinationShelves().some((shelf) => shelf.id === shelfId)) return;
    this.shelfError.set('');
    this.shelfSaving.set(true);
    this.service
      .moveSelected([book.id], shelfId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.shelfSaving.set(false)),
      )
      .subscribe({
        next: (result) => {
          this.onSelectionCompleted({ action: 'move', bookIds: [book.id], ...result }, false);
          this.editingShelfBookId.set(null);
        },
        error: () => {
          this.shelfError.set('Your book could not be moved. Double-click the shelf to try again.');
          this.editingShelfBookId.set(null);
        },
      });
  }

  private filterValue(value: string | null | undefined) {
    return value?.trim().toLocaleLowerCase() || '';
  }

  private filterOptions(values: (string | null | undefined)[]) {
    const options = new Map<string, string>();
    for (const entry of values) {
      const label = entry?.trim();
      const value = this.filterValue(label);
      if (label && !options.has(value)) options.set(value, label);
    }
    return Array.from(options, ([value, label]) => ({ value, label })).sort((a, b) =>
      this.collator.compare(a.label, b.label),
    );
  }

  protected clearFilters() {
    this.pageIndex.set(0);
    const selections: FilterSelections = { genre: [], read: [], shelf: [] };
    for (const filter of this.filters()) {
      selections[filter.key] = filter.options.map((option) => option.value);
    }
    this.appliedFilters.set(selections);
    this.openFilter.set(null);
    this.draftSelection.set([]);
  }

  protected toggleFilter(key: FilterKey) {
    if (this.openFilter() === key) {
      this.openFilter.set(null);
      return;
    }
    this.draftSelection.set([...this.appliedFilters()[key]]);
    this.openFilter.set(key);
  }

  protected toggleSelection(value: string) {
    this.draftSelection.update((selection) =>
      selection.includes(value)
        ? selection.filter((item) => item !== value)
        : [...selection, value],
    );
  }

  protected selectAll(key: FilterKey) {
    this.draftSelection.set(
      this.filters()
        .find((filter) => filter.key === key)!
        .options.map((option) => option.value),
    );
  }

  protected applyFilter(key: FilterKey, event: Event) {
    event.preventDefault();
    this.appliedFilters.update((filters) => ({ ...filters, [key]: [...this.draftSelection()] }));
    this.pageIndex.set(0);
    this.closeFilter(true);
  }

  protected filterSummary(key: FilterKey) {
    const filter = this.filters().find((entry) => entry.key === key)!;
    const selection = this.appliedFilters()[key];
    if (!selection.length) return 'None selected';
    if (selection.length === filter.options.length) return filter.allLabel;
    if (selection.length === 1)
      return filter.options.find((option) => option.value === selection[0])?.label;
    return `${selection.length} selected`;
  }

  private closeFilter(restoreFocus = false) {
    const key = this.openFilter();
    this.openFilter.set(null);
    if (restoreFocus && key)
      this.element.nativeElement.querySelector<HTMLButtonElement>(`#${key}-filter`)?.focus();
  }

  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent) {
    const key = this.openFilter();
    const field = key && this.element.nativeElement.querySelector(`#${key}-filter-field`);
    if (field && !field.contains(event.target as Node)) this.closeFilter();
  }

  @HostListener('document:keydown.escape')
  protected onEscape() {
    this.closeFilter(true);
    this.cancelShelfEdit();
  }

  protected setSearchQuery(query: string) {
    this.searchQuery.set(query);
    this.pageIndex.set(0);
  }

  protected changePageSize(size: number) {
    if (![10, 25, 50].includes(size)) return;
    this.pageSize.set(size);
    this.pageIndex.set(0);
  }

  protected goToPage(index: number) {
    this.pageIndex.set(Math.max(0, Math.min(index, this.pageCount() - 1)));
  }

  protected clearBookSelection() {
    this.selectedBookIds.set(new Set());
    this.element.nativeElement.querySelector<HTMLInputElement>('#library-search')?.focus();
  }

  protected setBookSelected(id: string, checked: boolean) {
    this.selectedBookIds.update((selected) => {
      const next = new Set(selected);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  protected openBook(id: string) {
    void this.router.navigate(['/library/books', id]);
  }

  protected sortBy(field: SortField) {
    this.pageIndex.set(0);
    if (this.sortField() === field) {
      this.sortDirection.update((direction) =>
        direction === 'ascending' ? 'descending' : 'ascending',
      );
    } else {
      this.sortField.set(field);
      this.sortDirection.set('ascending');
    }
  }

  protected loadBooks() {
    this.state.set('loading');
    this.service
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (books) => {
          this.pageIndex.set(0);
          this.books.set(books.map((book) => ({ ...book, genres: book.genres ?? [] })));
          this.clearFilters();
          this.state.set('ready');
        },
        error: () => this.state.set('error'),
      });
  }
}
