import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import 'library_api.dart';
import 'genre_color.dart';

enum _LibrarySort {
  title('Title'),
  author('Author'),
  rating('Rating');

  const _LibrarySort(this.label);
  final String label;
}

enum _LibraryFilter {
  genre('Genre'),
  read('Read'),
  shelf('Shelf');

  const _LibraryFilter(this.label);
  final String label;
}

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
  String _searchQuery = '';
  _LibrarySort _sort = _LibrarySort.title;
  bool _ascending = true;
  final _appliedFilters = <_LibraryFilter, Set<String>>{};

  String _filterValue(String? value) => value?.trim().toLowerCase() ?? '';

  Map<String, String> _filterOptions(_LibraryFilter filter) {
    if (filter == _LibraryFilter.read) {
      return {'read': 'Read', 'unread': 'Unread'};
    }
    final values = filter == _LibraryFilter.genre
        ? _books.expand((book) => book.genres)
        : _books.map((book) => book.shelfLocation);
    final labels = <String, String>{};
    for (final entry in values) {
      final value = _filterValue(entry);
      if (value.isNotEmpty) labels.putIfAbsent(value, () => entry!.trim());
    }
    final keys = labels.keys.toList()..sort();
    return {
      '': filter == _LibraryFilter.genre ? 'No genre' : 'No shelf',
      for (final key in keys) key: labels[key]!,
    };
  }

  bool _matchesFilters(LibraryBook book) {
    bool selected(_LibraryFilter filter, String value) =>
        _appliedFilters[filter]?.contains(value) ?? true;
    return (book.genres.isEmpty ? [''] : book.genres).any(
          (genre) => selected(_LibraryFilter.genre, _filterValue(genre)),
        ) &&
        selected(_LibraryFilter.read, book.isRead ? 'read' : 'unread') &&
        selected(_LibraryFilter.shelf, _filterValue(book.shelfLocation));
  }

  Future<void> _openFilter(String label) async {
    FocusManager.instance.primaryFocus?.unfocus();
    final filter = _LibraryFilter.values.firstWhere((f) => f.label == label);
    final options = _filterOptions(filter);
    final selection = await showModalBottomSheet<Set<String>>(
      context: context,
      useRootNavigator: false,
      isScrollControlled: true,
      builder: (context) => _LibraryFilterSheet(
        title: filter == _LibraryFilter.read ? 'Read status' : filter.label,
        options: options,
        selection: _appliedFilters[filter] ?? options.keys.toSet(),
      ),
    );
    if (!mounted || selection == null) return;
    setState(() => _appliedFilters[filter] = selection);
  }

  static final _leadingArticle = RegExp(r'^(a|an|the)\s+');

  String _titleSortKey(String title) =>
      title.trim().toLowerCase().replaceFirst(_leadingArticle, '');

  void _selectSort(String label) {
    final sort = _LibrarySort.values.firstWhere((sort) => sort.label == label);
    setState(() {
      _ascending = sort == _sort ? !_ascending : true;
      _sort = sort;
    });
  }

  int _compareBooks(LibraryBook left, LibraryBook right) {
    // Keep unrated books after rated books in either direction.
    if (_sort == _LibrarySort.rating) {
      if (left.rating == null && right.rating != null) return 1;
      if (left.rating != null && right.rating == null) return -1;
    }
    final comparison = switch (_sort) {
      _LibrarySort.title => _titleSortKey(
        left.title,
      ).compareTo(_titleSortKey(right.title)),
      _LibrarySort.author => left.author.toLowerCase().compareTo(
        right.author.toLowerCase(),
      ),
      _LibrarySort.rating => (left.rating ?? 0).compareTo(right.rating ?? 0),
    };
    if (comparison != 0) return _ascending ? comparison : -comparison;
    final titleComparison = _titleSortKey(left.title)
        .compareTo(_titleSortKey(right.title));
    return titleComparison != 0 ? titleComparison : left.id.compareTo(right.id);
  }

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
    final query = _searchQuery.trim().toLowerCase();
    final searching = query.runes.length > 3;
    final activeFilters = {
      for (final filter in _LibraryFilter.values)
        if (_filterOptions(filter).keys.any(
          (value) => !(_appliedFilters[filter]?.contains(value) ?? true),
        ))
          filter.label,
    };
    final filtering = activeFilters.isNotEmpty;
    final visibleBooks = _books
        .where(
          (book) =>
              _matchesFilters(book) &&
              (!searching ||
                  book.title.toLowerCase().contains(query) ||
                  book.author.toLowerCase().contains(query)),
        )
        .toList();
    visibleBooks.sort(_compareBooks);
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
          child: Column(
            children: [
              TextField(
                key: const ValueKey('library-search'),
                decoration: const InputDecoration(
                  hintText: 'Search by title or author',
                  filled: true,
                  fillColor: Colors.white,
                  border: OutlineInputBorder(),
                ),
                style: const TextStyle(color: Colors.black),
                onChanged: (value) => setState(() => _searchQuery = value),
              ),
              const SizedBox(height: 8),
              _LibraryControlRow(
                label: 'Filter by:',
                buttons: const ['Genre', 'Read', 'Shelf'],
                onPressed: _openFilter,
                activeButtons: activeFilters,
                trailing: filtering
                    ? IconButton.filled(
                        tooltip: 'Clear all filters',
                        onPressed: () => setState(_appliedFilters.clear),
                        style: IconButton.styleFrom(
                          backgroundColor: Colors.red,
                          foregroundColor: Colors.white,
                          shape: const CircleBorder(),
                          minimumSize: const Size(32, 32),
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                          padding: EdgeInsets.zero,
                        ),
                        constraints: const BoxConstraints.tightFor(
                          width: 32,
                          height: 32,
                        ),
                        icon: const Icon(Icons.close, size: 18),
                      )
                    : null,
              ),
              const SizedBox(height: 4),
              _LibraryControlRow(
                label: 'Sort by:',
                buttons: const ['Title', 'Author', 'Rating'],
                selectedButton: _sort.label,
                ascending: _ascending,
                onPressed: _selectSort,
              ),
              const SizedBox(height: 8),
            ],
          ),
        ),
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
            child: visibleBooks.isEmpty
                ? ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(24),
                    children: [
                      if (!_failed && !_loading)
                        Text(
                          _books.isEmpty
                              ? 'Your library is empty. Add a book to get started.'
                              : filtering
                              ? 'No books match your filters.'
                              : 'No books match your search.',
                        ),
                      if (!_failed && !_loading && filtering)
                        TextButton(
                          onPressed: () => setState(_appliedFilters.clear),
                          child: const Text('Clear filters'),
                        ),
                    ],
                  )
                : ListView.separated(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(16),
                    itemCount: visibleBooks.length,
                    separatorBuilder: (context, index) =>
                        const SizedBox(height: 12),
                    itemBuilder: (context, index) {
                      final book = visibleBooks[index];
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

class _LibraryFilterSheet extends StatefulWidget {
  const _LibraryFilterSheet({
    required this.title,
    required this.options,
    required this.selection,
  });

  final String title;
  final Map<String, String> options;
  final Set<String> selection;

  @override
  State<_LibraryFilterSheet> createState() => _LibraryFilterSheetState();
}

class _LibraryFilterSheetState extends State<_LibraryFilterSheet> {
  late final _draft = Set<String>.of(widget.selection);

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.75,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(widget.title, style: Theme.of(context).textTheme.titleLarge),
              Wrap(
                spacing: 12,
                children: [
                  TextButton(
                    onPressed: () => setState(() {
                      _draft.clear();
                      _draft.addAll(widget.options.keys);
                    }),
                    child: const Text('Select All'),
                  ),
                  TextButton(
                    onPressed: () => setState(_draft.clear),
                    child: const Text('Clear'),
                  ),
                ],
              ),
              Expanded(
                child: ListView(
                  children: [
                    for (final option in widget.options.entries)
                      CheckboxListTile(
                        title: Text(option.value),
                        value: _draft.contains(option.key),
                        onChanged: (checked) => setState(() {
                          if (checked == true) {
                            _draft.add(option.key);
                          } else {
                            _draft.remove(option.key);
                          }
                        }),
                      ),
                  ],
                ),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(context, Set<String>.of(_draft)),
                child: const Text('Apply Filters'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _LibraryControlRow extends StatelessWidget {
  const _LibraryControlRow({
    required this.label,
    required this.buttons,
    this.selectedButton,
    this.ascending = true,
    this.onPressed,
    this.activeButtons = const {},
    this.trailing,
  });

  final String label;
  final List<String> buttons;
  final String? selectedButton;
  final bool ascending;
  final ValueChanged<String>? onPressed;
  final Set<String> activeButtons;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: 80,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Text(label),
          ),
        ),
        Expanded(
          child: Wrap(
            spacing: 8,
            runSpacing: 4,
            children: [
              for (final label in buttons)
                FilledButton(
                  onPressed: onPressed == null ? null : () => onPressed!(label),
                  style: FilledButton.styleFrom(
                    backgroundColor: colors.primary,
                    foregroundColor: colors.onPrimary,
                    disabledBackgroundColor: colors.primary,
                    disabledForegroundColor: colors.onPrimary,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    minimumSize: const Size(64, 32),
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 4,
                    ),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (activeButtons.contains(label)) ...[
                        Icon(
                          Icons.circle,
                          key: ValueKey('active-filter-$label'),
                          size: 8,
                          semanticLabel: '$label filter active',
                        ),
                        const SizedBox(width: 6),
                      ],
                      Text(label),
                      if (label == selectedButton) ...[
                        const SizedBox(width: 4),
                        Icon(
                          ascending ? Icons.arrow_upward : Icons.arrow_downward,
                          size: 16,
                          semanticLabel: ascending ? 'Ascending' : 'Descending',
                        ),
                      ],
                    ],
                  ),
                ),
              ?trailing,
            ],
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
                shelfLocation: widget.book.shelfLocation,
              ),
            );
          },
          child: const Text('Save'),
        ),
      ],
    );
  }
}
