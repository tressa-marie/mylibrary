using MyLibrary.Api.OwnedBooks;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using System.Text;

namespace MyLibrary.Api.Domain;

public sealed class Shelf
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Name { get; set; } = "";
    public string? Room { get; set; }
    public string? Description { get; set; }
    [NotMapped, JsonIgnore]
    public string DisplayName
    {
        get
        {
            var description = Description?.Trim();
            if (string.IsNullOrEmpty(description)) return Name;
            var characters = description.EnumerateRunes().ToArray();
            var preview = string.Concat(characters.Take(15).Select(character => character.ToString()));
            return $"{Name} ({preview}{(characters.Length > 15 ? "…" : "")})";
        }
    }
    public ICollection<OwnedBook> Books { get; set; } = new List<OwnedBook>();
}
