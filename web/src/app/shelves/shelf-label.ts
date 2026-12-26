import { Shelf } from './shelf.service';

export function shelfLabel(shelf: Pick<Shelf, 'name' | 'description'>): string {
  const description = shelf.description?.trim();
  if (!description) return shelf.name;
  const characters = Array.from(description);
  const preview = characters.slice(0, 15).join('') + (characters.length > 15 ? '…' : '');
  return `${shelf.name} (${preview})`;
}
