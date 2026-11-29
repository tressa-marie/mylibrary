import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';

import 'package:my_library/main.dart';
import 'package:my_library/library_page.dart';
import 'package:my_library/library_api.dart';

Future<void> scrollLibraryTo(WidgetTester tester, Finder finder) async {
  await tester.scrollUntilVisible(
    finder,
    150,
    scrollable: find
        .descendant(
          of: find.byType(ListView),
          matching: find.byType(Scrollable),
        )
        .first,
  );
  await tester.pumpAndSettle();
}

MyApp testApp() {
  final records = <String, Map<String, dynamic>>{
    '1': {
      'id': '1',
      'title': 'Pride and Prejudice',
      'author': 'Jane Austen',
      'genres': ['Classics', 'Romance'],
      'isRead': true,
      'rating': 4.5,
    },
    '2': {
      'id': '2',
      'title': 'The Hobbit',
      'author': 'J. R. R. Tolkien',
      'genres': ['Fantasy', 'Adventure'],
      'isRead': false,
      'rating': null,
    },
    '3': {
      'id': '3',
      'title': 'A Room of One’s Own',
      'author': 'Virginia Woolf',
      'genres': ['Essays', 'Classics'],
      'isRead': true,
      'rating': 4,
    },
  };
  final api = LibraryApi(
    client: MockClient((request) async {
      if (request.url.path == '/api/library/books') {
        return http.Response(
          jsonEncode(records.values.toList()),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      }
      final id = request.url.pathSegments[3];
      if (request.method == 'PATCH') records[id]!['isRead'] = true;
      if (request.method == 'PUT') {
        records[id] = jsonDecode(request.body) as Map<String, dynamic>;
      }
      return http.Response(jsonEncode(records[id]), 200);
    }),
  );
  addTearDown(api.close);
  return MyApp(libraryApi: api);
}

void main() {
  testWidgets('Title sorting ignores leading articles as whole words', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(800, 2000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    const titles = [
      "A Cat's Crime",
      'an Eagle',
      'THE Bear',
      'Another Story',
      'Theater Stories',
      'Apple Orchard',
    ];
    const ascending = [
      'Another Story',
      'Apple Orchard',
      'THE Bear',
      "A Cat's Crime",
      'an Eagle',
      'Theater Stories',
    ];
    final api = LibraryApi(
      client: MockClient(
        (request) async => http.Response(
          jsonEncode([
            for (var i = 0; i < titles.length; i++)
              {'id': '$i', 'title': titles[i], 'author': 'Author'},
          ]),
          200,
        ),
      ),
    );
    addTearDown(api.close);
    await tester.pumpWidget(MyApp(libraryApi: api));
    await tester.pumpAndSettle();
    List<String> displayedTitles() => tester
        .widgetList<IconButton>(find.byType(IconButton))
        .where((button) => button.tooltip?.startsWith('Edit ') ?? false)
        .map((button) => button.tooltip!.substring(5))
        .toList();
    expect(displayedTitles(), ascending);
    await tester.tap(find.widgetWithText(FilledButton, 'Title'));
    await tester.pumpAndSettle();
    expect(displayedTitles(), ascending.reversed.toList());
    expect(tester.takeException(), isNull);
  });

  testWidgets('Sort buttons select ascending and toggle direction', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(800, 1200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final api = LibraryApi(
      client: MockClient(
        (request) async => http.Response(
          jsonEncode([
            {'id': '1', 'title': 'Zebra book', 'author': 'Beta'},
            {'id': '2', 'title': 'apple book', 'author': 'Zulu', 'rating': 5},
            {'id': '3', 'title': 'Mango book', 'author': 'Alpha', 'rating': 2},
          ]),
          200,
        ),
      ),
    );
    addTearDown(api.close);
    await tester.pumpWidget(MyApp(libraryApi: api));
    await tester.pumpAndSettle();

    void expectOrder(List<String> titles, String selected, bool ascending) {
      final edits = tester
          .widgetList<IconButton>(find.byType(IconButton))
          .where((button) => button.tooltip?.startsWith('Edit ') ?? false)
          .map((button) => button.tooltip!.substring(5))
          .toList();
      expect(edits, titles);
      final arrow = ascending ? Icons.arrow_upward : Icons.arrow_downward;
      expect(find.byIcon(arrow), findsOneWidget);
      expect(
        find.descendant(
          of: find.widgetWithText(FilledButton, selected),
          matching: find.byIcon(arrow),
        ),
        findsOneWidget,
      );
      expect(
        find.byIcon(ascending ? Icons.arrow_downward : Icons.arrow_upward),
        findsNothing,
      );
    }

    Future<void> tapSort(String label) async {
      await tester.tap(find.widgetWithText(FilledButton, label));
      await tester.pumpAndSettle();
    }

    expectOrder(['apple book', 'Mango book', 'Zebra book'], 'Title', true);
    await tapSort('Title');
    expectOrder(['Zebra book', 'Mango book', 'apple book'], 'Title', false);
    await tapSort('Title');
    expectOrder(['apple book', 'Mango book', 'Zebra book'], 'Title', true);
    await tapSort('Author');
    expectOrder(['Mango book', 'Zebra book', 'apple book'], 'Author', true);
    await tapSort('Author');
    expectOrder(['apple book', 'Zebra book', 'Mango book'], 'Author', false);
    await tapSort('Rating');
    expectOrder(['Mango book', 'apple book', 'Zebra book'], 'Rating', true);
    await tapSort('Rating');
    expectOrder(['apple book', 'Mango book', 'Zebra book'], 'Rating', false);
    await tapSort('Rating');
    expectOrder(['Mango book', 'apple book', 'Zebra book'], 'Rating', true);
    await tester.enterText(
      find.byKey(const ValueKey('library-search')),
      'apple',
    );
    await tester.pumpAndSettle();
    expectOrder(['apple book'], 'Rating', true);
    await tester.enterText(find.byKey(const ValueKey('library-search')), '');
    await tester.pumpAndSettle();
    expectOrder(['Mango book', 'apple book', 'Zebra book'], 'Rating', true);
    await tapSort('Title');
    expectOrder(['apple book', 'Mango book', 'Zebra book'], 'Title', true);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'Library search matches titles and authors after three characters',
    (tester) async {
      tester.view.physicalSize = const Size(800, 1200);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(testApp());
      await tester.pumpAndSettle();
      final search = find.byKey(const ValueKey('library-search'));

      for (final label in ['Genre', 'Read', 'Shelf']) {
        final button = find.widgetWithText(FilledButton, label);
        expect(tester.widget<FilledButton>(button).onPressed, isNotNull);
      }

      await tester.enterText(search, 'hob');
      await tester.pumpAndSettle();
      expect(find.text('Pride and Prejudice'), findsOneWidget);
      expect(find.text('The Hobbit'), findsOneWidget);

      await tester.enterText(search, 'HOBB');
      await tester.pumpAndSettle();
      expect(find.text('The Hobbit'), findsOneWidget);
      expect(find.text('Pride and Prejudice'), findsNothing);

      await tester.enterText(search, ' aUsTeN ');
      await tester.pumpAndSettle();
      expect(find.text('Pride and Prejudice'), findsOneWidget);
      expect(find.text('The Hobbit'), findsNothing);

      await tester.enterText(search, 'no matching book');
      await tester.pumpAndSettle();
      expect(find.text('No books match your search.'), findsOneWidget);
      expect(
        find.text('Your library is empty. Add a book to get started.'),
        findsNothing,
      );

      await tester.enterText(search, 'aus');
      await tester.pumpAndSettle();
      expect(find.text('Pride and Prejudice'), findsOneWidget);
      expect(find.text('The Hobbit'), findsOneWidget);

      await tester.enterText(search, '');
      await tester.pumpAndSettle();
      expect(find.text('The Hobbit'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Library retries failed loads and shows the database empty state',
    (tester) async {
      var fail = true;
      final api = LibraryApi(
        client: MockClient(
          (request) async => fail
              ? http.Response('Unavailable', 500)
              : http.Response('[]', 200),
        ),
      );
      addTearDown(api.close);
      await tester.pumpWidget(MyApp(libraryApi: api));
      await tester.pumpAndSettle();
      expect(find.text('Try again'), findsOneWidget);
      expect(find.text('Pride and Prejudice'), findsNothing);
      fail = false;
      await tester.tap(find.text('Try again'));
      await tester.pumpAndSettle();
      expect(
        find.text('Your library is empty. Add a book to get started.'),
        findsOneWidget,
      );
      expect(find.text('Try again'), findsNothing);
      expect(find.byType(NavigationBar), findsOneWidget);
    },
  );

  testWidgets('Failed writes keep the displayed book unchanged', (
    tester,
  ) async {
    final api = LibraryApi(
      client: MockClient((request) async {
        if (request.method == 'GET') {
          return http.Response(
            jsonEncode([
              {'id': 'saved-id', 'title': 'Database book', 'isRead': false},
            ]),
            200,
          );
        }
        return http.Response('Unavailable', 500);
      }),
    );
    addTearDown(api.close);
    await tester.pumpWidget(MyApp(libraryApi: api));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Mark Database book as read'));
    await tester.pumpAndSettle();
    expect(find.text('Unread'), findsOneWidget);
    expect(
      find.text('Could not save your book. Please try again.'),
      findsOneWidget,
    );
    expect(find.text('Not rated'), findsNothing);
  });

  testWidgets('Bottom navigation stays usable on nested screens and dialogs', (
    tester,
  ) async {
    await tester.pumpWidget(testApp());
    await tester.pumpAndSettle();
    final navigationBar = tester.element(find.byType(NavigationBar));
    final libraryNavigator = Navigator.of(
      tester.element(find.byType(LibraryPage)),
    );
    libraryNavigator.push<void>(
      MaterialPageRoute<void>(
        builder: (context) => const Scaffold(body: Text('Book details')),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Book details'), findsOneWidget);
    expect(tester.element(find.byType(NavigationBar)), same(navigationBar));

    await tester.tap(find.text('Goals').last);
    await tester.pumpAndSettle();
    expect(find.text('Goals page coming soon.'), findsOneWidget);
    await tester.tap(find.text('Library').last);
    await tester.pumpAndSettle();
    expect(find.text('Book details'), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('Book details'), findsNothing);
    expect(find.text('Pride and Prejudice'), findsOneWidget);

    await scrollLibraryTo(tester, find.byTooltip('Edit The Hobbit'));
    await tester.tap(find.byTooltip('Edit The Hobbit'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField).first, 'Draft title');
    await tester.tap(find.text('Goals').last);
    await tester.pumpAndSettle();
    expect(find.text('Goals page coming soon.'), findsOneWidget);
    await tester.tap(find.text('Library').last);
    await tester.pumpAndSettle();
    expect(find.text('Draft title'), findsOneWidget);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(find.text('The Hobbit'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Bottom navigation opens the library and placeholder pages', (
    tester,
  ) async {
    await tester.pumpWidget(testApp());
    await tester.pumpAndSettle();

    expect(find.text('Pride and Prejudice'), findsOneWidget);

    const destinations = ['Library', 'Goals', 'Add book', 'Stats', 'Explore'];
    for (final title in [...destinations.skip(1), destinations.first]) {
      await tester.tap(
        find.descendant(
          of: find.byType(NavigationBar),
          matching: title == 'Add book'
              ? find.byIcon(Icons.add)
              : find.text(title),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.text(
          title == 'Library'
              ? 'Pride and Prejudice'
              : title == 'Add book'
              ? 'Search for a book'
              : '$title page coming soon.',
        ),
        findsOneWidget,
      );
      expect(find.widgetWithText(AppBar, title), findsOneWidget);
      expect(
        tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex,
        destinations.indexOf(title),
      );
      expect(tester.takeException(), isNull);
    }
  });

  testWidgets('Library actions edit a book and mark it read', (tester) async {
    await tester.pumpWidget(testApp());
    await tester.pumpAndSettle();
    expect(find.text('4.5'), findsOneWidget);
    expect(find.textContaining('/ 5'), findsNothing);
    expect(find.text('Not rated'), findsNothing);
    expect(find.byIcon(Icons.check_circle), findsNothing);
    expect(find.byIcon(Icons.check_circle_outline), findsNothing);
    await scrollLibraryTo(tester, find.byTooltip('Mark The Hobbit as read'));
    await tester.tap(find.byTooltip('Mark The Hobbit as read'));
    await tester.pumpAndSettle();
    expect(find.text('Unread'), findsNothing);
    expect(find.byTooltip('Mark The Hobbit as read'), findsNothing);
    expect(find.text('Not rated'), findsOneWidget);

    await scrollLibraryTo(tester, find.byTooltip('Edit The Hobbit'));
    await tester.tap(find.byTooltip('Edit The Hobbit'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byType(TextFormField).first,
      'The Hobbit: Revised',
    );
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(find.text('The Hobbit: Revised'), findsOneWidget);
    expect(find.byTooltip('Mark The Hobbit: Revised as read'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Library rows fit a narrow phone with larger text', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 900);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = 1.5;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await tester.pumpWidget(testApp());
    await tester.pumpAndSettle();
    await scrollLibraryTo(tester, find.text('Pride and Prejudice'));
    expect(find.text('Pride and Prejudice'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
