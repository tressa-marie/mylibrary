using System.Net;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using MyLibrary.Api.Data;

internal static class SelectedBooksTests
{
    public static async Task RunAsync(
        Func<HttpMethod, string, object?, HttpStatusCode, Task<JsonNode?>> request, IServiceProvider services)
    {
        void Check(bool condition, string message)
        {
            if (!condition) throw new Exception(message);
        }
        const string books = "/api/library/books";
        var source = await request(HttpMethod.Post, "/api/shelves", new { name = "Source" }, HttpStatusCode.Created);
        var destination = await request(HttpMethod.Post, "/api/shelves", new { name = "Destination", room = "Study", description = "Study" }, HttpStatusCode.Created);
        var sourceId = source!["id"]!.GetValue<Guid>();
        var destinationId = destination!["id"]!.GetValue<Guid>();
        var fixtures = new List<JsonNode>();
        foreach (var shelfId in new Guid?[] { sourceId, sourceId, destinationId, null })
        {
            var saved = await request(HttpMethod.Post, books, new {
                title = $"Selected fixture {fixtures.Count}", author = "Test author", shelfId,
                shelfLocation = "Original label", dateAdded = "2025-06-15", dateRead = "2025-07-01",
                isRead = true, rating = 4.5, genres = new[] { "Fantasy" }, purchaseLocation = "Storyline"
            }, HttpStatusCode.Created);
            fixtures.Add((await request(HttpMethod.Get, $"{books}/{saved!["id"]}", null, HttpStatusCode.OK))!);
        }
        var firstId = fixtures[0]["id"]!.GetValue<Guid>();
        var lastId = fixtures[3]["id"]!.GetValue<Guid>();
        foreach (var invalidIds in new Guid[]?[] {
            null, [], [Guid.Empty], [firstId, firstId], [firstId, Guid.NewGuid()]
        })
        {
            foreach (var operation in new[] { "bulk-move", "bulk-delete" })
                await request(HttpMethod.Post, $"{books}/{operation}", new { bookIds = invalidIds, shelfId = destinationId }, HttpStatusCode.BadRequest);
            foreach (var fixture in fixtures)
                Check(JsonNode.DeepEquals(fixture, await request(HttpMethod.Get, $"{books}/{fixture["id"]}", null, HttpStatusCode.OK)),
                    "Invalid bulk requests must roll back every selected book, including valid IDs mixed with missing IDs.");
        }
        foreach (var shelfId in new Guid?[] { null, Guid.Empty, Guid.NewGuid() })
            await request(HttpMethod.Post, books + "/bulk-move", new { bookIds = new[] { firstId, lastId }, shelfId }, HttpStatusCode.BadRequest);
        var selected = new[] { firstId, lastId };
        var moved = await request(HttpMethod.Post, books + "/bulk-move", new { bookIds = selected, shelfId = destinationId }, HttpStatusCode.OK);
        Check(moved!["movedBookCount"]!.GetValue<int>() == 2 && moved["shelfId"]!.GetValue<Guid>() == destinationId
            && moved["shelfLocation"]!.GetValue<string>() == "Destination (Study)", "Bulk move returned incorrect details.");
        foreach (var fixture in fixtures)
        {
            var expected = fixture.DeepClone();
            if (selected.Contains(fixture["id"]!.GetValue<Guid>()))
            {
                expected["shelfId"] = destinationId;
                expected["shelfLocation"] = "Destination (Study)";
            }
            Check(JsonNode.DeepEquals(expected, await request(HttpMethod.Get, $"{books}/{fixture["id"]}", null, HttpStatusCode.OK)),
                "Bulk move must update only the selected books' shelf data and preserve all other book fields.");
        }
        moved = await request(HttpMethod.Post, books + "/bulk-move", new { bookIds = selected, shelfId = destinationId }, HttpStatusCode.OK);
        Check(moved!["movedBookCount"]!.GetValue<int>() == 2, "Already-shelved selected books must not fail the bulk move.");
        var sourceShelf = await request(HttpMethod.Get, $"/api/shelves/{sourceId}", null, HttpStatusCode.OK);
        var targetShelf = await request(HttpMethod.Get, $"/api/shelves/{destinationId}", null, HttpStatusCode.OK);
        Check(sourceShelf!["bookIds"]!.AsArray().Count == 1 && targetShelf!["bookIds"]!.AsArray().Count == 3,
            "Moving selected books must preserve other shelf memberships.");
        // A stale selection must not partially delete the still-existing books.
        await request(HttpMethod.Post, books + "/bulk-delete", new { bookIds = new[] { firstId, Guid.NewGuid() } }, HttpStatusCode.BadRequest);
        await request(HttpMethod.Get, $"{books}/{firstId}", null, HttpStatusCode.OK);
        var deleted = await request(HttpMethod.Post, books + "/bulk-delete", new { bookIds = selected }, HttpStatusCode.OK);
        Check(deleted!["deletedBookCount"]!.GetValue<int>() == 2, "Bulk delete must report exactly the selected books.");
        foreach (var id in selected)
            await request(HttpMethod.Get, $"{books}/{id}", null, HttpStatusCode.NotFound);
        foreach (var fixture in fixtures.Where(book => !selected.Contains(book["id"]!.GetValue<Guid>())))
            Check(JsonNode.DeepEquals(fixture, await request(HttpMethod.Get, $"{books}/{fixture["id"]}", null, HttpStatusCode.OK)),
                "Bulk deletion must preserve unselected books.");
        Check((await request(HttpMethod.Get, books, null, HttpStatusCode.OK))!.AsArray().Count == 2,
            "Deleted books must disappear from the library list.");
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<LibraryDbContext>();
        foreach (var fixture in fixtures.Where(book => selected.Contains(book["id"]!.GetValue<Guid>())))
        {
            var editionId = fixture["editionId"]!.GetValue<Guid>();
            Check(await db.Editions.AnyAsync(edition => edition.Id == editionId), "Bulk deletion must preserve edition metadata.");
        }
        Console.WriteLine("PASS: atomic selected-book move/delete, validation, rollback, shelf labels, metadata, and unselected books.");
    }
}
