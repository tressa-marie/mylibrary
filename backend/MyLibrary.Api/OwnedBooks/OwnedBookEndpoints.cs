using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using System.Text.RegularExpressions;
using System.Data.Common;
using MyLibrary.Api.Data;

namespace MyLibrary.Api.OwnedBooks;

public static class OwnedBookEndpoints
{
    public static void MapOwnedBooks(this WebApplication app)
    {
        MapRoutes(app, "/api/library/books");
        // Compatibility with the current add-book frontend.
        MapRoutes(app, "/api/owned-books");
    }

    private static IQueryable<OwnedBook> LibraryBooks(LibraryDbContext db) =>
        db.OwnedBooks.AsNoTracking().Include(x => x.Shelf).Include(x => x.EditionDetails).ThenInclude(x => x.Book);

    private static OwnedBook WithShelfLabel(OwnedBook book)
    {
        if (book.Shelf is not null) book.ShelfLocation = book.Shelf.DisplayName;
        return book;
    }

    private static async Task<Dictionary<string, string[]>> ValidateAsync(
        OwnedBook book, LibraryDbContext db, CancellationToken ct)
    {
        var errors = CreateOwnedBookRequest.Validate(book);
        if (book.ShelfId is { } shelfId)
        {
            var shelf = await db.Shelves.AsNoTracking().SingleOrDefaultAsync(x => x.Id == shelfId, ct);
            if (shelf is null) errors["shelfId"] = ["Choose an existing shelf, or leave it blank."];
            else book.ShelfLocation = shelf.DisplayName;
        }
        return errors;
    }

