using ProLink.Api.Data;
using ProLink.Api.Models;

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
    private const int MaxMatchedProfessionals = 100;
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
            MaxMatchedProfessionals,
            ct);

        if (matchedIds.Count == 0)
        {
            return 0;
        }

        await _repository.InsertJobMatchNotificationsAsync(
            job.Id,
            job.Title,
            job.Urgency,
            matchedIds,
            ct);

        return matchedIds.Count;
    }
}
