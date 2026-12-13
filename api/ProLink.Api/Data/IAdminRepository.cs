using ProLink.Api.Models;
using ProLink.Engine.Admin;

namespace ProLink.Api.Data;

public interface IAdminRepository
{
    Task<AdminAuthRecord?> GetUserAuthRecordAsync(Guid userId, CancellationToken ct = default);
    Task<IReadOnlyList<PendingApplicationRecord>> GetPendingApplicationsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<OpenReportRecord>> GetOpenReportsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<DisputedJobRecord>> GetDisputedJobsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<AuditEntry>> GetRecentAuditEntriesAsync(int maxRows = 5000, CancellationToken ct = default);
    Task<IReadOnlyList<UserSearchEntry>> GetAllUsersForSearchAsync(CancellationToken ct = default);
    Task<IReadOnlyList<JobSearchEntry>> GetAllJobsForSearchAsync(CancellationToken ct = default);
    Task<IReadOnlyList<GroupJobCountRecord>> GetCategoryJobCountsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<GroupJobCountRecord>> GetAreaJobCountsAsync(CancellationToken ct = default);
    Task<FunnelCountsRecord> GetFunnelCountsAsync(CancellationToken ct = default);
    Task<JobStatusRecord?> GetJobStatusAsync(Guid jobId, CancellationToken ct = default);

    Task TransitionJobWithAuditAsync(
        Guid jobId,
        string fromStatus,
        string toStatus,
        Guid adminId,
        string note,
        string auditAction,
        string auditDetailsJson,
        CancellationToken ct = default);

    Task<bool> IsActiveCategoryAsync(long categoryId, CancellationToken ct = default);
    Task<bool> AreaExistsAsync(long areaId, CancellationToken ct = default);

    // Batch variants with safe fallback defaults for in-memory test fakes
    async Task<long?> FindInvalidActiveCategoryAsync(IReadOnlyList<long> categoryIds, CancellationToken ct = default)
    {
        for (int i = 0; i < categoryIds.Count; i++)
        {
            if (!await IsActiveCategoryAsync(categoryIds[i], ct))
            {
                return categoryIds[i];
            }
        }
        return null;
    }

    async Task<long?> FindMissingAreaAsync(IReadOnlyList<long> areaIds, CancellationToken ct = default)
    {
        for (int i = 0; i < areaIds.Count; i++)
        {
            if (!await AreaExistsAsync(areaIds[i], ct))
            {
                return areaIds[i];
            }
        }
        return null;
    }
    Task<IReadOnlyList<ActiveCategoryRecord>> GetActiveCategoriesAsync(CancellationToken ct = default);
    Task<CustomerJobRecord?> GetCustomerJobAsync(Guid jobId, Guid customerId, CancellationToken ct = default);

    Task<CustomerJobRecord> CreateCustomerJobAsync(
        Guid customerId,
        string title,
        string description,
        long categoryId,
        long areaId,
        decimal? budgetMin,
        decimal? budgetMax,
        string urgency,
        bool publish,
        DateTimeOffset? expiresAt,
        JobLocationWrite? location = null,
        Guid? targetProfessionalId = null,
        DateOnly? preferredDate = null,
        IReadOnlyList<JobImageMetadata>? images = null,
        CancellationToken ct = default);

    Task<bool> DeleteCustomerJobAsync(
        Guid jobId,
        Guid customerId,
        CancellationToken ct = default);

    Task<CustomerJobRecord> UpdateDraftJobAsync(
        Guid jobId,
        Guid customerId,
        string title,
        string description,
        long categoryId,
        long areaId,
        decimal? budgetMin,
        decimal? budgetMax,
        string urgency,
        JobLocationWrite? location = null,
        bool clearLocation = false,
        IReadOnlyList<JobImageMetadata>? images = null,
        CancellationToken ct = default);

    Task<CustomerJobRecord> PublishCustomerJobAsync(
        Guid jobId,
        Guid customerId,
        DateTimeOffset expiresAt,
        CancellationToken ct = default);

