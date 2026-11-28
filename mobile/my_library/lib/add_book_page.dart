import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import 'book_draft.dart';
import 'genre_color.dart';
import 'library_api.dart';

class AddBookPage extends StatefulWidget {
  const AddBookPage({super.key, required this.api, this.source});

  final LibraryApi api;
  final CatalogBook? source;

  @override
  State<AddBookPage> createState() => _AddBookPageState();
}

class _AddBookPageState extends State<AddBookPage> {
  final _form = GlobalKey<FormState>();
  late final _draft = BookDraft(source: widget.source?.data);
  late final _fields = <String, TextEditingController>{
    'title': TextEditingController(text: widget.source?.title ?? ''),
    'author': TextEditingController(text: widget.source?.author ?? ''),
    'isbn': TextEditingController(text: widget.source?.isbn ?? ''),
    'rating': TextEditingController(),
    'purchaseLocation': TextEditingController(),
    'description': TextEditingController(text: _draft.description),
    'publisher': TextEditingController(text: _draft.publisher),
    'publicationYear': TextEditingController(
      text: _draft.publicationYear?.toString() ?? '',
    ),
    'edition': TextEditingController(),
    'pageCount': TextEditingController(
      text: _draft.pageCount?.toString() ?? '',
    ),
  };
  List<LibraryShelf> _shelves = [];
  bool _loadingShelves = true;
  bool _shelfFailure = false;
  String? _purchaseChoice;
  bool _saving = false;
  String? _error;

  static const _purchaseLocations = [
    'Book of the Month',
    'Book Loft',
    'Blue Couch',
    'Half Priced Books',
    'Other',
  ];
  static const _genders = {
    'male': 'Man',
    'female': 'Woman',
    '': 'Not specified',
    'unknown': 'Unknown',
    'non-binary': 'Non-Binary',
  };

  @override
  void initState() {
    super.initState();
    _loadShelves();
  }

  @override
  void dispose() {
    for (final field in _fields.values) {
      field.dispose();
    }
    super.dispose();
  }

  Future<void> _loadShelves() async {
    setState(() {
      _loadingShelves = true;
      _shelfFailure = false;
    });
    try {
      final shelves = await widget.api.loadShelves();
      if (mounted) setState(() => _shelves = shelves);
    } catch (error, stackTrace) {
      if (kDebugMode) {
        debugPrint('[AddBookPage] Shelf loading failed: $error');
        debugPrintStack(stackTrace: stackTrace);
      }
      if (mounted) setState(() => _shelfFailure = true);
    } finally {
      if (mounted) setState(() => _loadingShelves = false);
    }
  }

  String _value(String field) => _fields[field]!.text;

