import { Directive, ElementRef, HostListener, inject, OnDestroy } from '@angular/core';
import { OverlayContainer } from '@angular/cdk/overlay';

// Keep Material dropdown panels in the native dialog's top layer.
@Directive({ selector: 'dialog[appDialogOverlays]' })
export class DialogOverlays implements OnDestroy {
  private readonly dialog = inject<ElementRef<HTMLDialogElement>>(ElementRef);
  private readonly overlays = inject(OverlayContainer);
  private previousParent: HTMLElement | null = null;

  @HostListener('focusin')
  @HostListener('click')
  protected attach() {
    if (!this.dialog.nativeElement.open) return;
    const container = this.overlays.getContainerElement();
    if (container.parentElement === this.dialog.nativeElement) return;
    this.previousParent = container.parentElement;
    this.dialog.nativeElement.appendChild(container);
  }

  @HostListener('close')
  ngOnDestroy() {
    const container = this.overlays.getContainerElement();
    if (container.parentElement === this.dialog.nativeElement && this.previousParent)
      this.previousParent.appendChild(container);
    this.previousParent = null;
  }
}
