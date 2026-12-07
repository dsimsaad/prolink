namespace ProLink.Api.Models;

public sealed record JobImageMetadata(
    string Path,
    string Name,
    string Mime,
    long Size,
    int Width,
    int Height);

public sealed record CreateJobRequest(
    string? Title,
    string? Description,
    long CategoryId,
    long AreaId,
    decimal? BudgetMin,
    decimal? BudgetMax,
    string? Urgency,
    bool Publish,
    JobLocationInput? Location = null,
    Guid? TargetProfessionalId = null,
    DateOnly? PreferredDate = null,
    IReadOnlyList<JobImageMetadata>? Images = null);

public sealed record UpdateDraftJobRequest(
    string? Title,
    string? Description,
    long CategoryId,
    long AreaId,
    decimal? BudgetMin,
    decimal? BudgetMax,
    string? Urgency,
    System.Text.Json.JsonElement Location = default,
    IReadOnlyList<JobImageMetadata>? Images = null);

public sealed record CancelJobRequest(string? Reason);

public sealed record DisputeJobRequest(string? Reason);

public sealed record CreateReviewRequest(int Rating, string? Comment);

public sealed record ActiveCategoryRecord(long Id, string Name);

public sealed record CustomerJobRecord(
    Guid Id,
    Guid CustomerId,
    string Title,
    string Description,
    long CategoryId,
    long AreaId,
    decimal? BudgetMin,
    decimal? BudgetMax,
    string Urgency,
    string Status,
    Guid? AssignedProfessionalId,
    DateTimeOffset? ExpiresAt,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    DateTimeOffset? WorkStartedAt = null,
    DateTimeOffset? ProfessionalMarkedDoneAt = null,
    decimal? ApproxLat = null,
    decimal? ApproxLng = null,
    Guid? TargetProfessionalId = null,
    DateOnly? PreferredDate = null,
    IReadOnlyList<JobImageMetadata>? Images = null);

public sealed record JobOfferRecord(
    Guid Id,
    Guid JobId,
    Guid ProfessionalId,
    string Status,
    decimal Price,
    decimal InspectionFee,
    int EtaMinutes);

public sealed record AcceptOfferResult(
    Guid JobId,
    string PreviousStatus,
    string Status,
    Guid AcceptedOfferId,
    Guid AssignedProfessionalId,
    Guid ConversationId,
    IReadOnlyList<Guid> RejectedProfessionalIds,
    DateTimeOffset UpdatedAt);

public sealed record ReviewRecord(
    Guid Id,
    Guid JobId,
    Guid ReviewerId,
    Guid ProfessionalId,
    int Rating,
    string? Comment,
    DateTimeOffset CreatedAt);

public sealed record CustomerProfileCompletenessRecord(
    string? Gender,
    string? PhoneNumber,
    string? Address);

public sealed record ProfileIncompleteErrorResponse(
    string Code,
    string Message,
    IReadOnlyList<string> MissingFields);

public static class CustomerProfileCompletenessRules
{
    private static readonly HashSet<string> InvalidPlaceholders = new(StringComparer.OrdinalIgnoreCase)
    {
        "none",
        "null",
        "undefined",
        "n/a",
        "na",
        "not set",
        "not specified",
        "not added yet",
        "other",
        "unknown",
        "-",
        "—",
    };

    public static IReadOnlyList<string> GetMissingFields(CustomerProfileCompletenessRecord? profile)
    {
        if (profile is null)
        {
            return new[] { "gender", "phoneNumber", "address" };
        }

        var missing = new List<string>(3);

        if (!GenderRules.TryNormalize(profile.Gender, out _))
        {
            missing.Add("gender");
        }

        if (!IsValidPhone(profile.PhoneNumber))
        {
            missing.Add("phoneNumber");
        }

        if (!IsValidAddress(profile.Address))
        {
            missing.Add("address");
        }

        return missing;
    }

    public static bool IsValidPhone(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return false;
        string trimmed = raw.Trim();
        if (InvalidPlaceholders.Contains(trimmed)) return false;
        int digitCount = 0;
        foreach (char c in trimmed)
        {
            if (char.IsDigit(c)) digitCount++;
        }
        return digitCount >= 10 && digitCount <= 15;
    }

    public static bool IsValidAddress(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return false;
        string trimmed = raw.Trim();
        if (trimmed.Length < 3 || InvalidPlaceholders.Contains(trimmed)) return false;
        return true;
    }
}