  Future<void> _save() async {
    if (_saving) return;
    if (!_form.currentState!.validate()) {
      setState(
        () => _error = 'Please correct the highlighted fields before saving.',
      );
      return;
    }
    FocusScope.of(context).unfocus();
    _draft.rating = double.tryParse(_value('rating').trim());
    _draft.purchaseLocation = _purchaseChoice == 'Other'
        ? _value('purchaseLocation')
        : (_purchaseChoice ?? '');
    _draft.description = _value('description');
    _draft.publisher = _value('publisher');
    _draft.publicationYear = int.tryParse(_value('publicationYear').trim());
    _draft.edition = _value('edition');
    _draft.pageCount = int.tryParse(_value('pageCount').trim());
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final saved = await widget.api.addBook(
        title: _value('title'),
        author: _value('author'),
        isbn: _value('isbn'),
        details: _draft,
      );
      if (mounted) Navigator.of(context).pop(saved);
    } catch (error, stackTrace) {
      if (kDebugMode) {
        debugPrint('[AddBookPage] Save failed: $error');
        debugPrintStack(stackTrace: stackTrace);
      }
      if (mounted) {
        setState(
          () => _error = 'Your book could not be saved. Your entries are still here; please try again.',
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  InputDecoration _decoration(String label) => InputDecoration(
    labelText: label,
    border: const OutlineInputBorder(),
    isDense: true,
    counterText: '',
  );

  Widget _text(
    String field,
    String label, {
    int? maxLength,
    int maxLines = 1,
    bool enabled = true,
    TextInputType? keyboard,
    String? Function(String?)? validator,
  }) {
    return TextFormField(
      key: ValueKey('book-$field'),
      controller: _fields[field],
      decoration: _decoration(label),
      enabled: enabled && !_saving,
      maxLength: maxLength,
      maxLines: maxLines,
      keyboardType: keyboard,
      textInputAction: maxLines == 1
          ? TextInputAction.next
          : TextInputAction.newline,
      textCapitalization: field == 'title' || field == 'author'
          ? TextCapitalization.words
          : TextCapitalization.none,
      validator: validator,
    );
  }

  Widget _dropdown(
    String field,
    String label,
    Map<String, String> options,
    String? value,
    ValueChanged<String?> onChanged, {
    bool enabled = true,
  }) {
    return DropdownButtonFormField<String>(
      key: ValueKey('book-$field'),
      initialValue: value,
      decoration: _decoration(label),
      isExpanded: true,
      items: options.entries
          .map(
            (entry) => DropdownMenuItem(
              value: entry.key,
              child: Text(
                entry.value,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          )
          .toList(),
      onChanged: enabled && !_saving ? onChanged : null,
    );
  }

  String? _integer(String? value) {
    if (value == null || value.trim().isEmpty) return null;
    final number = int.tryParse(value.trim());
    return number == null || number < 0
        ? 'Enter a whole number of 0 or greater.'
        : null;
  }

  Widget _pill(String genre) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
    decoration: BoxDecoration(
      color: genreColor(genre),
      borderRadius: BorderRadius.circular(20),
    ),
    child: Text(
      genre,
      style: TextStyle(color: genreTextColor(genre), fontSize: 13),
    ),
  );

  Future<void> _chooseGenres() async {
    final selected = _draft.genres.toSet();
    final result = await showDialog<Set<String>>(
      context: context,
      useRootNavigator: false,
      builder: (context) => StatefulBuilder(
        builder: (context, setSelectionState) => AlertDialog(
          title: const Text('Genres'),
          content: SizedBox(
            width: double.maxFinite,
            child: ListView(
              shrinkWrap: true,
              children: [
                for (final genre in genreOptions)
                  CheckboxListTile(
                    value: selected.contains(genre),
                    title: Align(
                      alignment: Alignment.centerLeft,
                      child: _pill(genre),
                    ),
                    controlAffinity: ListTileControlAffinity.leading,
                    onChanged: (checked) => setSelectionState(() {
                      checked == true
                          ? selected.add(genre)
                          : selected.remove(genre);
                    }),
                  ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, selected),
              child: const Text('Done'),
            ),
          ],
        ),
      ),
    );
    if (!mounted || result == null) return;
    setState(
      () => _draft.genres = genreOptions.where(result.contains).toList(),
    );
  }

  Widget _cover() {
    final placeholder = ColoredBox(
      color: Theme.of(context).colorScheme.surfaceContainerHighest,
      child: const Center(
        child: Padding(
          padding: EdgeInsets.all(8),
          child: Icon(Icons.menu_book_outlined, size: 32),
        ),
      ),
    );
    final cover = widget.source?.coverUrl;
    return AspectRatio(
      key: const ValueKey('book-cover'),
      aspectRatio: 2 / 3,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(4),
        child: cover == null
            ? Semantics(label: 'No book cover available', child: placeholder)
            : Image.network(
                cover,
                fit: BoxFit.cover,
                semanticLabel: 'Book cover',
                errorBuilder: (context, error, stack) => placeholder,
              ),
      ),
    );
  }

  Widget _identity() => LayoutBuilder(
    builder: (context, constraints) {
      return Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: constraints.maxWidth >= 340 ? 96 : 76,
            child: _cover(),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              children: [
                _text(
                  'title',
                  'Title',
                  maxLength: 500,
                  validator: (value) => value == null || value.trim().isEmpty
                      ? 'Enter a book title.'
                      : null,
                ),
                const SizedBox(height: 12),
                _text('author', 'Author', maxLength: 500),
                const SizedBox(height: 12),
                _dropdown(
                  'authorGender',
                  'Gender',
                  _genders,
                  _draft.authorGender,
                  (value) => setState(() => _draft.authorGender = value),
                ),
              ],
            ),
          ),
        ],
      );
    },
  );

