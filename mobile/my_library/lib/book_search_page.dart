import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import 'add_book_page.dart';
import 'library_api.dart';

class BookSearchPage extends StatefulWidget {
  const BookSearchPage({
    super.key,
    required this.api,
    required this.onBookAdded,
  });

  final LibraryApi api;
  final ValueChanged<LibraryBook> onBookAdded;

  @override
  State<BookSearchPage> createState() => _BookSearchPageState();
}

class _BookSearchPageState extends State<BookSearchPage> {
  final _form = GlobalKey<FormState>();
  final _query = TextEditingController();
  List<CatalogBook> _results = [];
  bool _searching = false;
  bool _searched = false;
  bool _failed = false;

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  Future<void> _search() async {
    if (_searching || !_form.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _searching = true;
      _failed = false;
      _results = [];
    });
    try {
      final results = await widget.api.searchBooks(_query.text);
      if (mounted) {
        setState(() {
          _results = results;
          _searched = true;
        });
      }
    } catch (error, stackTrace) {
      if (kDebugMode) {
        debugPrint('[BookSearchPage] Search failed: $error');
        debugPrintStack(stackTrace: stackTrace);
      }
      if (mounted) setState(() => _failed = true);
    } finally {
      if (mounted) setState(() => _searching = false);
    }
  }

  Future<void> _openAddBook([CatalogBook? book]) async {
    final saved = await Navigator.of(context).push<LibraryBook>(
      MaterialPageRoute(
        builder: (context) => AddBookPage(api: widget.api, source: book),
      ),
    );
    if (!mounted || saved == null) return;
    widget.onBookAdded(saved);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SafeArea(
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 640),
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              Text('Search for a book', style: theme.textTheme.headlineSmall),
              const SizedBox(height: 15),
              Form(
                key: _form,
                child: TextFormField(
                  controller: _query,
                  decoration: const InputDecoration(
                    labelText: 'Title, author, or ISBN',
                    border: OutlineInputBorder(),
                    prefixIcon: Icon(Icons.search),
                  ),
                  maxLength: 200,
                  textInputAction: TextInputAction.search,
                  onFieldSubmitted: (_) => _search(),
                  validator: (value) => value == null || value.trim().isEmpty
                      ? 'Enter a title, author, or ISBN.'
                      : null,
                ),
              ),
              const SizedBox(height: 8),
              FilledButton.icon(
                onPressed: _searching ? null : _search,
                icon: const Icon(Icons.search),
                label: Text(_searching ? 'Searching…' : 'Search'),
              ),
              const SizedBox(height: 8),
              Text(
                'Search powered by Google Books',
                style: theme.textTheme.bodySmall,
              ),
              const SizedBox(height: 24),
              const Divider(),
              const SizedBox(height: 16),
              OutlinedButton.icon(
                onPressed: () => _openAddBook(),
                icon: const Icon(Icons.edit_outlined),
                label: const Text('Add Manually'),
              ),
              const SizedBox(height: 24),
              if (_searching) const Center(child: CircularProgressIndicator()),
              if (_failed)
                const Text(
                  'Books could not be loaded. Try searching again, or add your book manually.',
                  semanticsLabel: 'Search failed. Books could not be loaded. Try searching again, or add your book manually.',
                ),
              if (!_searching && !_failed && _searched && _results.isEmpty)
                const Text(
                  'No books found. Try another title, author, or ISBN.',
                ),
              for (final book in _results)
                Card(
                  child: ListTile(
                    isThreeLine: true,
                    leading: SizedBox(
                      width: 40,
                      height: 60,
                      child: book.coverUrl == null
                          ? const Icon(Icons.menu_book_outlined)
                          : Image.network(
                              book.coverUrl!,
                              fit: BoxFit.cover,
                              errorBuilder: (context, error, stack) =>
                                  const Icon(Icons.menu_book_outlined),
                            ),
                    ),
                    title: Text(book.title),
                    subtitle: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          book.author.isEmpty
                              ? 'Author unavailable'
                              : book.author,
                        ),
                        Text(
                          book.publicationYear?.toString() ??
                              'Year unavailable',
                        ),
                      ],
                    ),
                    trailing: IconButton(
                      tooltip: 'Add ${book.title}',
                      onPressed: () => _openAddBook(book),
                      icon: const Icon(Icons.add),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
