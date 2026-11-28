import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import 'library_api.dart';
import 'genre_color.dart';

class LibraryPage extends StatefulWidget {
  const LibraryPage({super.key, this.api});

  final LibraryApi? api;

  @override
  State<LibraryPage> createState() => _LibraryPageState();
}

class _LibraryPageState extends State<LibraryPage> {
  late final LibraryApi _api = widget.api ?? LibraryApi();
  List<LibraryBook> _books = [];
  final _busy = <String>{};
  bool _loading = true;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _api.booksChanged.addListener(_loadBooks);
    _loadBooks();
  }

  @override
  void dispose() {
    _api.booksChanged.removeListener(_loadBooks);
    if (widget.api == null) _api.close();
    super.dispose();
  }

  Future<void> _loadBooks() async {
    setState(() {
      _loading = true;
      _failed = false;
    });
    try {
      final books = await _api.loadBooks();
      if (mounted) setState(() => _books = books);
    } catch (error, stackTrace) {
      if (kDebugMode) {
        debugPrint('[LibraryPage] Could not load books: $error');
        debugPrintStack(stackTrace: stackTrace);
      }
      if (mounted) setState(() => _failed = true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _saveBook(String id, Future<LibraryBook> Function() save) async {
    setState(() => _busy.add(id));
    try {
      final saved = await save();
      if (!mounted) return;
      setState(() {
        final index = _books.indexWhere((book) => book.id == id);
        if (index != -1) _books[index] = saved;
      });
    } catch (error, stackTrace) {
      if (kDebugMode) {
        debugPrint('[LibraryPage] Could not save book $id: $error');
        debugPrintStack(stackTrace: stackTrace);
      }
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Could not save your book. Please try again.'),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy.remove(id));
    }
  }

  Future<void> _editBook(LibraryBook book) async {
    final updated = await showDialog<LibraryBook>(
      context: context,
      useRootNavigator: false,
      builder: (context) => _EditBookDialog(book: book),
    );
    if (!mounted || updated == null) return;
    await _saveBook(book.id, () => _api.updateBook(updated));
  }

  @override
  Widget build(BuildContext context) {
    if (_loading && _books.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }
    return Column(
      children: [
        if (_loading) const LinearProgressIndicator(),
        if (_failed)
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                const Text(
                  'Could not load your library. Check your connection and try again.',
                ),
                TextButton(
                  onPressed: _loadBooks,
                  child: const Text('Try again'),
                ),
              ],
            ),
          ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: _loadBooks,
            child: _books.isEmpty
                ? ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(24),
                    children: [
                      if (!_failed)
                        const Text(
                          'Your library is empty. Add a book to get started.',
                        ),
                    ],
                  )
                : ListView.separated(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(16),
                    itemCount: _books.length,
                    separatorBuilder: (context, index) =>
                        const SizedBox(height: 12),
                    itemBuilder: (context, index) {
                      final book = _books[index];
                      return _BookRow(
                        book: book,
                        onEdit: _busy.contains(book.id)
                            ? null
                            : () => _editBook(book),
                        onMarkRead: _busy.contains(book.id)
                            ? null
                            : () => _saveBook(
                                book.id,
                                () => _api.markRead(book.id),
                              ),
                      );
                    },
                  ),
          ),
        ),
      ],
    );
  }
}

class _BookRow extends StatelessWidget {
  const _BookRow({
    required this.book,
    required this.onEdit,
    required this.onMarkRead,
  });

