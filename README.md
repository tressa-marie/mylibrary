# My Library

An Angular frontend and ASP.NET Core Web API foundation for My Library. The UI
includes a library table, book search, and an Add Book form backed by SQLite.

## Prerequisites

- Node.js 22.23 or newer in the 22.x release line and npm 11 (dependencies installed
  with Node 22.23.2 / npm 11.21.0). See Angular's
  [version compatibility](https://angular.dev/reference/versions) for other supported versions.
- .NET 10 SDK (not just the runtime). `global.json` allows .NET 10 feature-band updates.

## Run locally

Run these commands from the repository root unless a `cd` is shown.

Start the API in one terminal:

```sh
dotnet restore backend/MyLibrary.Api
dotnet run --project backend/MyLibrary.Api --launch-profile http
```

The API listens at **http://localhost:5080**. Open
http://localhost:5080/api/health to see an HTTP 200 JSON response:

```json
{"status":"Healthy","service":"My Library API"}
```

Start Angular in a second terminal:

```sh
cd web
npm ci
npm start
```

Open **http://localhost:4200**. The Library page loads saved books and displays
title, author, genre, read status, rating (out of 5 for read books), and shelf
location. Use **Add a book** to grow your library. Genre and shelf location are
optional fields on the form. Shelf location is a dropdown loaded from saved
shelves, showing shelf names, with a **No shelf** option. Stop either
application with `Ctrl+C` in its terminal.

Search above the library filters to match book titles or authors. Results update
automatically after three characters, ignoring case and outer spaces. Search
works across all pages alongside the genre, read status, and shelf filters.
Clear the search or shorten it below three characters to remove the search filter.

Use the checkbox beside a library title to select the book and highlight its
row. Selections accumulate across pages and stay checked when sorting, filtering,
or changing the page size. The selected count includes books on other pages.
Selection is temporary while the library page is open. The move icon opens a
destination shelf picker for all selected books, including selections on other
pages or hidden by search and filters. The trash icon opens a confirmation popup
with **Yes, I'm sure** and **Cancel**. Successful moves and deletions update the
table and clear the affected selection. Cancelling or a failed request preserves
the selection. Each bulk request is atomic and rejects missing books without
partially moving or deleting the remaining books.
The X beside the trash icon deselects all books, including selections on other
pages or hidden by search and filters.

Click a library row or its title to open `/library/books/{id}`. The detail page
loads the saved copy through `GET /api/library/books/{id}` and shows its stored
metadata and ownership details. Missing values display `-`, and ratings display
only the number. Use **Back to library** to return to the table.
The **Edit Book** button opens `/library/books/{id}/edit` with the saved values
prefilled in the Add Book form. **Save** sends a PUT request and returns to the
updated detail page. Failed saves keep the entered values available for retry.

The edit form also has a red **Delete Book** button beside **Save**. Confirming
with **Yes, I'm sure** deletes that library copy and returns to the library.
**Cancel** closes the popup and preserves the edit form. Failed deletions leave
the form available for retry.

The Add Book form defaults **Date Added** to today's local date. This date is
stored on the owned book and can be changed in either the add or edit form.
Editing keeps the saved date. The `AddOwnedBookDateAdded` database migration
backfills existing books from the UTC date of `CreatedAtUtc`. Apply this migration
to the production database before deploying the updated API; production startup
does not apply migrations automatically.

On **Shelves**, use **Move Shelf** beside **Add Shelf** to move all books from
one shelf to another. Choose different **From** and **To** shelves and submit.
The move updates each source book's shelf assignment and location label, keeps
books already on the destination shelf, and refreshes the shelf counts.

Before adding a new book, the form checks `/api/library/books/duplicates` for
the same title (ignoring case and outer spaces) or ISBN (ignoring spaces and
hyphens). A match opens an "Are you sure?" dialog with the existing book's
details. Cancel preserves the form; Add anyway creates a separate copy.
Successful additions return to `/search` to find the next book.
Editing an existing book skips this new-copy confirmation.

This local setup uses HTTP and does not require a trusted HTTPS certificate.

## How the connection works

### Manual database backups

From the repository root, back up the API's configured PostgreSQL database with:

```powershell
dotnet run --project backend/tools/DatabaseBackup --configuration Backup
```

The tool reads the API's user secrets and environment configuration, exports a
consistent snapshot of all public application tables and EF migration history,
and verifies the SQL by restoring into a temporary schema inside a transaction
that is rolled back. Original application rows are only read. Unexpected tables
or pending migrations stop the tool rather than creating an incomplete backup.

Successful backups are saved under `.local-backups/database-<UTC timestamp>/`
with `library.sql`, a checksum/count manifest, and restore instructions. This
directory is excluded from Git. Copy each successful backup to private cloud
storage or an external drive. Restore into a new empty PostgreSQL database,
then verify its contents before pointing the API at it. Backups contain library
data but exclude credentials, server roles, and Neon branch/project settings.
This command creates a manual backup; no recurring schedule is enabled.

### API requests

The Library page calls `/api/library/books`. The Angular development server forwards `/api/**` requests to
`http://localhost:5080` using `web/proxy.conf.json`. Browser requests stay on
the frontend origin, so no CORS policy is needed for this development setup.

The API uses ASP.NET Core health checks and returns a JSON status. This is a basic
liveness check; it does not test a database or other dependencies. If loading
books fails, the Library page displays an error with a **Try again** button.

The proxy is only active during `npm start` / `ng serve`. Production hosting and
API routing are outside this scaffold's scope.

## Verify

Build both projects and run the frontend tests:

```sh
dotnet build backend/MyLibrary.Api
cd web
npm run build
npm test -- --watch=false
```

With both development servers running, run the live smoke check from the
repository root:

```sh
node scripts/smoke-test.mjs
```

It checks the API directly, confirms Angular serves its application page, and
checks the same API response through Angular's proxy. Component tests cover the
shell, library loading, rows and missing metadata, empty state, failure, and retry.

For a manual failure check, stop the API and reload the Library page. It should
display **Could not load your library**. Restart the API and click **Try again**.

## Layout

```text
backend/MyLibrary.Api/       ASP.NET Core 10 minimal Web API
web/src/app/                Angular 21 shell and routes
web/src/app/core/           HTTP health service
web/src/app/owned-books/    Library table, Add Book form, service, and tests
web/proxy.conf.json         Local API proxy
mobile/                    Placeholder for the mobile application
scripts/smoke-test.mjs      Live web/API smoke check
```

## Troubleshooting

- If the UI cannot connect, confirm the API is running and its health URL works.
- If port 5080 is occupied, change `applicationUrl` in
  `backend/MyLibrary.Api/Properties/launchSettings.json` and the target in
  `web/proxy.conf.json` together, then restart both servers.
- If port 4200 is occupied, use `npm start -- --port 4201`. The smoke check accepts
  `FRONTEND_URL` and `API_URL` environment variables when using different ports.
- After pulling dependency changes, rerun `npm ci` in `web`.
- If npm 10 fails with an `edgesOut` resolver error, use npm 11. You can run
  `npx --yes npm@11.21.0 ci` without changing your globally installed npm.

Authentication, profiles, and production deployment
are intentionally left for future work.

## Book search

Open **Search books** in the navigation (`/search`). Choose all fields, title,
author, or ISBN, enter a term, and submit. Select a title to open additional
details. Searches show up to 20 editions; refine the term or use ISBN to narrow
the results. Missing metadata and covers are explicitly indicated. Google Books
does not consistently provide binding or edition numbers; the UI displays the
available format, publisher, year, and ISBN without guessing a binding.

The API uses a configurable `IBookProvider` adapter, initially Google Books.
Configure `Books:Provider`, `Books:BaseUrl`, and `Books:ApiKey` on the backend.
For local PowerShell, set `$env:Books__ApiKey = 'your-key'` before starting the API.
Keep the key in environment variables or your deployment secret store, never in
frontend configuration or committed settings. Enable the Books API for your
Google project; see the [provider setup documentation](https://developers.google.com/books/docs/v1/using#APIKey).
The base URL defaults to `https://www.googleapis.com/books/v1/`. Changing provider
requires registering another `IBookProvider` adapter, without changing the UI.

- `GET /api/books?query=...&field=all|title|author|isbn` returns `{ books: Book[] }`.
  Terms are trimmed and must contain 1–200 characters; invalid requests return 400.
- `GET /api/books/{id}` returns a My Library `Book`, or 404 if missing.
- `GET /api/books/{id}/cover` proxies an available JPEG cover. The browser accesses
  only My Library URLs, including for images. Untrusted cover hosts are rejected.

`Book` contains `id`, `title`, `subtitle`, `authors`, `publicationYear`, `isbns`,
`format`, `coverUrl`, `publisher`, `description`, `pageCount`, and `language`.
Optional scalars are null and missing lists are empty. IDs are opaque to the UI.
Provider models are private to the adapter. Descriptions are returned as plain
text. Service failures, malformed JSON, and the 10-second provider timeout return
503 Problem Details. The UI also applies a 15-second request timeout and cancels
superseded requests.

Run deterministic API integration checks against a local provider stub:

```sh
dotnet build backend/MyLibrary.Api -o backend/MyLibrary.Api/bin/verification
node scripts/book-api-test.mjs
```

These checks do not require credentials or make external requests. Frontend tests
(`npm test -- --watch=false` in `web`) cover search, details, loading, empty
results, failures/retry, stale requests, and metadata/cover fallbacks. To verify
live provider access, configure your API key and search for a known title, author,
and ISBN; confirm the browser Network panel contains only same-origin API/image
requests.

## Library persistence

The library uses EF Core 10 with SQLite. `Domain/Book` stores the work's title,
author, and description; `Domain/Edition` stores publication details and references
the book; `OwnedBooks/OwnedBook` references an edition and stores read status,
rating, purchase location, and a server-generated ID and UTC creation timestamp.
The search provider's `Books/Book` remains a separate external API model.

There is currently one local library. Authentication and per-user library
isolation are not implemented; these endpoints must be scoped to an authenticated
user before adding multi-user access.

`ConnectionStrings:Library` defaults to `Data Source=mylibrary.db` in the API's
working directory. Override it with `ConnectionStrings__Library` when needed.
Development startup applies pending migrations automatically. The existing
`InitialLibrary` migration creates the initial schema; `NormalizeLibraryBooks`
separates works, editions, and owned copies, preserving existing records. To apply
migrations explicitly (requires the .NET 10 `dotnet-ef` tool):

```powershell
dotnet ef database update --project backend/MyLibrary.Api
```

- `POST /api/library/books` accepts the flat metadata and ownership fields shown
  below. It returns `201 Created`, the saved record (including `id`, `editionId`,
  and `createdAtUtc`), and a `Location` header. Each request creates a new owned
  copy, edition, and book in one transaction; duplicates are allowed.
- `GET /api/library/books` returns an array of lightweight library summaries, or
  `[]` for an empty library. Each summary contains `id`, `title`, `author`,
  `genres`, `isRead`, `rating`, `shelfId`, `shelfLocation`, `authorGender`,
  `isDnf`, `wantToSell`, `bookCost`, `dateAcquired`, `dateRead`, and `pageCount`. The database query
  selects only these fields; descriptions and other detail fields are retrieved
  separately by ID. No Google Books request is made.
- `GET /api/library/books/{id}` returns one saved record, or `404`.
- `PATCH /api/library/books/{id}/read` marks a book read. Send `{}` for Skip,
  preserving its stored rating, or `{ "rating": 4.5 }` to set a rating from 0 to 5.
  It returns the updated book, `400` for an invalid rating, or `404` if missing.
  This action also updates `dateRead` to today; the browser sends its local
  `YYYY-MM-DD` date as `dateRead`, with the API's local today as a fallback when omitted.
  Other fields are preserved. Adding a book or editing its read status never
  automatically sets or replaces its read date. The unread-book icon opens a small rating modal;
  Cancel closes it without sending an update. Successful saves refresh the row
  while preserving table filters and sorting.
- `PUT /api/library/books/{id}` replaces the editable fields of an existing
  record using the same JSON shape and validation as POST. It returns `200` with
  the updated record, `400` with field errors for invalid data, or `404` if the
  library book does not exist. IDs and `createdAtUtc` are preserved. Send the
  complete desired state: omitted optional fields are cleared, author defaults
  to an empty string, and `isRead` defaults to false (clearing rating). `shelfId`
  can assign, move, or unassign a book; it must reference an existing shelf or
  be null. Work, edition, and ownership updates save together in one transaction.
- `/api/owned-books` supports the same operations for the existing frontend.

Library pagination runs in the frontend after filtering and sorting the full
summary array. The default page size is 25, with 10/25/50 choices and first,
previous, next, and last controls. Changing filters, sorting, or page size
returns to page 1. Page changes do not make additional API requests. The header
book count remains the total library size, regardless of filters or page.

Example, with the API running:

```powershell
$book = @{
    title = 'A Wizard of Earthsea'
    author = 'Ursula K. Le Guin'
    format = 'Paperback'
    publicationYear = 1968
    isRead = $true
    rating = 5
    purchaseLocation = 'Local bookshop'
} | ConvertTo-Json
Invoke-RestMethod http://localhost:5080/api/library/books -Method Post -ContentType 'application/json' -Body $book
Invoke-RestMethod http://localhost:5080/api/library/books
```

Only title is required. Optional fields also include `sourceBookId`, `isbn`,
`description`, `coverUrl`, `authorGender`, `publisher`, `edition`, `pageCount`,
`genres` (an array of strings, each up to 100 characters), and `shelfLocation`
(up to 500 characters). Genres are trimmed, blank entries removed, and duplicates
merged without regard to case. Missing genres are returned as `[]`.

Library copies also support these optional tracking fields on POST, PUT, and
list/detail responses (including the `/api/owned-books` aliases):

| Field | JSON value | Meaning |
| --- | --- | --- |
| `isDnf` | boolean or null | Did not finish status. |
| `wantToSell` | boolean or null | Whether you want to sell this copy. |
| `bookCost` | number or null | Nonnegative decimal cost; zero is allowed. |
| `dateAcquired` | `YYYY-MM-DD` string or null | Date the copy was acquired. |
| `dateRead` | `YYYY-MM-DD` string or null | Date the book was read. |

All five default to null for existing books and when omitted on creation.
PUT replaces the full editable state, so omitted or explicitly null tracking
fields are cleared. Dates have no time or timezone; invalid dates and negative
costs return 400. These values are stored independently of `isRead` and `rating`.
The `AddOwnedBookTrackingFields` migration adds nullable columns and is applied
automatically on Development startup.

Add Book and Edit Book show mutually exclusive Read and Did not finish checkboxes.
Read saves `isRead: true, isDnf: false`; Did not finish saves both flags as true;
leaving both unchecked saves both flags as false. The Stats reading chart counts
DNF books separately from Read and Unread, so each copy appears in one category.
Other tracking fields are preserved when editing, even though their form inputs
are not yet available.

`AddGenreAndShelfLocation` adds nullable fields so existing books remain compatible.
`AddBookGenres` converts an existing genre into a one-item array and missing
genres into empty arrays. Add Book and Edit Book use a multi-select genre dropdown
with alphabetized options from the pill-color list, including Paranormal.
Selected genres appear as colored pills. Existing genres outside the preset list
remain available when editing saved books. Genre lists appear in the library table and book details, and
the library genre filter matches any genre assigned to a book.
Strings are trimmed, ISBN separators are removed, and unread books have no rating.
Invalid input returns `400` with field errors: rating must be 0–5, year and page
count cannot be negative, and ISBN must contain 10 or 13 valid characters. Covers
can use `/api/books/{sourceBookId}/cover` or an uploaded JPEG thumbnail stored with
the edition. On the Add/Edit page, hover over the cover to remove or replace it.
Uploads accept JPEG, PNG, WebP, or GIF files up to 10 MB and are center-cropped to
320 × 480 JPEGs, displayed in a fixed 160 × 240 cover frame. Cover changes are
persisted with Add Book/Save; the API limits uploaded thumbnails to 512 KB.
No Google Books key is needed to add or
list library records.

Run persistence/API checks and migration preservation checks with temporary databases:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File backend/tests/OwnedBooks.Smoke.ps1
node scripts/library-migration-test.mjs
```

## Shelves API

Shelves are stored in SQLite with `id`, `name`, `room`, and `description`.
Responses also include `bookIds`, derived from the saved library copies assigned
to the shelf. A book can belong to one shelf or have no shelf. These use library
copy IDs (`OwnedBook.Id`), rather than Google Books, work, or edition IDs.
Shelves currently belong to the single local library; per-user isolation awaits
authentication. Click the profile picture and choose **Manage Shelves** (`/shelves`) to see saved
shelves and book counts. **Add Shelf** opens a modal with name, room, and
description fields. It closes automatically after a successful save and refreshes
the list; failed saves keep the form entries available for retry.

| Method | Endpoint | Behavior |
| --- | --- | --- |
| POST | `/api/shelves` | Create a shelf; returns `201`, the shelf, and its `Location`. |
| GET | `/api/shelves` | List shelves ordered by name, including `bookIds`; empty list is `[]`. |
| GET | `/api/shelves/{id}` | Get one shelf, or `404` if missing. |
| PUT | `/api/shelves/{id}` | Replace shelf details and book assignments; returns the updated shelf, or `404`. |
| DELETE | `/api/shelves/{id}` | Delete a shelf and unassign its books; returns `204`, or `404` if missing. |

POST and PUT accept the same JSON shape (the server generates `id`):

```json
{
  "name": "Favorites",
  "room": "Study",
  "description": "Books to reread",
  "bookIds": []
}
```

Name is required (1–200 characters after trimming). Room (up to 200 characters)
and description (up to 2000 characters) are optional; blank values become null.
`bookIds` defaults to an empty array and accepts up to 1000 distinct existing
library book IDs. Invalid fields or unknown book IDs return `400` with field
errors without applying changes. PUT replaces the entire membership list:
omitting `bookIds` or providing `[]` clears the shelf. Assigning an existing
book to a different shelf moves it; books are never duplicated or deleted.

`POST /api/library/books` and its `/api/owned-books` alias also accept an optional
`shelfId`; it must identify an existing shelf. Book responses include `shelfId`,
which becomes null when that shelf is deleted. The legacy `shelfLocation` string
is preserved separately for compatibility; creating or renaming shelves does
not reinterpret or overwrite existing free-text locations.
The Add Book dropdown sends the selected `shelfId` and a snapshot of its name
and room as `shelfLocation` for the existing library table and details page.

Development startup applies the `AddShelves` migration. To verify shelf CRUD,
membership changes, persistence, and safe deletion using a temporary database:

```powershell
dotnet build backend/MyLibrary.Api --configuration Verification
node backend/tests/shelves-api-test.mjs
```

## Goals API

The library can have only one goal of each type, regardless of date range.
Selecting an existing type shows an error and blocks Next. The API returns
`409 Conflict` with a `goalType` field error for duplicate creation, including
concurrent requests. The `UniqueGoalTypes` migration adds a unique database index.
Delete the existing goal to create a new one of that type. Existing duplicate
goals must be resolved before applying this migration; it never deletes goals automatically.

The Goals page displays a Chart.js progress card for each saved goal. Books and
Pages count finished, non-DNF books with a `dateRead` within the goal's inclusive
date range; Pages sums their known page counts. Book Buying Limit counts library
copies with a `dateAcquired` in that range. Undated copies do not contribute to
these dated goals. Library Read Percentage uses the whole saved library and
counts both Read and DNF as read, counting each copy once. Its bar and overlaid
label show the current read percentage directly. The target percentage appears
at the top right and is marked by a red line on the bar.
Buying-limit bars turn red strictly above 80% of the limit. Bars cap their visual
fill at 100%, while counts and percentage labels can show exceeded targets.
Progress currently uses saved library records.

Use the edit icon to the right of a goal's title to edit completed count, target,
and start/end dates. Goal type is fixed after creation, including through the API.
Manual progress is saved as nullable `completedCount`; null uses calculated library
progress, and zero is an explicit manual override. Counts must be nonnegative
whole numbers; read-percentage overrides can have decimals between 0 and 100.
The edit modal's **Use calculated library progress** option clears the override.
Permanent deletion requires confirmation in the modal and removes the goal.
`AddGoalCompletedCount` adds the nullable column while preserving existing goals.

Goals are persisted in PostgreSQL with a server-generated `id`, date-only
`startDate` and `endDate`, `goalType`, an integer target `num`, and the boolean
`includeNonLibraryBooks`.

| Method | Endpoint | Behavior |
| --- | --- | --- |
| POST | `/api/goals` | Create; returns `201`, the goal, and its `Location`. |
| GET | `/api/goals` | List goals ordered by start date and ID; an empty list is `[]`. |
| GET | `/api/goals/{id}` | Retrieve one goal, or `404`. |
| PUT | `/api/goals/{id}` | Replace all editable fields, preserving ID; returns `200`, or `404`. |
| DELETE | `/api/goals/{id}` | Delete; returns `204`, or `404`. |

POST and PUT require all four fields:

```json
{
  "startDate": "2026-01-01",
  "endDate": "2026-12-31",
  "goalType": "BookCount",
  "num": 24,
  "includeNonLibraryBooks": false
}
```

Goal types are `BookCount`, `PageCount`, `BuyBookCount`, and
`ReadBookPercentage`. End date must be on or after start date. `num` must be
a nonnegative integer; percentage targets must be between 0 and 100 inclusive.
Missing or invalid fields return `400`; invalid updates do not change saved goals.
`includeNonLibraryBooks` is optional and defaults to `false` for existing goals
and when omitted on POST or PUT. Set it to `true` on `BookCount` or `PageCount`
goals to include books outside the library. Enabling it for `BuyBookCount` or
`ReadBookPercentage` returns `400`, including when changing an existing goal's type.
`AddGoalIncludeNonLibraryBooks` adds the column and a database constraint for this rule.
`completedCount` is optional; omitting it or sending null on PUT restores
calculated progress. A PUT with a different `goalType` returns `400` without
changing the goal.
The `AddGoals` EF migration creates the table and database constraints.
Development startup applies it automatically; for other environments run
`dotnet ef database update --project backend/MyLibrary.Api` with the intended
`ConnectionStrings__Library` configured.

Run the backend integration checks against PostgreSQL:

```powershell
$env:GoalsTest__ConnectionString = 'Host=localhost;Database=mylibrary_test;Username=postgres;Password=...'
dotnet run --project backend/tests/Goals.ApiTests --configuration Verification
```

The harness creates a unique temporary schema, applies migrations, verifies CRUD,
validation and persistence, then removes only that schema. The database role
must have permission to create schemas. If the test connection is omitted, it
uses `ConnectionStrings:Library` from environment variables or the API's user secrets.
To run request validation alone without a database:
`dotnet run --project backend/tests/Goals.ApiTests --configuration Verification -- --validation-only`.
