using System.Net;
using System.Text.Json.Nodes;

internal static class ShelfMoveTests
{
    public static async Task RunAsync(Func<HttpMethod, string, object?, HttpStatusCode, Task<JsonNode?>> request)
    {
        void Check(bool condition, string message)
        {
            if (!condition) throw new Exception(message);
        }
        const string shelves = "/api/shelves";
        const string books = "/api/library/books";
        var from = await request(HttpMethod.Post, shelves, new { name = "Original" }, HttpStatusCode.Created);
        var to = await request(HttpMethod.Post, shelves, new { name = "Destination", room = "Study", description = "Favorite novels and more" }, HttpStatusCode.Created);
        var other = await request(HttpMethod.Post, shelves, new { name = "Unrelated" }, HttpStatusCode.Created);
        var fromId = from!["id"]!.GetValue<Guid>();
        var toId = to!["id"]!.GetValue<Guid>();
        var otherId = other!["id"]!.GetValue<Guid>();
        var fixtures = new List<JsonNode>();
        foreach (var shelfId in new Guid?[] { fromId, fromId, toId, otherId, null })
        {
            var saved = await request(HttpMethod.Post, books, new {
                title = $"Move fixture {fixtures.Count}", shelfId, shelfLocation = "Original label",
                isRead = true, rating = 4.5, dateAdded = "2025-06-15", dateRead = "2025-07-01",
                purchaseLocation = "Storyline", genres = new[] { "Fantasy" }
            }, HttpStatusCode.Created);
            // Use persisted timestamp precision when comparing full objects.
            fixtures.Add((await request(HttpMethod.Get, $"{books}/{saved!["id"]}", null, HttpStatusCode.OK))!);
        }
        foreach (var invalid in new object[] {
            new { fromShelfId = fromId, toShelfId = fromId },
            new { fromShelfId = Guid.NewGuid(), toShelfId = toId },
            new { fromShelfId = fromId, toShelfId = Guid.NewGuid() },
            new { fromShelfId = Guid.Empty, toShelfId = toId }, new { }
        })
            await request(HttpMethod.Post, shelves + "/move-books", invalid, HttpStatusCode.BadRequest);
        foreach (var book in fixtures)
            Check(JsonNode.DeepEquals(book, await request(HttpMethod.Get, $"{books}/{book["id"]}", null, HttpStatusCode.OK)),
                "Invalid shelf moves must not modify books.");

        var result = await request(HttpMethod.Post, shelves + "/move-books",
            new { fromShelfId = fromId, toShelfId = toId }, HttpStatusCode.OK);
        Check(result!["movedBookCount"]!.GetValue<int>() == 2, "Move must report every source book.");
        for (var i = 0; i < fixtures.Count; i++)
        {
            var expected = fixtures[i].DeepClone();
            if (i < 2)
            {
                expected["shelfId"] = toId;
                expected["shelfLocation"] = "Destination (Favorite novels…)";
            }
            Check(JsonNode.DeepEquals(expected, await request(HttpMethod.Get, $"{books}/{expected["id"]}", null, HttpStatusCode.OK)),
                "Move must update only source books' shelf ID and label, preserving all other book fields.");
        }
        var source = await request(HttpMethod.Get, $"{shelves}/{fromId}", null, HttpStatusCode.OK);
        var destination = await request(HttpMethod.Get, $"{shelves}/{toId}", null, HttpStatusCode.OK);
        Check(source!["bookIds"]!.AsArray().Count == 0 && destination!["bookIds"]!.AsArray().Count == 3,
            "Move must empty the source and keep books already on the destination.");
        var summaries = (await request(HttpMethod.Get, books, null, HttpStatusCode.OK))!.AsArray();
        foreach (var moved in fixtures.Take(2))
        {
            var summary = summaries.Single(book => book!["id"]!.GetValue<Guid>() == moved["id"]!.GetValue<Guid>())!;
            Check(summary["shelfId"]!.GetValue<Guid>() == toId && summary["shelfLocation"]!.GetValue<string>() == "Destination (Favorite novels…)",
                "Library summaries must display the destination label.");
        }
        result = await request(HttpMethod.Post, shelves + "/move-books",
            new { fromShelfId = fromId, toShelfId = toId }, HttpStatusCode.OK);
        Check(result!["movedBookCount"]!.GetValue<int>() == 0, "An empty source should move zero books.");
        result = await request(HttpMethod.Post, shelves + "/move-books",
            new { fromShelfId = toId, toShelfId = fromId }, HttpStatusCode.OK);
        Check(result!["movedBookCount"]!.GetValue<int>() == 3, "Reverse move must include all destination books.");
        foreach (var book in fixtures.Take(3))
        {
            var moved = await request(HttpMethod.Get, $"{books}/{book["id"]}", null, HttpStatusCode.OK);
            Check(moved!["shelfId"]!.GetValue<Guid>() == fromId && moved["shelfLocation"]!.GetValue<string>() == "Original",
                "Shelves without a description must use just the shelf name as their label.");
        }
        // Existing copies must reflect shelf edits without being saved or moved again.
        await request(HttpMethod.Put, $"{shelves}/{fromId}", new {
            name = "Original", room = "Room must not appear", description = "Favorite novels",
            bookIds = fixtures.Take(3).Select(book => book["id"]!.GetValue<Guid>()).ToArray()
        }, HttpStatusCode.OK);
        var refreshed = (await request(HttpMethod.Get, books, null, HttpStatusCode.OK))!.AsArray();
        foreach (var fixture in fixtures.Take(3))
        {
            var id = fixture["id"]!.GetValue<Guid>();
            var detail = await request(HttpMethod.Get, $"{books}/{id}", null, HttpStatusCode.OK);
            var summary = refreshed.Single(book => book!["id"]!.GetValue<Guid>() == id)!;
            Check(detail!["shelfLocation"]!.GetValue<string>() == "Original (Favorite novels)"
                && summary["shelfLocation"]!.GetValue<string>() == "Original (Favorite novels)",
                "Existing details and summaries must use the current shelf description without an ellipsis at exactly 15 characters.");
        }
        Console.WriteLine("PASS: bulk shelf moves, validation, empty shelves, destination membership, book metadata, and library labels.");
    }
}
