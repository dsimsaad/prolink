using ProLink.Engine.Algorithms;
using ProLink.Engine.Search;

namespace ProLink.Engine.Admin;

public sealed record JobSearchEntry(
    string Id,
    string Title,
    string Description,
    DateTimeOffset CreatedAt);

// Full-text inverted index over marketplace job titles and descriptions.
// Uses InvertedIndex for token posting intersections and MergeSort to rank matches by token hits then recency.
// Complexity: Load is O(N * T log N); Search is O(P + m log m) where m is matching jobs.
public sealed class JobSearchIndex
{
    private InvertedIndex _invertedIndex = new();
    private Dictionary<string, JobSearchEntry> _jobsById = new();
    private readonly object _sync = new();

    public int Count
    {
        get
        {
            lock (_sync)
            {
                return _jobsById.Count;
            }
        }
    }

    public void Load(IReadOnlyList<JobSearchEntry> jobs)
    {
        if (jobs is null)
        {
            throw new ArgumentNullException(nameof(jobs));
        }

        var nextIndex = new InvertedIndex();
        var nextJobsById = new Dictionary<string, JobSearchEntry>(jobs.Count);

        for (int i = 0; i < jobs.Count; i++)
        {
            var job = jobs[i];
            if (string.IsNullOrWhiteSpace(job.Id))
            {
                continue;
            }

            nextJobsById[job.Id] = job;
            if (!string.IsNullOrEmpty(job.Title))
            {
                nextIndex.Add(job.Id, job.Title);
            }
            if (!string.IsNullOrEmpty(job.Description))
            {
                nextIndex.Add(job.Id, job.Description);
            }
        }

        lock (_sync)
        {
            _invertedIndex = nextIndex;
            _jobsById = nextJobsById;
        }
    }

    public string[] Search(string? query)
    {
        lock (_sync)
        {
            Dictionary<string, int> tokenCounts = _invertedIndex.CountTokenMatchesWithQueryCount(query, out int queryTokenCount);
            if (tokenCounts.Count == 0 || queryTokenCount == 0)
            {
                return Array.Empty<string>();
            }

            var candidates = new List<(JobSearchEntry Entry, int MatchedTokens, bool AllTokensMatched)>(tokenCounts.Count);

            foreach (var pair in tokenCounts)
            {
                if (_jobsById.TryGetValue(pair.Key, out var entry))
                {
                    candidates.Add((entry, pair.Value, pair.Value == queryTokenCount));
                }
            }

            if (candidates.Count == 0)
            {
                return Array.Empty<string>();
            }

            var comparer = MergeSort.ChainComparers<(JobSearchEntry Entry, int MatchedTokens, bool AllTokensMatched)>(
                (a, b) => b.AllTokensMatched.CompareTo(a.AllTokensMatched),
                (a, b) => b.MatchedTokens.CompareTo(a.MatchedTokens),
                (a, b) => b.Entry.CreatedAt.CompareTo(a.Entry.CreatedAt),
                (a, b) => string.CompareOrdinal(a.Entry.Id, b.Entry.Id));

            MergeSort.Sort(candidates, comparer);

            var ids = new string[candidates.Count];
            for (int i = 0; i < candidates.Count; i++)
            {
                ids[i] = candidates[i].Entry.Id;
            }
            return ids;
        }
    }
}
