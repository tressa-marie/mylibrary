import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';

@Component({
  selector: 'app-delete-book-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>Are you sure?</h2>
    <mat-dialog-content>
      <p id="delete-book-explanation">
        Delete “{{ title }}” from your library? This cannot be undone.
      </p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [mat-dialog-close]="false" cdkFocusInitial>Cancel</button>
      <button mat-flat-button type="button" class="delete-book" [mat-dialog-close]="true">
        Yes, I'm sure
      </button>
    </mat-dialog-actions>
  `,
  styleUrl: './delete-book-dialog.scss',
})
export class DeleteBookDialog {
  readonly title = inject<string>(MAT_DIALOG_DATA);
}
