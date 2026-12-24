import { inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {
  CreateOwnedBookRequest,
  LibraryBookSummary,
  SavedOwnedBook,
} from '../models/owned-book-api';
import { tap } from 'rxjs';

export interface MoveSelectedBooksResult {
  movedBookCount: number;
  shelfId: string;
  shelfLocation: string;
}

export interface DeleteSelectedBooksResult {
  deletedBookCount: number;
}

@Injectable({ providedIn: 'root' })
export class OwnedBookService {
  private readonly http = inject(HttpClient);
  private readonly bookCount = signal<number | null>(null);
  readonly totalBooks = this.bookCount.asReadonly();

  list() {
    return this.http
      .get<LibraryBookSummary[]>('/api/library/books')
      .pipe(tap((books) => this.bookCount.set(books.length)));
  }

  get(id: string) {
    return this.http.get<SavedOwnedBook>(`/api/library/books/${encodeURIComponent(id)}`);
  }

  findDuplicates(title: string, isbn: string | null) {
    return this.http.get<SavedOwnedBook[]>('/api/library/books/duplicates', {
      params: { title, isbn: isbn ?? '' },
    });
  }

  create(book: CreateOwnedBookRequest) {
    return this.http
      .post<SavedOwnedBook>('/api/library/books', book)
      .pipe(tap(() => this.bookCount.update((count) => (count === null ? null : count + 1))));
  }

  update(id: string, book: CreateOwnedBookRequest) {
    return this.http.put<SavedOwnedBook>(`/api/library/books/${encodeURIComponent(id)}`, book);
  }

  delete(id: string) {
    return this.http
      .delete<void>(`/api/library/books/${encodeURIComponent(id)}`)
      .pipe(
        tap(() =>
          this.bookCount.update((count) => (count === null ? null : Math.max(0, count - 1))),
        ),
      );
  }

  moveSelected(bookIds: string[], shelfId: string) {
    return this.http.post<MoveSelectedBooksResult>('/api/library/books/bulk-move', {
      bookIds,
      shelfId,
    });
  }

  deleteSelected(bookIds: string[]) {
    return this.http
      .post<DeleteSelectedBooksResult>('/api/library/books/bulk-delete', { bookIds })
      .pipe(
        tap(({ deletedBookCount }) =>
          this.bookCount.update((count) =>
            count === null ? null : Math.max(0, count - deletedBookCount),
          ),
        ),
      );
  }

  markRead(id: string, rating?: number) {
    const now = new Date();
    const dateRead = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return this.http.patch<SavedOwnedBook>(
      `/api/library/books/${encodeURIComponent(id)}/read`,
      rating === undefined ? { dateRead } : { rating, dateRead },
    );
  }
}
