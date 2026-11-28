# My Library for Flutter

The Library tab loads saved books from the existing ASP.NET API and PostgreSQL
database. It uses `GET /api/library/books`, `PUT /api/library/books/{id}` for
edits, and `PATCH /api/library/books/{id}/read` to mark a book read. Covers use
the API's saved cover URLs. No sample books are loaded by the app.

The bottom navigation's Add Book icon opens a search page with a title/author/ISBN
search field, a horizontal divider, and an Add Manually button. Search uses the
existing `/api/books` endpoint and requires the backend's Google Books configuration.
Results display cover thumbnails, titles, authors, and publication years, with
a plus icon button that opens the Add Book form with the selected book's details.
Manual entry opens the same form with empty inputs. The form follows the web
field set: cover, title, author/gender, ISBN, Read/DNF, rating, multi-select genres,
shelf, purchase location, format, description, and Advanced Options for publisher,
publication year, edition, and page count. Genre options and pill colors match the
web app, including Paranormal. Shelves come from `/api/shelves`; shelf loading
failures can be retried or the book can be saved without a shelf. Format starts
blank and offers Paperback or Hardcover. Purchase location offers Book of the
Month, Book Loft, Blue Couch, Half Priced Books, and Other; Other saves the required
custom text rather than the word Other. Search metadata prefills applicable fields,
and manual inputs start empty. Add Book submits all form values to
`POST /api/library/books`, then switches to the refreshed Library tab only after
the API confirms success. The bottom navigation stays available in both
flows, and failed saves preserve the entered values.

## Run locally

Start the backend from the repository root using its existing database configuration:

```sh
dotnet run --project backend/MyLibrary.Api --launch-profile http
```

The API needs a valid `ConnectionStrings:Library` in user secrets or the
`ConnectionStrings__Library` environment variable. The Flutter app uses the API;
database credentials stay on the server. `/api/health` checks the server only;
`/api/library/books` must also succeed to confirm database access.

From this directory:

```sh
flutter pub get
flutter run
```

The default API address is `http://10.0.2.2:5080` on the Android emulator and
`http://localhost:5080` on desktop and the iOS simulator. Android debug builds
allow local HTTP. Use HTTPS for release builds.

For a physical device or another server, specify the API's origin:

```sh
flutter run --dart-define=API_BASE_URL=https://your-library-server.example
```

For a physical device using a local server, bind the API to a reachable network
interface and use that computer's LAN address or hostname. Allow local network
access when prompted on iOS. For Flutter web, the default is the page's own
origin; proxy `/api` to the backend (as the Angular frontend does) or configure
the backend's CORS policy for the Flutter web origin when using a separate URL.

Pull down on the list to refresh. Failed loads offer a retry; failed saves keep
the displayed book unchanged. Edits fetch the full record before saving so
metadata outside the mobile form is preserved. Each tab retains its navigation
stack, including edit dialogs, when switching tabs.

## Checks

In debug builds, library failures appear in Android Studio's Run/Debug console
and Logcat (filter for `LibraryApi` or `LibraryPage`), or the terminal running
`flutter run`. Requests log their method, URL, HTTP status when available,
exception, and stack trace. Transport failures show `HTTP no response`.
Request and response bodies are not logged. Tap **Try again** to reproduce a
load failure. HTTP 500 errors need the backend logs for the server-side cause.

```sh
flutter test
flutter analyze
```

Tests use HTTP fixtures; they never modify the actual database.
