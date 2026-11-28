import 'dart:convert';
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:my_library/library_api.dart';
import 'package:my_library/main.dart';

void main() {
  Future<void> openSearch(WidgetTester tester, LibraryApi api) async {
    addTearDown(api.close);
    await tester.pumpWidget(MyApp(libraryApi: api));
    await tester.pumpAndSettle();
    await tester.tap(
      find.descendant(
        of: find.byType(NavigationBar),
        matching: find.byIcon(Icons.add),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets(
    'Add icon opens search above a divider and Add Manually; empty searches stay local',
    (tester) async {
      var searches = 0;
      final api = LibraryApi(
        client: MockClient((request) async {
          if (request.url.path == '/api/books') searches++;
          return http.Response('[]', 200);
        }),
      );
      await openSearch(tester, api);
      expect(find.text('Search for a book'), findsOneWidget);
      expect(
        tester.getTopLeft(find.text('Search')).dy,
        lessThan(tester.getTopLeft(find.byType(Divider)).dy),
      );
      expect(
        tester.getTopLeft(find.byType(Divider)).dy,
        lessThan(tester.getTopLeft(find.text('Add Manually')).dy),
      );
      await tester.tap(find.text('Search'));
      await tester.pumpAndSettle();
      expect(find.text('Enter a title, author, or ISBN.'), findsOneWidget);
      expect(searches, 0);
      expect(find.byType(NavigationBar), findsOneWidget);
    },
  );

  testWidgets(
    'Result plus opens prefilled details and manual entry starts empty',
    (tester) async {
      final api = LibraryApi(
        client: MockClient((request) async {
          if (request.url.path == '/api/books') {
            expect(request.url.queryParameters, {
              'query': 'The Hobbit',
              'field': 'all',
            });
            return http.Response(
              jsonEncode({
                'books': [
                  {
                    'id': 'volume',
                    'title': 'The Hobbit',
                    'authors': ['J. R. R. Tolkien'],
                    'isbns': ['123456789X', '9781784702861'],
                    'coverUrl': null,
                    'publicationYear': 1937,
                  },
                ],
              }),
              200,
            );
          }
          return http.Response('[]', 200);
        }),
      );
      await openSearch(tester, api);
      await tester.enterText(find.byType(TextFormField), '  The Hobbit  ');
      await tester.tap(find.text('Search'));
      await tester.pumpAndSettle();
      expect(find.text('The Hobbit'), findsOneWidget);
      expect(find.text('J. R. R. Tolkien'), findsOneWidget);
      expect(find.text('1937'), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(ListTile),
          matching: find.byIcon(Icons.menu_book_outlined),
        ),
        findsOneWidget,
      );
      await tester.tap(find.byTooltip('Add The Hobbit'));
      await tester.pumpAndSettle();
      for (final entry in {
        'title': 'The Hobbit',
        'author': 'J. R. R. Tolkien',
        'isbn': '9781784702861',
      }.entries) {
        expect(
          tester
              .widget<TextFormField>(find.byKey(ValueKey('book-${entry.key}')))
              .controller!
              .text,
          entry.value,
        );
      }
      expect(find.byType(NavigationBar), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('Search for a book'), findsOneWidget);
      await tester.tap(find.text('Add Manually'));
      await tester.pumpAndSettle();
      final manualFields = tester
          .widgetList<TextFormField>(find.byType(TextFormField))
          .toList();
      expect(manualFields.length, greaterThanOrEqualTo(3));
      for (final field in manualFields) {
        expect(field.controller!.text, isEmpty);
      }
      expect(find.byType(NavigationBar), findsOneWidget);
    },
  );

  testWidgets(
    'Provider errors leave manual entry available and manual saves refresh the library',
    (tester) async {
      final books = <Map<String, dynamic>>[];
      var failSave = true;
      final api = LibraryApi(
        client: MockClient((request) async {
          if (request.url.path == '/api/books') {
            return http.Response('Unavailable', 503);
          }
          if (request.method == 'POST') {
            if (failSave) return http.Response('Unavailable', 503);
            final body = jsonDecode(request.body) as Map<String, dynamic>;
            expect(body['title'], 'Manual book');
            expect(body['sourceBookId'], isNull);
            final saved = {...body, 'id': 'saved-manual'};
            books.add(saved);
            return http.Response(jsonEncode(saved), 201);
          }
          return http.Response(jsonEncode(books), 200);
        }),
      );
      await openSearch(tester, api);
      await tester.enterText(find.byType(TextFormField), 'Unavailable book');
      await tester.tap(find.text('Search'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Books could not be loaded'), findsOneWidget);
      await tester.tap(find.text('Add Manually'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextFormField).first, 'Manual book');
      FocusManager.instance.primaryFocus?.unfocus();
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const ValueKey('book-submit')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('book-submit')));
      await tester.pumpAndSettle();
      expect(
        find.textContaining('Your entries are still here'),
        findsOneWidget,
      );
      expect(
        tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex,
        2,
      );
      expect(
        tester
            .widget<TextFormField>(find.byKey(const ValueKey('book-title')))
            .controller!
            .text,
        'Manual book',
      );
      failSave = false;
      await tester.ensureVisible(find.byKey(const ValueKey('book-submit')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('book-submit')));
      await tester.pumpAndSettle();
      expect(
        tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex,
        0,
      );
      expect(find.widgetWithText(AppBar, 'Library'), findsOneWidget);
      expect(find.text('Manual book'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'A searched book is submitted once and redirects only after API success',
    (tester) async {
      final response = Completer<http.Response>();
      final books = <Map<String, dynamic>>[];
      var writes = 0;
      Map<String, dynamic>? submitted;
      final api = LibraryApi(
        client: MockClient((request) async {
          if (request.url.path == '/api/books') {
            return http.Response(
              jsonEncode({
                'books': [
                  {
                    'id': 'volume',
                    'title': 'Selected book',
                    'authors': ['Selected author'],
                    'isbns': ['9781784702861'],
                  },
                ],
              }),
              200,
            );
          }
          if (request.method == 'POST') {
            expect(request.url.path, '/api/library/books');
            writes++;
            submitted = jsonDecode(request.body) as Map<String, dynamic>;
            return response.future;
          }
          return http.Response(
            jsonEncode(request.url.path == '/api/shelves' ? [] : books),
            200,
          );
        }),
      );
      await openSearch(tester, api);
      await tester.enterText(find.byType(TextFormField), 'Selected book');
      await tester.tap(find.text('Search'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Add Selected book'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byKey(const ValueKey('book-submit')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('book-submit')));
      await tester.pumpAndSettle();
      expect(writes, 1);
      expect(submitted!['sourceBookId'], 'volume');
      expect(submitted!['title'], 'Selected book');
      expect(submitted!['isbn'], '9781784702861');
      expect(
        tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex,
        2,
      );
      expect(
        tester
            .widget<FilledButton>(find.byKey(const ValueKey('book-submit')))
            .onPressed,
        isNull,
      );
      final saved = {...submitted!, 'id': 'new-copy'};
      books.add(saved);
      response.complete(http.Response(jsonEncode(saved), 201));
      await tester.pumpAndSettle();
      expect(
        tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex,
        0,
      );
      expect(find.widgetWithText(AppBar, 'Library'), findsOneWidget);
      expect(find.text('Selected book'), findsOneWidget);
      expect(find.byKey(const ValueKey('book-submit')), findsNothing);
      expect(writes, 1);
      expect(tester.takeException(), isNull);
    },
  );

  test('Adding a search result keeps its source metadata and uses an absolute cover for display', () async {
    final baseUri = Uri.parse('http://localhost:5080/');
    final source = CatalogBook({
      'id': 'volume',
      'title': 'Source title',
      'authors': ['Author'],
      'isbns': ['9781784702861'],
      'coverUrl': '/api/books/volume/cover',
      'description': 'Description',
      'publisher': 'Publisher',
      'publicationYear': 2020,
      'pageCount': 300,
    }, baseUri);
    final api = LibraryApi(
      baseUri: baseUri,
      client: MockClient((request) async {
        expect(request.method, 'POST');
        expect(request.url.path, '/api/library/books');
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body, containsPair('sourceBookId', 'volume'));
        expect(body, containsPair('coverUrl', '/api/books/volume/cover'));
        expect(body, containsPair('pageCount', 300));
        expect(body, containsPair('format', null));
        expect(body, containsPair('isbn', '9781784702861'));
        return http.Response(jsonEncode({...body, 'id': 'saved'}), 201);
      }),
    );
    addTearDown(api.close);
    expect(source.coverUrl, 'http://localhost:5080/api/books/volume/cover');
    final saved = await api.addBook(
      title: source.title,
      author: source.author,
      isbn: '978-1784702861',
      source: source,
    );
    expect(saved.title, 'Source title');
    expect(api.booksChanged.value, 1);
  });
}
