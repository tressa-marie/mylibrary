import { Component, computed, input } from '@angular/core';
import { Shelf } from './shelf.service';
import { shelfLabel } from './shelf-label';

@Component({
  selector: 'app-shelf-label',
  template:
    '<strong>{{ parts().name }}</strong>@if (showDescription()) {<span>{{ parts().description }}</span>}',
  styles: 'strong { font-weight: 700; } span { font-weight: 400; }',
})
export class ShelfLabel {
  readonly shelf = input<Pick<Shelf, 'name' | 'description'>>();
  readonly label = input<string | null | undefined>();
  readonly fallback = input('-');
  readonly showDescription = input(true);
  protected readonly parts = computed(() => {
    const shelf = this.shelf();
    if (shelf) return { name: shelf.name, description: shelfLabel(shelf).slice(shelf.name.length) };
    const label = this.label() || this.fallback();
    const match = /^(.*)( \([^()]*\))$/.exec(label);
    return { name: match?.[1] ?? label, description: match?.[2] ?? '' };
  });
}
