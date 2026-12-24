namespace MyLibrary.Api.Shelves;

public sealed record MoveShelfBooksRequest(Guid FromShelfId, Guid ToShelfId);