    Task<CustomerJobRecord> CancelCustomerJobAsync(
        Guid jobId,
        Guid customerId,
        string fromStatus,
        Guid? assignedProfessionalId,
        string jobTitle,
        string? reason,
        CancellationToken ct = default);

    Task<JobOfferRecord?> GetJobOfferAsync(Guid jobId, Guid offerId, CancellationToken ct = default);

    Task<AcceptOfferResult> AcceptOfferAsync(
        Guid jobId,
        Guid customerId,
        string fromStatus,
        string jobTitle,
        Guid offerId,
        Guid professionalId,
        CancellationToken ct = default);

    Task<CustomerJobRecord> CompleteCustomerJobAsync(
        Guid jobId,
        Guid customerId,
        Guid? assignedProfessionalId,
        string jobTitle,
        CancellationToken ct = default);

    Task<CustomerJobRecord> DisputeCustomerJobAsync(
        Guid jobId,
        Guid customerId,
        string fromStatus,
        Guid? assignedProfessionalId,
        string jobTitle,
        string reason,
        CancellationToken ct = default);

    Task<bool> HasReviewForJobAsync(Guid jobId, CancellationToken ct = default);

    Task<ReviewRecord> CreateReviewAsync(
        Guid jobId,
        Guid reviewerId,
        Guid professionalId,
        int rating,
        string? comment,
        CancellationToken ct = default);

    Task<IReadOnlyList<Guid>> FindMatchingProfessionalsAsync(
        long categoryId,
        long areaId,
        Guid excludeCustomerId,
        int limit,
        CancellationToken ct = default);

    Task InsertJobMatchNotificationsAsync(
        Guid jobId,
        string jobTitle,
        string urgency,
        IReadOnlyList<Guid> professionalIds,
        CancellationToken ct = default);

    Task<CustomerJobRecord?> GetJobByIdAsync(Guid jobId, CancellationToken ct = default);
    Task<CustomerJobRecord?> GetAssignedProfessionalJobAsync(Guid jobId, Guid professionalId, CancellationToken ct = default);
    Task<bool> ProfessionalHasCategorySkillAsync(Guid professionalId, long categoryId, CancellationToken ct = default);
    Task<ProfessionalOfferRecord?> GetProfessionalOfferForJobAsync(Guid jobId, Guid professionalId, CancellationToken ct = default);
    Task<ProfessionalOfferRecord?> GetProfessionalOfferByIdAsync(Guid offerId, Guid professionalId, CancellationToken ct = default);

    Task<ProfessionalOfferRecord> CreateProfessionalOfferAsync(
        Guid jobId,
        Guid professionalId,
        string professionalName,
        Guid customerId,
        string jobTitle,
        string currentJobStatus,
        string targetJobStatus,
        decimal price,
        decimal inspectionFee,
        int etaMinutes,
        string? message,
        CancellationToken ct = default);

    Task<ProfessionalOfferRecord> UpdateProfessionalOfferAsync(
        Guid offerId,
        Guid jobId,
        Guid professionalId,
        string currentJobStatus,
        decimal price,
        decimal inspectionFee,
        int etaMinutes,
        string? message,
        CancellationToken ct = default);

    Task<ProfessionalOfferRecord> WithdrawProfessionalOfferAsync(
        Guid offerId,
        Guid jobId,
        Guid professionalId,
        string currentJobStatus,
        CancellationToken ct = default);

    Task<CustomerJobRecord> StartProfessionalJobAsync(
        Guid jobId,
        Guid professionalId,
        Guid customerId,
        string jobTitle,
        CancellationToken ct = default);

    Task<CustomerJobRecord> MarkProfessionalJobDoneAsync(
        Guid jobId,
        Guid professionalId,
        Guid customerId,
        string jobTitle,
        string? note,
        CancellationToken ct = default);

    Task<CustomerJobRecord> DisputeProfessionalJobAsync(
        Guid jobId,
        Guid professionalId,
        Guid customerId,
        string fromStatus,
        string jobTitle,
        string reason,
        CancellationToken ct = default);

