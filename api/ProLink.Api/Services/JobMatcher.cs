using ProLink.Api.Data;
using ProLink.Api.Models;
using ProLink.Engine.Structures;

namespace ProLink.Api.Services;

public interface IJobMatcher
{
    Task<int> NotifyMatchingProfessionalsAsync(CustomerJobRecord job, CancellationToken ct = default);
}

// Simple database-backed fallback matcher that notifies up to 5 approved, available, non-suspended
// professionals who serve the job's category and area (excluding the customer who posted the job).
// Urgent jobs are prioritized first when ordering match notifications.
// EngineSnapshot and EngineMatcher do not exist yet; when they are added, load each professional's
// base area and exact pin from professional_locations, start Dijkstra from that base area (or nearest
// service area), and refine same-area matches using Geo:SameAreaBaseDelayMinutes (default 2) +
// Geo:SameAreaMinutesPerKm (default 3) * GeoMath.HaversineKm when both exact pins exist.
public sealed class FallbackMatcher : IJobMatcher
{
    private const int CandidatePoolLimit = 100;
    private const int TopKLimit = 10;
    private readonly IAdminRepository _repository;

    public FallbackMatcher(IAdminRepository repository)
    {
        _repository = repository;
    }

    public async Task<int> NotifyMatchingProfessionalsAsync(CustomerJobRecord job, CancellationToken ct = default)
    {
        var matchedIds = await _repository.FindMatchingProfessionalsAsync(
            job.CategoryId,
            job.AreaId,
            job.CustomerId,
            CandidatePoolLimit,
            ct);

        if (matchedIds.Count == 0)
        {
            return 0;
        }

        // Select a bounded Top-K shortlist (K = 10) using ProLink.Engine's MinHeap.TopK
        var indexed = new (Guid Id, int Rank)[matchedIds.Count];
        for (int i = 0; i < matchedIds.Count; i++)
        {
            indexed[i] = (matchedIds[i], i);
        }

        var topK = MinHeap<(Guid Id, int Rank)>.TopK(
            indexed,
            TopKLimit,
            (a, b) => a.Rank.CompareTo(b.Rank));

        var shortlistedIds = new Guid[topK.Length];
        for (int i = 0; i < topK.Length; i++)
        {
            shortlistedIds[i] = topK[i].Id;
        }

        await _repository.InsertJobMatchNotificationsAsync(
            job.Id,
            job.Title,
            job.Urgency,
            shortlistedIds,
            ct);

        return shortlistedIds.Length;
    }
}
