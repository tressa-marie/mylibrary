export class OwnedBook {
  dateAdded = (() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  })();
  title = '';
  description = '';
  coverUrl: string | null = null;
  author = '';
  isbn = '';
  format = '';
  authorGender = '';
  rating: number | null = null;
  purchaseLocation = '';
  shelfId: string | null = null;
  genres: string[] = [];
  publicationYear: number | null = null;
  publisher = '';
  edition = '';
  pageCount: number | null = null;
}
