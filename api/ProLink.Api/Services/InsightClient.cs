using System.Net;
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

public sealed class InsightValidationException : Exception
{
    public string Code { get; }

    public InsightValidationException(string code, string message)
        : base(message)
    {
        Code = code;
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

    private static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(50);
    private static readonly TimeSpan ColdStartRetryDelay = TimeSpan.FromMilliseconds(1500);

    private readonly HttpClient _http;
    private readonly IConfiguration _config;
    private readonly ILogger<InsightClient>? _logger;

    public InsightClient(HttpClient http, IConfiguration config, ILogger<InsightClient>? logger = null)
    {
        _http = http;
        _config = config;
        _logger = logger;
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
                id = j.Id,
                customer_id = j.CustomerId,
                assigned_professional_id = j.AssignedProfessionalId,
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
                id = o.Id,
                job_id = o.JobId,
                professional_id = o.ProfessionalId,
                category_id = o.CategoryId,
                category_name = o.CategoryName,
                price = o.Price,
                inspection_fee = o.InspectionFee,
                eta_minutes = o.EtaMinutes,
                status = o.Status,
                created_at = o.CreatedAt,
            }),
        };

        byte[] payloadBytes = JsonSerializer.SerializeToUtf8Bytes(requestPayload, SnakeJsonOptions);

        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeoutCts.CancelAfter(RequestTimeout);

        using var response = await SendWithColdStartRetryAsync(
            () =>
            {
                var content = new ByteArrayContent(payloadBytes);
                content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
                var req = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/anomaly/scan")
                {
                    Content = content,
                };
                req.Headers.Add("X-Insight-Key", apiKey);
                return req;
            },
            "/anomaly/scan",
            ct,
            timeoutCts.Token);

        string rawJson = await ReadResponseBodyOrThrowAsync(response, "/anomaly/scan", ct, timeoutCts.Token);
        return ParseAnomalyScanResponse(rawJson, source);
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

        byte[] payloadBytes = JsonSerializer.SerializeToUtf8Bytes(requestPayload, SnakeJsonOptions);

        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeoutCts.CancelAfter(RequestTimeout);

        using var response = await SendWithColdStartRetryAsync(
            () =>
            {
                var content = new ByteArrayContent(payloadBytes);
                content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
                var req = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/segments/recompute")
                {
                    Content = content,
                };
                req.Headers.Add("X-Insight-Key", apiKey);
                return req;
            },
            "/segments/recompute",
            ct,
            timeoutCts.Token);

        string rawJson = await ReadResponseBodyOrThrowAsync(response, "/segments/recompute", ct, timeoutCts.Token);
        return ParseSegmentRecomputeResponse(rawJson, source);
    }

    private async Task<HttpResponseMessage> SendWithColdStartRetryAsync(
        Func<HttpRequestMessage> buildRequest,
        string endpoint,
        CancellationToken callerCt,
        CancellationToken timeoutCt)
    {
        for (int attempt = 0; attempt < 2; attempt++)
        {
            using var request = buildRequest();
            HttpResponseMessage? response = null;
            try
            {
                response = await _http.SendAsync(request, timeoutCt);
                if (!IsTransientGatewayStatus(response.StatusCode) || attempt == 1)
                {
                    return response;
                }

                _logger?.LogWarning(
                    "Insight service returned transient status {StatusCode} for {Endpoint}; retrying after cold-start delay.",
                    (int)response.StatusCode,
                    endpoint);
                response.Dispose();
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or OperationCanceledException)
            {
                response?.Dispose();
                if (callerCt.IsCancellationRequested)
                {
                    throw;
                }

                if (attempt == 1 || timeoutCt.IsCancellationRequested)
                {
                    _logger?.LogWarning(ex, "Insight service request failed for {Endpoint}.", endpoint);
                    throw new InsightUnavailableException("The analysis service is not available right now.", ex);
                }

                _logger?.LogWarning(
                    ex,
                    "Insight service request failed transiently for {Endpoint}; retrying after cold-start delay.",
                    endpoint);
            }

            try
            {
                await Task.Delay(ColdStartRetryDelay, timeoutCt);
            }
            catch (OperationCanceledException ex)
            {
                if (callerCt.IsCancellationRequested)
                {
                    throw;
                }
                throw new InsightUnavailableException("The analysis service is not available right now.", ex);
            }
        }

        throw new InsightUnavailableException("The analysis service is not available right now.");
    }

    private async Task<string> ReadResponseBodyOrThrowAsync(
        HttpResponseMessage response,
        string endpoint,
        CancellationToken callerCt,
        CancellationToken timeoutCt)
    {
        string rawJson;
        try
        {
            rawJson = await response.Content.ReadAsStringAsync(timeoutCt);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or OperationCanceledException)
        {
            if (callerCt.IsCancellationRequested)
            {
                throw;
            }
            throw new InsightUnavailableException("Failed reading response from analysis service.", ex);
        }

        if (response.StatusCode == HttpStatusCode.Unauthorized)
        {
            _logger?.LogWarning("Insight service rejected X-Insight-Key (401) for {Endpoint}.", endpoint);
            throw new InsightUnavailableException(
                "Insight service rejected X-Insight-Key (401). Ensure INSIGHT_API_KEY matches on both services.");
        }

        if (response.StatusCode == HttpStatusCode.UnprocessableEntity)
        {
            var (code, message) = ParseUpstreamError(rawJson, "validation_error", "The analysis service rejected the input payload.");
            _logger?.LogWarning("Insight service returned 422 ({Code}) for {Endpoint}: {Message}", code, endpoint, message);
            throw new InsightValidationException(code, message);
        }

        if (response.StatusCode == HttpStatusCode.ServiceUnavailable)
        {
            var (code, _) = ParseUpstreamError(rawJson, "unavailable", "The analysis service is not available right now.");
            if (string.Equals(code, "not_configured", StringComparison.Ordinal))
            {
                _logger?.LogWarning("Insight service reported INSIGHT_API_KEY is not configured for {Endpoint}.", endpoint);
                throw new InsightUnavailableException(
                    "INSIGHT_API_KEY is not configured on the Python Insight service.");
            }
        }

        if (!response.IsSuccessStatusCode)
        {
            _logger?.LogWarning("Insight service returned status {StatusCode} for {Endpoint}.", (int)response.StatusCode, endpoint);
            throw new InsightUnavailableException($"Insight service returned status {(int)response.StatusCode}.");
        }

        return rawJson;
    }

    private static bool IsTransientGatewayStatus(HttpStatusCode statusCode) =>
        statusCode is HttpStatusCode.BadGateway
            or HttpStatusCode.ServiceUnavailable
            or HttpStatusCode.GatewayTimeout;

    private static (string Code, string Message) ParseUpstreamError(
        string rawJson,
        string fallbackCode,
        string fallbackMessage)
    {
        if (string.IsNullOrWhiteSpace(rawJson))
        {
            return (fallbackCode, fallbackMessage);
        }

        try
        {
            using var doc = JsonDocument.Parse(rawJson);
            var root = doc.RootElement;
            if (root.ValueKind == JsonValueKind.Object)
            {
                if (root.TryGetProperty("detail", out var detailEl) && detailEl.ValueKind == JsonValueKind.Object)
                {
                    root = detailEl;
                }
                string code = root.TryGetProperty("code", out var cEl) && cEl.ValueKind == JsonValueKind.String
                    ? (cEl.GetString() ?? fallbackCode)
                    : fallbackCode;
                string message = root.TryGetProperty("message", out var mEl) && mEl.ValueKind == JsonValueKind.String
                    ? (mEl.GetString() ?? fallbackMessage)
                    : fallbackMessage;
                return (code, message);
            }
        }
        catch (JsonException)
        {
            // Fall through to default message.
        }

        return (fallbackCode, fallbackMessage);
    }

    private (string BaseUrl, string ApiKey) ResolveSettings()
    {
        string? url = (_config["INSIGHT_URL"] ?? Environment.GetEnvironmentVariable("INSIGHT_URL"))?.Trim().TrimEnd('/');
        string? key = (_config["INSIGHT_API_KEY"] ?? Environment.GetEnvironmentVariable("INSIGHT_API_KEY"))?.Trim();
        if (string.IsNullOrWhiteSpace(url) || string.IsNullOrWhiteSpace(key))
        {
            throw new InsightUnavailableException("INSIGHT_URL or INSIGHT_API_KEY is not configured on the C# Core Engine API.");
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
