import 'package:material_ui/material_ui.dart';

import 'library_page.dart';
import 'library_api.dart';
import 'book_search_page.dart';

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
  late final _api = widget.libraryApi ?? LibraryApi();

  late final _pages = [
    LibraryPage(api: _api),
    const _PlaceholderPage(title: 'Goals', icon: Icons.track_changes),
    BookSearchPage(api: _api, onBookAdded: _showLibrary),
    const _PlaceholderPage(title: 'Stats', icon: Icons.bar_chart),
    const _PlaceholderPage(title: 'Explore', icon: Icons.search),
  ];

  void _showLibrary(LibraryBook book) {
    _navigatorKeys[0].currentState?.popUntil((route) => route.isFirst);
    setState(() => _selectedIndex = 0);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('${book.title} was added to your library.')),
    );
  }

  @override
  void dispose() {
    if (widget.libraryApi == null) _api.close();
    super.dispose();
  }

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
          NavigationBarTheme(
            data: NavigationBarTheme.of(context).copyWith(
              indicatorColor: Colors.transparent,
              indicatorShape: const CircleBorder(),
            ),
            child: NavigationDestination(
              icon: Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: colors.primary,
                  shape: BoxShape.circle,
                  boxShadow: _selectedIndex == 2
                      ? [
                          BoxShadow(
                            color: colors.secondaryContainer,
                            spreadRadius: 6,
                          ),
                        ]
                      : const [],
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