    Task<ServiceAreaRecord?> GetServiceAreaAsync(CancellationToken ct = default);
    Task<IReadOnlyList<AreaRecord>> GetAllAreasAsync(CancellationToken ct = default);
    Task<IReadOnlyList<AreaEdgeRecord>> GetAllAreaEdgesAsync(CancellationToken ct = default);
    Task<long?> SnapToAreaAsync(decimal lat, decimal lng, CancellationToken ct = default);

    Task SaveProfessionalLocationAsync(
        Guid profileId,
        decimal lat,
        decimal lng,
        long baseAreaId,
        int travelMinutes,
        IReadOnlyList<long> coveredAreaIds,
        CancellationToken ct = default);

    Task<long?> GetProfessionalBaseAreaAsync(Guid profileId, CancellationToken ct = default);

    Task<IReadOnlyList<VisibleJobAreaRecord>> GetVisibleOpportunityJobAreasAsync(
        Guid professionalId,
        IReadOnlyList<Guid> jobIds,
        CancellationToken ct = default);

    Task<IReadOnlyList<OfferBaseAreaRecord>> GetJobOfferBaseAreasAsync(
        Guid jobId,
        CancellationToken ct = default);

    Task<bool> IsApprovedProfessionalAsync(
        Guid professionalId,
        CancellationToken ct = default);

    Task InsertDirectJobRequestNotificationAsync(
        Guid jobId,
        string jobTitle,
        string urgency,
        Guid targetProfessionalId,
        CancellationToken ct = default);

    Task<IReadOnlyList<NotificationRecord>> GetUserNotificationsAsync(
        Guid userId,
        int limit = 50,
        string? targetRole = null,
        CancellationToken ct = default);

    Task<int> GetUnreadNotificationCountAsync(
        Guid userId,
        string? targetRole = null,
        CancellationToken ct = default);

    Task<bool> MarkNotificationReadAsync(
        Guid userId,
        Guid notificationId,
        string? targetRole = null,
        CancellationToken ct = default);

    Task<int> MarkAllNotificationsReadAsync(
        Guid userId,
        string? targetRole = null,
        CancellationToken ct = default);

    Task<AdminAnnouncementRecord> CreateAdminAnnouncementAsync(
        Guid adminId,
        string audience,
        string title,
        string message,
        CancellationToken ct = default);

    Task<string?> GetUserGenderAsync(
        Guid userId,
        CancellationToken ct = default);

    Task<CustomerProfileCompletenessRecord?> GetCustomerProfileCompletenessAsync(
        Guid customerId,
        CancellationToken ct = default);

    Task<bool> UpdateUserGenderAsync(
        Guid userId,
        string gender,
        CancellationToken ct = default);

    Task UpdateProfessionalProfileAsync(
        Guid professionalId,
        string bio,
        int yearsExperience,
        string availability,
        IReadOnlyList<long> categoryIds,
        IReadOnlyList<long> areaIds,
        string? phone,
        string gender,
        CancellationToken ct = default);

    Task<IReadOnlyList<OpenAnomalyFlagRecord>> GetOpenAnomalyFlagsAsync(CancellationToken ct = default);

    Task<AnomalyScanInputData> GetAnomalyScanInputAsync(
        int days,
        int maxTotalRows = 5000,
        CancellationToken ct = default);

    Task<int> SaveAnomalyScanResultsAsync(
        Guid adminId,
        Guid scanId,
        int days,
        string provenance,
        IReadOnlyList<AnomalyFlagUpsertRecord> flags,
        string summaryJson,
        CancellationToken ct = default);

    Task<IReadOnlyList<AreaSegmentFeatureRow>> GetAreaSegmentFeaturesAsync(
        int windowDays = 90,
        CancellationToken ct = default);

    Task SaveInsightSnapshotAsync(
        Guid adminId,
        string kind,
        string payloadJson,
        string provenance,
        string auditAction,
        string auditDetailsJson,
        CancellationToken ct = default);
}
