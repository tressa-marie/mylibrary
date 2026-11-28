import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:my_library/add_book_page.dart';
import 'package:my_library/book_draft.dart';
import 'package:my_library/library_api.dart';

void main() {
  final baseUri = Uri.parse('http://localhost:5080/');
  final posts = <Map<String, dynamic>>[];
  late LibraryApi api;

  setUp(() {
    posts.clear();
    api = LibraryApi(
      baseUri: baseUri,
      client: MockClient((request) async {
        if (request.url.path == '/api/shelves') {
          return http.Response(
            jsonEncode([
              {'id': 'study', 'name': 'Study shelf', 'room': null},
              {'id': 'favorites', 'name': 'Favorites', 'room': 'Study'},
            ]),
            200,
          );
        }
        expect(request.method, 'POST');
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        posts.add(body);
        return http.Response(jsonEncode({...body, 'id': 'new-book'}), 201);
      }),
    );
  });
  tearDown(() => api.close());

  Future<void> open(WidgetTester tester, {CatalogBook? source}) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => Scaffold(
                    body: AddBookPage(api: api, source: source),
                  ),
                ),
              ),
              child: const Text('Open form'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open form'));
    await tester.pumpAndSettle();
  }

  Finder field(String name) => find.byKey(ValueKey('book-$name'));
  Future<void> reveal(WidgetTester tester, String name) async {
    FocusManager.instance.primaryFocus?.unfocus();
    tester
        .state<ScrollableState>(find.byType(Scrollable).first)
        .position
        .jumpTo(0);
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      field(name),
      200,
      maxScrolls: 40,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();
  }

  Future<void> enter(WidgetTester tester, String name, String text) async {
    await reveal(tester, name);
    await tester.enterText(field(name), text);
    await tester.pumpAndSettle();
  }

  Future<void> choose(WidgetTester tester, String name, String option) async {
    await reveal(tester, name);
    await tester.tap(field(name));
    await tester.pumpAndSettle();
    await tester.tap(find.text(option).last);
    await tester.pumpAndSettle();
  }

  Future<void> submit(WidgetTester tester) async {
    await reveal(tester, 'submit');
    await tester.tap(field('submit'));
    await tester.pumpAndSettle();
  }

  Future<void> advanced(WidgetTester tester) async {
    await reveal(tester, 'advanced');
    await tester.tap(find.text('Advanced Options'));
    await tester.pumpAndSettle();
  }

  testWidgets(
    'Search values prefill all metadata fields while format and gender start blank',
    (tester) async {
      final source = CatalogBook({
        'id': 'volume',
        'title': 'The Hobbit',
        'authors': ['J. R. R. Tolkien'],
        'isbns': ['9781784702861'],
        'description': 'A description',
        'publisher': 'Publisher',
        'publicationYear': 1937,
        'pageCount': 310,
        'format': 'eBook',
      }, baseUri);
      await open(tester, source: source);
      expect(
        tester.widget<TextFormField>(field('title')).controller!.text,
        'The Hobbit',
      );
      expect(
        tester.widget<TextFormField>(field('author')).controller!.text,
        'J. R. R. Tolkien',
      );
      expect(
        tester.widget<TextFormField>(field('isbn')).controller!.text,
        '9781784702861',
      );
      expect(
        tester.getTopLeft(field('cover')).dx,
        lessThan(tester.getTopLeft(field('title')).dx),
      );
      expect(
        tester
            .widget<DropdownButtonFormField<String>>(field('authorGender'))
            .initialValue,
        isNull,
      );
      await reveal(tester, 'format');
      expect(
        tester
            .widget<DropdownButtonFormField<String>>(field('format'))
            .initialValue,
        isNull,
      );
      await reveal(tester, 'description');
      expect(
        tester.widget<TextFormField>(field('description')).controller!.text,
        'A description',
      );
      await advanced(tester);
      for (final entry in {
        'publisher': 'Publisher',
        'publicationYear': '1937',
        'pageCount': '310',
      }.entries) {
        await reveal(tester, entry.key);
        expect(
          tester.widget<TextFormField>(field(entry.key)).controller!.text,
          entry.value,
        );
      }
      expect(posts, isEmpty);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Manual form includes all web fields with empty text inputs', (
    tester,
  ) async {
    await open(tester);
    await advanced(tester);
    for (final name in [
      'title',
      'author',
      'isbn',
      'rating',
      'description',
      'publisher',
      'publicationYear',
      'edition',
      'pageCount',
    ]) {
      await reveal(tester, name);
      expect(
        tester.widget<TextFormField>(field(name)).controller!.text,
        isEmpty,
        reason: name,
      );
    }
    for (final name in [
      'authorGender',
      'genres',
      'shelf',
      'purchaseChoice',
      'format',
      'read',
      'dnf',
      'submit',
    ]) {
      await reveal(tester, name);
      expect(field(name), findsOneWidget);
    }
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'All form selections and edited metadata are persisted in the request',
    (tester) async {
      await open(
        tester,
        source: CatalogBook({
          'id': 'volume',
          'title': 'Original',
          'authors': ['Original author'],
          'isbns': ['9781784702861'],
          'description': 'Source description',
          'publisher': 'Original publisher',
          'publicationYear': 2000,
          'pageCount': 300,
        }, baseUri),
      );
      await enter(tester, 'title', ' Edited title ');
      await enter(tester, 'author', ' New Author ');
      await choose(tester, 'authorGender', 'Non-Binary');
      await enter(tester, 'isbn', '978-1784702861');
      await reveal(tester, 'read');
      await tester.tap(field('read'));
      await tester.pumpAndSettle();
      await tester.tap(field('dnf'));
      await tester.pumpAndSettle();
      expect(tester.widget<CheckboxListTile>(field('read')).value, isFalse);
      expect(tester.widget<CheckboxListTile>(field('dnf')).value, isTrue);
      await tester.tap(field('read'));
      await tester.pumpAndSettle();
      expect(tester.widget<CheckboxListTile>(field('dnf')).value, isFalse);
      await enter(tester, 'rating', '4.25');
      await reveal(tester, 'genres');
      await tester.tap(field('genres'));
      await tester.pumpAndSettle();
      for (final genre in ['Fantasy', 'Paranormal']) {
        final option = find.descendant(
          of: find.byType(AlertDialog),
          matching: find.text(genre),
        );
        await tester.scrollUntilVisible(
          option,
          120,
          scrollable: find
              .descendant(
                of: find.byType(AlertDialog),
                matching: find.byType(Scrollable),
              )
              .first,
        );
        await tester.tap(option);
        await tester.pumpAndSettle();
      }
      await tester.tap(find.text('Done'));
      await tester.pumpAndSettle();
      await choose(tester, 'shelf', 'Favorites');
      await choose(tester, 'purchaseChoice', 'Other');
      await enter(tester, 'purchaseLocation', ' Local sale ');
      await choose(tester, 'format', 'Hardcover');
      await enter(tester, 'description', '');
      await advanced(tester);
      await enter(tester, 'publisher', ' New publisher ');
      await enter(tester, 'publicationYear', '2021');
      await enter(tester, 'edition', ' First edition ');
      await enter(tester, 'pageCount', '400');
      await submit(tester);
      expect(posts, hasLength(1));
      expect(posts.single, {
        'sourceBookId': 'volume',
        'coverUrl': null,
        'title': 'Edited title',
        'author': 'New Author',
        'isbn': '9781784702861',
        'authorGender': 'non-binary',
        'isRead': true,
        'isDnf': false,
        'rating': 4.25,
        'genres': ['Fantasy', 'Paranormal'],
        'shelfId': 'favorites',
        'shelfLocation': 'Favorites (Study)',
        'purchaseLocation': 'Local sale',
        'format': 'Hardcover',
        'description': null,
        'publisher': 'New publisher',
        'publicationYear': 2021,
        'edition': 'First edition',
        'pageCount': 400,
      });
      expect(find.text('Open form'), findsOneWidget);
      expect(api.booksChanged.value, 1);
    },
  );

  testWidgets(
    'Invalid custom locations and numeric values block saving; unread ratings are cleared',
    (tester) async {
      await open(tester);
      await enter(tester, 'title', 'Manual title');
      await choose(tester, 'purchaseChoice', 'Other');
      await enter(tester, 'purchaseLocation', '   ');
      await reveal(tester, 'read');
      await tester.tap(field('read'));
      await tester.pumpAndSettle();
      await enter(tester, 'rating', '6');
      await advanced(tester);
      await enter(tester, 'publicationYear', '-1');
      await enter(tester, 'pageCount', '1.5');
      await submit(tester);
      expect(posts, isEmpty);
      await enter(tester, 'publicationYear', '2020');
      await enter(tester, 'pageCount', '250');
      await reveal(tester, 'read');
      await tester.tap(field('read'));
      await tester.pumpAndSettle();
      await submit(tester);
      expect(
        posts,
        isEmpty,
        reason: 'Other still requires a nonblank custom location.',
      );
      await choose(tester, 'purchaseChoice', 'Book of the Month');
      await submit(tester);
      expect(posts.single['purchaseLocation'], 'Book of the Month');
      expect(posts.single['rating'], isNull);
      expect(posts.single['isRead'], isFalse);
      expect(posts.single['isDnf'], isFalse);
    },
  );

  testWidgets('Narrow phones with larger text keep the form usable', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 900);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = 1.5;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await open(tester);
    await advanced(tester);
    for (final name in [
      'title',
      'authorGender',
      'rating',
      'shelf',
      'purchaseChoice',
      'format',
      'pageCount',
      'submit',
    ]) {
      await reveal(tester, name);
      expect(tester.takeException(), isNull, reason: name);
    }
  });

  test('Draft keeps DNF flags, null read dates, and clears unread ratings', () {
    final draft = BookDraft()
      ..title = 'Book'
      ..isRead = true
      ..isDnf = true
      ..rating = 3;
    expect(draft.toJson()['isDnf'], isTrue);
    expect(draft.toJson()['rating'], 3);
    expect(draft.toJson().containsKey('dateRead'), isFalse);
    draft.isRead = false;
    draft.isDnf = false;
    expect(draft.toJson()['rating'], isNull);
  });
}
