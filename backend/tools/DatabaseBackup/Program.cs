using System.Data;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Configuration;
using MyLibrary.Api.Data;
using Npgsql;

// Run from the repository root. Credentials use the API's configuration sources
// and are never written into the backup, manifest, or console output.
var root = Directory.GetCurrentDirectory();
var configuration = new ConfigurationBuilder()
    .SetBasePath(Path.Combine(root, "backend", "MyLibrary.Api"))
    .AddJsonFile("appsettings.json")
    .AddJsonFile("appsettings.Development.json", optional: true)
    .AddUserSecrets(typeof(LibraryDbContext).Assembly, optional: true)
    .AddEnvironmentVariables()
    .Build();
var connectionString = configuration.GetConnectionString("Library")
    ?? throw new InvalidOperationException("The API database connection string is missing.");
var options = new DbContextOptionsBuilder<LibraryDbContext>().UseNpgsql(connectionString).Options;
await using var db = new LibraryDbContext(options);
if ((await db.Database.GetPendingMigrationsAsync()).Any() || db.Database.HasPendingModelChanges())
    throw new InvalidOperationException("Database/model migrations differ; use pg_dump for this database.");

// Dependency order for restoration. Include the EF history so the application
// will recognize the restored schema without reapplying migrations.
string[] tables = ["Books", "Editions", "Shelves", "OwnedBooks", "Goals", "__EFMigrationsHistory"];
var schemaSql = db.Database.GenerateCreateScript() + "\n" + db.GetService<IHistoryRepository>().GetCreateScript();
// Verification uses an isolated search_path. Reject qualified public writes.
if (schemaSql.Contains("\"public\".", StringComparison.OrdinalIgnoreCase)
    || schemaSql.Contains("public.", StringComparison.OrdinalIgnoreCase))
    throw new InvalidOperationException("Qualified schema detected; use pg_dump for this database.");

await using var connection = new NpgsqlConnection(connectionString);
await connection.OpenAsync();
var snapshots = new Dictionary<string, List<string>>();
static string Quote(string name) => "\"" + name.Replace("\"", "\"\"") + "\"";
static string Digest(IEnumerable<string> rows) => Convert.ToHexString(
    SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\n', rows))));
async Task<List<string>> ReadRows(string schema, string table, NpgsqlTransaction transaction)
{
    var key = table == "__EFMigrationsHistory" ? "MigrationId" : "Id";
    await using var command = new NpgsqlCommand(
        $"SELECT to_jsonb(row)::text FROM {Quote(schema)}.{Quote(table)} row ORDER BY {Quote(key)}", connection, transaction);
    var rows = new List<string>();
    await using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync()) rows.Add(reader.GetString(0));
    return rows;
}

// All table reads share one PostgreSQL snapshot, even if books are being added.
await using (var snapshot = await connection.BeginTransactionAsync(IsolationLevel.RepeatableRead))
{
    await using (var command = new NpgsqlCommand("SET TRANSACTION READ ONLY", connection, snapshot))
        await command.ExecuteNonQueryAsync();
    var actualTables = new List<string>();
    await using (var command = new NpgsqlCommand(
        "SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname = 'public' ORDER BY tablename", connection, snapshot))
    await using (var reader = await command.ExecuteReaderAsync())
        while (await reader.ReadAsync()) actualTables.Add(reader.GetString(0));
    if (!actualTables.Order().SequenceEqual(tables.Order()))
        throw new InvalidOperationException("Unexpected tables detected; refusing an incomplete backup. Use pg_dump.");
    foreach (var table in tables) snapshots[table] = await ReadRows("public", table, snapshot);
    await snapshot.CommitAsync();
}

var restoreSql = new StringBuilder(schemaSql);
foreach (var table in tables)
{
    foreach (var json in snapshots[table])
    {
        var literal = json.Replace("'", "''");
        restoreSql.AppendLine($"INSERT INTO {Quote(table)} SELECT * FROM jsonb_populate_record(NULL::{Quote(table)}, '{literal}'::jsonb);");
    }
}
var archiveSql = "-- My Library application database backup. Restore only into an empty database.\n"
    + "-- Contains all public application tables, constraints, indexes, and EF migration history.\n"
    + "-- Does not include server roles, credentials, or Neon branch/project settings.\n"
    + "BEGIN;\nSET LOCAL standard_conforming_strings = on;\nSET LOCAL search_path TO public;\n"
    + restoreSql + "\nCOMMIT;\n";
