using System.Text;
using ProLink.Api.Data;
using ProLink.Api.Models;
using ProLink.Engine.Abstractions;
using ProLink.Engine.Algorithms;
using ProLink.Engine.Structures;

namespace ProLink.Api.Services;

// Coordinates service area bounds, area snapping, and Dijkstra travel-time lookups with a 10-minute LruCache.
public sealed class GeoService
{
    public const int MaxCoveredAreas = 12;
    public const int MaxAddressNoteLength = 200;

    private readonly IAdminRepository _repository;
    private readonly TtlLruCache<string, object> _cache;
    private readonly object _cacheSync = new();

    public GeoService(IAdminRepository repository, IClock clock)
    {
        _repository = repository;
        _cache = new TtlLruCache<string, object>(256, TimeSpan.FromMinutes(10), clock);
    }

    public void ClearCache()
    {
        lock (_cacheSync)
        {
            _cache.Clear();
        }
    }

    public async Task WarmAsync(CancellationToken ct = default)
    {
        await Task.WhenAll(GetServiceAreaAsync(ct), GetAreaGraphAsync(ct));
    }

    public async Task<(bool Ok, JobLocationWrite? Location, IResult? Error)> ValidateJobLocationAsync(
        JobLocationInput input,
        CancellationToken ct = default)
    {
        var pointResult = await ValidatePointAsync(input.Lat, input.Lng, ct);
        if (!pointResult.Ok)
        {
            return (false, null, pointResult.Error);
        }

        if (!TrySanitizeAddressNote(input.AddressNote, out string? cleanNote))
        {
            return (false, null, InvalidLocation("Address note cannot exceed 200 characters."));
        }

        return (true, new JobLocationWrite(pointResult.Lat, pointResult.Lng, cleanNote), null);
    }

    public async Task<(bool Ok, decimal Lat, decimal Lng, IResult? Error)> ValidatePointAsync(
        double? lat,
        double? lng,
        CancellationToken ct = default)
    {
        if (!lat.HasValue || !lng.HasValue || !double.IsFinite(lat.Value) || !double.IsFinite(lng.Value))
        {
            return (false, 0m, 0m, InvalidLocation("Latitude and longitude must be valid numbers."));
        }

        if (lat.Value < -90d || lat.Value > 90d || lng.Value < -180d || lng.Value > 180d)
        {
            return (false, 0m, 0m, InvalidLocation("Coordinates are outside valid latitude and longitude ranges."));
        }

        decimal roundedLat = Math.Round((decimal)lat.Value, 6, MidpointRounding.AwayFromZero);
        decimal roundedLng = Math.Round((decimal)lng.Value, 6, MidpointRounding.AwayFromZero);

        var serviceArea = await GetServiceAreaAsync(ct);
        if (serviceArea is null ||
            roundedLat < serviceArea.MinLat ||
            roundedLat > serviceArea.MaxLat ||
            roundedLng < serviceArea.MinLng ||
            roundedLng > serviceArea.MaxLng)
        {
            return (false, 0m, 0m, OutsideServiceArea());
        }

        return (true, roundedLat, roundedLng, null);
    }

    public async Task<(long? AreaId, string? AreaName)> SnapToAreaAsync(
        decimal lat,
        decimal lng,
        CancellationToken ct = default)
    {
        decimal gridLat = GeoMath.RoundToGrid(lat, 0.001m);
        decimal gridLng = GeoMath.RoundToGrid(lng, 0.001m);
        string cacheKey = $"snap:{gridLat:F5},{gridLng:F5}";

        if (TryGetCached(cacheKey, out AreaRecord? cachedArea) && cachedArea is not null)
        {
            return (cachedArea.Id, cachedArea.Name);
        }

        var areas = await GetAreasAsync(ct);
        AreaRecord? nearest = null;
        double bestDistanceKm = double.PositiveInfinity;

        for (int i = 0; i < areas.Count; i++)
        {
            var area = areas[i];
            if (!area.Lat.HasValue || !area.Lng.HasValue)
            {
                continue;
            }

            double distanceKm = GeoMath.HaversineKm(
                (double)lat,
                (double)lng,
                (double)area.Lat.Value,
                (double)area.Lng.Value);

            if (distanceKm < bestDistanceKm ||
                (distanceKm == bestDistanceKm && nearest is not null && area.Id < nearest.Id))
            {
                bestDistanceKm = distanceKm;
                nearest = area;
            }
        }

        if (nearest is not null)
        {
            PutCached(cacheKey, nearest);
            return (nearest.Id, nearest.Name);
        }

        long? areaId = await _repository.SnapToAreaAsync(lat, lng, ct);
        if (!areaId.HasValue)
        {
            return (null, null);
        }

        string? areaName = await GetAreaNameAsync(areaId.Value, ct);
        return (areaId.Value, areaName);
    }

    public async Task<string?> GetAreaNameAsync(long areaId, CancellationToken ct = default)
    {
        var areas = await GetAreasAsync(ct);
        for (int i = 0; i < areas.Count; i++)
        {
            if (areas[i].Id == areaId)
            {
                return areas[i].Name;
            }
        }

        return null;
    }

