import { ChangeDetectorRef, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, finalize, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { OwnedBook } from '../../models/owned-book';
import { Book, BookService } from '../../../search/services/book.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { OwnedBookService } from '../../services/owned-book.service';
import { CreateOwnedBookRequest } from '../../models/owned-book-api';
import { Shelf, ShelfService } from '../../../shelves/shelf.service';
import { shelfLabel } from '../../../shelves/shelf-label';
import { ShelfLabel } from '../../../shelves/shelf-label.component';
import { GENRE_OPTIONS, GenreColor } from '../../../shared/genre-color';
import { DuplicateBookDialog } from './duplicate-book-dialog';
import { DeleteBookDialog } from './delete-book-dialog';
import { CoverImageService } from './cover-image';

@Component({
  selector: 'app-add-book',
  templateUrl: './add-book.html',
  styleUrl: './add-book.scss',
  imports: [
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatDialogModule,
    GenreColor,
    ShelfLabel,
  ],
})
export class AddBook implements OnInit {
  book = new OwnedBook();
  private readonly service = inject(BookService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly ownedBookService = inject(OwnedBookService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(MatDialog);
  private readonly coverImage = inject(CoverImageService);
  readonly editId = signal<string | null>(null);
  readonly editLoaded = signal(false);
  readonly editLoadError = signal('');
  private originalShelfLocation: string | null = null;
  private originalShelfId: string | null = null;
  private savedTracking: Pick<
    CreateOwnedBookRequest,
    'wantToSell' | 'bookCost' | 'dateAcquired' | 'dateRead'
  > = {};
  private readonly shelfService = inject(ShelfService);
  readonly shelves = signal<Shelf[]>([]);
  readonly shelfState = signal<'loading' | 'ready' | 'error'>('loading');
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly deleting = signal(false);
  readonly successMessage = signal('');
  readonly errorMessage = signal('');
  readonly validationErrors = signal<string[]>([]);
  genreOptions: string[] = [...GENRE_OPTIONS];
  readonly compareGenres = (left: string | null, right: string | null) =>
    left != null && right != null && left.trim().toLowerCase() === right.trim().toLowerCase();
  readonly formats = ['Paperback', 'Hardcover'];
  readonly purchaseLocations = [
    'Book of the Month',
    'Book Loft',
    'Blue Couch',
    'Half Priced Books',
    'Storyline',
  ];
  purchaseLocationChoice = '';

  isRead = false;
  isDnf = false;
  coverFailed = false;
  readonly coverProcessing = signal(false);
  readonly coverError = signal('');
  bookId: string | null = null;

  ngOnInit() {
    this.destroyRef.onDestroy(() => this.coverChangeVersion++);
    this.loadShelves();
    this.editId.set(this.route.snapshot.paramMap.get('id'));
    if (this.editId()) {
      this.loadSavedBook();
      return;
    }
    this.book.authorGender = 'female';
    // Check if there's a bookId query parameter in the URL
    const urlParams = new URLSearchParams(window.location.search);
    this.bookId = urlParams.get('bookId');
    if (this.bookId) {
      this.loading.set(true);
      // Fetch the book details using the BookService
      this.service
        .get(this.bookId)
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => this.loading.set(false)),
        )
        .subscribe({
          next: (book) => this.loadBook(book),
          error: () => {
            this.errorMessage.set('Book details could not be loaded. You can enter them manually.');
          },
        });
    }
  }

  private coverChangeVersion = 0;

  removeCover() {
    if (this.loading() || this.saving() || this.deleting() || this.coverProcessing()) return;
    this.coverChangeVersion++;
    this.book.coverUrl = null;
    this.coverFailed = false;
    this.coverError.set('');
  }

  async uploadCover(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.loading() || this.saving() || this.deleting() || this.coverProcessing())
      return;
    const version = ++this.coverChangeVersion;
    this.coverError.set('');
    this.coverProcessing.set(true);
    try {
      const cover = await this.coverImage.prepare(file);
      if (version !== this.coverChangeVersion) return;
      this.book.coverUrl = cover;
      this.coverFailed = false;
    } catch (error) {
      if (version === this.coverChangeVersion)
        this.coverError.set(
          error instanceof Error
            ? error.message
            : 'This image could not be prepared. Please try another image.',
        );
    } finally {
      if (version === this.coverChangeVersion) this.coverProcessing.set(false);
    }
  }

  loadSavedBook() {
    const id = this.editId();
    if (!id || this.loading()) return;
    this.loading.set(true);
    this.editLoaded.set(false);
    this.editLoadError.set('');
    this.ownedBookService
      .get(id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.book = {
            dateAdded: saved.dateAdded ?? saved.createdAtUtc.slice(0, 10),
            title: saved.title,
            author: saved.author ?? '',
            description: saved.description ?? '',
            coverUrl: saved.coverUrl,
            isbn: saved.isbn ?? '',
            format: saved.format ?? '',
            authorGender: saved.authorGender === 'other' ? '' : (saved.authorGender ?? ''),
            rating: saved.rating,
            purchaseLocation: saved.purchaseLocation ?? '',
            shelfId: saved.shelfId,
            genres: [...(saved.genres ?? [])],
            publicationYear: saved.publicationYear,
            publisher: saved.publisher ?? '',
            edition: saved.edition ?? '',
            pageCount: saved.pageCount,
          };
          this.purchaseLocationChoice = this.book.purchaseLocation
            ? this.purchaseLocations.includes(this.book.purchaseLocation)
              ? this.book.purchaseLocation
              : 'Other'
            : '';
          // Keep legacy genres available when editing without changing their
          // stored spelling or dropping genres outside the new preset list.
          this.genreOptions = [
            ...GENRE_OPTIONS,
            ...this.book.genres.filter(
              (genre) => !GENRE_OPTIONS.some((option) => this.compareGenres(option, genre)),
            ),
          ].sort((left, right) => left.localeCompare(right));
          this.isDnf = saved.isDnf === true;
          this.isRead = saved.isRead || this.isDnf;
          this.savedTracking = {
            wantToSell: saved.wantToSell,
            bookCost: saved.bookCost,
            dateAcquired: saved.dateAcquired,
            dateRead: saved.dateRead,
          };
          this.bookId = saved.sourceBookId;
          this.originalShelfLocation = saved.shelfLocation;
          this.originalShelfId = saved.shelfId;
          this.coverFailed = false;
          this.editLoaded.set(true);
          this.changeDetector.markForCheck();
        },
        error: (error: HttpErrorResponse) =>
          this.editLoadError.set(
            error.status === 404
              ? 'This book could not be found in your library.'
              : 'Book details could not be loaded. Please try again.',
          ),
      });
  }

  deleteBook() {
    const id = this.editId();
    if (!id || !this.editLoaded() || this.loading() || this.saving() || this.deleting()) return;
    const confirmation = this.dialog.open(DeleteBookDialog, {
      data: this.book.title,
      width: '440px',
      maxWidth: 'calc(100vw - 32px)',
      ariaDescribedBy: 'delete-book-explanation',
    });
    this.deleting.set(true);
    confirmation
      .afterClosed()
      .pipe(
        switchMap((confirmed) => {
          if (confirmed !== true) return EMPTY;
          this.errorMessage.set('');
          this.validationErrors.set([]);
          return this.ownedBookService.delete(id);
        }),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.deleting.set(false);
          confirmation.close();
        }),
      )
      .subscribe({
        next: () => void this.router.navigate(['/']),
        error: () => this.errorMessage.set('Your book could not be deleted. Please try again.'),
      });
  }

  setRead(checked: boolean) {
    this.isRead = checked;
    this.isDnf = false;
  }

  setPurchaseLocation(choice: string) {
    this.purchaseLocationChoice = choice;
    this.book.purchaseLocation = choice === 'Other' ? '' : choice;
  }

  setDnf(checked: boolean) {
    this.isDnf = checked;
    this.isRead = checked;
  }

  loadShelves() {
    this.shelfState.set('loading');
    this.shelfService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (shelves) => {
          this.shelves.set([...shelves].sort((a, b) => a.name.localeCompare(b.name)));
          this.shelfState.set('ready');
        },
        error: () => this.shelfState.set('error'),
      });
  }

  loadBook(book: Book) {
    this.book.title = book.title;
    this.book.description = book.description ?? '';
    this.book.coverUrl = book.coverUrl;
    this.coverFailed = false;
    this.book.author = book.authors.join(', ');
    this.book.isbn = book.isbns.find((isbn) => isbn.length === 13) ?? book.isbns[0] ?? '';
    this.book.publicationYear = book.publicationYear;
    this.book.publisher = book.publisher ?? '';
    this.book.pageCount = book.pageCount;
    this.changeDetector.markForCheck();
  }

  addBook(form: NgForm) {
    if (
      this.loading() ||
      this.saving() ||
      this.deleting() ||
      this.coverProcessing() ||
      (this.editId() && !this.editLoaded())
    )
      return;
    this.successMessage.set('');
    this.errorMessage.set('');
    this.validationErrors.set([]);
    if (
      form.invalid ||
      !this.book.title.trim() ||
      (this.purchaseLocationChoice === 'Other' && !this.book.purchaseLocation.trim())
    ) {
      form.control.markAllAsTouched();
      this.errorMessage.set('Enter a title and correct any invalid fields before saving the book.');
      return;
    }
    const optional = (value: string | null) => value?.trim() || null;
    const shelf = this.shelves().find((shelf) => shelf.id === this.book.shelfId);
    const request: CreateOwnedBookRequest = {
      ...this.savedTracking,
      sourceBookId: optional(this.bookId),
      title: this.book.title.trim(),
      author: this.book.author.trim(),
      isbn: optional(this.book.isbn.replace(/[\s-]/g, '').toUpperCase()),
      description: optional(this.book.description),
      coverUrl: this.book.coverUrl,
      format: optional(this.book.format),
      authorGender: optional(this.book.authorGender),
      isRead: this.isRead,
      isDnf: this.isDnf,
      rating: this.isRead ? this.book.rating : null,
      purchaseLocation: optional(this.book.purchaseLocation),
      dateAdded: this.book.dateAdded,
      shelfId: this.book.shelfId,
      // Keep the existing library and details location label populated.
      shelfLocation: shelf
        ? shelfLabel(shelf)
        : this.book.shelfId === this.originalShelfId
          ? this.originalShelfLocation
          : null,
      genres: [...this.book.genres],
      publicationYear: this.book.publicationYear,
      publisher: optional(this.book.publisher),
      edition: optional(this.book.edition),
      pageCount: this.book.pageCount,
    };
    this.saving.set(true);
    const editId = this.editId();
    const save = editId
      ? this.ownedBookService.update(editId, request)
      : this.ownedBookService.findDuplicates(request.title, request.isbn).pipe(
          switchMap((matches) => {
            if (!matches.length) return this.ownedBookService.create(request);
            const confirmation = this.dialog.open(DuplicateBookDialog, {
              data: matches,
              width: '640px',
              maxWidth: 'calc(100vw - 32px)',
              ariaDescribedBy: 'duplicate-book-explanation',
            });
            return confirmation.afterClosed().pipe(
              switchMap((addAnyway) =>
                addAnyway === true ? this.ownedBookService.create(request) : EMPTY,
              ),
              finalize(() => confirmation.close()),
            );
          }),
        );
    save
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          if (editId) {
            void this.router.navigate(['/library/books', saved.id]);
            return;
          }
          this.successMessage.set(`${saved.title} was added to your library.`);
          this.book = new OwnedBook();
          this.purchaseLocationChoice = '';
          this.book.authorGender = 'female';
          this.bookId = null;
          this.isRead = false;
          this.isDnf = false;
          this.coverFailed = false;
          form.resetForm({
            ...this.book,
            purchaseLocationChoice: '',
            isRead: false,
            isDnf: false,
          });
          void this.router.navigate(['/search']);
        },
        error: (error: HttpErrorResponse) => {
          this.errorMessage.set(
            error.status === 0
              ? 'Could not reach the library service. Your entries are still here.'
              : 'Your book could not be saved. Correct any errors and try again.',
          );
          if (error.status === 400 && error.error?.errors) {
            const errors = error.error.errors as Record<string, string[]>;
            this.validationErrors.set(
              Object.entries(errors).flatMap(([field, messages]) =>
                messages.map((message) => `${field}: ${message}`),
              ),
            );
          }
        },
      });
  }
}
