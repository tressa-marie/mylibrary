import {
  Component,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule, NgForm } from '@angular/forms';
import { finalize, Subscription } from 'rxjs';
import { Shelf, ShelfService } from './shelf.service';
import { ShelfLabel } from './shelf-label.component';
import { MatSelectModule } from '@angular/material/select';
import { DialogOverlays } from '../shared/dialog-overlays';

@Component({
  selector: 'app-shelves',
  imports: [FormsModule, MatSelectModule, ShelfLabel, DialogOverlays],
  templateUrl: './shelves.html',
  styleUrl: './shelves.scss',
})
export class Shelves implements OnInit {
  private readonly service = inject(ShelfService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('shelfDialog');
  private readonly addButton = viewChild.required<ElementRef<HTMLButtonElement>>('addButton');
  private readonly form = viewChild.required<NgForm>('shelfForm');
  private readonly moveDialog = viewChild.required<ElementRef<HTMLDialogElement>>('moveDialog');
  private readonly moveButton = viewChild.required<ElementRef<HTMLButtonElement>>('moveButton');
  private readonly moveForm = viewChild.required<NgForm>('moveForm');
  private listRequest?: Subscription;
  protected readonly shelves = signal<Shelf[]>([]);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly saving = signal(false);
  protected readonly saveError = signal('');
  protected readonly fieldErrors = signal<string[]>([]);
  protected readonly successMessage = signal('');
  protected readonly editingShelf = signal<Shelf | null>(null);
  protected readonly moving = signal(false);
  protected readonly moveError = signal('');
  protected moveDraft = { fromShelfId: '', toShelfId: '' };
  private dialogTrigger?: HTMLButtonElement;
  protected draft = { name: '', room: '', description: '' };

  ngOnInit() {
    this.loadShelves();
  }

  protected loadShelves() {
    this.listRequest?.unsubscribe();
    this.state.set('loading');
    this.listRequest = this.service
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (shelves) => {
          this.shelves.set([...shelves].sort((a, b) => a.name.localeCompare(b.name)));
          this.state.set('ready');
        },
        error: () => this.state.set('error'),
      });
  }

  protected open(shelf?: Shelf, trigger?: HTMLButtonElement) {
    this.editingShelf.set(shelf ?? null);
    this.dialogTrigger = trigger ?? this.addButton().nativeElement;
    this.draft = {
      name: shelf?.name ?? '',
      room: shelf?.room ?? '',
      description: shelf?.description ?? '',
    };
    this.form().resetForm(this.draft);
    this.saveError.set('');
    this.fieldErrors.set([]);
    this.successMessage.set('');
    this.dialog().nativeElement.showModal();
  }

  protected close() {
    if (!this.saving()) this.dialog().nativeElement.close();
  }

  protected onClosed() {
    (this.dialogTrigger?.isConnected ? this.dialogTrigger : this.addButton().nativeElement).focus();
  }

  protected onCancel(event: Event) {
    if (this.saving()) event.preventDefault();
  }

  protected openMove() {
    if (this.state() !== 'ready' || this.shelves().length < 2 || this.moving()) return;
    this.moveDraft = { fromShelfId: '', toShelfId: '' };
    this.moveForm().resetForm(this.moveDraft);
    this.moveError.set('');
    this.successMessage.set('');
    this.moveDialog().nativeElement.showModal();
  }

  protected closeMove() {
    if (!this.moving()) this.moveDialog().nativeElement.close();
  }

  protected onMoveClosed() {
    this.moveButton().nativeElement.focus();
  }

  protected onMoveCancel(event: Event) {
    if (this.moving()) event.preventDefault();
  }

  protected moveBooks(form: NgForm) {
    if (this.moving()) return;
    const { fromShelfId, toShelfId } = this.moveDraft;
    if (form.invalid || !fromShelfId || !toShelfId || fromShelfId === toShelfId) {
      form.control.markAllAsTouched();
      this.moveError.set('Choose different From and To shelves.');
      return;
    }
    const from = this.shelves().find((shelf) => shelf.id === fromShelfId);
    const to = this.shelves().find((shelf) => shelf.id === toShelfId);
    if (!from || !to) return;
    this.moveError.set('');
    this.moving.set(true);
    this.service
      .moveBooks(fromShelfId, toShelfId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.moving.set(false)),
      )
      .subscribe({
        next: ({ movedBookCount }) => {
          this.moveDialog().nativeElement.close();
          this.successMessage.set(
            `${movedBookCount} ${movedBookCount === 1 ? 'book' : 'books'} moved from ${from.name} to ${to.name}.`,
          );
          this.loadShelves();
        },
        error: (error: HttpErrorResponse) => {
          const errors = error.status === 400 ? error.error?.errors : null;
          this.moveError.set(
            errors
              ? Object.values(errors as Record<string, string[]>)
                  .flat()
                  .join(' ')
              : 'Your books could not be moved. Please try again.',
          );
        },
      });
  }

  protected save(form: NgForm) {
    if (this.saving()) return;
    this.saveError.set('');
    this.fieldErrors.set([]);
    if (form.invalid || !this.draft.name.trim()) {
      form.control.markAllAsTouched();
      this.saveError.set('Enter a shelf name and correct any invalid fields.');
      return;
    }
    this.saving.set(true);
    const shelf = this.editingShelf();
    const request = {
      name: this.draft.name.trim(),
      room: this.draft.room.trim() || null,
      description: this.draft.description.trim() || null,
      bookIds: [...(shelf?.bookIds ?? [])],
    };
    const saveRequest = shelf
      ? this.service.update(shelf.id, request)
      : this.service.create(request);
    saveRequest
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.dialog().nativeElement.close();
          this.successMessage.set(`${saved.name} was ${shelf ? 'updated' : 'created'}.`);
          this.loadShelves();
        },
        error: (error: HttpErrorResponse) => {
          this.saveError.set(
            'Your shelf could not be saved. Your entries are still here. Please try again.',
          );
          if (error.status === 400 && error.error?.errors) {
            const errors = error.error.errors as Record<string, string[]>;
            this.fieldErrors.set(Object.values(errors).flat());
          }
        },
      });
  }
}