var timestamp = DateTimeOffset.UtcNow.ToString("yyyyMMdd'T'HHmmssfff'Z'");
var directory = Path.Combine(root, ".local-backups", "database-" + timestamp);
Directory.CreateDirectory(directory);
var sqlPath = Path.Combine(directory, "library.sql");
var partialPath = sqlPath + ".partial";
await File.WriteAllTextAsync(partialPath, archiveSql, new UTF8Encoding(false));

// Restore the exact SQL read back from disk in a disposable schema. Everything
// in this verification transaction, including the schema itself, is rolled back.
var verifySchema = "backup_verify_" + Guid.NewGuid().ToString("N");
await using (var verification = await connection.BeginTransactionAsync())
{
    try
    {
        var diskSql = await File.ReadAllTextAsync(partialPath);
        var start = diskSql.IndexOf("BEGIN;\n", StringComparison.Ordinal);
        var end = diskSql.LastIndexOf("\nCOMMIT;", StringComparison.Ordinal);
        if (start < 0 || end < start) throw new InvalidOperationException("Invalid backup transaction markers.");
        var body = diskSql[(start + "BEGIN;\n".Length)..end]
            .Replace("SET LOCAL search_path TO public;", $"SET LOCAL search_path TO {Quote(verifySchema)};", StringComparison.Ordinal);
        await using (var create = new NpgsqlCommand($"CREATE SCHEMA {Quote(verifySchema)}", connection, verification))
            await create.ExecuteNonQueryAsync();
        await using (var restore = new NpgsqlCommand(body, connection, verification) { CommandTimeout = 120 })
            await restore.ExecuteNonQueryAsync();
        foreach (var table in tables)
        {
            var restored = await ReadRows(verifySchema, table, verification);
            if (!snapshots[table].SequenceEqual(restored))
                throw new InvalidOperationException($"Restored data differs in {table}; backup was not verified.");
        }
        Console.WriteLine("Restore verification passed: every row and field matches the source snapshot.");
    }
    finally
    {
        await verification.RollbackAsync();
    }
}
File.Move(partialPath, sqlPath);
var sqlHash = Convert.ToHexString(SHA256.HashData(await File.ReadAllBytesAsync(sqlPath)));
var manifest = new
{
    createdAtUtc = DateTimeOffset.UtcNow,
    database = connection.Database,
    format = "PostgreSQL SQL, UTF-8",
    sha256 = sqlHash,
    restoreVerified = true,
    tables = tables.ToDictionary(table => table, table => new { rows = snapshots[table].Count, sha256 = Digest(snapshots[table]) })
};
await File.WriteAllTextAsync(Path.Combine(directory, "manifest.json"), JsonSerializer.Serialize(manifest, new JsonSerializerOptions { WriteIndented = true }));
await File.WriteAllTextAsync(Path.Combine(directory, "RESTORE.txt"), """
This is a snapshot of the My Library application's PostgreSQL public schema.
It includes books, editions, owned copies, shelves, goals, and EF migration history.
It excludes server roles/credentials and Neon project/branch settings.

RESTORE INTO A NEW EMPTY POSTGRESQL DATABASE, using a role permitted to create tables.
Use a direct (unpooled) connection. With PostgreSQL client tools installed:

psql --dbname="YOUR_NEW_DATABASE_CONNECTION_STRING" --set=ON_ERROR_STOP=1 --file=library.sql

library.sql runs inside a transaction. Do not restore it over your current library.
After restoring, check counts in OwnedBooks and Shelves and inspect book details.
Point the API at the restored database only after verification.

manifest.json contains counts and SHA-256 checksums. This backup was verified
by restoring the SQL into an isolated temporary schema and comparing all rows.
That verification schema was rolled back; original application rows were untouched.

Keep another copy of this entire folder on an external drive or private cloud storage.
The SQL file contains your saved library data; no connection password is included.
""");
Console.WriteLine($"Backup: {sqlPath}");
foreach (var table in tables) Console.WriteLine($"{table}: {snapshots[table].Count}");
