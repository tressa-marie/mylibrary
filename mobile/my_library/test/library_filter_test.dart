import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:my_library/library_api.dart';
import 'package:my_library/main.dart';

const records = [
  {
    'id': 'zulu',
    'title': 'Zulu',
    'genres': ['Fantasy'],
    'isRead': true,
    'shelfLocation': 'Living room',
  },
  {
    'id': 'alpha',
    'title': 'Alpha',
    'genres': [' fantasy ', 'Adventure'],
    'isRead': false,
    'shelfLocation': ' study ',
  },
  {
    'id': 'beta',
    'title': 'Beta',
    'genres': ['Mystery'],
    'isRead': true,
    'shelfLocation': 'Study',
  },
  {
    'id': 'gamma',
    'title': 'Gamma',
    'genres': [],
    'isRead': false,
    'shelfLocation': null,
  },
  {
    'id': 'delta',
    'title': 'Delta',
    'genres': ['Fantasy'],
    'isRead': true,
    'shelfLocation': 'Study',
  },
];

Future<void> openLibrary(WidgetTester tester) async {
  tester.view.physicalSize = const Size(800, 1600);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final api = LibraryApi(
    client: MockClient(
      (request) async => http.Response(jsonEncode(records), 200),
    ),
  );
  addTearDown(api.close);
  await tester.pumpWidget(MyApp(libraryApi: api));
  await tester.pumpAndSettle();
}

List<String> titles(WidgetTester tester) => tester
    .widgetList<IconButton>(find.byType(IconButton))
    .where((button) => button.tooltip?.startsWith('Edit ') ?? false)
    .map((button) => button.tooltip!.substring(5))
    .toList();

Future<void> tapText(WidgetTester tester, String text) async {
  await tester.tap(find.text(text));
  await tester.pumpAndSettle();
}

Future<void> openFilter(WidgetTester tester, String label) async {
  await tester.tap(find.widgetWithText(FilledButton, label));
  await tester.pumpAndSettle();
}

Future<void> choose(
  WidgetTester tester,
  String filter,
  List<String> options,
) async {
  await openFilter(tester, filter);
  await tapText(tester, 'Clear');
  for (final option in options) {
    await tester.tap(find.widgetWithText(CheckboxListTile, option));
    await tester.pumpAndSettle();
  }
  await tapText(tester, 'Apply Filters');
}

