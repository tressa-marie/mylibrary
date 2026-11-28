import 'package:flutter/painting.dart';

const genreOptions = [
  'Fantasy',
  'Historical',
  'Horror',
  'LGBT',
  'Literary',
  'Magical Realism',
  'Mystery',
  'Non-fiction',
  'Paranormal',
  'Poetry',
  'Romance',
  'Science Fiction',
  'Thriller',
  'Young Adult',
];

// Match web/src/app/shared/genre-color.ts, including the fallback color.
const _genreColors = {
  'romance': Color(0xFFB6468F),
  'fantasy': Color(0xFF7C23A0),
  'science fiction': Color(0xFF828C23),
  'literary': Color(0xFF5C4412),
  'young adult': Color(0xFF203B8B),
  'thriller': Color(0xFFAF3B0D),
  'horror': Color(0xFF7C1418),
  'historical': Color(0xFFE09F3E),
  'magical realism': Color(0xFF0C6B6E),
  'mystery': Color(0xFF297227),
  'lgbt': Color(0xFF7449BB),
  'poetry': Color(0xFF2D5A51),
  'non-fiction': Color(0xFF7E7E7E),
  'paranormal': Color(0xFF3949AB),
};

Color genreColor(String genre) =>
    _genreColors[genre.trim().toLowerCase()] ?? const Color(0xFF959595);

Color genreTextColor(String genre) {
  final background = genreColor(genre);
  return background == const Color(0xFFE09F3E) ||
          background == const Color(0xFF959595)
      ? const Color(0xFF000000)
      : const Color(0xFFFFFFFF);
}
