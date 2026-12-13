namespace ProLink.Api.Models;

public sealed record ApiErrorResponse(string Code, string Message);

public sealed record AdminAuthRecord(
    Guid UserId,
    string Role,
    bool IsSuspended,
    string? ProfessionalStatus = null,
    string? FullName = null);

public sealed record PendingApplicationRecord(
    Guid ProfileId,
    string FullName,
    int YearsExperience,
    DateTimeOffset AppliedAt);

public sealed record OpenReportRecord(
    Guid ReportId,
    string Reason,
    string Status,
    DateTimeOffset CreatedAt);

public sealed record DisputedJobRecord(
    Guid JobId,
    string Title,
    string AreaName,
    DateTimeOffset UpdatedAt);

public sealed record GroupJobCountRecord(
    long Id,
    string Name,
    int JobCount);

public sealed record FunnelCountsRecord(
    int Posted,
    int ReceivedOffers,
    int Assigned,
    int Completed);

public sealed record JobStatusRecord(
    Guid JobId,
    string Status);

public sealed record ForceCancelRequest(string? Reason);

public sealed record ResolveDisputeRequest(string? Outcome, string? Note);

public sealed record NotificationRecord(
    Guid Id,
    Guid UserId,
    string Type,
    string PayloadJson,
    DateTimeOffset? ReadAt,
    DateTimeOffset CreatedAt,
    string TargetRole = "customer");

public sealed record CreateAdminAnnouncementRequest(
    string? Audience,
    string? Title,
    string? Message);

public sealed record AdminAnnouncementRecord(
    Guid Id,
    Guid AdminId,
    string Audience,
    string Title,
    string Message,
    int RecipientCount,
    DateTimeOffset CreatedAt);

public sealed record OpenAnomalyFlagRecord(
    Guid Id,
    string EntityType,
    Guid EntityId,
    string Rule,
    decimal Score,
    string ReasonsJson,
    DateTimeOffset CreatedAt);

public sealed record AnomalyJobScanRow(
    Guid Id,
    Guid CustomerId,
    Guid? AssignedProfessionalId,
    long CategoryId,
    string? CategoryName,
    long AreaId,
    decimal? BudgetMin,
    decimal? BudgetMax,
    string Urgency,
    string Status,
    DateTimeOffset CreatedAt,
    int DupCount24h);

public sealed record AnomalyOfferScanRow(
    Guid Id,
    Guid JobId,
    Guid ProfessionalId,
    long? CategoryId,
    string? CategoryName,
    decimal Price,
    decimal InspectionFee,
    int? EtaMinutes,
    string Status,
    DateTimeOffset CreatedAt);

public sealed record AnomalyScanInputData(
    IReadOnlyList<AnomalyJobScanRow> Jobs,
    IReadOnlyList<AnomalyOfferScanRow> Offers);

public sealed record AnomalyFlagUpsertRecord(
    string EntityType,
    Guid EntityId,
    string Rule,
    decimal Score,
    string ReasonsJson,
    string EvidenceJson,
    string Provenance);

public sealed record InsightAnomalyScanResult(
    IReadOnlyList<AnomalyFlagUpsertRecord> Flags,
    Dictionary<string, int> CountsByRule,
    string SummaryJson,
    string Provenance);

public sealed record AreaSegmentFeatureRow(
    long AreaId,
    string AreaName,
    int JobCount,
    decimal JobsPerWeek,
    decimal OffersPerJob,
    decimal CompletionRate,
    decimal? MedianHoursToFirstOffer,
    int ActivePros,
    decimal SupplyToDemandRatio,
    decimal? MedianBudget);

public sealed record InsightSegmentRecomputeResult(
    int K,
    decimal SilhouetteScore,
    decimal StabilityAri,
    int AreasClustered,
    int AreasInsufficientData,
    string Provenance,
    string PayloadJson);