void main() {
  testWidgets(
    'Active filter dots and clear-all button follow applied selections',
    (tester) async {
      await openLibrary(tester);
      Finder dot(String label) => find.byKey(ValueKey('active-filter-$label'));
      final clearAll = find.byTooltip('Clear all filters');
      expect(clearAll, findsNothing);
      for (final label in ['Genre', 'Read', 'Shelf']) {
        expect(dot(label), findsNothing);
      }

      await choose(tester, 'Genre', ['Fantasy']);
      expect(dot('Genre'), findsOneWidget);
      expect(dot('Read'), findsNothing);
      expect(clearAll, findsOneWidget);
      await choose(tester, 'Read', ['Read']);
      await choose(tester, 'Shelf', []);
      expect(dot('Read'), findsOneWidget);
      expect(dot('Shelf'), findsOneWidget);
      expect(titles(tester), isEmpty);

      await openFilter(tester, 'Genre');
      await tapText(tester, 'Select All');
      await tapText(tester, 'Apply Filters');
      expect(dot('Genre'), findsNothing);
      expect(clearAll, findsOneWidget);

      await tester.tap(find.widgetWithText(FilledButton, 'Title'));
      await tester.pumpAndSettle();
      await tester.tap(clearAll);
      await tester.pumpAndSettle();
      expect(titles(tester), ['Zulu', 'Gamma', 'Delta', 'Beta', 'Alpha']);
      expect(clearAll, findsNothing);
      for (final label in ['Genre', 'Read', 'Shelf']) {
        expect(dot(label), findsNothing);
        await openFilter(tester, label);
        expect(
          tester
              .widgetList<CheckboxListTile>(find.byType(CheckboxListTile))
              .every((option) => option.value == true),
          isTrue,
        );
        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
      }
    },
  );

  testWidgets(
    'Drawers use the web options, all checked, and discard pending changes',
    (tester) async {
      await openLibrary(tester);
      for (final entry in {
        'Genre': ['No genre', 'Adventure', 'Fantasy', 'Mystery'],
        'Read': ['Read', 'Unread'],
        'Shelf': ['No shelf', 'Living room', 'study'],
      }.entries) {
        await openFilter(tester, entry.key);
        final options = tester
            .widgetList<CheckboxListTile>(find.byType(CheckboxListTile))
            .toList();
        expect(
          options.map((option) => (option.title! as Text).data),
          entry.value,
        );
        expect(options.every((option) => option.value == true), isTrue);
        await tapText(tester, 'Clear');
        expect(
          tester
              .widgetList<CheckboxListTile>(find.byType(CheckboxListTile))
              .every((option) => option.value == false),
          isTrue,
        );
        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
        expect(titles(tester), ['Alpha', 'Beta', 'Delta', 'Gamma', 'Zulu']);
        await openFilter(tester, entry.key);
        expect(
          tester
              .widgetList<CheckboxListTile>(find.byType(CheckboxListTile))
              .every((option) => option.value == true),
          isTrue,
        );
        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
      }
    },
  );

  testWidgets('Filters combine like web and retain sort and search', (
    tester,
  ) async {
    await openLibrary(tester);
    await choose(tester, 'Genre', ['Adventure', 'Mystery']);
    expect(titles(tester), ['Alpha', 'Beta']);
    await choose(tester, 'Genre', ['Fantasy']);
    expect(titles(tester), ['Alpha', 'Delta', 'Zulu']);
    await choose(tester, 'Read', ['Read']);
    expect(titles(tester), ['Delta', 'Zulu']);
    await tester.tap(find.widgetWithText(FilledButton, 'Title'));
    await tester.pumpAndSettle();
    expect(titles(tester), ['Zulu', 'Delta']);
    await choose(tester, 'Shelf', ['study']);
    expect(titles(tester), ['Delta']);
    // Options come from the full library, including currently excluded books.
    await openFilter(tester, 'Shelf');
    expect(
      find.widgetWithText(CheckboxListTile, 'Living room'),
      findsOneWidget,
    );
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    await choose(tester, 'Read', ['Unread']);
    expect(titles(tester), ['Alpha']);
    await tester.enterText(
      find.byKey(const ValueKey('library-search')),
      'Delta',
    );
    await tester.pumpAndSettle();
    expect(titles(tester), isEmpty);
    await tester.enterText(find.byKey(const ValueKey('library-search')), '');
    await tester.pumpAndSettle();
    expect(titles(tester), ['Alpha']);
  });

  for (final category in ['Genre', 'Read', 'Shelf']) {
    testWidgets(
      'Empty $category selection matches nothing until Select All is applied',
      (tester) async {
        await openLibrary(tester);
        await choose(tester, category, []);
        expect(titles(tester), isEmpty);
        expect(find.text('No books match your filters.'), findsOneWidget);
        await openFilter(tester, category);
        expect(
          tester
              .widgetList<CheckboxListTile>(find.byType(CheckboxListTile))
              .every((option) => option.value == false),
          isTrue,
        );
        await tapText(tester, 'Select All');
        await tapText(tester, 'Apply Filters');
        expect(titles(tester), ['Alpha', 'Beta', 'Delta', 'Gamma', 'Zulu']);
      },
    );
  }

  testWidgets('Missing values and reset match web behavior', (tester) async {
    await openLibrary(tester);
    await choose(tester, 'Genre', ['No genre']);
    await choose(tester, 'Shelf', ['No shelf']);
    expect(titles(tester), ['Gamma']);
    await choose(tester, 'Read', ['Read']);
    expect(titles(tester), isEmpty);
    await tester.tap(find.widgetWithText(FilledButton, 'Title'));
    await tester.pumpAndSettle();
    await tapText(tester, 'Clear filters');
    expect(titles(tester), ['Zulu', 'Gamma', 'Delta', 'Beta', 'Alpha']);
    expect(find.byIcon(Icons.arrow_downward), findsOneWidget);
    await openFilter(tester, 'Genre');
    expect(
      tester
          .widgetList<CheckboxListTile>(find.byType(CheckboxListTile))
          .every((option) => option.value == true),
      isTrue,
    );
  });

  testWidgets('Filter drawer fits a narrow phone with larger text', (
    tester,
  ) async {
    await openLibrary(tester);
    tester.view.physicalSize = const Size(320, 700);
    tester.platformDispatcher.textScaleFactorTestValue = 1.5;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await tester.pumpAndSettle();
    await openFilter(tester, 'Genre');
    await tapText(tester, 'Clear');
    await tapText(tester, 'Apply Filters');
    expect(find.text('No books match your filters.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
