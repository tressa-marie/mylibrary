namespace MyLibrary.Api.OwnedBooks;

public sealed class SelectedBooksRequest
{
    public Guid[]? BookIds { get; set; }
    public Guid? ShelfId { get; set; }

    public Dictionary<string, string[]> Validate()
    {
        var errors = new Dictionary<string, string[]>();
        if (BookIds is null || BookIds.Length == 0 || BookIds.Contains(Guid.Empty)
            || BookIds.Distinct().Count() != BookIds.Length)
            errors["bookIds"] = ["Select one or more distinct library books."];
        return errors;
    }
}