    public async Task<ProLocationResponse?> ComputeCoverageAsync(
        decimal lat,
        decimal lng,
        int travelMinutes,
        CancellationToken ct = default)
    {
        var (homeId, homeName) = await SnapToAreaAsync(lat, lng, ct);
        if (!homeId.HasValue)
        {
            return null;
        }

        var distances = await GetDistancesFromAreaAsync(homeId.Value, ct);
        var reachable = Dijkstra.ReachableWithin(distances, homeId.Value, travelMinutes, MaxCoveredAreas, out bool truncated);

        var areaNames = await BuildAreaNameMapAsync(ct);
        var covered = new List<CoveredAreaDto>(reachable.Length);
        for (int i = 0; i < reachable.Length; i++)
        {
            long id = reachable[i].AreaId;
            string name = areaNames.TryGetValue(id, out string? n) ? n : $"Area {id}";
            covered.Add(new CoveredAreaDto(id, name, reachable[i].Minutes));
        }

        return new ProLocationResponse(
            new HomeAreaDto(homeId.Value, homeName ?? $"Area {homeId.Value}"),
            covered,
            truncated);
    }

    public async Task<Dictionary<long, int>> GetDistancesFromAreaAsync(
        long baseAreaId,
        CancellationToken ct = default)
    {
        string cacheKey = $"dijkstra:{baseAreaId}";
        if (TryGetCached(cacheKey, out Dictionary<long, int>? cached) && cached is not null)
        {
            return cached;
        }

        var graph = await GetAreaGraphAsync(ct);
        var distances = Dijkstra.ShortestMinutesFrom(graph, baseAreaId);
        PutCached(cacheKey, distances);
        return distances;
    }

    private async Task<ServiceAreaRecord?> GetServiceAreaAsync(CancellationToken ct)
    {
        const string cacheKey = "service_area";
        if (TryGetCached(cacheKey, out ServiceAreaRecord? cached) && cached is not null)
        {
            return cached;
        }

        var fresh = await _repository.GetServiceAreaAsync(ct);
        if (fresh is not null)
        {
            PutCached(cacheKey, fresh);
        }

        return fresh;
    }

    private async Task<IReadOnlyList<AreaRecord>> GetAreasAsync(CancellationToken ct)
    {
        const string cacheKey = "areas";
        if (TryGetCached(cacheKey, out IReadOnlyList<AreaRecord>? cached) && cached is not null)
        {
            return cached;
        }

        var fresh = await _repository.GetAllAreasAsync(ct);
        PutCached(cacheKey, fresh);
        return fresh;
    }

    private async Task<AreaGraph> GetAreaGraphAsync(CancellationToken ct)
    {
        const string cacheKey = "area_graph";
        if (TryGetCached(cacheKey, out AreaGraph? cached) && cached is not null)
        {
            return cached;
        }

        var areasTask = GetAreasAsync(ct);
        var edgesTask = _repository.GetAllAreaEdgesAsync(ct);
        await Task.WhenAll(areasTask, edgesTask);
        var areas = await areasTask;
        var edges = await edgesTask;

        var graph = new AreaGraph();
        for (int i = 0; i < areas.Count; i++)
        {
            graph.AddNode(areas[i].Id);
        }
        for (int i = 0; i < edges.Count; i++)
        {
            graph.AddEdge(edges[i].FromArea, edges[i].ToArea, edges[i].Minutes);
        }

        PutCached(cacheKey, graph);
        return graph;
    }

    private async Task<Dictionary<long, string>> BuildAreaNameMapAsync(CancellationToken ct)
    {
        var areas = await GetAreasAsync(ct);
        var map = new Dictionary<long, string>(areas.Count);
        for (int i = 0; i < areas.Count; i++)
        {
            map[areas[i].Id] = areas[i].Name;
        }

        return map;
    }

    private bool TryGetCached<T>(string key, out T? value) where T : class
    {
        lock (_cacheSync)
        {
            if (_cache.TryGet(key, out object raw) && raw is T typed)
            {
                value = typed;
                return true;
            }
        }

        value = null;
        return false;
    }

    private void PutCached(string key, object value)
    {
        lock (_cacheSync)
        {
            _cache.Put(key, value);
        }
    }

    private static bool TrySanitizeAddressNote(string? rawNote, out string? cleanNote)
    {
        if (string.IsNullOrEmpty(rawNote))
        {
            cleanNote = null;
            return true;
        }

        var sb = new StringBuilder(rawNote.Length);
        for (int i = 0; i < rawNote.Length; i++)
        {
            char c = rawNote[i];
            if (!char.IsControl(c))
            {
                sb.Append(c);
            }
        }

        string trimmed = sb.ToString().Trim();
        if (trimmed.Length == 0)
        {
            cleanNote = null;
            return true;
        }

        if (trimmed.Length > MaxAddressNoteLength)
        {
            cleanNote = null;
            return false;
        }

        cleanNote = trimmed;
        return true;
    }

    private static IResult InvalidLocation(string message) =>
        Results.BadRequest(new ApiErrorResponse("invalid_location", message));

    private static IResult OutsideServiceArea() =>
        Results.BadRequest(new ApiErrorResponse("outside_service_area", "Location is outside our current service area."));
}
