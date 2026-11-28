import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';

import 'package:my_library/main.dart';
import 'package:my_library/library_page.dart';
import 'package:my_library/library_api.dart';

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
    await tester.tap(find.byTooltip('Mark The Hobbit as read'));
    await tester.pumpAndSettle();
    expect(find.text('Unread'), findsNothing);
    expect(find.byTooltip('Mark The Hobbit as read'), findsNothing);
    expect(find.text('Not rated'), findsOneWidget);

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
    await tester.pumpAndSettle();
    expect(find.text('Pride and Prejudice'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
