import { Component, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatTooltipModule } from '@angular/material/tooltip';
import { LibraryBookSummary } from '../../models/owned-book-api';
import { ShelfLabel } from '../../../shelves/shelf-label.component';

@Component({
  selector: 'app-library-grid',
  imports: [RouterLink, MatTooltipModule, ShelfLabel],
  templateUrl: './library-grid.html',
  styleUrl: './library-grid.scss',
})
export class LibraryGrid {
  readonly books = input.required<LibraryBookSummary[]>();
  readonly selectedBookIds = input.required<ReadonlySet<string>>();
  readonly shelfDescriptions = input.required<ReadonlyMap<string, string>>();
  readonly bookSelectionChange = output<{ id: string; selected: boolean }>();
  protected readonly failedCovers = signal<ReadonlySet<string>>(new Set());

  protected coverFailed(url: string) {
    this.failedCovers.update((previous) => new Set([...previous, url]));
  }
}
