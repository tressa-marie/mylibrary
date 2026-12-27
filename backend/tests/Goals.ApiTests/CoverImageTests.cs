using System.Net;
using System.Text.Json.Nodes;
using MyLibrary.Api.OwnedBooks;

internal static class CoverImageTests
{
    // A 2 by 3 JPEG fixture, generated locally for these tests.
    private const string Cover = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAADAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8qqKKKAP/2Q==";

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new Exception(message);
    }

    public static void Validate()
    {
        Check(CreateOwnedBookRequest.Validate(new CreateOwnedBookRequest { Title = "Upload", CoverUrl = Cover }.ToEntity()).Count == 0,
            "Uploaded covers must be accepted for manually entered books without Google Books IDs.");
        Check(CreateOwnedBookRequest.Validate(new CreateOwnedBookRequest {
            Title = "Google", SourceBookId = "source", CoverUrl = "/api/books/source/cover"
        }.ToEntity()).Count == 0, "Existing Google Books covers must remain valid.");
        foreach (var invalid in new[] {
            "https://example.com/cover.jpg", "data:image/svg+xml;base64,PHN2Zz4=",
            "data:image/jpeg;base64,broken", "data:image/jpeg;base64,SGVsbG8=",
            Cover[..^4], "data:image/jpeg;base64," + new string('A', 700000)
        })
            Check(CreateOwnedBookRequest.Validate(new CreateOwnedBookRequest { Title = "Invalid", CoverUrl = invalid }.ToEntity()).ContainsKey("coverUrl"),
                "Invalid, truncated, non-JPEG, and oversized uploaded covers must be rejected.");
        Console.WriteLine("PASS: uploaded cover validation, size limit, and Google Books compatibility.");
    }

    public static async Task RunAsync(Func<HttpMethod, string, object?, HttpStatusCode, Task<JsonNode?>> request)
    {
        const string books = "/api/library/books";
        var saved = await request(HttpMethod.Post, books, new { title = "Uploaded cover", coverUrl = Cover }, HttpStatusCode.Created);
        var path = $"{books}/{saved!["id"]}";
        var retrieved = await request(HttpMethod.Get, path, null, HttpStatusCode.OK);
        Check(retrieved!["coverUrl"]!.GetValue<string>() == Cover, "An uploaded cover must persist across a fresh GET.");
        var summaries = (await request(HttpMethod.Get, books, null, HttpStatusCode.OK))!.AsArray();
        var summary = summaries.Single(book => book!["id"]!.GetValue<Guid>() == saved["id"]!.GetValue<Guid>())!;
        Check(summary["coverUrl"]!.GetValue<string>() == Cover, "Library grid summaries must include the saved cover.");
        await request(HttpMethod.Put, path, new { title = "Uploaded cover", coverUrl = "data:image/jpeg;base64,broken" }, HttpStatusCode.BadRequest);
        retrieved = await request(HttpMethod.Get, path, null, HttpStatusCode.OK);
        Check(retrieved!["coverUrl"]!.GetValue<string>() == Cover, "Rejected uploads must preserve the existing cover.");
        await request(HttpMethod.Put, path, new { title = "Uploaded cover", coverUrl = (string?)null }, HttpStatusCode.OK);
        retrieved = await request(HttpMethod.Get, path, null, HttpStatusCode.OK);
        Check(retrieved!["coverUrl"] is null, "Cover removal must persist.");
        await request(HttpMethod.Put, path, new { title = "Uploaded cover", coverUrl = Cover }, HttpStatusCode.OK);
        retrieved = await request(HttpMethod.Get, path, null, HttpStatusCode.OK);
        Check(retrieved!["coverUrl"]!.GetValue<string>() == Cover, "A removed cover must be replaceable on the edit page.");
        Check(retrieved["sourceBookId"] is null, "Uploading a cover must not change the book's source ID.");
        await request(HttpMethod.Delete, path, null, HttpStatusCode.NoContent);
        Console.WriteLine("PASS: uploaded cover create, edit, persistence, removal, replacement, and failed-edit preservation.");
    }
}
