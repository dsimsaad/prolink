using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using ProLink.Api.Models;

namespace ProLink.Api.Services;

public sealed class InsightUnavailableException : Exception
{
    public InsightUnavailableException(string message, Exception? inner = null)
        : base(message, inner)
    {
    }
}

public interface IInsightClient
{
    Task<InsightAnomalyScanResult> ScanAnomaliesAsync(
        string source,
        AnomalyScanInputData input,
        CancellationToken ct = default);

    Task<InsightSegmentRecomputeResult> RecomputeSegmentsAsync(
        string source,
        int windowDays,
        IReadOnlyList<AreaSegmentFeatureRow> areas,
        CancellationToken ct = default);
}

public sealed class InsightClient : IInsightClient
{
    private static readonly JsonSerializerOptions SnakeJsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    private readonly HttpClient _http;
    private readonly IConfiguration _config;

    public InsightClient(HttpClient http, IConfiguration config)
    {
        _http = http;
        _config = config;
    }

    public async Task<InsightAnomalyScanResult> ScanAnomaliesAsync(
        string source,
        AnomalyScanInputData input,
        CancellationToken ct = default)
    {
        var (baseUrl, apiKey) = ResolveSettings();

        var requestPayload = new
        {
            source,
            jobs = input.Jobs.Select(j => new
            {
                id = j.Id.ToString(),
                customer_id = j.CustomerId.ToString(),
                assigned_professional_id = j.AssignedProfessionalId?.ToString(),
                category_id = j.CategoryId,
                category_name = j.CategoryName,
                area_id = j.AreaId,
                budget_min = j.BudgetMin,
                budget_max = j.BudgetMax,
                urgency = j.Urgency,
                status = j.Status,
                created_at = j.CreatedAt,
                dup_count_24h = j.DupCount24h,
            }),
            offers = input.Offers.Select(o => new
            {
                id = o.Id.ToString(),
                job_id = o.JobId.ToString(),
                professional_id = o.ProfessionalId.ToString(),
                category_id = o.CategoryId,
                category_name = o.CategoryName,
                price = o.Price,
                inspection_fee = o.InspectionFee,
                eta_minutes = o.EtaMinutes,
                status = o.Status,
                created_at = o.CreatedAt,
            }),
        };

        using var request = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/anomaly/scan")
        {
            Content = JsonContent.Create(requestPayload, options: SnakeJsonOptions),
        };
        request.Headers.Add("X-Insight-Key", apiKey);

        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeoutCts.CancelAfter(TimeSpan.FromSeconds(10));

        HttpResponseMessage response;
        try
        {
            response = await _http.SendAsync(request, timeoutCts.Token);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or OperationCanceledException)
        {
            if (ct.IsCancellationRequested)
            {
                throw;
            }
            throw new InsightUnavailableException("The analysis service is not available right now.", ex);
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode)
            {
                throw new InsightUnavailableException($"Insight service returned status {(int)response.StatusCode}.");
            }

            string rawJson;
            try
            {
                rawJson = await response.Content.ReadAsStringAsync(timeoutCts.Token);
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or OperationCanceledException)
            {
                if (ct.IsCancellationRequested)
                {
                    throw;
                }
                throw new InsightUnavailableException("Failed reading response from analysis service.", ex);
            }

            return ParseAnomalyScanResponse(rawJson, source);
        }
    }

    public async Task<InsightSegmentRecomputeResult> RecomputeSegmentsAsync(
        string source,
        int windowDays,
        IReadOnlyList<AreaSegmentFeatureRow> areas,
        CancellationToken ct = default)
    {
        var (baseUrl, apiKey) = ResolveSettings();

        var requestPayload = new
        {
            source,
            window_days = windowDays,
            areas = areas.Select(a => new
            {
                area_id = a.AreaId,
                area_name = a.AreaName,
                job_count = a.JobCount,
                jobs_per_week = a.JobsPerWeek,
                offers_per_job = a.OffersPerJob,
                completion_rate = a.CompletionRate,
                median_hours_to_first_offer = a.MedianHoursToFirstOffer,
                active_pros = a.ActivePros,
                supply_to_demand_ratio = a.SupplyToDemandRatio,
                median_budget = a.MedianBudget,
            }),
        };

        using var request = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/segments/recompute")
        {
            Content = JsonContent.Create(requestPayload, options: SnakeJsonOptions),
        };
        request.Headers.Add("X-Insight-Key", apiKey);

        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeoutCts.CancelAfter(TimeSpan.FromSeconds(10));

        HttpResponseMessage response;
        try
        {
            response = await _http.SendAsync(request, timeoutCts.Token);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or OperationCanceledException)
        {
            if (ct.IsCancellationRequested)
            {
                throw;
            }
            throw new InsightUnavailableException("The analysis service is not available right now.", ex);
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode)
            {
                throw new InsightUnavailableException($"Insight service returned status {(int)response.StatusCode}.");
            }

            string rawJson;
            try
            {
                rawJson = await response.Content.ReadAsStringAsync(timeoutCts.Token);
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or OperationCanceledException)
            {
                if (ct.IsCancellationRequested)
                {
                    throw;
                }
                throw new InsightUnavailableException("Failed reading response from analysis service.", ex);
            }

            return ParseSegmentRecomputeResponse(rawJson, source);
        }
    }

    private (string BaseUrl, string ApiKey) ResolveSettings()
    {
        string? url = (_config["INSIGHT_URL"] ?? Environment.GetEnvironmentVariable("INSIGHT_URL"))?.Trim().TrimEnd('/');
        string? key = (_config["INSIGHT_API_KEY"] ?? Environment.GetEnvironmentVariable("INSIGHT_API_KEY"))?.Trim();
        if (string.IsNullOrWhiteSpace(url) || string.IsNullOrWhiteSpace(key))
        {
            throw new InsightUnavailableException("Insight service URL or API key is not configured.");
        }
        return (url, key);
    }

    private static InsightAnomalyScanResult ParseAnomalyScanResponse(string rawJson, string fallbackSource)
    {
        try
        {
            using var doc = JsonDocument.Parse(rawJson);
            var root = doc.RootElement;
            if (!root.TryGetProperty("flags", out var flagsEl) || flagsEl.ValueKind != JsonValueKind.Array ||
                !root.TryGetProperty("summary", out var summaryEl) || summaryEl.ValueKind != JsonValueKind.Object)
            {
                throw new InsightUnavailableException("Unexpected response shape from analysis service.");
            }

            string provenance = fallbackSource;
            if (root.TryGetProperty("provenance", out var provEl) &&
                provEl.ValueKind == JsonValueKind.Object &&
                provEl.TryGetProperty("source", out var srcEl) &&
                srcEl.ValueKind == JsonValueKind.String)
            {
                provenance = srcEl.GetString() ?? fallbackSource;
            }

            var flags = new List<AnomalyFlagUpsertRecord>();
            foreach (var f in flagsEl.EnumerateArray())
            {
                string entityType = f.GetProperty("entity_type").GetString() ?? "";
                string entityIdRaw = f.GetProperty("entity_id").GetString() ?? "";
                string rule = f.GetProperty("rule").GetString() ?? "";
                decimal score = f.GetProperty("score").GetDecimal();

                if ((entityType is not ("job" or "offer" or "user")) ||
                    !Guid.TryParse(entityIdRaw, out Guid entityId) ||
                    string.IsNullOrWhiteSpace(rule))
                {
                    continue;
                }

                string reasonsJson = f.TryGetProperty("reasons", out var rEl) ? rEl.GetRawText() : "[]";
                string evidenceJson = f.TryGetProperty("evidence", out var eEl) ? eEl.GetRawText() : "{}";
                flags.Add(new AnomalyFlagUpsertRecord(
                    entityType,
                    entityId,
                    rule,
                    Math.Clamp(score, 0m, 1m),
                    reasonsJson,
                    evidenceJson,
                    provenance));
            }

            var countsByRule = new Dictionary<string, int>(StringComparer.Ordinal);
            if (summaryEl.TryGetProperty("counts_by_rule", out var countsEl) && countsEl.ValueKind == JsonValueKind.Object)
            {
                foreach (var prop in countsEl.EnumerateObject())
                {
                    countsByRule[prop.Name] = prop.Value.GetInt32();
                }
            }

            return new InsightAnomalyScanResult(flags, countsByRule, summaryEl.GetRawText(), provenance);
        }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException or FormatException)
        {
            throw new InsightUnavailableException("Malformed JSON received from analysis service.", ex);
        }
    }

    private static InsightSegmentRecomputeResult ParseSegmentRecomputeResponse(string rawJson, string fallbackSource)
    {
        try
        {
            using var doc = JsonDocument.Parse(rawJson);
            var root = doc.RootElement;
            if (!root.TryGetProperty("k", out var kEl) ||
                !root.TryGetProperty("silhouette_score", out var silEl) ||
                !root.TryGetProperty("stability_ari", out var stabEl) ||
                !root.TryGetProperty("clusters", out var clustersEl) || clustersEl.ValueKind != JsonValueKind.Array ||
                !root.TryGetProperty("areas", out var areasEl) || areasEl.ValueKind != JsonValueKind.Array ||
                !root.TryGetProperty("provenance", out var provEl) || provEl.ValueKind != JsonValueKind.Object)
            {
                throw new InsightUnavailableException("Unexpected response shape from segments service.");
            }

            int k = kEl.GetInt32();
            decimal silhouette = silEl.GetDecimal();
            decimal stability = stabEl.GetDecimal();
            string provenance = provEl.TryGetProperty("source", out var srcEl) && srcEl.ValueKind == JsonValueKind.String
                ? (srcEl.GetString() ?? fallbackSource)
                : fallbackSource;
            int clustered = provEl.TryGetProperty("areas_clustered", out var clEl) ? clEl.GetInt32() : 0;
            int insufficient = provEl.TryGetProperty("areas_insufficient_data", out var insEl) ? insEl.GetInt32() : 0;

            return new InsightSegmentRecomputeResult(
                k,
                silhouette,
                stability,
                clustered,
                insufficient,
                provenance,
                root.GetRawText());
        }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException or FormatException)
        {
            throw new InsightUnavailableException("Malformed segment JSON received from analysis service.", ex);
        }
    }
}
