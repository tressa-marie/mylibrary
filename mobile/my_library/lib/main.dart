import 'package:material_ui/material_ui.dart';

import 'library_page.dart';
import 'library_api.dart';

void main() {
  runApp(const MyApp());
}

class MyApp extends StatelessWidget {
  const MyApp({super.key, this.libraryApi});

  final LibraryApi? libraryApi;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'My Library',
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: Colors.deepPurple),
      ),
      home: LibraryHome(libraryApi: libraryApi),
    );
  }
}

class LibraryHome extends StatefulWidget {
  const LibraryHome({super.key, this.libraryApi});

  final LibraryApi? libraryApi;

  @override
  State<LibraryHome> createState() => _LibraryHomeState();
}

class _LibraryHomeState extends State<LibraryHome> {
  int _selectedIndex = 0;
  final _navigatorKeys = List.generate(5, (_) => GlobalKey<NavigatorState>());

  late final _pages = [
    LibraryPage(api: widget.libraryApi),
    const _PlaceholderPage(title: 'Goals', icon: Icons.track_changes),
    const _PlaceholderPage(title: 'Add book', icon: Icons.add),
    const _PlaceholderPage(title: 'Stats', icon: Icons.bar_chart),
    const _PlaceholderPage(title: 'Explore', icon: Icons.search),
  ];

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          const [
            'Library',
            'Goals',
            'Add book',
            'Stats',
            'Explore',
          ][_selectedIndex],
        ),
      ),
      body: IndexedStack(
        index: _selectedIndex,
        children: [
          for (var index = 0; index < _pages.length; index++)
            NavigatorPopHandler<Object?>(
              enabled: index == _selectedIndex,
              onPopWithResult: (result) {
                final navigator = _navigatorKeys[index].currentState!;
                if (index == _selectedIndex && navigator.canPop()) {
                  navigator.pop(result);
                }
              },
              child: Navigator(
                key: _navigatorKeys[index],
                onGenerateRoute: (settings) => MaterialPageRoute<void>(
                  settings: settings,
                  builder: (context) => _pages[index],
                ),
              ),
            ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        height: 88,
        selectedIndex: _selectedIndex,
        onDestinationSelected: (index) {
          setState(() => _selectedIndex = index);
        },
        destinations: [
          const NavigationDestination(
            icon: Icon(Icons.menu_book_outlined),
            selectedIcon: Icon(Icons.menu_book),
            label: 'Library',
          ),
          const NavigationDestination(
            icon: Icon(Icons.track_changes),
            label: 'Goals',
          ),
          NavigationDestination(
            icon: Container(
              width: 48,
              height: 48,
              decoration: BoxDecoration(
                color: colors.primary,
                shape: BoxShape.circle,
              ),
              child: Icon(
                Icons.add,
                size: 32,
                color: colors.onPrimary,
                semanticLabel: 'Add book',
              ),
            ),
            label: '',
            tooltip: 'Add book',
          ),
          const NavigationDestination(
            icon: Icon(Icons.bar_chart),
            label: 'Stats',
          ),
          const NavigationDestination(
            icon: Icon(Icons.search),
            label: 'Explore',
          ),
        ],
      ),
    );
  }
}

class _PlaceholderPage extends StatelessWidget {
  const _PlaceholderPage({required this.title, required this.icon});

  final String title;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 64, color: Theme.of(context).colorScheme.primary),
            const SizedBox(height: 16),
            Text(title, style: Theme.of(context).textTheme.headlineMedium),
            const SizedBox(height: 8),
            Text('$title page coming soon.', textAlign: TextAlign.center),
          ],
        ),
      ),
    );
  }
}
