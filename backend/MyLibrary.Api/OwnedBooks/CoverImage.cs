namespace MyLibrary.Api.OwnedBooks;

public static class CoverImage
{
    private const string Prefix = "data:image/jpeg;base64,";
    private const int MaxBytes = 512 * 1024;

    public static bool IsUploadedCover(string value)
    {
        if (!value.StartsWith(Prefix, StringComparison.Ordinal)
            || value.Length > Prefix.Length + 4 * ((MaxBytes + 2) / 3)) return false;
        var bytes = new byte[MaxBytes];
        return Convert.TryFromBase64String(value[Prefix.Length..], bytes, out var length)
            && length >= 5 && bytes[0] == 0xff && bytes[1] == 0xd8 && bytes[2] == 0xff
            && bytes[length - 2] == 0xff && bytes[length - 1] == 0xd9;
    }
}
