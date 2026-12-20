using System.Text;

namespace ProLink.Engine.Search;

// Shared text normalization and word tokenization used by both Trie and InvertedIndex.
// Complexity: Normalize and Tokenize both run in O(L) where L is the input character length.
public static class TextNormalizer
{
    public static string Normalize(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return string.Empty;
        }

        string trimmed = text.Trim();
        var builder = new StringBuilder(trimmed.Length);
        bool prevWhitespace = false;

        for (int i = 0; i < trimmed.Length; i++)
        {
            char c = char.ToLowerInvariant(trimmed[i]);
            if (char.IsWhiteSpace(c))
            {
                if (!prevWhitespace)
                {
                    builder.Append(' ');
                    prevWhitespace = true;
                }
            }
            else
            {
                builder.Append(c);
                prevWhitespace = false;
            }
        }

        return builder.ToString();
    }

    public static string[] Tokenize(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return Array.Empty<string>();
        }

        var tokens = new List<string>();
        var current = new StringBuilder();

        for (int i = 0; i < text.Length; i++)
        {
            char c = text[i];
            if (char.IsLetterOrDigit(c))
            {
                current.Append(char.ToLowerInvariant(c));
            }
            else if (current.Length > 0)
            {
                tokens.Add(current.ToString());
                current.Clear();
            }
        }

        if (current.Length > 0)
        {
            tokens.Add(current.ToString());
        }

        return tokens.Count == 0 ? Array.Empty<string>() : tokens.ToArray();
    }
}
