using System.Security.Claims;
using System.Text.Json;
using ProLink.Api.Data;
using ProLink.Api.Models;
using ProLink.Api.Services;
using ProLink.Engine.Abstractions;
using ProLink.Engine.RateLimiting;

namespace ProLink.Api.Endpoints;

public sealed class AnomalyScanRateLimiter
{
    private readonly SlidingWindowLimiter _limiter;

    public AnomalyScanRateLimiter(IClock clock)
    {
        _limiter = new SlidingWindowLimiter(6, TimeSpan.FromHours(1), clock);
    }

    public bool TryAcquire(string key, out int retryAfterSeconds) => _limiter.TryAcquire(key, out retryAfterSeconds);
}

public sealed class SegmentRecomputeRateLimiter
{
    private readonly SlidingWindowLimiter _limiter;

    public SegmentRecomputeRateLimiter(IClock clock)
    {
        _limiter = new SlidingWindowLimiter(3, TimeSpan.FromHours(1), clock);
    }

    public bool TryAcquire(string key, out int retryAfterSeconds) => _limiter.TryAcquire(key, out retryAfterSeconds);
}

public static class AdminInsightsEndpoints
{
    public static void MapAdminInsightsEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/admin").RequireAuthorization("Admin");

        group.MapPost("/anomalies/scan", async (
            int? days,
            HttpContext ctx,
            IAdminRepository repo,
            IInsightClient insightClient,
            AdminEngineService engine,
            AnomalyScanRateLimiter rateLimiter,
            IClock clock,
            CancellationToken ct) =>
        {
            int windowDays = days ?? 7;
            if (windowDays < 1 || windowDays > 30)
            {
                return Results.BadRequest(new ApiErrorResponse("invalid_query", "days must be between 1 and 30."));
            }

            if (!TryGetAdminId(ctx, out Guid adminId))
            {
                return Results.Unauthorized();
            }

            if (!rateLimiter.TryAcquire($"anomaly_scan:{adminId}", out int retrySeconds))
            {
                ctx.Response.Headers.RetryAfter = retrySeconds.ToString();
                return Results.Json(
                    new
                    {
                        code = "rate_limit_exceeded",
                        message = $"Too many anomaly scans. Please retry after {retrySeconds} seconds.",
                        retryAfterSeconds = retrySeconds,
                    },
                    statusCode: StatusCodes.Status429TooManyRequests);
            }

            var scanInput = await repo.GetAnomalyScanInputAsync(windowDays, 5000, ct);

            InsightAnomalyScanResult insightResult;
            try
            {
                insightResult = await insightClient.ScanAnomaliesAsync("live", scanInput, ct);
            }
            catch (InsightValidationException ex)
            {
                return Results.Json(
                    new ApiErrorResponse(ex.Code, ex.Message),
                    statusCode: StatusCodes.Status422UnprocessableEntity);
            }
            catch (InsightUnavailableException ex)
            {
                return Results.Json(
                    new ApiErrorResponse("insight_unavailable", ex.Message),
                    statusCode: StatusCodes.Status503ServiceUnavailable);
            }

            Guid scanId = Guid.NewGuid();
            int upserted = await repo.SaveAnomalyScanResultsAsync(
                adminId,
                scanId,
                windowDays,
                insightResult.Provenance,
                insightResult.Flags,
                insightResult.SummaryJson,
                ct);

            await engine.RefreshReviewQueueAsync(ct);
            engine.InvalidateAuditCache();

            return Results.Ok(new
            {
                scanId,
                days = windowDays,
                jobsScanned = scanInput.Jobs.Count,
                offersScanned = scanInput.Offers.Count,
                flagsReturned = insightResult.Flags.Count,
                flagsUpserted = upserted,
                provenance = insightResult.Provenance,
                scannedAt = clock.UtcNow,
                countsByRule = insightResult.CountsByRule,
            });
        });

        group.MapPost("/segments/recompute", async (
            HttpContext ctx,
            IAdminRepository repo,
            IInsightClient insightClient,
            AdminEngineService engine,
            SegmentRecomputeRateLimiter rateLimiter,
            IClock clock,
            CancellationToken ct) =>
        {
            if (!TryGetAdminId(ctx, out Guid adminId))
            {
                return Results.Unauthorized();
            }

            if (!rateLimiter.TryAcquire($"segments_recompute:{adminId}", out int retrySeconds))
            {
                ctx.Response.Headers.RetryAfter = retrySeconds.ToString();
                return Results.Json(
                    new
                    {
                        code = "rate_limit_exceeded",
                        message = $"Too many segment recomputations. Please retry after {retrySeconds} seconds.",
                        retryAfterSeconds = retrySeconds,
                    },
                    statusCode: StatusCodes.Status429TooManyRequests);
            }

            const int windowDays = 90;
            var areaFeatures = await repo.GetAreaSegmentFeaturesAsync(windowDays, ct);

            InsightSegmentRecomputeResult insightResult;
            try
            {
                insightResult = await insightClient.RecomputeSegmentsAsync("live", windowDays, areaFeatures, ct);
            }
            catch (InsightValidationException ex)
            {
                return Results.Json(
                    new ApiErrorResponse(ex.Code, ex.Message),
                    statusCode: StatusCodes.Status422UnprocessableEntity);
            }
            catch (InsightUnavailableException ex)
            {
                return Results.Json(
                    new ApiErrorResponse("insight_unavailable", ex.Message),
                    statusCode: StatusCodes.Status503ServiceUnavailable);
            }

            string auditDetails = JsonSerializer.Serialize(new
            {
                windowDays,
                k = insightResult.K,
                silhouetteScore = insightResult.SilhouetteScore,
                stabilityAri = insightResult.StabilityAri,
                areasClustered = insightResult.AreasClustered,
                areasInsufficientData = insightResult.AreasInsufficientData,
                provenance = insightResult.Provenance,
            });

            await repo.SaveInsightSnapshotAsync(
                adminId,
                "area_segments",
                insightResult.PayloadJson,
                insightResult.Provenance,
                "area_segments_recompute",
                auditDetails,
                ct);

            engine.InvalidateAuditCache();

            return Results.Ok(new
            {
                kind = "area_segments",
                k = insightResult.K,
                silhouetteScore = insightResult.SilhouetteScore,
                stabilityAri = insightResult.StabilityAri,
                areasClustered = insightResult.AreasClustered,
                areasInsufficientData = insightResult.AreasInsufficientData,
                provenance = insightResult.Provenance,
                computedAt = clock.UtcNow,
            });
        });
    }

    private static bool TryGetAdminId(HttpContext ctx, out Guid adminId)
    {
        string? sub = ctx.User.FindFirst("sub")?.Value
                      ?? ctx.User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        return Guid.TryParse(sub, out adminId);
    }
}