  final LibraryBook book;
  final VoidCallback? onEdit;
  final VoidCallback? onMarkRead;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Card(
      margin: EdgeInsets.zero,
      elevation: 0,
      color: colors.surfaceContainer,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: LayoutBuilder(
          builder: (context, constraints) {
            final coverWidth = constraints.maxWidth < 400 ? 64.0 : 96.0;
            return Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SizedBox(
                  width: coverWidth,
                  height: coverWidth * 1.5,
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: book.coverUrl == null
                        ? _CoverPlaceholder(title: book.title)
                        : Image.network(
                            book.coverUrl!,
                            fit: BoxFit.cover,
                            semanticLabel: '${book.title} cover',
                            errorBuilder: (context, error, stack) =>
                                _CoverPlaceholder(title: book.title),
                          ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        spacing: 12,
                        runSpacing: 6,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text(book.title, style: theme.textTheme.titleMedium),
                          _BookPill(
                            label: book.isRead ? 'Read' : 'Unread',
                            color: book.isRead
                                ? colors.secondaryContainer
                                : colors.surfaceContainerHighest,
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Wrap(
                        spacing: 12,
                        runSpacing: 6,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text(book.author, style: theme.textTheme.bodyMedium),
                          if (book.rating != null || book.isRead)
                            Semantics(
                              label: book.rating == null
                                  ? 'Not rated'
                                  : 'Rated ${book.rating} out of 5',
                              excludeSemantics: true,
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    Icons.star_rounded,
                                    size: 18,
                                    color: colors.primary,
                                  ),
                                  const SizedBox(width: 4),
                                  Flexible(
                                    child: Text(
                                      book.rating == null
                                          ? 'Not rated'
                                          : '${book.rating}',
                                    ),
                                  ),
                                ],
                              ),
                            ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: [
                          for (final genre in book.genres)
                            _BookPill(
                              label: genre,
                              color: genreColor(genre),
                              textColor: genreTextColor(genre),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 4),
                Column(
                  children: [
                    IconButton(
                      tooltip: 'Edit ${book.title}',
                      onPressed: onEdit,
                      icon: const Icon(Icons.edit_outlined),
                    ),
                    if (!book.isRead) ...[
                      const SizedBox(height: 8),
                      IconButton(
                        tooltip: 'Mark ${book.title} as read',
                        onPressed: onMarkRead,
                        icon: const Icon(Icons.menu_book_outlined),
                      ),
                    ],
                  ],
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _CoverPlaceholder extends StatelessWidget {
  const _CoverPlaceholder({required this.title});

  final String title;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'No cover available for $title',
      child: ColoredBox(
        color: Theme.of(context).colorScheme.surfaceContainerHighest,
        child: const Center(child: Icon(Icons.menu_book_outlined, size: 32)),
      ),
    );
  }
}

class _BookPill extends StatelessWidget {
  const _BookPill({required this.label, required this.color, this.textColor});

  final String label;
  final Color color;
  final Color? textColor;

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        child: Text(
          label,
          style: Theme.of(context).textTheme.labelMedium
              ?.copyWith(color: textColor),
        ),
      ),
    );
  }
}

class _EditBookDialog extends StatefulWidget {
  const _EditBookDialog({required this.book});

  final LibraryBook book;

  @override
  State<_EditBookDialog> createState() => _EditBookDialogState();
}

class _EditBookDialogState extends State<_EditBookDialog> {
  final _formKey = GlobalKey<FormState>();
  late final _title = TextEditingController(text: widget.book.title);
  late final _author = TextEditingController(text: widget.book.author);
  late final _genres = TextEditingController(
    text: widget.book.genres.join(', '),
  );
  late final _rating = TextEditingController(
    text: widget.book.rating?.toString() ?? '',
  );

  @override
  void dispose() {
    _title.dispose();
    _author.dispose();
    _genres.dispose();
    _rating.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Edit book'),
      content: SingleChildScrollView(
        child: Form(
          key: _formKey,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextFormField(
                controller: _title,
                decoration: const InputDecoration(labelText: 'Title'),
                validator: (value) => value == null || value.trim().isEmpty
                    ? 'Enter a title'
                    : null,
              ),
              TextFormField(
                controller: _author,
                decoration: const InputDecoration(labelText: 'Author'),
              ),
              TextFormField(
                controller: _genres,
                decoration: const InputDecoration(
                  labelText: 'Genres (comma separated)',
                ),
              ),
              TextFormField(
                controller: _rating,
                decoration: const InputDecoration(labelText: 'Rating (0–5)'),
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                validator: (value) {
                  if (value == null || value.trim().isEmpty) return null;
                  final rating = double.tryParse(value.trim());
                  return rating == null ||
                          !rating.isFinite ||
                          rating < 0 ||
                          rating > 5
                      ? 'Enter a rating from 0 to 5'
                      : null;
                },
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () {
            if (!_formKey.currentState!.validate()) return;
            Navigator.pop(
              context,
              LibraryBook(
                id: widget.book.id,
                title: _title.text.trim(),
                author: _author.text.trim(),
                genres: _genres.text
                    .split(',')
                    .map((genre) => genre.trim())
                    .where((genre) => genre.isNotEmpty)
                    .toList(),
                rating: double.tryParse(_rating.text.trim()),
                isRead: widget.book.isRead,
                coverUrl: widget.book.coverUrl,
              ),
            );
          },
          child: const Text('Save'),
        ),
      ],
    );
  }
}