    private static async Task<IResult> ChangeSelectionAsync(
        SelectedBooksRequest request, LibraryDbContext db, bool delete, CancellationToken ct)
    {
        var errors = request.Validate();
        if (!delete && (request.ShelfId is null || request.ShelfId == Guid.Empty))
            errors["shelfId"] = ["Choose an existing destination shelf."];
        if (errors.Count > 0) return Results.ValidationProblem(errors);
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var selected = db.OwnedBooks.Where(book => request.BookIds!.Contains(book.Id));
            string? shelfLocation = null;
            int changedCount;
            if (delete)
                changedCount = await selected.ExecuteDeleteAsync(ct);
            else
            {
                var shelf = await db.Shelves.AsNoTracking().SingleOrDefaultAsync(x => x.Id == request.ShelfId, ct);
                if (shelf is null)
                    return Results.ValidationProblem(new Dictionary<string, string[]> {
                        ["shelfId"] = ["Choose an existing destination shelf."]
                    });
                shelfLocation = shelf.DisplayName;
                changedCount = await selected.ExecuteUpdateAsync(setters => setters
                    .SetProperty(book => book.ShelfId, request.ShelfId)
                    .SetProperty(book => book.ShelfLocation, shelfLocation), ct);
            }
            if (changedCount != request.BookIds!.Length)
                return Results.ValidationProblem(new Dictionary<string, string[]> {
                    ["bookIds"] = ["One or more selected books no longer exist. Refresh your library and select the books again."]
                }); // Disposing the uncommitted transaction rolls back the entire operation.
            await transaction.CommitAsync(ct);
            return delete
                ? Results.Ok(new { deletedBookCount = changedCount })
                : Results.Ok(new { movedBookCount = changedCount, shelfId = request.ShelfId, shelfLocation });
        }
        catch (DbException ex)
        {
            db.GetService<ILoggerFactory>().CreateLogger("OwnedBooks").LogError(ex, "Could not change selected books.");
            return Results.Problem(statusCode: 500, title: "Unable to update selected books",
                detail: "Your selected books could not be updated. Please try again.");
        }
    }

    private static void MapRoutes(WebApplication app, string path)
    {
        var group = app.MapGroup(path);
        group.MapPost("/bulk-move", (SelectedBooksRequest request, LibraryDbContext db, CancellationToken ct) =>
            ChangeSelectionAsync(request, db, false, ct));
        group.MapPost("/bulk-delete", (SelectedBooksRequest request, LibraryDbContext db, CancellationToken ct) =>
            ChangeSelectionAsync(request, db, true, ct));
        group.MapGet("/duplicates", async (string? title, string? isbn, LibraryDbContext db, CancellationToken ct) =>
        {
            var normalizedTitle = title?.Trim().ToLowerInvariant();
            var normalizedIsbn = Regex.Replace(isbn ?? "", @"[\s-]", "").ToUpperInvariant();
            return Results.Ok((await LibraryBooks(db)
                .Where(book =>
                    (!string.IsNullOrEmpty(normalizedTitle) && book.EditionDetails.Book.Title.Trim().ToLower() == normalizedTitle)
                    || (normalizedIsbn != "" && book.EditionDetails.Isbn == normalizedIsbn))
                .OrderBy(book => book.EditionDetails.Book.Title).ThenBy(book => book.Id)
                .ToArrayAsync(ct)).Select(WithShelfLabel));
        });
        group.MapPatch("/{id:guid}/read", async (Guid id, MarkBookReadRequest request, LibraryDbContext db, CancellationToken ct) =>
        {
            var book = await db.OwnedBooks.Include(x => x.Shelf).Include(x => x.EditionDetails).ThenInclude(x => x.Book)
                .SingleOrDefaultAsync(x => x.Id == id, ct);
            if (book is null) return Results.NotFound();
            if (request.Rating is { } rating && (!double.IsFinite(rating) || rating < 0 || rating > 5))
                return Results.ValidationProblem(new Dictionary<string, string[]> {
                    ["rating"] = ["Rating must be between 0 and 5."]
                });
            book.IsRead = true;
            book.DateRead = request.DateRead ?? DateOnly.FromDateTime(DateTime.Today);
            if (request.Rating is not null) book.Rating = request.Rating;
            try
            {
                await db.SaveChangesAsync(ct);
                return Results.Ok(WithShelfLabel(book));
            }
            catch (DbUpdateException ex)
            {
                app.Logger.LogError(ex, "Could not mark an owned book as read.");
                return Results.Problem(statusCode: 500, title: "Unable to mark book as read",
                    detail: "Your book could not be updated. Please try again.");
            }
        });
        group.MapPost("", async (CreateOwnedBookRequest request, LibraryDbContext db, CancellationToken ct) =>
        {
            var book = request.ToEntity();
            var errors = await ValidateAsync(book, db, ct);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            db.OwnedBooks.Add(book);
            try
            {
                await db.SaveChangesAsync(ct);
                return Results.Created($"{path}/{book.Id}", book);
            }
            catch (DbUpdateException ex)
            {
                app.Logger.LogError(ex, "Could not save an owned book.");
                return Results.Problem(statusCode: 500, title: "Unable to save book",
                    detail: "Your book could not be saved. Please try again.");
            }
        });
        group.MapPut("/{id:guid}", async (Guid id, CreateOwnedBookRequest request, LibraryDbContext db, CancellationToken ct) =>
        {
            var book = await db.OwnedBooks.Include(x => x.EditionDetails).ThenInclude(x => x.Book)
                .SingleOrDefaultAsync(x => x.Id == id, ct);
            if (book is null) return Results.NotFound();

            // Validate before changing any tracked work, edition, or owned-copy data.
            var candidate = request.ToEntity();
            var errors = await ValidateAsync(candidate, db, ct);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            request.ApplyTo(book);
            book.ShelfLocation = candidate.ShelfLocation;
            try
            {
                await db.SaveChangesAsync(ct);
                return Results.Ok(book);
            }
            catch (DbUpdateException ex)
            {
                app.Logger.LogError(ex, "Could not update an owned book.");
                return Results.Problem(statusCode: 500, title: "Unable to update book",
                    detail: "Your book could not be updated. Please try again.");
            }
        });
        group.MapDelete("/{id:guid}", async (Guid id, LibraryDbContext db, CancellationToken ct) =>
        {
            var book = await db.OwnedBooks.SingleOrDefaultAsync(x => x.Id == id, ct);
            if (book is null) return Results.NotFound();
            db.OwnedBooks.Remove(book);
            try
            {
                await db.SaveChangesAsync(ct);
                return Results.NoContent();
            }
            catch (DbUpdateException ex)
            {
                app.Logger.LogError(ex, "Could not delete an owned book.");
                return Results.Problem(statusCode: 500, title: "Unable to delete book",
                    detail: "Your book could not be deleted. Please try again.");
            }
        });
        group.MapGet("/{id:guid}", async (Guid id, LibraryDbContext db, CancellationToken ct) =>
        {
            var book = await LibraryBooks(db).SingleOrDefaultAsync(book => book.Id == id, ct);
            return book is null ? Results.NotFound() : Results.Ok(WithShelfLabel(book));
        });
        group.MapGet("", async (LibraryDbContext db, CancellationToken ct) =>
            Results.Ok((await db.OwnedBooks.AsNoTracking().OrderBy(book => book.Id)
                .Select(book => new { Shelf = book.Shelf, Summary = new LibraryBookSummary(
                    book.Id, book.EditionDetails.Book.Title, book.EditionDetails.Book.Author,
                    book.EditionDetails.Book.Genres, book.IsRead, book.Rating,
                    book.ShelfId, book.ShelfLocation, book.EditionDetails.Book.AuthorGender,
                    book.IsDnf, book.WantToSell, book.BookCost, book.DateAcquired, book.DateRead, book.EditionDetails.PageCount,
                    book.DateAdded, book.EditionDetails.CoverUrl) })
                .ToArrayAsync(ct)).Select(row => row.Summary with {
                    ShelfLocation = row.Shelf?.DisplayName ?? row.Summary.ShelfLocation
                })));
    }
}
