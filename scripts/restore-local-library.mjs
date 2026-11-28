// Recovery of the legacy SQLite library into an empty running API database.
// Preview: node scripts/restore-local-library.mjs
// Import:  node scripts/restore-local-library.mjs --apply
import assert from 'node:assert/strict';
import { DatabaseSync, backup } from 'node:sqlite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

const apply = process.argv.includes('--apply');
assert(process.argv.slice(2).every(arg => arg === '--apply'), 'Only --apply is supported.');
const origin = 'http://localhost:5080';
const sourcePath = resolve('backend/MyLibrary.Api/mylibrary.db');
const source = new DatabaseSync(sourcePath, { readOnly: true });
const optional = value => typeof value === 'string' ? value.trim() || null : value ?? null;
const boolean = value => value == null ? null : Boolean(value);
const report = { source: sourcePath, target: origin, startedAt: new Date().toISOString(), shelves: [], books: [] };
let receiptPath;
function recordProgress() {
  writeFileSync(receiptPath, JSON.stringify(report, null, 2));
}
async function request(path, body) {
  const response = await fetch(`${origin}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    // Failed writes are never automatically retried, avoiding duplicate creates.
    throw new Error(`${body === undefined ? 'GET' : 'POST'} ${path}: HTTP ${response.status}: ${(await response.text()).slice(0, 1000)}`);
  }
  return response.json();
}
function payload(row, shelfIds) {
  return {
    sourceBookId: optional(row.SourceBookId),
    title: row.Title.trim(),
    author: row.Author.trim(),
    isbn: optional(row.Isbn)?.replace(/[\s-]/g, '').toUpperCase() ?? null,
    description: optional(row.Description),
    coverUrl: optional(row.CoverUrl),
    format: optional(row.Format),
    authorGender: optional(row.AuthorGender),
    isRead: Boolean(row.IsRead),
    rating: row.Rating,
    isDnf: boolean(row.IsDnf),
    wantToSell: boolean(row.WantToSell),
    bookCost: row.BookCost == null ? null : Number(row.BookCost),
    dateAcquired: row.DateAcquired,
    dateRead: row.DateRead,
    purchaseLocation: optional(row.PurchaseLocation),
    shelfLocation: optional(row.ShelfLocation),
    shelfId: row.ShelfId == null ? null : shelfIds.get(row.ShelfId),
    genres: [...new Map(JSON.parse(row.Genres).map(genre => genre.trim()).filter(Boolean).map(genre => [genre.toLowerCase(), genre])).values()],
    publicationYear: row.PublicationYear,
    publisher: optional(row.Publisher),
    edition: optional(row.EditionName),
    pageCount: row.PageCount,
  };
}
function verifyBook(expected, actual) {
  for (const [field, value] of Object.entries(expected)) {
    assert.deepEqual(actual[field], value, `Saved field differs: ${field}, book ${actual.id}`);
  }
}

try {
  const shelves = source.prepare('SELECT * FROM Shelves ORDER BY Id').all();
  const rows = source.prepare(`
    SELECT o.*, e.SourceBookId, e.Isbn, e.CoverUrl, e.Format,
      e.PublicationYear, e.Publisher, e.EditionName, e.PageCount,
      b.Title, b.Author, b.Description, b.AuthorGender, b.Genres
    FROM OwnedBooks o
    JOIN Editions e ON e.Id = o.EditionId
    JOIN Books b ON b.Id = e.BookId
    ORDER BY o.Id`).all();
  const sourceCount = source.prepare('SELECT COUNT(*) AS count FROM OwnedBooks').get().count;
  assert.equal(rows.length, sourceCount, 'Source has books with missing metadata.');
  assert(rows.length > 0, 'Source library is empty.');
  assert.deepEqual(source.prepare('PRAGMA foreign_key_check').all(), []);
  const shelfIds = new Map(shelves.map(shelf => [shelf.Id, shelf.Id]));
  for (const row of rows) {
    const book = payload(row, shelfIds);
    assert(book.shelfId !== undefined, 'Source book points to a missing shelf.');
    assert(book.isRead || book.rating == null, 'Unread source has a rating the API would discard.');
  }
  const initialBooks = await request('/api/library/books');
  const initialShelves = await request('/api/shelves');
  assert.equal(initialBooks.length, 0, 'Destination contains books; refusing to duplicate or overwrite data.');
  assert.equal(initialShelves.length, 0, 'Destination contains shelves; refusing to duplicate or overwrite data.');
  console.log(`Source: ${rows.length} books, ${shelves.length} shelves. Destination: empty.`);
  if (apply) {
    const directory = resolve('.local-backups', `library-recovery-${new Date().toISOString().replace(/[:.]/g, '-')}`);
    mkdirSync(directory, { recursive: true });
    await backup(source, join(directory, 'original-library.sqlite'));
    writeFileSync(join(directory, 'source-export.json'), JSON.stringify({ shelves, books: rows }, null, 2));
    writeFileSync(join(directory, 'destination-before.json'), JSON.stringify({ books: initialBooks, shelves: initialShelves }, null, 2));
    receiptPath = join(directory, 'import-receipt.json');
    recordProgress();
    console.log(`Recovery backup: ${directory}`);
    for (const shelf of shelves) {
      const expected = { name: shelf.Name.trim(), room: optional(shelf.Room), description: optional(shelf.Description), bookIds: [] };
      const saved = await request('/api/shelves', expected);
      report.shelves.push({ sourceId: shelf.Id, targetId: saved.id });
      recordProgress();
      for (const field of ['name', 'room', 'description']) assert.deepEqual(saved[field], expected[field]);
      shelfIds.set(shelf.Id, saved.id);
    }
    for (const row of rows) {
      const expected = payload(row, shelfIds);
      const saved = await request('/api/library/books', expected);
      report.books.push({ sourceId: row.Id, targetId: saved.id });
      recordProgress();
      verifyBook(expected, saved);
    }
    // Verify fresh database reads, not just the POST responses.
    for (const row of rows) {
      const mapping = report.books.find(book => book.sourceId === row.Id);
      verifyBook(payload(row, shelfIds), await request(`/api/library/books/${mapping.targetId}`));
    }
    const savedBooks = await request('/api/library/books');
    const savedShelves = await request('/api/shelves');
    assert.equal(savedBooks.length, rows.length);
    assert.equal(savedShelves.length, shelves.length);
    for (const mapping of report.shelves) {
      const expectedIds = rows.filter(row => row.ShelfId === mapping.sourceId)
        .map(row => report.books.find(book => book.sourceId === row.Id).targetId).sort();
      assert.deepEqual(savedShelves.find(shelf => shelf.id === mapping.targetId).bookIds.sort(), expectedIds);
    }
    report.completedAt = new Date().toISOString();
    report.verifiedBooks = savedBooks.length;
    report.verifiedShelves = savedShelves.length;
    recordProgress();
    console.log(`Verified ${savedBooks.length} books and ${savedShelves.length} shelves, including all editable fields and memberships.`);
  } else {
    console.log('Preview only. No destination data changed. Pass --apply to import.');
  }
} catch (error) {
  if (receiptPath) {
    report.error = error.message;
    recordProgress();
    console.error(`Stopped. Import receipt: ${receiptPath}`);
  }
  console.error(error.message);
  process.exitCode = 1;
} finally {
  source.close();
}
