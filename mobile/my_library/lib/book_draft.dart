// Editable values shared by the mobile form and its API request.
class BookDraft {
  BookDraft({Map<String, dynamic>? source})
    : sourceBookId = source?['id'] as String?,
      coverUrl = source?['coverUrl'] as String?,
      description = source?['description'] as String? ?? '',
      publisher = source?['publisher'] as String? ?? '',
      publicationYear = source?['publicationYear'] as int?,
      pageCount = source?['pageCount'] as int?;

  final String? sourceBookId;
  final String? coverUrl;
  String title = '';
  String author = '';
  String isbn = '';
  String? authorGender;
  bool isRead = false;
  bool isDnf = false;
  double? rating;
  List<String> genres = [];
  String? shelfId;
  String? shelfLocation;
  String purchaseLocation = '';
  String? format;
  String description;
  String publisher;
  int? publicationYear;
  String edition = '';
  int? pageCount;

  static String? _optional(String? value) {
    final trimmed = value?.trim();
    return trimmed == null || trimmed.isEmpty ? null : trimmed;
  }

  Map<String, dynamic> toJson() => {
    'sourceBookId': sourceBookId,
    'coverUrl': coverUrl,
    'title': title.trim(),
    'author': author.trim(),
    'isbn': _optional(isbn.replaceAll(RegExp(r'[\s-]'), '').toUpperCase()),
    'authorGender': _optional(authorGender),
    'isRead': isRead,
    'isDnf': isDnf,
    'rating': isRead ? rating : null,
    'genres': [...genres],
    'shelfId': shelfId,
    'shelfLocation': shelfLocation,
    'purchaseLocation': _optional(purchaseLocation),
    'format': _optional(format),
    'description': _optional(description),
    'publisher': _optional(publisher),
    'publicationYear': publicationYear,
    'edition': _optional(edition),
    'pageCount': pageCount,
  };
}

class LibraryShelf {
  const LibraryShelf({required this.id, required this.name, this.room});

  factory LibraryShelf.fromJson(Map<String, dynamic> json) => LibraryShelf(
    id: json['id'] as String,
    name: json['name'] as String,
    room: json['room'] as String?,
  );

  final String id;
  final String name;
  final String? room;

  String get location =>
      '$name${room == null || room!.isEmpty ? '' : ' ($room)'}';
}
