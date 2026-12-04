namespace ProLink.Api.Models;

public sealed record SubmitOfferRequest(
    decimal Price,
    decimal? InspectionFee,
    int EtaMinutes,
    string? Message);

public sealed record UpdateOfferRequest(
    decimal Price,
    decimal? InspectionFee,
    int EtaMinutes,
    string? Message);

public sealed record MarkDoneRequest(string? Note);

public sealed record ProfessionalOfferRecord(
    Guid Id,
    Guid JobId,
    Guid ProfessionalId,
    decimal Price,
    decimal InspectionFee,
    int EtaMinutes,
    string? Message,
    string Status,
    string JobStatus,
    DateTimeOffset? JobExpiresAt,
    Guid JobCustomerId,
    string JobTitle,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);

public sealed record UpdateProfileGenderRequest(string? Gender);

public sealed record ProfessionalOnboardingRequest(
    string? FullName,
    string? Gender);

public sealed record UpdateProfessionalProfileRequest(
    string? Bio,
    int? YearsExperience,
    string? Availability,
    long[]? CategoryIds,
    long[]? AreaIds,
    string? Phone,
    string? Gender);

public static class GenderRules
{
    public const string Male = "male";
    public const string Female = "female";
    public const string PreferNotToSay = "prefer_not_to_say";

    public static readonly IReadOnlyList<string> AllowedValues = new[]
    {
        Male,
        Female,
        PreferNotToSay,
    };

    public static bool TryNormalize(string? raw, out string normalized)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            normalized = string.Empty;
            return false;
        }

        string candidate = raw.Trim().ToLowerInvariant();
        if (candidate is Male or Female or PreferNotToSay)
        {
            normalized = candidate;
            return true;
        }

        normalized = string.Empty;
        return false;
    }
}
