import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'package:my_library/main.dart';

void main() {
  testWidgets('Bottom navigation opens every placeholder page', (tester) async {
    await tester.pumpWidget(const MyApp());

    expect(find.text('Library page coming soon.'), findsOneWidget);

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

      expect(find.text('$title page coming soon.'), findsOneWidget);
      expect(find.widgetWithText(AppBar, title), findsOneWidget);
      expect(
        tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex,
        destinations.indexOf(title),
      );
      expect(tester.takeException(), isNull);
    }
  });
}
