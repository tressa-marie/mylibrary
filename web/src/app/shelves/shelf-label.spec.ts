import { shelfLabel } from './shelf-label';

describe('shelfLabel', () => {
  it('uses the description instead of the room and truncates only after 15 characters', () => {
    expect(shelfLabel({ name: 'Favorites', description: null })).toBe('Favorites');
    expect(shelfLabel({ name: 'Favorites', description: '   ' })).toBe('Favorites');
    expect(shelfLabel({ name: 'Favorites', description: ' Short ' })).toBe('Favorites (Short)');
    expect(shelfLabel({ name: 'Favorites', description: 'Favorite novels' })).toBe(
      'Favorites (Favorite novels)',
    );
    expect(shelfLabel({ name: 'Favorites', description: 'Favorite novels and more' })).toBe(
      'Favorites (Favorite novels…)',
    );
    expect(shelfLabel({ name: 'Favorites', description: '📚'.repeat(16) })).toBe(
      `Favorites (${'📚'.repeat(15)}…)`,
    );
  });
});
