using ProLink.Engine.Search;

namespace ProLink.Engine.Structures;

// Prefix tree where each node maps characters to child nodes and stores matching entity IDs.
// Needed by UserSearchIndex to provide fast prefix autocomplete as an admin types a user's name.
// Complexity: Insert is O(L), StartsWith is O(L + V) where L is prefix length and V is visited subtree size up to limit.
public sealed class Trie
{
    private sealed class TrieNode
    {
        public readonly Dictionary<char, TrieNode> Children = new();
        public readonly List<string> Ids = new();
        public HashSet<string>? IdSet;
    }

    private readonly TrieNode _root = new();

    public void Insert(string text, string id)
    {
        if (string.IsNullOrWhiteSpace(id))
        {
            return;
        }

        string normalized = TextNormalizer.Normalize(text);
        if (normalized.Length == 0)
        {
            return;
        }

        InsertString(normalized, id);

        if (normalized.IndexOf(' ') < 0 && AllAsciiLetterOrDigit(normalized))
        {
            return;
        }

        // Also index individual word tokens so typing a last name suggests the user too
        string[] tokens = TextNormalizer.Tokenize(normalized);
        for (int i = 0; i < tokens.Length; i++)
        {
            if (tokens[i] != normalized)
            {
                InsertString(tokens[i], id);
            }
        }
    }

    public string[] StartsWith(string prefix, int limit = 8)
    {
        if (limit <= 0)
        {
            return Array.Empty<string>();
        }

        string normalized = TextNormalizer.Normalize(prefix);
        if (normalized.Length == 0)
        {
            return Array.Empty<string>();
        }

        TrieNode? current = _root;
        for (int i = 0; i < normalized.Length; i++)
        {
            char c = normalized[i];
            if (!current.Children.TryGetValue(c, out current))
            {
                return Array.Empty<string>();
            }
        }

        var results = new List<string>(limit);
        var seen = new HashSet<string>(StringComparer.Ordinal);
        CollectSubtree(current, limit, results, seen);

        return results.ToArray();
    }

    public void Clear()
    {
        _root.Children.Clear();
        _root.Ids.Clear();
        _root.IdSet = null;
    }

    private static bool AllAsciiLetterOrDigit(string value)
    {
        for (int i = 0; i < value.Length; i++)
        {
            if (!char.IsLetterOrDigit(value[i]))
            {
                return false;
            }
        }
        return true;
    }

    private void InsertString(string value, string id)
    {
        TrieNode current = _root;
        for (int i = 0; i < value.Length; i++)
        {
            char c = value[i];
            if (!current.Children.TryGetValue(c, out TrieNode? next))
            {
                next = new TrieNode();
                current.Children[c] = next;
            }
            current = next;
        }

        if (current.IdSet is not null)
        {
            if (!current.IdSet.Add(id))
            {
                return;
            }
            current.Ids.Add(id);
            return;
        }

        for (int i = 0; i < current.Ids.Count; i++)
        {
            if (string.Equals(current.Ids[i], id, StringComparison.Ordinal))
            {
                return;
            }
        }

        current.Ids.Add(id);
        if (current.Ids.Count > 8)
        {
            current.IdSet = new HashSet<string>(current.Ids, StringComparer.Ordinal);
        }
    }

    private static void CollectSubtree(
        TrieNode node,
        int limit,
        List<string> results,
        HashSet<string> seen)
    {
        for (int i = 0; i < node.Ids.Count && results.Count < limit; i++)
        {
            string id = node.Ids[i];
            if (seen.Add(id))
            {
                results.Add(id);
            }
        }

        if (results.Count >= limit)
        {
            return;
        }

        foreach (var pair in node.Children)
        {
            CollectSubtree(pair.Value, limit, results, seen);
            if (results.Count >= limit)
            {
                return;
            }
        }
    }
}