  Widget _readingStatus() {
    final choices = Column(
      children: [
        CheckboxListTile(
          key: const ValueKey('book-read'),
          dense: true,
          visualDensity: const VisualDensity(vertical: -2),
          contentPadding: EdgeInsets.zero,
          title: const Text('Read'),
          controlAffinity: ListTileControlAffinity.leading,
          value: _draft.isRead && !_draft.isDnf,
          onChanged: (checked) => setState(() {
            _draft.isRead = checked == true;
            _draft.isDnf = false;
          }),
        ),
        CheckboxListTile(
          key: const ValueKey('book-dnf'),
          dense: true,
          visualDensity: const VisualDensity(vertical: -2),
          contentPadding: EdgeInsets.zero,
          title: const Text('Did not finish'),
          controlAffinity: ListTileControlAffinity.leading,
          value: _draft.isDnf,
          onChanged: (checked) => setState(() {
            _draft.isDnf = checked == true;
            _draft.isRead = checked == true;
          }),
        ),
      ],
    );
    final rating = _text(
      'rating',
      'Rating (0–5)',
      enabled: _draft.isRead,
      keyboard: const TextInputType.numberWithOptions(decimal: true),
      validator: (value) {
        if (!_draft.isRead || value == null || value.trim().isEmpty) {
          return null;
        }
        final rating = double.tryParse(value.trim());
        return rating == null || !rating.isFinite || rating < 0 || rating > 5
            ? 'Enter a rating from 0 to 5.'
            : null;
      },
    );
    return LayoutBuilder(
      builder: (context, constraints) {
        if (constraints.maxWidth < 340 ||
            MediaQuery.textScalerOf(context).scale(1) > 1.3) {
          return Column(children: [choices, const SizedBox(height: 8), rating]);
        }
        return Row(
          children: [
            Expanded(flex: 3, child: choices),
            const SizedBox(width: 12),
            Expanded(flex: 2, child: rating),
          ],
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 640),
          child: AbsorbPointer(
            absorbing: _saving,
            child: Form(
              key: _form,
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        const BackButton(),
                        Expanded(
                          child: Text(
                            widget.source == null ? 'Add Manually' : 'Add Book',
                            style: Theme.of(context).textTheme.headlineSmall,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    _identity(),
                    const SizedBox(height: 12),
                    _readingStatus(),
                    const SizedBox(height: 20),
                    Semantics(
                      button: true,
                      label: 'Select genres',
                      child: InkWell(
                        key: const ValueKey('book-genres'),
                        onTap: _chooseGenres,
                        borderRadius: BorderRadius.circular(4),
                        child: InputDecorator(
                          decoration: _decoration('Genres').copyWith(
                            floatingLabelBehavior: FloatingLabelBehavior.always,
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: _draft.genres.isEmpty
                                    ? const Text('Select genres')
                                    : Wrap(
                                        spacing: 6,
                                        runSpacing: 6,
                                        children: _draft.genres
                                            .map(_pill)
                                            .toList(),
                                      ),
                              ),
                              const Icon(Icons.arrow_drop_down),
                            ],
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    _dropdown(
                      'shelf',
                      'Shelf location',
                      {
                        '': 'No shelf',
                        for (final shelf in _shelves) shelf.id: shelf.name,
                      },
                      _draft.shelfId ?? '',
                      (value) => setState(() {
                        final shelf = _shelves
                            .where((shelf) => shelf.id == value)
                            .firstOrNull;
                        _draft.shelfId = shelf?.id;
                        _draft.shelfLocation = shelf?.location;
                      }),
                      enabled: !_loadingShelves && !_shelfFailure,
                    ),
                    if (_loadingShelves)
                      const Padding(
                        padding: EdgeInsets.only(top: 8),
                        child: Text('Loading shelves…'),
                      ),
                    if (_shelfFailure)
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Shelves could not be loaded. You can retry or save without a shelf.',
                          ),
                          TextButton(
                            onPressed: _loadShelves,
                            child: const Text('Retry shelves'),
                          ),
                        ],
                      ),
                    if (!_loadingShelves && !_shelfFailure && _shelves.isEmpty)
                      const Padding(
                        padding: EdgeInsets.only(top: 8),
                        child: Text(
                          'No shelves yet. You can save without a shelf.',
                        ),
                      ),
                    const SizedBox(height: 16),
                    _dropdown(
                      'purchaseChoice',
                      'Purchase location',
                      {
                        for (final location in _purchaseLocations)
                          location: location,
                      },
                      _purchaseChoice,
                      (value) => setState(() => _purchaseChoice = value),
                    ),
                    if (_purchaseChoice == 'Other') ...[
                      const SizedBox(height: 16),
                      _text(
                        'purchaseLocation',
                        'Other purchase location',
                        maxLength: 500,
                        validator: (value) =>
                            value == null || value.trim().isEmpty
                            ? 'Enter the purchase location.'
                            : null,
                      ),
                    ],
                    const SizedBox(height: 16),
                    _dropdown(
                      'format',
                      'Format',
                      const {
                        'Paperback': 'Paperback',
                        'Hardcover': 'Hardcover',
                      },
                      _draft.format,
                      (value) => setState(() => _draft.format = value),
                    ),
                    const SizedBox(height: 16),
                    _text(
                      'isbn',
                      'ISBN',
                      validator: (value) {
                        final isbn = (value ?? '')
                            .replaceAll(RegExp(r'[\s-]'), '')
                            .toUpperCase();
                        return isbn.isEmpty ||
                                RegExp(r'^(\d{13}|\d{9}[\dX])$').hasMatch(isbn)
                            ? null
                            : 'Enter a 10- or 13-character ISBN.';
                      },
                    ),
                    const SizedBox(height: 16),
                    _text(
                      'description',
                      'Description',
                      maxLength: 20000,
                      maxLines: 5,
                    ),
                    const SizedBox(height: 8),
                    ExpansionTile(
                      key: const ValueKey('book-advanced'),
                      title: const Text('Advanced Options'),
                      tilePadding: EdgeInsets.zero,
                      maintainState: true,
                      children: [
                        _text('publisher', 'Publisher', maxLength: 500),
                        const SizedBox(height: 16),
                        _text(
                          'publicationYear',
                          'Publication year',
                          keyboard: TextInputType.number,
                          validator: _integer,
                        ),
                        const SizedBox(height: 16),
                        _text('edition', 'Edition', maxLength: 500),
                        const SizedBox(height: 16),
                        _text(
                          'pageCount',
                          'Page count',
                          keyboard: TextInputType.number,
                          validator: _integer,
                        ),
                        const SizedBox(height: 16),
                      ],
                    ),
                    const SizedBox(height: 24),
                    if (_error != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: Semantics(
                          liveRegion: true,
                          child: Text(
                            _error!,
                            style: TextStyle(
                              color: Theme.of(context).colorScheme.error,
                            ),
                          ),
                        ),
                      ),
                    SizedBox(
                      height: 48,
                      child: FilledButton(
                        key: const ValueKey('book-submit'),
                        onPressed: _saving ? null : _save,
                        child: Text(_saving ? 'Adding…' : 'Add Book'),
                      ),
                    ),
                    const SizedBox(height: 16),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
