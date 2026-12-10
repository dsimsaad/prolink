using ProLink.Engine.Algorithms;
using ProLink.Engine.Structures;

namespace ProLink.Engine.Search;

// Inverted index mapping each normalized token to a sorted GrowableArray of document IDs.
// Appends postings in O(1) amortized during bulk indexing and sorts+deduplicates lazily once on first read (O(N * T log N) total).
// Intersects sorted posting lists starting from the shortest list with a zero-extra-list two-pointer merge.
public sealed class InvertedIndex
{
    private sealed class PostingBucket
    {
        public readonly GrowableArray<string> Docs = new(4);
        public bool NeedsSort;
    }

    private readonly Dictionary<string, PostingBucket> _postings = new();

    public int TokenCount => _postings.Count;

    public void Add(string id, string? text)
    {
        if (string.IsNullOrWhiteSpace(id))
        {
            return;
        }

        string[] tokens = TextNormalizer.Tokenize(text);
        for (int i = 0; i < tokens.Length; i++)
        {
            string token = tokens[i];
            if (!_postings.TryGetValue(token, out var bucket))
            {
                bucket = new PostingBucket();
                _postings[token] = bucket;
            }

            int count = bucket.Docs.Count;
            if (count > 0)
            {
                int cmp = string.CompareOrdinal(bucket.Docs[count - 1], id);
                if (cmp == 0)
                {
                    continue;
                }
                if (cmp > 0)
                {
                    bucket.NeedsSort = true;
                }
            }

            bucket.Docs.Add(id);
        }
    }

    // Intersects the posting lists for all tokens in the query using a two-pointer merge, starting from the shortest posting list.
    public string[] Search(string? query)
    {
        string[] uniqueTokens = ExtractUniqueTokens(query);
        if (uniqueTokens.Length == 0)
        {
            return Array.Empty<string>();
        }

        var lists = new GrowableArray<string>[uniqueTokens.Length];

        for (int i = 0; i < uniqueTokens.Length; i++)
        {
            if (!_postings.TryGetValue(uniqueTokens[i], out var bucket) || bucket.Docs.Count == 0)
            {
                return Array.Empty<string>();
            }
            EnsureSorted(bucket);
            lists[i] = bucket.Docs;
        }

        if (lists.Length == 1)
        {
            return lists[0].ToArray();
        }

        // Order posting lists from shortest to longest so intermediate intersections shrink earliest
        MergeSort.Sort(lists, (a, b) => a.Count.CompareTo(b.Count));

        string[] current = lists[0].ToArray();
        int currentLen = current.Length;
        string[] scratch = new string[currentLen];

        for (int i = 1; i < lists.Length && currentLen > 0; i++)
        {
            currentLen = IntersectTwoSortedInPlace(current, currentLen, lists[i], scratch);
            (current, scratch) = (scratch, current);
        }

        if (currentLen == 0)
        {
            return Array.Empty<string>();
        }
        if (currentLen == current.Length)
        {
            return current;
        }

        var result = new string[currentLen];
        Array.Copy(current, 0, result, 0, currentLen);
        return result;
    }

    // Counts how many distinct query tokens appear in each matching document in one pass.
    // Because posting lists are strictly deduplicated, matchedCount == uniqueTokenCount implies exact intersection.
    public Dictionary<string, int> CountTokenMatches(string? query) =>
        CountTokenMatchesWithQueryCount(query, out _);

    public Dictionary<string, int> CountTokenMatchesWithQueryCount(string? query, out int uniqueTokenCount)
    {
        string[] uniqueTokens = ExtractUniqueTokens(query);
        uniqueTokenCount = uniqueTokens.Length;
        var counts = new Dictionary<string, int>();
        if (uniqueTokenCount == 0)
        {
            return counts;
        }

        for (int i = 0; i < uniqueTokens.Length; i++)
        {
            if (!_postings.TryGetValue(uniqueTokens[i], out var bucket) || bucket.Docs.Count == 0)
            {
                continue;
            }

            EnsureSorted(bucket);
            var posting = bucket.Docs;
            for (int j = 0; j < posting.Count; j++)
            {
                string docId = posting[j];
                if (counts.TryGetValue(docId, out int existing))
                {
                    counts[docId] = existing + 1;
                }
                else
                {
                    counts[docId] = 1;
                }
            }
        }

        return counts;
    }

    public void Clear() => _postings.Clear();

    private static void EnsureSorted(PostingBucket bucket)
    {
        if (!bucket.NeedsSort)
        {
            return;
        }

        bucket.Docs.SortUniqueInPlace(string.CompareOrdinal);
        bucket.NeedsSort = false;
    }

    private static int IntersectTwoSortedInPlace(
        string[] left,
        int leftLen,
        GrowableArray<string> right,
        string[] dest)
    {
        int i = 0;
        int j = 0;
        int write = 0;
        int rightCount = right.Count;

        while (i < leftLen && j < rightCount)
        {
            int cmp = string.CompareOrdinal(left[i], right[j]);
            if (cmp == 0)
            {
                dest[write++] = left[i];
                i++;
                j++;
            }
            else if (cmp < 0)
            {
                i++;
            }
            else
            {
                j++;
            }
        }

        return write;
    }

    private static string[] ExtractUniqueTokens(string? text)
    {
        string[] rawTokens = TextNormalizer.Tokenize(text);
        if (rawTokens.Length <= 1)
        {
            return rawTokens;
        }

        var seen = new HashSet<string>(rawTokens.Length, StringComparer.Ordinal);
        var unique = new List<string>(rawTokens.Length);

        for (int i = 0; i < rawTokens.Length; i++)
        {
            if (seen.Add(rawTokens[i]))
            {
                unique.Add(rawTokens[i]);
            }
        }

        return unique.ToArray();
    }
}
