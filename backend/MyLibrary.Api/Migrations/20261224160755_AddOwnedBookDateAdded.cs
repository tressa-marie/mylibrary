using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MyLibrary.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddOwnedBookDateAdded : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateOnly>(
                name: "DateAdded",
                table: "OwnedBooks",
                type: "date",
                nullable: true);

            migrationBuilder.Sql("""
                UPDATE "OwnedBooks"
                SET "DateAdded" = ("CreatedAtUtc" AT TIME ZONE 'UTC')::date;
                """);

            migrationBuilder.AlterColumn<DateOnly>(
                name: "DateAdded",
                table: "OwnedBooks",
                type: "date",
                nullable: false,
                oldClrType: typeof(DateOnly),
                oldType: "date",
                oldNullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DateAdded",
                table: "OwnedBooks");
        }
    }
}
