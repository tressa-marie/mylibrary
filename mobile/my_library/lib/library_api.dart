import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import 'book_draft.dart';

class LibraryBook {
  const LibraryBook({
    required this.id,
    required this.title,
    required this.author,
    required this.genres,
    this.isRead = false,
    this.rating,
    this.coverUrl,
    this.shelfLocation,
  });

  final String id;
  final String title;
  final String author;
  final List<String> genres;
  final bool isRead;
  final double? rating;
  final String? coverUrl;
  final String? shelfLocation;

  factory LibraryBook.fromJson(Map<String, dynamic> json, Uri baseUri) {
    final cover = json['coverUrl'] as String?;
    return LibraryBook(
      id: json['id'] as String,
      title: json['title'] as String,
      author: json['author'] as String? ?? '',
      genres: (json['genres'] as List<dynamic>? ?? []).cast<String>(),
      isRead: json['isRead'] as bool? ?? false,
      rating: (json['rating'] as num?)?.toDouble(),
      shelfLocation: json['shelfLocation'] as String?,
      coverUrl: cover == null || cover.isEmpty
          ? null
          : baseUri.resolve(cover).toString(),
    );
  }
}

class LibraryApi {
  LibraryApi({http.Client? client, Uri? baseUri})
    : _client = client ?? http.Client(),
      baseUri = baseUri ?? _defaultBaseUri;

  final http.Client _client;
  final Uri baseUri;
  final booksChanged = ValueNotifier<int>(0);

  static Uri get _defaultBaseUri {
    const configured = String.fromEnvironment('API_BASE_URL');
    if (configured.isNotEmpty) return Uri.parse(configured);
    if (kIsWeb) return Uri.base.resolve('/');
    return Uri.parse(
      defaultTargetPlatform == TargetPlatform.android
          ? 'http://10.0.2.2:5080/'
          : 'http://localhost:5080/',
    );
  }

  Uri _uri(String path) => baseUri.resolve('/api/library/books$path');

  Future<dynamic> _readResponse(
    String method,
    Uri uri,
    Future<http.Response> Function() send,
  ) async {
    int? statusCode;
    try {
      final response = await send().timeout(const Duration(seconds: 15));
      statusCode = response.statusCode;
      if (statusCode < 200 || statusCode >= 300) {
        throw Exception('Library request failed (HTTP $statusCode).');
      }
      return jsonDecode(response.body);
    } catch (error, stackTrace) {
      if (kDebugMode) {
        // Keep request/response bodies and headers out of logs: they can
        // contain book data or server credentials in development errors.
        final endpoint = '${uri.origin}${uri.path}';
        debugPrint(
          '[LibraryApi] $method $endpoint failed '
          '(HTTP ${statusCode ?? 'no response'}): $error',
        );
        debugPrintStack(stackTrace: stackTrace);
      }
      rethrow;
    }
  }

  Future<List<LibraryBook>> loadBooks() async {
    final uri = _uri('');
    final data = await _readResponse(
      'GET',
      uri,
      () => _client.get(uri),
    ) as List<dynamic>;
    return data
        .map(
          (item) => LibraryBook.fromJson(item as Map<String, dynamic>, baseUri),
        )
        .toList();
  }

  Future<List<CatalogBook>> searchBooks(String query) async {
    final uri = baseUri
        .resolve('/api/books')
        .replace(queryParameters: {'query': query.trim(), 'field': 'all'});
    final data = await _readResponse(
      'GET',
      uri,
      () => _client.get(uri),
    ) as Map<String, dynamic>;
    return (data['books'] as List<dynamic>)
        .map((item) => CatalogBook(item as Map<String, dynamic>, baseUri))
        .toList();
  }

  Future<LibraryBook> addBook({
    required String title,
    required String author,
    required String isbn,
    CatalogBook? source,
    BookDraft? details,
  }) async {
    final uri = _uri('');
    final draft = details ?? BookDraft(source: source?.data);
    draft.title = title;
    draft.author = author;
    draft.isbn = isbn;
    final data = await _readResponse(
      'POST',
      uri,
      () => _client.post(
        uri,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(draft.toJson()),
      ),
    );
    final saved = LibraryBook.fromJson(data as Map<String, dynamic>, baseUri);
    booksChanged.value++;
    return saved;
  }

  Future<List<LibraryShelf>> loadShelves() async {
    final uri = baseUri.resolve('/api/shelves');
    final data = await _readResponse(
      'GET',
      uri,
      () => _client.get(uri),
    ) as List<dynamic>;
    return data
        .map((item) => LibraryShelf.fromJson(item as Map<String, dynamic>))
        .toList()
      ..sort(
        (left, right) =>
            left.name.toLowerCase().compareTo(right.name.toLowerCase()),
      );
  }

  Future<LibraryBook> markRead(String id) async {
    final uri = _uri('/${Uri.encodeComponent(id)}/read');
    final data = await _readResponse(
      'PATCH',
      uri,
      () => _client.patch(
        uri,
        headers: {'Content-Type': 'application/json'},
        body: '{}',
      ),
    );
    return LibraryBook.fromJson(data as Map<String, dynamic>, baseUri);
  }

  Future<LibraryBook> updateBook(LibraryBook book) async {
    final uri = _uri('/${Uri.encodeComponent(book.id)}');
    // PUT replaces all editable fields. Read the full record first so editing
    // the mobile subset preserves ISBN, shelf, dates, costs, and edition data.
    final original = await _readResponse(
      'GET',
      uri,
      () => _client.get(uri),
    ) as Map<String, dynamic>;
    final data = await _readResponse(
      'PUT',
      uri,
      () => _client.put(
        uri,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          ...original,
          'title': book.title,
          'author': book.author,
          'genres': book.genres,
          'rating': book.rating,
        }),
      ),
    );
    return LibraryBook.fromJson(data as Map<String, dynamic>, baseUri);
  }

  void close() {
    booksChanged.dispose();
    _client.close();
  }
}

class CatalogBook {
  CatalogBook(this.data, this.baseUri);

  final Map<String, dynamic> data;
  final Uri baseUri;

  String get id => data['id'] as String;
  String get title => data['title'] as String;
  int? get publicationYear => data['publicationYear'] as int?;
  String get author =>
      (data['authors'] as List<dynamic>? ?? []).cast<String>().join(', ');
  String get isbn {
    final values = (data['isbns'] as List<dynamic>? ?? []).cast<String>();
    return values.where((value) => value.length == 13).firstOrNull ??
        values.firstOrNull ??
        '';
  }

  String? get coverUrl {
    final cover = data['coverUrl'] as String?;
    return cover == null || cover.isEmpty
        ? null
        : baseUri.resolve(cover).toString();
  }
}
