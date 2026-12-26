import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { SavedOwnedBook } from '../../models/owned-book-api';
import { GenreColor } from '../../../shared/genre-color';
import { ShelfLabel } from '../../../shelves/shelf-label.component';

@Component({
  selector: 'app-duplicate-book-dialog',
  imports: [MatDialogModule, MatButtonModule, GenreColor, ShelfLabel],
  templateUrl: './duplicate-book-dialog.html',
  styleUrl: './duplicate-book-dialog.scss',
})
export class DuplicateBookDialog {
  readonly books = inject<SavedOwnedBook[]>(MAT_DIALOG_DATA);
  readonly failedCovers = new Set<string>();
}
