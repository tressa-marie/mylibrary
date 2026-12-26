import {
  Component,
  DestroyRef,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Observable, Subscription } from 'rxjs';
import { Shelf, ShelfService } from '../../../shelves/shelf.service';
import { ShelfLabel } from '../../../shelves/shelf-label.component';
import { MatSelectModule } from '@angular/material/select';
import { DialogOverlays } from '../../../shared/dialog-overlays';
import {
  OwnedBookService,
  MoveSelectedBooksResult,
  DeleteSelectedBooksResult,
} from '../../services/owned-book.service';

export type SelectedBooksChange =
  | {
      action: 'move';
      bookIds: string[];
      shelfId: string;
      shelfLocation: string;
      movedBookCount: number;
    }
  | { action: 'delete'; bookIds: string[]; deletedBookCount: number };

@Component({
  selector: 'app-selected-books-dialog',
  imports: [FormsModule, MatSelectModule, ShelfLabel, DialogOverlays],
  templateUrl: './selected-books-dialog.html',
  styleUrl: './selected-books-dialog.scss',
})
export class SelectedBooksDialog {
  private readonly service = inject(OwnedBookService);
  private readonly shelfService = inject(ShelfService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly form = viewChild.required<NgForm>('selectionForm');
  private trigger?: HTMLElement;
  private fallback?: HTMLElement;
  private shelfRequest?: Subscription;
  readonly completed = output<SelectedBooksChange>();
  protected readonly mode = signal<'move' | 'delete'>('move');
  protected readonly bookIds = signal<string[]>([]);
  protected readonly shelves = signal<Shelf[]>([]);
  protected readonly shelfState = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected shelfId = '';

  open(
    action: 'move' | 'delete',
    selected: ReadonlySet<string>,
    trigger: HTMLElement,
    fallback: HTMLElement,
  ) {
    if (!selected.size || this.saving() || this.dialog().nativeElement.open) return;
    this.mode.set(action);
    this.bookIds.set([...selected]);
    this.trigger = trigger;
    this.fallback = fallback;
    this.shelfId = '';
    this.form().resetForm({ shelfId: '' });
    this.error.set('');
    if (action === 'move') this.loadShelves();
    this.dialog().nativeElement.showModal();
  }

  protected loadShelves() {
    this.shelfRequest?.unsubscribe();
    this.shelfState.set('loading');
    this.shelfRequest = this.shelfService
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

  protected cancel() {
    if (!this.saving()) this.dialog().nativeElement.close();
  }

  protected onClosed() {
    this.shelfRequest?.unsubscribe();
    (this.trigger?.isConnected ? this.trigger : this.fallback)?.focus();
  }

  protected submit(form: NgForm) {
    if (this.saving() || !this.bookIds().length) return;
    const move = this.mode() === 'move';
    if (
      move &&
      (form.invalid ||
        this.shelfState() !== 'ready' ||
        !this.shelves().some((shelf) => shelf.id === this.shelfId))
    ) {
      form.control.markAllAsTouched();
      this.error.set('Choose a destination shelf.');
      return;
    }
    this.error.set('');
    this.saving.set(true);
    const ids = [...this.bookIds()];
    const request: Observable<MoveSelectedBooksResult | DeleteSelectedBooksResult> = move
      ? this.service.moveSelected(ids, this.shelfId)
      : this.service.deleteSelected(ids);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (result) => {
          this.trigger = this.fallback;
          this.completed.emit(
            'movedBookCount' in result
              ? { action: 'move', bookIds: ids, ...result }
              : { action: 'delete', bookIds: ids, ...result },
          );
          this.dialog().nativeElement.close();
        },
        error: (error: HttpErrorResponse) => {
          const errors = error.status === 400 ? error.error?.errors : null;
          this.error.set(
            errors
              ? Object.values(errors as Record<string, string[]>)
                  .flat()
                  .join(' ')
              : `Your selected books could not be ${move ? 'moved' : 'deleted'}. Please try again.`,
          );
        },
      });
  }
}
