import { TestBed } from '@angular/core/testing';
import { ShelfLabel } from './shelf-label.component';

describe('ShelfLabel', () => {
  it('bolds the complete shelf name and keeps its truncated description separate', () => {
    const fixture = TestBed.createComponent(ShelfLabel);
    fixture.componentRef.setInput('shelf', {
      name: 'Favorites (top)',
      description: 'Favorite novels and more',
    });
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('strong')!.textContent).toBe('Favorites (top)');
    expect(element.querySelector('span')!.textContent).toBe(' (Favorite novels…)');
    expect(element.textContent).toBe('Favorites (top) (Favorite novels…)');
  });

  it('separates a saved shelf label and preserves the empty-shelf fallback', () => {
    const fixture = TestBed.createComponent(ShelfLabel);
    fixture.componentRef.setInput('label', 'Favorites (Favorite novels…)');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('strong')!.textContent).toBe('Favorites');
    expect(element.querySelector('span')!.textContent).toBe(' (Favorite novels…)');
    fixture.componentRef.setInput('label', null);
    fixture.componentRef.setInput('fallback', 'No shelf');
    fixture.detectChanges();
    expect(element.textContent).toBe('No shelf');
  });
});
