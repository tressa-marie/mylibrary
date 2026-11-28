import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:my_library/library_api.dart';

void main() {
  final baseUri = Uri.parse('http://localhost:5080/');

  test('Loads database summaries and resolves relative covers', () async {
    final api = LibraryApi(
      baseUri: baseUri,
      client: MockClient((request) async {
        expect(request.method, 'GET');
        expect(request.url.path, '/api/library/books');
        return http.Response(
          jsonEncode([
            {
              'id': 'saved-id',
              'title': 'Saved book',
              'author': 'Saved author',
              'genres': ['History'],
              'isRead': true,
              'rating': 0,
              'coverUrl': '/api/books/source-id/cover',
            },
            {'id': 'no-cover', 'title': 'No cover', 'genres': null},
          ]),
          200,
        );
      }),
    );
    addTearDown(api.close);
    final books = await api.loadBooks();
    expect(books.first.id, 'saved-id');
    expect(books.first.rating, 0);
    expect(books.first.genres, ['History']);
    expect(
      books.first.coverUrl,
      'http://localhost:5080/api/books/source-id/cover',
    );
    expect(books.last.coverUrl, isNull);
    expect(books.last.genres, isEmpty);
  });

  test(
    'Edit preserves fields outside the mobile form from the full record',
    () async {
      final original = <String, dynamic>{
        'id': 'saved-id',
        'title': 'Original',
        'author': 'Author',
        'genres': ['Old'],
        'isRead': true,
        'rating': 3,
        'isbn': '9781234567890',
        'shelfId': 'shelf-id',
        'dateRead': '2026-01-01',
        'bookCost': 12.99,
        'pageCount': 250,
        'coverUrl': '/api/books/source/cover',
        'sourceBookId': 'source',
        'publicationYear': 2000,
        'publisher': 'Publisher',
        'edition': 'Hardcover',
      };
      final methods = <String>[];
      final api = LibraryApi(
        baseUri: baseUri,
        client: MockClient((request) async {
          methods.add(request.method);
          expect(request.url.path, '/api/library/books/saved-id');
          if (request.method == 'GET') {
            return http.Response(jsonEncode(original), 200);
          }
          final updated = jsonDecode(request.body) as Map<String, dynamic>;
          expect(updated, {
            ...original,
            'title': 'Edited',
            'author': 'New author',
            'genres': ['New'],
            'rating': 4.5,
          });
          return http.Response(jsonEncode(updated), 200);
        }),
      );
      addTearDown(api.close);
      final saved = await api.updateBook(
        const LibraryBook(
          id: 'saved-id',
          title: 'Edited',
          author: 'New author',
          genres: ['New'],
          isRead: true,
          rating: 4.5,
        ),
      );
      expect(methods, ['GET', 'PUT']);
      expect(saved.title, 'Edited');
      expect(saved.coverUrl, 'http://localhost:5080/api/books/source/cover');
    },
  );

  test('Mark read uses the dedicated endpoint and server response', () async {
    final api = LibraryApi(
      baseUri: baseUri,
      client: MockClient((request) async {
        expect(request.method, 'PATCH');
        expect(request.url.path, '/api/library/books/saved-id/read');
        expect(jsonDecode(request.body), isEmpty);
        return http.Response(
          jsonEncode({
            'id': 'saved-id',
            'title': 'Book',
            'isRead': true,
            'rating': 4,
          }),
          200,
        );
      }),
    );
    addTearDown(api.close);
    final saved = await api.markRead('saved-id');
    expect(saved.isRead, isTrue);
    expect(saved.rating, 4);
  });

  test('Failed requests throw instead of returning sample data', () async {
    final api = LibraryApi(
      baseUri: baseUri,
      client: MockClient((request) async => http.Response('Unavailable', 500)),
    );
    addTearDown(api.close);
    await expectLater(api.loadBooks(), throwsException);
    await expectLater(api.markRead('saved-id'), throwsException);
  });
}
