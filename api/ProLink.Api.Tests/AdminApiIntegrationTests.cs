using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using ProLink.Api.Data;
using ProLink.Api.Models;
using ProLink.Engine.Admin;
using ProLink.Engine.Algorithms;
using ProLink.Engine.Rules;

namespace ProLink.Api.Tests;

public sealed class TestAuthHandler : AuthenticationHandler<AuthenticationSchemeOptions>
{
    public const string SchemeName = "TestBearer";

    public TestAuthHandler(
        IOptionsMonitor<AuthenticationSchemeOptions> options,
        ILoggerFactory logger,
        UrlEncoder encoder)
        : base(options, logger, encoder)
    {
    }

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Headers.TryGetValue("Authorization", out var headerValues))
        {
            return Task.FromResult(AuthenticateResult.NoResult());
        }

        string header = headerValues.ToString();
        if (!header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
        {
            return Task.FromResult(AuthenticateResult.Fail("Invalid scheme"));
        }

        string sub = header["Bearer ".Length..].Trim();
        if (string.IsNullOrWhiteSpace(sub) || !Guid.TryParse(sub, out _))
        {
            return Task.FromResult(AuthenticateResult.Fail("Invalid sub token"));
        }

        var claims = new[]
        {
            new Claim("sub", sub),
            new Claim("email", "test@example.invalid"),
        };

        var identity = new ClaimsIdentity(claims, SchemeName);
        var principal = new ClaimsPrincipal(identity);
        var ticket = new AuthenticationTicket(principal, SchemeName);
        return Task.FromResult(AuthenticateResult.Success(ticket));
    }
}

public sealed class FakeAdminRepository : IAdminRepository
{
    public static readonly Guid AdminId = Guid.Parse("55555555-5555-5555-5555-555555555555");
    public static readonly Guid NormalUserId = Guid.Parse("11111111-1111-1111-1111-111111111111");
    public static readonly Guid OtherCustomerId = Guid.Parse("22222222-2222-2222-2222-222222222222");
    public static readonly Guid SuspendedUserId = Guid.Parse("77777777-7777-7777-7777-777777777777");
    public static readonly Guid SuspendedAdminId = Guid.Parse("66666666-6666-6666-6666-666666666666");
    public static readonly Guid Pro1Id = Guid.Parse("33333333-3333-3333-3333-333333333333");
    public static readonly Guid Pro2Id = Guid.Parse("44444444-4444-4444-4444-444444444444");
    public static readonly Guid PendingProId = Guid.Parse("88888888-8888-8888-8888-888888888888");
    public static readonly Guid SuspendedProId = Guid.Parse("99999999-9999-9999-9999-999999999999");

    public static readonly Guid OpenJobId = Guid.Parse("aaaaaaaa-0000-4000-8000-000000000001");
    public static readonly Guid CompletedJobId = Guid.Parse("aaaaaaaa-0000-4000-8000-000000000002");
    public static readonly Guid DisputedJobId = Guid.Parse("aaaaaaaa-0000-4000-8000-000000000003");

    public readonly Dictionary<Guid, string> JobStatuses = new()
    {
        [OpenJobId] = JobStateMachine.Open,
        [CompletedJobId] = JobStateMachine.Completed,
        [DisputedJobId] = JobStateMachine.Disputed,
    };

    public int TransitionCallCount { get; private set; }
    public string? LastTransitionToStatus { get; private set; }
    public string? LastAuditAction { get; private set; }

    public Task<AdminAuthRecord?> GetUserAuthRecordAsync(Guid userId, CancellationToken ct = default)
    {
        if (userId == AdminId)
        {
            return Task.FromResult<AdminAuthRecord?>(new AdminAuthRecord(AdminId, "admin", false));
        }
        if (userId == NormalUserId)
        {
            return Task.FromResult<AdminAuthRecord?>(new AdminAuthRecord(NormalUserId, "user", false));
        }
        if (userId == OtherCustomerId)
        {
            return Task.FromResult<AdminAuthRecord?>(new AdminAuthRecord(OtherCustomerId, "user", false));
        }
        if (userId == SuspendedUserId)
        {
            return Task.FromResult<AdminAuthRecord?>(new AdminAuthRecord(SuspendedUserId, "user", true));
        }
        if (userId == SuspendedAdminId)
        {
            return Task.FromResult<AdminAuthRecord?>(new AdminAuthRecord(SuspendedAdminId, "admin", true));
        }
        if (userId == Pro1Id)
        {
            return Task.FromResult<AdminAuthRecord?>(new AdminAuthRecord(Pro1Id, "user", false, "approved", "Demo Pro One"));
        }
        if (userId == Pro2Id)
        {
            return Task.FromResult<AdminAuthRecord?>(new AdminAuthRecord(Pro2Id, "user", false, "approved", "Demo Pro Two"));
        }
        if (userId == PendingProId)
        {
            return Task.FromResult<AdminAuthRecord?>(new AdminAuthRecord(PendingProId, "user", false, "pending", "Pending Applicant"));
        }
        if (userId == SuspendedProId)
        {
            return Task.FromResult<AdminAuthRecord?>(new AdminAuthRecord(SuspendedProId, "user", true, "approved", "Suspended Pro"));
        }
        return Task.FromResult<AdminAuthRecord?>(null);
    }

    public Task<IReadOnlyList<PendingApplicationRecord>> GetPendingApplicationsAsync(CancellationToken ct = default)
    {
        IReadOnlyList<PendingApplicationRecord> items = new[]
        {
            new PendingApplicationRecord(NormalUserId, "Demo Ahmed Khan", 6, DateTimeOffset.UtcNow.AddHours(-10)),
        };
        return Task.FromResult(items);
    }

    public Task<IReadOnlyList<OpenReportRecord>> GetOpenReportsAsync(CancellationToken ct = default)
    {
        IReadOnlyList<OpenReportRecord> items = new[]
        {
            new OpenReportRecord(Guid.NewGuid(), "Unapproved charges", "open", DateTimeOffset.UtcNow.AddHours(-5)),
        };
        return Task.FromResult(items);
    }

    public Task<IReadOnlyList<DisputedJobRecord>> GetDisputedJobsAsync(CancellationToken ct = default)
    {
        IReadOnlyList<DisputedJobRecord> items = new[]
        {
            new DisputedJobRecord(DisputedJobId, "Kitchen pipe leak", "Area 01", DateTimeOffset.UtcNow.AddHours(-2)),
        };
        return Task.FromResult(items);
    }

    public Task<IReadOnlyList<AuditEntry>> GetRecentAuditEntriesAsync(int maxRows = 5000, CancellationToken ct = default)
    {
        IReadOnlyList<AuditEntry> items = new[]
        {
            new AuditEntry("a1", AdminId.ToString(), "Admin One", "category_created", "category", "1", "{}", DateTimeOffset.UtcNow.AddHours(-1)),
        };
        return Task.FromResult(items);
    }

    public Task<IReadOnlyList<UserSearchEntry>> GetAllUsersForSearchAsync(CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        IReadOnlyList<UserSearchEntry> items = new[]
        {
            new UserSearchEntry("u-ahmed-old", "Demo Ahmed Khan", now.AddDays(-10)),
            new UserSearchEntry("u-ahmed-new", "Demo Ahmed Raza", now.AddDays(-1)),
            new UserSearchEntry("u-bilal", "Demo Bilal Tariq", now.AddDays(-3)),
        };
        return Task.FromResult(items);
    }

    public Task<IReadOnlyList<JobSearchEntry>> GetAllJobsForSearchAsync(CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        IReadOnlyList<JobSearchEntry> items = new[]
        {
            new JobSearchEntry(OpenJobId.ToString(), "Inverter AC repair", "Replace compressor and refill gas", now.AddDays(-1)),
            new JobSearchEntry(DisputedJobId.ToString(), "Kitchen plumbing leak", "Fix sink pipe leak", now.AddDays(-2)),
        };
        return Task.FromResult(items);
    }

    public Task<IReadOnlyList<GroupJobCountRecord>> GetCategoryJobCountsAsync(CancellationToken ct = default)
    {
        IReadOnlyList<GroupJobCountRecord> items = new[]
        {
            new GroupJobCountRecord(1, "Plumbing", 15),
            new GroupJobCountRecord(2, "Electrical", 22),
            new GroupJobCountRecord(3, "Painting", 9),
            new GroupJobCountRecord(4, "Carpentry", 22),
        };
        return Task.FromResult(items);
    }

    public Task<IReadOnlyList<GroupJobCountRecord>> GetAreaJobCountsAsync(CancellationToken ct = default)
    {
        IReadOnlyList<GroupJobCountRecord> items = new[]
        {
            new GroupJobCountRecord(1, "Area 01", 12),
            new GroupJobCountRecord(2, "Area 02", 18),
            new GroupJobCountRecord(3, "Area 03", 7),
        };
        return Task.FromResult(items);
    }

    public Task<FunnelCountsRecord> GetFunnelCountsAsync(CancellationToken ct = default)
    {
        return Task.FromResult(new FunnelCountsRecord(40, 28, 19, 11));
    }

    public Task<JobStatusRecord?> GetJobStatusAsync(Guid jobId, CancellationToken ct = default)
    {
        if (JobStatuses.TryGetValue(jobId, out string? status))
        {
            return Task.FromResult<JobStatusRecord?>(new JobStatusRecord(jobId, status));
        }
        return Task.FromResult<JobStatusRecord?>(null);
    }

    public readonly Dictionary<Guid, (Guid CustomerId, Guid? AssignedProfessionalId, string Title)> AdminJobParticipants = new()
    {
        [OpenJobId] = (NormalUserId, null, "Inverter AC repair"),
        [DisputedJobId] = (NormalUserId, Pro1Id, "Kitchen plumbing leak"),
    };

    public readonly List<NotificationRecord> StoredNotifications = new();

    public Task TransitionJobWithAuditAsync(
        Guid jobId,
        string fromStatus,
        string toStatus,
        Guid adminId,
        string note,
        string auditAction,
        string auditDetailsJson,
        CancellationToken ct = default)
    {
        TransitionCallCount++;
        LastTransitionToStatus = toStatus;
        LastAuditAction = auditAction;
        JobStatuses[jobId] = toStatus;

        if (AdminJobParticipants.TryGetValue(jobId, out var participants))
        {
            string notifType = auditAction == "job_force_cancelled"
                ? "job_force_cancelled"
                : auditAction.StartsWith("dispute_resolved_", StringComparison.Ordinal)
                    ? "dispute_resolved"
                    : "job_status_changed";
            string payloadJson = JsonSerializer.Serialize(new
            {
                job_id = jobId,
                title = participants.Title,
                from_status = fromStatus,
                status = toStatus,
                note,
            });
            var now = DateTimeOffset.UtcNow;

            Notifications.Add((participants.CustomerId, notifType, participants.Title));
            StoredNotifications.Add(new NotificationRecord(Guid.NewGuid(), participants.CustomerId, notifType, payloadJson, null, now));

            if (participants.AssignedProfessionalId.HasValue && participants.AssignedProfessionalId.Value != participants.CustomerId)
            {
                Notifications.Add((participants.AssignedProfessionalId.Value, notifType, participants.Title));
                StoredNotifications.Add(new NotificationRecord(Guid.NewGuid(), participants.AssignedProfessionalId.Value, notifType, payloadJson, null, now));
            }
        }

        return Task.CompletedTask;
    }

    public readonly Dictionary<Guid, CustomerJobRecord> CustomerJobs = new();
    public readonly Dictionary<Guid, List<JobOfferRecord>> JobOffers = new();
    public readonly Dictionary<Guid, Guid> JobConversations = new();
    public readonly HashSet<Guid> ReviewedJobs = new();
    public readonly List<(Guid UserId, string Type, string Title)> Notifications = new();
    public readonly Dictionary<Guid, JobLocationWrite> JobLocations = new();
    public readonly Dictionary<Guid, (decimal Lat, decimal Lng, long BaseAreaId, int TravelMinutes)> ProfessionalLocations = new();
    public readonly Dictionary<Guid, List<long>> ProfessionalAreas = new();

    public ServiceAreaRecord? ServiceArea = new(31.40m, 31.65m, 74.25m, 74.45m, "Service area");
    public List<AreaRecord> Areas = new()
    {
        new AreaRecord(1, "Area 01", 31.520370m, 74.358747m),
        new AreaRecord(2, "Area 02", 31.530000m, 74.340000m),
        new AreaRecord(3, "Area 03", 31.510000m, 74.370000m),
    };
    public List<AreaEdgeRecord> AreaEdges = new()
    {
        new AreaEdgeRecord(1, 2, 15),
        new AreaEdgeRecord(2, 1, 15),
        new AreaEdgeRecord(1, 3, 12),
        new AreaEdgeRecord(3, 1, 12),
        new AreaEdgeRecord(2, 3, 10),
        new AreaEdgeRecord(3, 2, 10),
    };

    public Task<bool> IsActiveCategoryAsync(long categoryId, CancellationToken ct = default) =>
        Task.FromResult(categoryId is 1 or 2 or 3);

    public Task<bool> AreaExistsAsync(long areaId, CancellationToken ct = default) =>
        Task.FromResult(Areas.Any(a => a.Id == areaId));

    public Task<IReadOnlyList<ActiveCategoryRecord>> GetActiveCategoriesAsync(CancellationToken ct = default)
    {
        IReadOnlyList<ActiveCategoryRecord> cats = new[]
        {
            new ActiveCategoryRecord(1, "Plumbing"),
            new ActiveCategoryRecord(2, "Electrical"),
            new ActiveCategoryRecord(3, "AC & Cooling"),
        };
        return Task.FromResult(cats);
    }

    public Task<CustomerJobRecord?> GetCustomerJobAsync(Guid jobId, Guid customerId, CancellationToken ct = default)
    {
        if (CustomerJobs.TryGetValue(jobId, out var job) && job.CustomerId == customerId)
        {
            return Task.FromResult<CustomerJobRecord?>(job);
        }
        return Task.FromResult<CustomerJobRecord?>(null);
    }

    public Task<CustomerJobRecord> CreateCustomerJobAsync(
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
        CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        decimal? approxLat = location is not null ? GeoMath.RoundToGrid(location.Lat) : null;
        decimal? approxLng = location is not null ? GeoMath.RoundToGrid(location.Lng) : null;

        var job = new CustomerJobRecord(
            Guid.NewGuid(),
            customerId,
            title,
            description,
            categoryId,
            areaId,
            budgetMin,
            budgetMax,
            urgency,
            publish ? JobStateMachine.Open : JobStateMachine.Draft,
            null,
            expiresAt,
            now,
            now,
            null,
            null,
            approxLat,
            approxLng,
            targetProfessionalId,
            preferredDate,
            images);

        CustomerJobs[job.Id] = job;
        JobStatuses[job.Id] = job.Status;
        if (location is not null)
        {
            JobLocations[job.Id] = location;
        }
        return Task.FromResult(job);
    }

    public Task<bool> DeleteCustomerJobAsync(
        Guid jobId,
        Guid customerId,
        CancellationToken ct = default)
        => Task.FromResult(true);

    public Task<CustomerJobRecord> UpdateDraftJobAsync(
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
        CancellationToken ct = default)
    {
        var existing = CustomerJobs[jobId];
        decimal? approxLat = existing.ApproxLat;
        decimal? approxLng = existing.ApproxLng;

        if (location is not null)
        {
            approxLat = GeoMath.RoundToGrid(location.Lat);
            approxLng = GeoMath.RoundToGrid(location.Lng);
            JobLocations[jobId] = location;
        }
        else if (clearLocation)
        {
            approxLat = null;
            approxLng = null;
            JobLocations.Remove(jobId);
        }

        var updated = existing with
        {
            Title = title,
            Description = description,
            CategoryId = categoryId,
            AreaId = areaId,
            BudgetMin = budgetMin,
            BudgetMax = budgetMax,
            Urgency = urgency,
            ApproxLat = approxLat,
            ApproxLng = approxLng,
            Images = images ?? existing.Images,
            UpdatedAt = DateTimeOffset.UtcNow,
        };
        CustomerJobs[jobId] = updated;
        return Task.FromResult(updated);
    }

    public Task<CustomerJobRecord> PublishCustomerJobAsync(
        Guid jobId,
        Guid customerId,
        DateTimeOffset expiresAt,
        CancellationToken ct = default)
    {
        var existing = CustomerJobs[jobId];
        var updated = existing with
        {
            Status = JobStateMachine.Open,
            ExpiresAt = expiresAt,
            UpdatedAt = DateTimeOffset.UtcNow,
        };
        CustomerJobs[jobId] = updated;
        JobStatuses[jobId] = updated.Status;
        return Task.FromResult(updated);
    }

    public Task<CustomerJobRecord> CancelCustomerJobAsync(
        Guid jobId,
        Guid customerId,
        string fromStatus,
        Guid? assignedProfessionalId,
        string jobTitle,
        string? reason,
        CancellationToken ct = default)
    {
        if (JobOffers.TryGetValue(jobId, out var offers))
        {
            for (int i = 0; i < offers.Count; i++)
            {
                if (offers[i].Status == "pending")
                {
                    offers[i] = offers[i] with { Status = "rejected" };
                }
            }
        }

        if (assignedProfessionalId.HasValue)
        {
            Notifications.Add((assignedProfessionalId.Value, "job_status_changed", jobTitle));
        }

        var existing = CustomerJobs[jobId];
        var updated = existing with
        {
            Status = JobStateMachine.Cancelled,
            UpdatedAt = DateTimeOffset.UtcNow,
        };
        CustomerJobs[jobId] = updated;
        JobStatuses[jobId] = updated.Status;
        return Task.FromResult(updated);
    }

    public Task<JobOfferRecord?> GetJobOfferAsync(Guid jobId, Guid offerId, CancellationToken ct = default)
    {
        if (JobOffers.TryGetValue(jobId, out var offers))
        {
            var match = offers.FirstOrDefault(o => o.Id == offerId);
            return Task.FromResult(match);
        }
        return Task.FromResult<JobOfferRecord?>(null);
    }

    public Task<AcceptOfferResult> AcceptOfferAsync(
        Guid jobId,
        Guid customerId,
        string fromStatus,
        string jobTitle,
        Guid offerId,
        Guid professionalId,
        CancellationToken ct = default)
    {
        var rejectedPros = new List<Guid>();
        if (JobOffers.TryGetValue(jobId, out var offers))
        {
            for (int i = 0; i < offers.Count; i++)
            {
                if (offers[i].Id == offerId)
                {
                    offers[i] = offers[i] with { Status = "accepted" };
                }
                else if (offers[i].Status == "pending")
                {
                    offers[i] = offers[i] with { Status = "rejected" };
                    rejectedPros.Add(offers[i].ProfessionalId);
                }
            }
        }

        if (!JobConversations.TryGetValue(jobId, out Guid convId))
        {
            convId = Guid.NewGuid();
            JobConversations[jobId] = convId;
        }

        Notifications.Add((professionalId, "offer_accepted", jobTitle));
        foreach (var rejId in rejectedPros)
        {
            Notifications.Add((rejId, "job_status_changed", jobTitle));
        }

        var existing = CustomerJobs[jobId];
        var now = DateTimeOffset.UtcNow;
        var updated = existing with
        {
            Status = JobStateMachine.Assigned,
            AssignedProfessionalId = professionalId,
            UpdatedAt = now,
        };
        CustomerJobs[jobId] = updated;
        JobStatuses[jobId] = updated.Status;

        return Task.FromResult(new AcceptOfferResult(
            jobId,
            fromStatus,
            JobStateMachine.Assigned,
            offerId,
            professionalId,
            convId,
            rejectedPros,
            now));
    }

    public Task<CustomerJobRecord> CompleteCustomerJobAsync(
        Guid jobId,
        Guid customerId,
        Guid? assignedProfessionalId,
        string jobTitle,
        CancellationToken ct = default)
    {
        if (assignedProfessionalId.HasValue)
        {
            Notifications.Add((assignedProfessionalId.Value, "job_status_changed", jobTitle));
        }

        var existing = CustomerJobs[jobId];
        var updated = existing with
        {
            Status = JobStateMachine.Completed,
            UpdatedAt = DateTimeOffset.UtcNow,
        };
        CustomerJobs[jobId] = updated;
        JobStatuses[jobId] = updated.Status;
        return Task.FromResult(updated);
    }

    public Task<CustomerJobRecord> DisputeCustomerJobAsync(
        Guid jobId,
        Guid customerId,
        string fromStatus,
        Guid? assignedProfessionalId,
        string jobTitle,
        string reason,
        CancellationToken ct = default)
    {
        if (assignedProfessionalId.HasValue)
        {
            Notifications.Add((assignedProfessionalId.Value, "job_status_changed", jobTitle));
        }

        var existing = CustomerJobs[jobId];
        var updated = existing with
        {
            Status = JobStateMachine.Disputed,
            UpdatedAt = DateTimeOffset.UtcNow,
        };
        CustomerJobs[jobId] = updated;
        JobStatuses[jobId] = updated.Status;
        return Task.FromResult(updated);
    }

    public Task<bool> HasReviewForJobAsync(Guid jobId, CancellationToken ct = default) =>
        Task.FromResult(ReviewedJobs.Contains(jobId));

    public Task<ReviewRecord> CreateReviewAsync(
        Guid jobId,
        Guid reviewerId,
        Guid professionalId,
        int rating,
        string? comment,
        CancellationToken ct = default)
    {
        ReviewedJobs.Add(jobId);
        return Task.FromResult(new ReviewRecord(
            Guid.NewGuid(),
            jobId,
            reviewerId,
            professionalId,
            rating,
            comment,
            DateTimeOffset.UtcNow));
    }

    public Task<IReadOnlyList<Guid>> FindMatchingProfessionalsAsync(
        long categoryId,
        long areaId,
        Guid excludeCustomerId,
        int limit,
        CancellationToken ct = default)
    {
        IReadOnlyList<Guid> pros = new[] { Pro1Id, Pro2Id }
            .Where(id => id != excludeCustomerId)
            .Take(limit)
            .ToArray();
        return Task.FromResult(pros);
    }

    public Task InsertJobMatchNotificationsAsync(
        Guid jobId,
        string jobTitle,
        string urgency,
        IReadOnlyList<Guid> professionalIds,
        CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        string payloadJson = JsonSerializer.Serialize(new
        {
            job_id = jobId,
            title = jobTitle,
            urgency,
        });
        string jobIdStr = jobId.ToString();

        foreach (var proId in professionalIds)
        {
            bool alreadyExists = StoredNotifications.Any(n =>
                n.UserId == proId &&
                n.Type == "new_job_match" &&
                n.PayloadJson.Contains(jobIdStr, StringComparison.OrdinalIgnoreCase));

            if (alreadyExists)
            {
                continue;
            }

            Notifications.Add((proId, "new_job_match", jobTitle));
            StoredNotifications.Add(new NotificationRecord(
                Guid.NewGuid(),
                proId,
                "new_job_match",
                payloadJson,
                null,
                now,
                "professional"));
        }
        return Task.CompletedTask;
    }

    public readonly Dictionary<Guid, HashSet<long>> ProfessionalSkills = new()
    {
        [Pro1Id] = new HashSet<long> { 1, 2 },
        [Pro2Id] = new HashSet<long> { 1, 3 },
    };

    public readonly Dictionary<Guid, ProfessionalOfferRecord> ProOffers = new();

    public Task<CustomerJobRecord?> GetJobByIdAsync(Guid jobId, CancellationToken ct = default)
    {
        CustomerJobs.TryGetValue(jobId, out var job);
        return Task.FromResult(job);
    }

    public Task<CustomerJobRecord?> GetAssignedProfessionalJobAsync(Guid jobId, Guid professionalId, CancellationToken ct = default)
    {
        if (CustomerJobs.TryGetValue(jobId, out var job) && job.AssignedProfessionalId == professionalId)
        {
            return Task.FromResult<CustomerJobRecord?>(job);
        }
        return Task.FromResult<CustomerJobRecord?>(null);
    }

    public Task<bool> ProfessionalHasCategorySkillAsync(Guid professionalId, long categoryId, CancellationToken ct = default)
    {
        bool hasSkill = ProfessionalSkills.TryGetValue(professionalId, out var skills) && skills.Contains(categoryId);
        return Task.FromResult(hasSkill);
    }

    public Task<ProfessionalOfferRecord?> GetProfessionalOfferForJobAsync(Guid jobId, Guid professionalId, CancellationToken ct = default)
    {
        var match = ProOffers.Values.FirstOrDefault(o => o.JobId == jobId && o.ProfessionalId == professionalId);
        if (match is not null && CustomerJobs.TryGetValue(jobId, out var job))
        {
            match = match with { JobStatus = job.Status, JobExpiresAt = job.ExpiresAt };
        }
        return Task.FromResult(match);
    }

    public Task<ProfessionalOfferRecord?> GetProfessionalOfferByIdAsync(Guid offerId, Guid professionalId, CancellationToken ct = default)
    {
        if (ProOffers.TryGetValue(offerId, out var offer) && offer.ProfessionalId == professionalId)
        {
            if (CustomerJobs.TryGetValue(offer.JobId, out var job))
            {
                offer = offer with { JobStatus = job.Status, JobExpiresAt = job.ExpiresAt };
            }
            return Task.FromResult<ProfessionalOfferRecord?>(offer);
        }
        return Task.FromResult<ProfessionalOfferRecord?>(null);
    }

    public Task<ProfessionalOfferRecord> CreateProfessionalOfferAsync(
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
        CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        var offer = new ProfessionalOfferRecord(
            Guid.NewGuid(),
            jobId,
            professionalId,
            price,
            inspectionFee,
            etaMinutes,
            message,
            "pending",
            targetJobStatus,
            CustomerJobs.TryGetValue(jobId, out var j) ? j.ExpiresAt : null,
            customerId,
            jobTitle,
            now,
            now);

        ProOffers[offer.Id] = offer;

        if (!JobOffers.TryGetValue(jobId, out var list))
        {
            list = new List<JobOfferRecord>();
            JobOffers[jobId] = list;
        }
        list.Add(new JobOfferRecord(offer.Id, jobId, professionalId, "pending", price, inspectionFee, etaMinutes));

        if (CustomerJobs.TryGetValue(jobId, out var existingJob))
        {
            CustomerJobs[jobId] = existingJob with { Status = targetJobStatus, UpdatedAt = now };
            JobStatuses[jobId] = targetJobStatus;
        }

        Notifications.Add((customerId, "offer_received", jobTitle));
        StoredNotifications.Add(new NotificationRecord(
            Guid.NewGuid(),
            customerId,
            "offer_received",
            JsonSerializer.Serialize(new
            {
                job_id = jobId,
                offer_id = offer.Id,
                professional_name = professionalName,
                title = jobTitle,
                price,
            }),
            null,
            now));
        return Task.FromResult(offer);
    }

    public Task<ProfessionalOfferRecord> UpdateProfessionalOfferAsync(
        Guid offerId,
        Guid jobId,
        Guid professionalId,
        string currentJobStatus,
        decimal price,
        decimal inspectionFee,
        int etaMinutes,
        string? message,
        CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        var existing = ProOffers[offerId];
        var updated = existing with
        {
            Price = price,
            InspectionFee = inspectionFee,
            EtaMinutes = etaMinutes,
            Message = message,
            JobStatus = currentJobStatus,
            UpdatedAt = now,
        };
        ProOffers[offerId] = updated;

        if (JobOffers.TryGetValue(jobId, out var list))
        {
            for (int i = 0; i < list.Count; i++)
            {
                if (list[i].Id == offerId)
                {
                    list[i] = list[i] with { Price = price, InspectionFee = inspectionFee, EtaMinutes = etaMinutes };
                }
            }
        }

        return Task.FromResult(updated);
    }

    public Task<ProfessionalOfferRecord> WithdrawProfessionalOfferAsync(
        Guid offerId,
        Guid jobId,
        Guid professionalId,
        string currentJobStatus,
        CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        var existing = ProOffers[offerId];
        var withdrawn = existing with
        {
            Status = "withdrawn",
            JobStatus = currentJobStatus,
            UpdatedAt = now,
        };
        ProOffers[offerId] = withdrawn;

        if (JobOffers.TryGetValue(jobId, out var list))
        {
            for (int i = 0; i < list.Count; i++)
            {
                if (list[i].Id == offerId)
                {
                    list[i] = list[i] with { Status = "withdrawn" };
                }
            }
        }

        return Task.FromResult(withdrawn);
    }

    public Task<CustomerJobRecord> StartProfessionalJobAsync(
        Guid jobId,
        Guid professionalId,
        Guid customerId,
        string jobTitle,
        CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        var existing = CustomerJobs[jobId];
        var updated = existing with
        {
            Status = JobStateMachine.InProgress,
            WorkStartedAt = existing.WorkStartedAt ?? now,
            UpdatedAt = now,
        };
        CustomerJobs[jobId] = updated;
        JobStatuses[jobId] = updated.Status;
        Notifications.Add((customerId, "job_started", jobTitle));
        return Task.FromResult(updated);
    }

    public Task<CustomerJobRecord> MarkProfessionalJobDoneAsync(
        Guid jobId,
        Guid professionalId,
        Guid customerId,
        string jobTitle,
        string? note,
        CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        var existing = CustomerJobs[jobId];
        var updated = existing with
        {
            ProfessionalMarkedDoneAt = now,
            UpdatedAt = now,
        };
        CustomerJobs[jobId] = updated;
        Notifications.Add((customerId, "work_marked_done", jobTitle));
        return Task.FromResult(updated);
    }

    public Task<CustomerJobRecord> DisputeProfessionalJobAsync(
        Guid jobId,
        Guid professionalId,
        Guid customerId,
        string fromStatus,
        string jobTitle,
        string reason,
        CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        var existing = CustomerJobs[jobId];
        var updated = existing with
        {
            Status = JobStateMachine.Disputed,
            UpdatedAt = now,
        };
        CustomerJobs[jobId] = updated;
        JobStatuses[jobId] = updated.Status;
        Notifications.Add((customerId, "job_status_changed", jobTitle));
        return Task.FromResult(updated);
    }

    public Task<ServiceAreaRecord?> GetServiceAreaAsync(CancellationToken ct = default) =>
        Task.FromResult(ServiceArea);

    public Task<IReadOnlyList<AreaRecord>> GetAllAreasAsync(CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<AreaRecord>>(Areas.ToList());

    public Task<IReadOnlyList<AreaEdgeRecord>> GetAllAreaEdgesAsync(CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<AreaEdgeRecord>>(AreaEdges.ToList());

    public Task<long?> SnapToAreaAsync(decimal lat, decimal lng, CancellationToken ct = default)
    {
        var nearest = Areas
            .Where(a => a.Lat.HasValue && a.Lng.HasValue)
            .OrderBy(a => GeoMath.HaversineKm((double)lat, (double)lng, (double)a.Lat!.Value, (double)a.Lng!.Value))
            .ThenBy(a => a.Id)
            .FirstOrDefault();

        return Task.FromResult(nearest?.Id);
    }

    public Task SaveProfessionalLocationAsync(
        Guid profileId,
        decimal lat,
        decimal lng,
        long baseAreaId,
        int travelMinutes,
        IReadOnlyList<long> coveredAreaIds,
        CancellationToken ct = default)
    {
        ProfessionalLocations[profileId] = (lat, lng, baseAreaId, travelMinutes);
        var distinct = new HashSet<long>(coveredAreaIds) { baseAreaId };
        ProfessionalAreas[profileId] = distinct.OrderBy(id => id).ToList();
        return Task.CompletedTask;
    }

    public Task<long?> GetProfessionalBaseAreaAsync(Guid profileId, CancellationToken ct = default)
    {
        if (ProfessionalLocations.TryGetValue(profileId, out var loc))
        {
            return Task.FromResult<long?>(loc.BaseAreaId);
        }
        return Task.FromResult<long?>(null);
    }

    public Task<IReadOnlyList<VisibleJobAreaRecord>> GetVisibleOpportunityJobAreasAsync(
        Guid professionalId,
        IReadOnlyList<Guid> jobIds,
        CancellationToken ct = default)
    {
        var set = new HashSet<Guid>(jobIds);
        var items = CustomerJobs.Values
            .Where(j => set.Contains(j.Id) &&
                        ((j.Status is JobStateMachine.Open or JobStateMachine.OffersReceived && j.CustomerId != professionalId) ||
                         j.AssignedProfessionalId == professionalId))
            .Select(j => new VisibleJobAreaRecord(j.Id, j.AreaId))
            .ToList();
        return Task.FromResult<IReadOnlyList<VisibleJobAreaRecord>>(items);
    }

    public Task<IReadOnlyList<OfferBaseAreaRecord>> GetJobOfferBaseAreasAsync(
        Guid jobId,
        CancellationToken ct = default)
    {
        if (!JobOffers.TryGetValue(jobId, out var offers))
        {
            return Task.FromResult<IReadOnlyList<OfferBaseAreaRecord>>(Array.Empty<OfferBaseAreaRecord>());
        }

        var items = new List<OfferBaseAreaRecord>();
        foreach (var offer in offers)
        {
            if (offer.Status is "pending" or "accepted" &&
                ProfessionalLocations.TryGetValue(offer.ProfessionalId, out var loc))
            {
                items.Add(new OfferBaseAreaRecord(offer.Id, loc.BaseAreaId));
            }
        }
        return Task.FromResult<IReadOnlyList<OfferBaseAreaRecord>>(items);
    }

    public Task<bool> IsApprovedProfessionalAsync(
        Guid professionalId,
        CancellationToken ct = default)
    {
        return Task.FromResult(professionalId == Pro1Id || professionalId == Pro2Id);
    }

    public Task InsertDirectJobRequestNotificationAsync(
        Guid jobId,
        string jobTitle,
        string urgency,
        Guid targetProfessionalId,
        CancellationToken ct = default)
    {
        Notifications.Add((targetProfessionalId, "direct_job_request", jobTitle));
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<NotificationRecord>> GetUserNotificationsAsync(
        Guid userId,
        int limit = 50,
        string? targetRole = null,
        CancellationToken ct = default)
    {
        IReadOnlyList<NotificationRecord> list = StoredNotifications
            .Where(n => n.UserId == userId
                        && n.Type != "review_received"
                        && n.Type != "review"
                        && (targetRole is null || string.Equals(n.TargetRole, targetRole, StringComparison.OrdinalIgnoreCase)))
            .OrderByDescending(n => n.CreatedAt)
            .Take(Math.Clamp(limit, 1, 100))
            .ToArray();
        return Task.FromResult(list);
    }

    public Task<int> GetUnreadNotificationCountAsync(
        Guid userId,
        string? targetRole = null,
        CancellationToken ct = default)
    {
        int count = StoredNotifications.Count(n =>
            n.UserId == userId
            && n.ReadAt is null
            && n.Type != "review_received"
            && n.Type != "review"
            && (targetRole is null || string.Equals(n.TargetRole, targetRole, StringComparison.OrdinalIgnoreCase)));
        return Task.FromResult(count);
    }

    public Task<bool> MarkNotificationReadAsync(
        Guid userId,
        Guid notificationId,
        string? targetRole = null,
        CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        for (int i = 0; i < StoredNotifications.Count; i++)
        {
            if (StoredNotifications[i].Id == notificationId
                && StoredNotifications[i].UserId == userId
                && StoredNotifications[i].ReadAt is null
                && (targetRole is null || string.Equals(StoredNotifications[i].TargetRole, targetRole, StringComparison.OrdinalIgnoreCase)))
            {
                StoredNotifications[i] = StoredNotifications[i] with { ReadAt = now };
                return Task.FromResult(true);
            }
        }
        return Task.FromResult(false);
    }

    public Task<int> MarkAllNotificationsReadAsync(
        Guid userId,
        string? targetRole = null,
        CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        int updated = 0;
        for (int i = 0; i < StoredNotifications.Count; i++)
        {
            if (StoredNotifications[i].UserId == userId
                && StoredNotifications[i].ReadAt is null
                && (targetRole is null || string.Equals(StoredNotifications[i].TargetRole, targetRole, StringComparison.OrdinalIgnoreCase)))
            {
                StoredNotifications[i] = StoredNotifications[i] with { ReadAt = now };
                updated++;
            }
        }
        return Task.FromResult(updated);
    }

    public Task<AdminAnnouncementRecord> CreateAdminAnnouncementAsync(
        Guid adminId,
        string audience,
        string title,
        string message,
        CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        var announcementId = Guid.NewGuid();

        Guid[] recipients = audience switch
        {
            "customers" => new[] { NormalUserId, OtherCustomerId },
            "professionals" => new[] { Pro1Id, Pro2Id },
            "both" => new[] { NormalUserId, OtherCustomerId, Pro1Id, Pro2Id },
            _ => Array.Empty<Guid>(),
        };

        string payloadJson = JsonSerializer.Serialize(new
        {
            announcement_id = announcementId,
            title,
            message,
            audience,
            created_at = now,
        });

        foreach (var recipientId in recipients)
        {
            Notifications.Add((recipientId, "admin_announcement", title));
            StoredNotifications.Add(new NotificationRecord(
                Guid.NewGuid(),
                recipientId,
                "admin_announcement",
                payloadJson,
                null,
                now));
        }

        return Task.FromResult(new AdminAnnouncementRecord(
            announcementId,
            adminId,
            audience,
            title,
            message,
            recipients.Length,
            now));
    }

    public readonly Dictionary<Guid, string?> UserGenders = new()
    {
        [AdminId] = GenderRules.Male,
        [NormalUserId] = GenderRules.Male,
        [OtherCustomerId] = GenderRules.Female,
        [Pro1Id] = GenderRules.Male,
        [Pro2Id] = GenderRules.Female,
        [PendingProId] = null,
    };

    public readonly Dictionary<Guid, string?> UserPhones = new()
    {
        [AdminId] = "03001111111",
        [NormalUserId] = "03001234567",
        [OtherCustomerId] = "03011234567",
        [Pro1Id] = "03021234567",
        [Pro2Id] = "03031234567",
        [PendingProId] = "03041234567",
    };

    public readonly Dictionary<Guid, string?> UserAddresses = new()
    {
        [AdminId] = "Office 1, Gulberg III, Lahore",
        [NormalUserId] = "House 12, Block B, Gulberg III, Lahore",
        [OtherCustomerId] = "House 44, Phase 5, DHA Lahore",
        [Pro1Id] = "Shop 7, Johar Town, Lahore",
        [Pro2Id] = "Street 9, Model Town, Lahore",
        [PendingProId] = "Flat 3, Shadman, Lahore",
    };

    public readonly Dictionary<Guid, (string Bio, int Years, string Availability, string? Phone)> UpdatedProProfiles = new();

    public sealed class FakeAnomalyFlagRow
    {
        public Guid Id { get; set; }
        public Guid? ScanId { get; set; }
        public string EntityType { get; set; } = string.Empty;
        public Guid EntityId { get; set; }
        public string Rule { get; set; } = string.Empty;
        public decimal Score { get; set; }
        public string ReasonsJson { get; set; } = "[]";
        public string EvidenceJson { get; set; } = "{}";
        public string Provenance { get; set; } = "live";
        public string Status { get; set; } = "open";
        public DateTimeOffset CreatedAt { get; set; }
    }

    public readonly List<FakeAnomalyFlagRow> StoredAnomalyFlags = new();
    public readonly List<AnomalyJobScanRow> ScanJobsInput = new();
    public readonly List<AnomalyOfferScanRow> ScanOffersInput = new();
    public readonly List<(Guid AdminId, string Action, string TargetId, string Details)> InsightAuditEntries = new();
    public readonly List<AreaSegmentFeatureRow> AreaSegmentFeatures = new();
    public readonly Dictionary<string, (string PayloadJson, string Provenance)> StoredSnapshots = new();
    public Exception? ThrowOnGetAreaSegmentFeatures { get; set; }

    public Task<IReadOnlyList<AreaSegmentFeatureRow>> GetAreaSegmentFeaturesAsync(
        int windowDays = 90,
        CancellationToken ct = default)
    {
        if (ThrowOnGetAreaSegmentFeatures is not null)
        {
            throw ThrowOnGetAreaSegmentFeatures;
        }
        return Task.FromResult<IReadOnlyList<AreaSegmentFeatureRow>>(AreaSegmentFeatures.ToArray());
    }

    public Task SaveInsightSnapshotAsync(
        Guid adminId,
        string kind,
        string payloadJson,
        string provenance,
        string auditAction,
        string auditDetailsJson,
        CancellationToken ct = default)
    {
        StoredSnapshots[kind] = (payloadJson, provenance);
        InsightAuditEntries.Add((adminId, auditAction, kind, auditDetailsJson));
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<OpenAnomalyFlagRecord>> GetOpenAnomalyFlagsAsync(CancellationToken ct = default)
    {
        IReadOnlyList<OpenAnomalyFlagRecord> list = StoredAnomalyFlags
            .Where(f => f.Status == "open")
            .OrderByDescending(f => f.Score)
            .ThenBy(f => f.CreatedAt)
            .Select(f => new OpenAnomalyFlagRecord(f.Id, f.EntityType, f.EntityId, f.Rule, f.Score, f.ReasonsJson, f.CreatedAt))
            .ToArray();
        return Task.FromResult(list);
    }

    public Task<AnomalyScanInputData> GetAnomalyScanInputAsync(
        int days,
        int maxTotalRows = 5000,
        CancellationToken ct = default)
    {
        return Task.FromResult(new AnomalyScanInputData(ScanJobsInput.ToArray(), ScanOffersInput.ToArray()));
    }

    public Task<int> SaveAnomalyScanResultsAsync(
        Guid adminId,
        Guid scanId,
        int days,
        string provenance,
        IReadOnlyList<AnomalyFlagUpsertRecord> flags,
        string summaryJson,
        CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        int affected = 0;
        foreach (var flag in flags)
        {
            var existing = StoredAnomalyFlags.FirstOrDefault(f =>
                f.EntityType == flag.EntityType &&
                f.EntityId == flag.EntityId &&
                f.Rule == flag.Rule);

            if (existing is null)
            {
                StoredAnomalyFlags.Add(new FakeAnomalyFlagRow
                {
                    Id = Guid.NewGuid(),
                    ScanId = scanId,
                    EntityType = flag.EntityType,
                    EntityId = flag.EntityId,
                    Rule = flag.Rule,
                    Score = flag.Score,
                    ReasonsJson = flag.ReasonsJson,
                    EvidenceJson = flag.EvidenceJson,
                    Provenance = flag.Provenance,
                    Status = "open",
                    CreatedAt = now,
                });
                affected++;
            }
            else if (existing.Status == "open" || flag.Score > existing.Score + 0.20m)
            {
                existing.ScanId = scanId;
                existing.Score = flag.Score;
                existing.ReasonsJson = flag.ReasonsJson;
                existing.EvidenceJson = flag.EvidenceJson;
                existing.Provenance = flag.Provenance;
                existing.Status = "open";
                existing.CreatedAt = now;
                affected++;
            }
        }

        InsightAuditEntries.Add((adminId, "anomaly_scan", scanId.ToString(), summaryJson));
        return Task.FromResult(affected);
    }

    public Task<string?> GetUserGenderAsync(Guid userId, CancellationToken ct = default)
    {
        UserGenders.TryGetValue(userId, out string? gender);
        return Task.FromResult(gender);
    }

    public Task<CustomerProfileCompletenessRecord?> GetCustomerProfileCompletenessAsync(
        Guid customerId,
        CancellationToken ct = default)
    {
        UserGenders.TryGetValue(customerId, out string? gender);
        UserPhones.TryGetValue(customerId, out string? phone);
        UserAddresses.TryGetValue(customerId, out string? address);
        return Task.FromResult<CustomerProfileCompletenessRecord?>(
            new CustomerProfileCompletenessRecord(gender, phone, address));
    }

    public Task<bool> UpdateUserGenderAsync(Guid userId, string gender, CancellationToken ct = default)
    {
        UserGenders[userId] = gender;
        return Task.FromResult(true);
    }

    public Task UpdateProfessionalProfileAsync(
        Guid professionalId,
        string bio,
        int yearsExperience,
        string availability,
        IReadOnlyList<long> categoryIds,
        IReadOnlyList<long> areaIds,
        string? phone,
        string gender,
        CancellationToken ct = default)
    {
        UserGenders[professionalId] = gender;
        UpdatedProProfiles[professionalId] = (bio, yearsExperience, availability, phone);
        ProfessionalAreas[professionalId] = areaIds.Distinct().ToList();
        return Task.CompletedTask;
    }
}

public sealed class AdminApiIntegrationTests
{
    private static WebApplicationFactory<Program> CreateFactory(FakeAdminRepository repo, int permitLimit = 60)
    {
        return new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.ConfigureAppConfiguration((_, config) =>
            {
                config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["RateLimiting:PermitLimit"] = permitLimit.ToString(),
                    ["RateLimiting:WindowSeconds"] = "60",
                });
            });

            builder.ConfigureServices(services =>
            {
                services.RemoveAll<IAdminRepository>();
                services.AddSingleton<IAdminRepository>(repo);

                services.AddAuthentication(options =>
                {
                    options.DefaultAuthenticateScheme = TestAuthHandler.SchemeName;
                    options.DefaultChallengeScheme = TestAuthHandler.SchemeName;
                }).AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, _ => { });
            });
        });
    }

    [Fact]
    public async Task Auth_Returns401WithoutToken_403ForNonAdminOrSuspended_And200ForAdmin()
    {
        var repo = new FakeAdminRepository();
        await using var factory = CreateFactory(repo);
        using var client = factory.CreateClient();

        // 1. No token -> 401
        var unauthResponse = await client.GetAsync("/admin/ping");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthResponse.StatusCode);

        // 2. Non-admin token -> 403
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.NormalUserId.ToString());
        var forbiddenResponse = await client.GetAsync("/admin/ping");
        Assert.Equal(HttpStatusCode.Forbidden, forbiddenResponse.StatusCode);

        // 3. Suspended admin token -> 403
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.SuspendedAdminId.ToString());
        var suspendedResponse = await client.GetAsync("/admin/ping");
        Assert.Equal(HttpStatusCode.Forbidden, suspendedResponse.StatusCode);

        // 4. Valid active admin token -> 200
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());
        var okResponse = await client.GetAsync("/admin/ping");
        Assert.Equal(HttpStatusCode.OK, okResponse.StatusCode);
    }

    [Fact]
    public async Task RateLimiter_Returns429WithRetryAfterHeaderWhenWindowFull()
    {
        var repo = new FakeAdminRepository();
        await using var factory = CreateFactory(repo, permitLimit: 3);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/admin/ping")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/admin/ping")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/admin/ping")).StatusCode);

        var throttled = await client.GetAsync("/admin/ping");
        Assert.Equal(HttpStatusCode.TooManyRequests, throttled.StatusCode);
        Assert.True(throttled.Headers.Contains("Retry-After"));
    }

    [Fact]
    public async Task ForceCancel_And_DisputeResolve_ValidateStateAndCallTransactionOnce()
    {
        var repo = new FakeAdminRepository();
        await using var factory = CreateFactory(repo);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());

        // Unknown job -> 404
        var unknownId = Guid.NewGuid();
        var notFoundResp = await client.PostAsJsonAsync($"/admin/jobs/{unknownId}/force-cancel", new { reason = "Valid cancellation reason" });
        Assert.Equal(HttpStatusCode.NotFound, notFoundResp.StatusCode);

        // Force-cancel a Completed job -> 409 Conflict
        var invalidCancelResp = await client.PostAsJsonAsync($"/admin/jobs/{FakeAdminRepository.CompletedJobId}/force-cancel", new { reason = "Valid cancellation reason" });
        Assert.Equal(HttpStatusCode.Conflict, invalidCancelResp.StatusCode);
        Assert.Equal(0, repo.TransitionCallCount);

        // Force-cancel an Open job -> 200 OK and calls transaction once
        var validCancelResp = await client.PostAsJsonAsync($"/admin/jobs/{FakeAdminRepository.OpenJobId}/force-cancel", new { reason = "Customer requested emergency cancellation." });
        Assert.Equal(HttpStatusCode.OK, validCancelResp.StatusCode);
        Assert.Equal(1, repo.TransitionCallCount);
        Assert.Equal(JobStateMachine.Cancelled, repo.LastTransitionToStatus);
        Assert.Equal("job_force_cancelled", repo.LastAuditAction);
        Assert.Contains(repo.Notifications, n => n.UserId == FakeAdminRepository.NormalUserId && n.Type == "job_force_cancelled");

        // Resolve dispute on non-disputed job -> 409 Conflict
        var invalidDisputeResp = await client.PostAsJsonAsync($"/admin/disputes/{FakeAdminRepository.CompletedJobId}/resolve", new { outcome = "completed", note = "Valid resolution note text." });
        Assert.Equal(HttpStatusCode.Conflict, invalidDisputeResp.StatusCode);
        Assert.Equal(1, repo.TransitionCallCount);

        // Resolve dispute on Disputed job -> 200 OK and calls transaction once more
        var validDisputeResp = await client.PostAsJsonAsync($"/admin/disputes/{FakeAdminRepository.DisputedJobId}/resolve", new { outcome = "completed", note = "Verified work completion photos." });
        Assert.Equal(HttpStatusCode.OK, validDisputeResp.StatusCode);
        Assert.Equal(2, repo.TransitionCallCount);
        Assert.Equal(JobStateMachine.Completed, repo.LastTransitionToStatus);
        Assert.Equal("dispute_resolved_completed", repo.LastAuditAction);
        Assert.Contains(repo.Notifications, n => n.UserId == FakeAdminRepository.NormalUserId && n.Type == "dispute_resolved");
        Assert.Contains(repo.Notifications, n => n.UserId == FakeAdminRepository.Pro1Id && n.Type == "dispute_resolved");
    }

    [Fact]
    public async Task Notifications_GetMarkOneAndMarkAllRead_OnlyAffectCallerUnreadRows()
    {
        var repo = new FakeAdminRepository();
        var n1 = Guid.NewGuid();
        var n2 = Guid.NewGuid();
        var otherUserNotif = Guid.NewGuid();
        var now = DateTimeOffset.UtcNow;

        repo.StoredNotifications.AddRange(new[]
        {
            new NotificationRecord(n1, FakeAdminRepository.NormalUserId, "account_suspension_updated", "{\"suspended\":false}", null, now.AddMinutes(-2)),
            new NotificationRecord(n2, FakeAdminRepository.NormalUserId, "report_updated", "{\"status\":\"resolved\"}", null, now.AddMinutes(-1)),
            new NotificationRecord(otherUserNotif, FakeAdminRepository.Pro1Id, "dispute_resolved", "{\"outcome\":\"completed\"}", null, now),
        });

        await using var factory = CreateFactory(repo);
        using var client = factory.CreateClient();

        // 1. Unauthenticated -> 401
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/notifications")).StatusCode);

        // 2. Fetch caller notifications & unread count
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.NormalUserId.ToString());
        var listResp = await client.GetAsync("/notifications");
        Assert.Equal(HttpStatusCode.OK, listResp.StatusCode);
        using var listDoc = JsonDocument.Parse(await listResp.Content.ReadAsStringAsync());
        Assert.Equal(2, listDoc.RootElement.GetProperty("unreadCount").GetInt32());
        Assert.Equal(2, listDoc.RootElement.GetProperty("items").GetArrayLength());

        // 3. Attempting to mark another user's notification returns markedRead = false
        var crossUserResp = await client.PostAsync($"/notifications/{otherUserNotif}/read", null);
        Assert.Equal(HttpStatusCode.OK, crossUserResp.StatusCode);
        using var crossDoc = JsonDocument.Parse(await crossUserResp.Content.ReadAsStringAsync());
        Assert.False(crossDoc.RootElement.GetProperty("markedRead").GetBoolean());
        Assert.Null(repo.StoredNotifications.Single(x => x.Id == otherUserNotif).ReadAt);

        // 4. Mark one own notification read
        var oneResp = await client.PostAsync($"/notifications/{n1}/read", null);
        Assert.Equal(HttpStatusCode.OK, oneResp.StatusCode);
        using var oneDoc = JsonDocument.Parse(await oneResp.Content.ReadAsStringAsync());
        Assert.True(oneDoc.RootElement.GetProperty("markedRead").GetBoolean());
        Assert.NotNull(repo.StoredNotifications.Single(x => x.Id == n1).ReadAt);
        Assert.Null(repo.StoredNotifications.Single(x => x.Id == n2).ReadAt);

        // 5. Mark all remaining unread notifications for caller read without touching other user
        var markAllResp = await client.PostAsync("/notifications/mark-all-read", null);
        Assert.Equal(HttpStatusCode.OK, markAllResp.StatusCode);
        using var markAllDoc = JsonDocument.Parse(await markAllResp.Content.ReadAsStringAsync());
        Assert.Equal(1, markAllDoc.RootElement.GetProperty("updatedCount").GetInt32());
        Assert.NotNull(repo.StoredNotifications.Single(x => x.Id == n2).ReadAt);
        Assert.Null(repo.StoredNotifications.Single(x => x.Id == otherUserNotif).ReadAt);
    }

    [Fact]
    public async Task Analytics_UserSearch_Suggestions_And_EngineReload_ReturnExpectedOrder()
    {
        var repo = new FakeAdminRepository();
        await using var factory = CreateFactory(repo);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());

        // Top categories: Electrical (22) and Carpentry (22) tied on count -> Carpentry before Electrical alphabetically
        var topCatResp = await client.GetAsync("/admin/analytics/top-categories?n=3");
        Assert.Equal(HttpStatusCode.OK, topCatResp.StatusCode);
        using var topCatDoc = JsonDocument.Parse(await topCatResp.Content.ReadAsStringAsync());
        var catNames = topCatDoc.RootElement.GetProperty("items").EnumerateArray()
            .Select(e => e.GetProperty("name").GetString())
            .ToArray();
        Assert.Equal(new[] { "Carpentry", "Electrical", "Plumbing" }, catNames);

        // User suggestions via Trie
        var suggestResp = await client.GetAsync("/admin/users/suggest?q=demo%20ah&limit=5");
        Assert.Equal(HttpStatusCode.OK, suggestResp.StatusCode);
        using var suggestDoc = JsonDocument.Parse(await suggestResp.Content.ReadAsStringAsync());
        var suggestedIds = suggestDoc.RootElement.GetProperty("items").EnumerateArray()
            .Select(e => e.GetProperty("id").GetString())
            .ToArray();
        Assert.Equal(2, suggestedIds.Length);
        Assert.Contains("u-ahmed-old", suggestedIds);
        Assert.Contains("u-ahmed-new", suggestedIds);

        // User search via InvertedIndex + MergeSort (u-ahmed-new is more recent than u-ahmed-old)
        var searchResp = await client.GetAsync("/admin/users/search?q=Demo%20Ahmed");
        Assert.Equal(HttpStatusCode.OK, searchResp.StatusCode);
        using var searchDoc = JsonDocument.Parse(await searchResp.Content.ReadAsStringAsync());
        var searchedIds = searchDoc.RootElement.GetProperty("items").EnumerateArray()
            .Select(e => e.GetProperty("id").GetString())
            .ToArray();
        Assert.Equal(new[] { "u-ahmed-new", "u-ahmed-old", "u-bilal" }, searchedIds);

        // Engine reload bumps version
        var reloadResp = await client.PostAsync("/admin/engine/reload", null);
        Assert.Equal(HttpStatusCode.OK, reloadResp.StatusCode);
        using var reloadDoc = JsonDocument.Parse(await reloadResp.Content.ReadAsStringAsync());
        Assert.True(reloadDoc.RootElement.GetProperty("version").GetInt64() >= 2);
    }

    [Fact]
    public void PostgresUriParser_ParsesSessionPoolerUriAndRequiresSsl()
    {
        var uriBuilder = new UriBuilder("postgres", "db.example.invalid", 6543, "appdb")
        {
            UserName = "dbuser.ref",
        };
        string connString = PostgresUriParser.ParseConnectionString(uriBuilder.Uri.ToString());

        Assert.Contains("Host=db.example.invalid", connString);
        Assert.Contains("Port=6543", connString);
        Assert.Contains("Username=dbuser.ref", connString);
        Assert.Contains("Ssl Mode=Require", connString, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task AdminAnnouncements_EnforceAuthValidationTargetingUnreadAndMarkAllRead()
    {
        var repo = new FakeAdminRepository();
        await using var factory = CreateFactory(repo);
        using var client = factory.CreateClient();

        // 1. Unauthenticated -> 401
        var unauthResp = await client.PostAsJsonAsync("/admin/announcements", new
        {
            audience = "both",
            title = "Scheduled Maintenance",
            message = "ProLink will undergo brief maintenance tonight.",
        });
        Assert.Equal(HttpStatusCode.Unauthorized, unauthResp.StatusCode);

        // 2. Non-admin -> 403
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.NormalUserId.ToString());
        var forbiddenResp = await client.PostAsJsonAsync("/admin/announcements", new
        {
            audience = "both",
            title = "Scheduled Maintenance",
            message = "ProLink will undergo brief maintenance tonight.",
        });
        Assert.Equal(HttpStatusCode.Forbidden, forbiddenResp.StatusCode);

        // 3. Invalid inputs -> 400
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/admin/announcements", new { audience = "admins", title = "Hi there", message = "Valid message body" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/admin/announcements", new { audience = "both", title = "Hi", message = "Valid message body" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/admin/announcements", new { audience = "both", title = "Valid Title", message = "Hi" })).StatusCode);

        // 4. Send to customers -> 201, recipientCount == 2; customer sees 1 unread, pro sees 0
        var custAnnResp = await client.PostAsJsonAsync("/admin/announcements", new
        {
            audience = "customers",
            title = "Customer Promo",
            message = "Verified Lahore technicians are ready this week.",
        });
        Assert.Equal(HttpStatusCode.Created, custAnnResp.StatusCode);
        using (var doc = JsonDocument.Parse(await custAnnResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal(2, doc.RootElement.GetProperty("recipientCount").GetInt32());
        }

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.NormalUserId.ToString());
        using (var doc = JsonDocument.Parse(await (await client.GetAsync("/notifications")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(1, doc.RootElement.GetProperty("unreadCount").GetInt32());
            Assert.Equal("admin_announcement", doc.RootElement.GetProperty("items")[0].GetProperty("type").GetString());
        }

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.Pro1Id.ToString());
        using (var doc = JsonDocument.Parse(await (await client.GetAsync("/notifications")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(0, doc.RootElement.GetProperty("unreadCount").GetInt32());
        }

        // 5. Send to professionals -> 201, recipientCount == 2; pro sees 1 unread, customer stays 1
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());
        var proAnnResp = await client.PostAsJsonAsync("/admin/announcements", new
        {
            audience = "professionals",
            title = "Pro Update",
            message = "Keep your service areas up to date for more matches.",
        });
        Assert.Equal(HttpStatusCode.Created, proAnnResp.StatusCode);
        using (var doc = JsonDocument.Parse(await proAnnResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal(2, doc.RootElement.GetProperty("recipientCount").GetInt32());
        }

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.Pro1Id.ToString());
        using (var doc = JsonDocument.Parse(await (await client.GetAsync("/notifications")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(1, doc.RootElement.GetProperty("unreadCount").GetInt32());
        }

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.NormalUserId.ToString());
        using (var doc = JsonDocument.Parse(await (await client.GetAsync("/notifications")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(1, doc.RootElement.GetProperty("unreadCount").GetInt32());
        }

        // 6. Send to both -> 201, recipientCount == 4; customer=2 unread, pro=2 unread; mark-all-read isolates per user
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());
        var bothAnnResp = await client.PostAsJsonAsync("/admin/announcements", new
        {
            audience = "both",
            title = "Holiday Hours",
            message = "Support hours are extended throughout the weekend.",
        });
        Assert.Equal(HttpStatusCode.Created, bothAnnResp.StatusCode);
        using (var doc = JsonDocument.Parse(await bothAnnResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal(4, doc.RootElement.GetProperty("recipientCount").GetInt32());
        }

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.NormalUserId.ToString());
        using (var doc = JsonDocument.Parse(await (await client.GetAsync("/notifications")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(2, doc.RootElement.GetProperty("unreadCount").GetInt32());
        }

        var markCustResp = await client.PostAsync("/notifications/mark-all-read", null);
        Assert.Equal(HttpStatusCode.OK, markCustResp.StatusCode);
        using (var doc = JsonDocument.Parse(await (await client.GetAsync("/notifications")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(0, doc.RootElement.GetProperty("unreadCount").GetInt32());
        }

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.Pro1Id.ToString());
        using (var doc = JsonDocument.Parse(await (await client.GetAsync("/notifications")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(2, doc.RootElement.GetProperty("unreadCount").GetInt32());
        }
    }

    [Fact]
    public async Task CustomerCreateOpenJob_CreatesNewJobMatchNotificationsReadableAndMarkable()
    {
        var repo = new FakeAdminRepository();
        await using var factory = CreateFactory(repo);
        using var client = factory.CreateClient();

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.NormalUserId.ToString());
        var createResp = await client.PostAsJsonAsync("/jobs", new
        {
            title = "Repair kitchen sink leak",
            description = "Water is dripping continuously under the kitchen basin P-trap.",
            categoryId = 1,
            areaId = 1,
            urgency = "urgent",
            publish = true,
        });
        Assert.Equal(HttpStatusCode.Created, createResp.StatusCode);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.Pro1Id.ToString());
        using (var listDoc = JsonDocument.Parse(await (await client.GetAsync("/notifications")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(1, listDoc.RootElement.GetProperty("unreadCount").GetInt32());
            var firstItem = listDoc.RootElement.GetProperty("items")[0];
            Assert.Equal("new_job_match", firstItem.GetProperty("type").GetString());
            Assert.Equal("Repair kitchen sink leak", firstItem.GetProperty("payload").GetProperty("title").GetString());
        }

        var markAllResp = await client.PostAsync("/notifications/mark-all-read", null);
        Assert.Equal(HttpStatusCode.OK, markAllResp.StatusCode);

        using (var afterDoc = JsonDocument.Parse(await (await client.GetAsync("/notifications")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(0, afterDoc.RootElement.GetProperty("unreadCount").GetInt32());
        }
    }

    [Fact]
    public async Task JobPostedAndQuoteSent_DeliversTwoWayNotificationsWithUnreadAndMarkAllRead()
    {
        var repo = new FakeAdminRepository();
        await using var factory = CreateFactory(repo);
        using var client = factory.CreateClient();

        // 1. Customer posts an Open job -> Professional gets unread new_job_match notification
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.NormalUserId.ToString());
        var createResp = await client.PostAsJsonAsync("/jobs", new
        {
            title = "Install kitchen ceiling light",
            description = "Install new LED fixture and check existing wall dimmer wiring.",
            categoryId = 1,
            areaId = 1,
            urgency = "normal",
            publish = true,
        });
        Assert.Equal(HttpStatusCode.Created, createResp.StatusCode);
        using var createDoc = JsonDocument.Parse(await createResp.Content.ReadAsStringAsync());
        Guid jobId = createDoc.RootElement.GetProperty("id").GetGuid();

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.Pro1Id.ToString());
        using (var proNotifs = JsonDocument.Parse(await (await client.GetAsync("/notifications")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(1, proNotifs.RootElement.GetProperty("unreadCount").GetInt32());
            Assert.Equal("new_job_match", proNotifs.RootElement.GetProperty("items")[0].GetProperty("type").GetString());
        }

        // 2. Professional sends a quote -> Customer gets unread offer_received notification
        var offerResp = await client.PostAsJsonAsync($"/pro/jobs/{jobId}/offers", new
        {
            price = 2500m,
            inspectionFee = 0m,
            etaMinutes = 45,
            message = "Available this afternoon.",
        });
        Assert.Equal(HttpStatusCode.Created, offerResp.StatusCode);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.NormalUserId.ToString());
        using (var custNotifs = JsonDocument.Parse(await (await client.GetAsync("/notifications")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(1, custNotifs.RootElement.GetProperty("unreadCount").GetInt32());
            var item = custNotifs.RootElement.GetProperty("items")[0];
            Assert.Equal("offer_received", item.GetProperty("type").GetString());
            Assert.Equal("Install kitchen ceiling light", item.GetProperty("payload").GetProperty("title").GetString());
            Assert.Equal(2500m, item.GetProperty("payload").GetProperty("price").GetDecimal());
        }

        // 3. Customer marks all as read -> Customer unreadCount becomes 0; Pro unreadCount stays 1
        var markAllResp = await client.PostAsync("/notifications/mark-all-read", null);
        Assert.Equal(HttpStatusCode.OK, markAllResp.StatusCode);

        using (var custAfter = JsonDocument.Parse(await (await client.GetAsync("/notifications")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(0, custAfter.RootElement.GetProperty("unreadCount").GetInt32());
        }

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.Pro1Id.ToString());
        using (var proAfter = JsonDocument.Parse(await (await client.GetAsync("/notifications")).Content.ReadAsStringAsync()))
        {
            Assert.Equal(1, proAfter.RootElement.GetProperty("unreadCount").GetInt32());
        }
    }

    private sealed class FakeInsightHttpHandler : HttpMessageHandler
    {
        private readonly Func<HttpRequestMessage, HttpResponseMessage> _responder;
        public string? LastInsightKeyHeader { get; private set; }
        public string? LastRequestPath { get; private set; }

        public FakeInsightHttpHandler(Func<HttpRequestMessage, HttpResponseMessage> responder)
        {
            _responder = responder;
        }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            LastRequestPath = request.RequestUri?.PathAndQuery;
            LastInsightKeyHeader = request.Headers.TryGetValues("X-Insight-Key", out var values)
                ? values.FirstOrDefault()
                : null;
            return Task.FromResult(_responder(request));
        }
    }

    private static WebApplicationFactory<Program> CreateInsightFactory(
        FakeAdminRepository repo,
        HttpMessageHandler handler,
        int permitLimit = 60)
    {
        return new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.ConfigureAppConfiguration((_, config) =>
            {
                config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["RateLimiting:PermitLimit"] = permitLimit.ToString(),
                    ["RateLimiting:WindowSeconds"] = "60",
                    ["INSIGHT_URL"] = "http://insight.test",
                    ["INSIGHT_API_KEY"] = "integration-insight-key",
                });
            });

            builder.ConfigureServices(services =>
            {
                services.RemoveAll<IAdminRepository>();
                services.AddSingleton<IAdminRepository>(repo);

                services.AddHttpClient<ProLink.Api.Services.IInsightClient, ProLink.Api.Services.InsightClient>()
                    .ConfigurePrimaryHttpMessageHandler(() => handler);

                services.AddAuthentication(options =>
                {
                    options.DefaultAuthenticateScheme = TestAuthHandler.SchemeName;
                    options.DefaultChallengeScheme = TestAuthHandler.SchemeName;
                }).AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, _ => { });
            });
        });
    }

    [Fact]
    public async Task AnomalyScan_EnforcesAdminAuth_RateLimit_Idempotency_DismissedGuard_AndQueueOrder()
    {
        var repo = new FakeAdminRepository();
        var flaggedJobId = Guid.Parse("cccccccc-0000-4000-8000-000000000001");
        repo.ScanJobsInput.Add(new AnomalyJobScanRow(
            flaggedJobId,
            FakeAdminRepository.NormalUserId,
            null,
            1,
            "Plumbing",
            1,
            80_000m,
            100_000m,
            "normal",
            "Open",
            DateTimeOffset.UtcNow.AddHours(-2),
            1));

        decimal returnedScore = 0.720m;
        var handler = new FakeInsightHttpHandler(_ =>
        {
            var body = JsonSerializer.Serialize(new
            {
                flags = new[]
                {
                    new
                    {
                        entity_type = "job",
                        entity_id = flaggedJobId.ToString(),
                        rule = "job_budget_outlier",
                        score = returnedScore,
                        reasons = new[] { "Budget (90,000) is 20.0 times the median for Plumbing." },
                        evidence = new { ratio_to_median = 20.0, sample_size = 12 },
                    },
                },
                summary = new
                {
                    jobs_scored = 1,
                    offers_scored = 0,
                    total_flags = 1,
                    counts_by_rule = new Dictionary<string, int> { ["job_budget_outlier"] = 1 },
                    iforest_ran = false,
                    thresholds = new Dictionary<string, double> { ["modified_z_threshold"] = 3.5 },
                },
                provenance = new { source = "live", jobs_count = 1, offers_count = 0, scanned_at = DateTimeOffset.UtcNow },
            });
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json"),
            };
        });

        await using var factory = CreateInsightFactory(repo, handler);
        using var client = factory.CreateClient();

        // 401 without token, 403 for non-admin
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsync("/admin/anomalies/scan?days=7", null)).StatusCode);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.NormalUserId.ToString());
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync("/admin/anomalies/scan?days=7", null)).StatusCode);

        // 400 invalid days
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync("/admin/anomalies/scan?days=99", null)).StatusCode);

        // 1st scan succeeds and sends X-Insight-Key
        var scan1 = await client.PostAsync("/admin/anomalies/scan?days=7", null);
        Assert.Equal(HttpStatusCode.OK, scan1.StatusCode);
        Assert.Equal("integration-insight-key", handler.LastInsightKeyHeader);
        Assert.Single(repo.StoredAnomalyFlags);
        Assert.Single(repo.InsightAuditEntries);

        // 2nd scan is idempotent (still 1 flag row)
        var scan2 = await client.PostAsync("/admin/anomalies/scan?days=7", null);
        Assert.Equal(HttpStatusCode.OK, scan2.StatusCode);
        Assert.Single(repo.StoredAnomalyFlags);

        // Review queue contains anomaly flag between report (200) and application (300)
        using (var qDoc = JsonDocument.Parse(await (await client.GetAsync("/admin/review-queue?limit=20")).Content.ReadAsStringAsync()))
        {
            var items = qDoc.RootElement.GetProperty("items");
            Assert.True(items.GetArrayLength() >= 4);
            var kinds = Enumerable.Range(0, items.GetArrayLength())
                .Select(i => items[i].GetProperty("kind").GetString())
                .ToList();
            Assert.Contains("anomaly", kinds);
            Assert.True(kinds.IndexOf("report") < kinds.IndexOf("anomaly"));
            Assert.True(kinds.IndexOf("anomaly") < kinds.IndexOf("application"));
        }

        // Dismissed flag stays dismissed when new score <= old + 0.20 (0.85 <= 0.72 + 0.20)
        repo.StoredAnomalyFlags[0].Status = "dismissed";
        returnedScore = 0.850m;
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/admin/anomalies/scan?days=7", null)).StatusCode);
        Assert.Equal("dismissed", repo.StoredAnomalyFlags[0].Status);

        // Dismissed flag reopens when score jumps by > 0.20 (0.96 > 0.72 + 0.20)
        returnedScore = 0.960m;
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/admin/anomalies/scan?days=7", null)).StatusCode);
        Assert.Equal("open", repo.StoredAnomalyFlags[0].Status);

        // Calls 5 & 6 succeed; 7th scan within 1 hour hits 429 rate limit
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/admin/anomalies/scan?days=7", null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/admin/anomalies/scan?days=7", null)).StatusCode);
        var limited = await client.PostAsync("/admin/anomalies/scan?days=7", null);
        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
    }

    [Fact]
    public async Task AnomalyScan_WhenPythonUnavailable_Returns503AndWritesNothing()
    {
        var repo = new FakeAdminRepository();
        var handler = new FakeInsightHttpHandler(_ => new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));

        await using var factory = CreateInsightFactory(repo, handler);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());

        var resp = await client.PostAsync("/admin/anomalies/scan?days=7", null);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, resp.StatusCode);
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
        Assert.Equal("insight_unavailable", doc.RootElement.GetProperty("code").GetString());
        Assert.Empty(repo.StoredAnomalyFlags);
        Assert.Empty(repo.InsightAuditEntries);
    }

    [Fact]
    public async Task SegmentsRecompute_EnforcesAdminAuth_RateLimit_SnapshotUpsert_And503NoWrite()
    {
        var repo = new FakeAdminRepository();
        repo.AreaSegmentFeatures.Add(new AreaSegmentFeatureRow(1, "DHA Phase 5", 30, 2.3m, 1.8m, 0.7m, 2.1m, 4, 1.7m, 5000m));

        var handler = new FakeInsightHttpHandler(_ =>
        {
            var body = JsonSerializer.Serialize(new
            {
                k = 3,
                silhouette_score = 0.54,
                stability_ari = 0.84,
                agglomerative_ari = 0.81,
                elbow = new[] { new { k = 2, inertia = 20.0, silhouette = 0.48 }, new { k = 3, inertia = 10.0, silhouette = 0.54 } },
                clusters = new[] { new { cluster_id = 0, label = "Steady", suggested_focus = "Maintain coverage", area_count = 1, mean_jobs_per_week = 2.3, mean_offers_per_job = 1.8, mean_completion_rate = 0.7, mean_supply_to_demand_ratio = 1.7, mean_median_budget = 5000.0 } },
                areas = new[] { new { area_id = 1, area_name = "DHA Phase 5", cluster_id = 0, segment_label = "Steady", suggested_focus = "Maintain coverage", insufficient_data = false, job_count = 30, jobs_per_week = 2.3, offers_per_job = 1.8, completion_rate = 0.7, median_hours_to_first_offer = 2.1, active_pros = 4, supply_to_demand_ratio = 1.7, median_budget = 5000.0 } },
                provenance = new { source = "live", synthetic = false, window_days = 90, areas_total = 1, areas_clustered = 1, areas_insufficient_data = 0, computed_at = DateTimeOffset.UtcNow, random_state = 42, scikit_learn_version = "1.7.2" },
            });
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json"),
            };
        });

        await using var factory = CreateInsightFactory(repo, handler);
        using var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsync("/admin/segments/recompute", null)).StatusCode);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.NormalUserId.ToString());
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync("/admin/segments/recompute", null)).StatusCode);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());

        // 3 recomputes succeed, 4th hits 429
        for (int i = 0; i < 3; i++)
        {
            var okResp = await client.PostAsync("/admin/segments/recompute", null);
            Assert.Equal(HttpStatusCode.OK, okResp.StatusCode);
        }
        Assert.True(repo.StoredSnapshots.ContainsKey("area_segments"));
        Assert.Equal(3, repo.InsightAuditEntries.Count(a => a.Action == "area_segments_recompute"));

        var limitedResp = await client.PostAsync("/admin/segments/recompute", null);
        Assert.Equal(HttpStatusCode.TooManyRequests, limitedResp.StatusCode);
    }

    [Fact]
    public async Task SegmentsRecompute_WhenPythonUnavailable_Returns503AndWritesNothing()
    {
        var repo = new FakeAdminRepository();
        repo.AreaSegmentFeatures.Add(new AreaSegmentFeatureRow(1, "DHA Phase 5", 30, 2.3m, 1.8m, 0.7m, 2.1m, 4, 1.7m, 5000m));
        var handler = new FakeInsightHttpHandler(_ => new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));

        await using var factory = CreateInsightFactory(repo, handler);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());

        var failResp = await client.PostAsync("/admin/segments/recompute", null);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, failResp.StatusCode);
        using var doc = JsonDocument.Parse(await failResp.Content.ReadAsStringAsync());
        Assert.Equal("insight_unavailable", doc.RootElement.GetProperty("code").GetString());
        Assert.Empty(repo.StoredSnapshots);
        Assert.Empty(repo.InsightAuditEntries);
    }

    [Fact]
    public async Task AnomalyScan_RetriesOnceOnTransient503AndSucceeds()
    {
        var repo = new FakeAdminRepository();
        int attempts = 0;
        var handler = new FakeInsightHttpHandler(_ =>
        {
            attempts++;
            if (attempts == 1)
            {
                return new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);
            }
            var body = JsonSerializer.Serialize(new
            {
                flags = Array.Empty<object>(),
                summary = new
                {
                    jobs_scored = 0,
                    offers_scored = 0,
                    total_flags = 0,
                    counts_by_rule = new Dictionary<string, int>(),
                    iforest_ran = false,
                    thresholds = new Dictionary<string, double>(),
                },
                provenance = new { source = "live", jobs_count = 0, offers_count = 0, scanned_at = DateTimeOffset.UtcNow },
            });
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json"),
            };
        });

        await using var factory = CreateInsightFactory(repo, handler);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());

        var resp = await client.PostAsync("/admin/anomalies/scan?days=7", null);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        Assert.Equal(2, attempts);
        Assert.Single(repo.InsightAuditEntries);
    }

    [Fact]
    public async Task SegmentsRecompute_Propagates422ValidationFromInsight()
    {
        var repo = new FakeAdminRepository();
        var handler = new FakeInsightHttpHandler(_ =>
        {
            var body = JsonSerializer.Serialize(new
            {
                code = "insufficient_areas",
                message = "Need at least 3 areas with >= 5 jobs to cluster (got 1).",
            });
            return new HttpResponseMessage(HttpStatusCode.UnprocessableEntity)
            {
                Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json"),
            };
        });

        await using var factory = CreateInsightFactory(repo, handler);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());

        var resp = await client.PostAsync("/admin/segments/recompute", null);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, resp.StatusCode);
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
        Assert.Equal("insufficient_areas", doc.RootElement.GetProperty("code").GetString());
        Assert.Contains("Need at least 3 areas", doc.RootElement.GetProperty("message").GetString());
        Assert.Empty(repo.StoredSnapshots);
    }

    [Fact]
    public async Task UnhandledServerError_PreservesCorsHeaderForAllowedOrigin()
    {
        var repo = new FakeAdminRepository
        {
            ThrowOnGetAreaSegmentFeatures = new InvalidOperationException("Simulated database failure"),
        };
        var handler = new FakeInsightHttpHandler(_ => new HttpResponseMessage(HttpStatusCode.OK));

        await using var factory = CreateInsightFactory(repo, handler);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());

        using var req = new HttpRequestMessage(HttpMethod.Post, "/admin/segments/recompute");
        req.Headers.Add("Origin", "http://localhost:3000");

        var resp = await client.SendAsync(req);
        Assert.Equal(HttpStatusCode.InternalServerError, resp.StatusCode);
        Assert.True(resp.Headers.TryGetValues("Access-Control-Allow-Origin", out var corsValues));
        Assert.Contains("http://localhost:3000", corsValues);
    }

    [Fact]
    public async Task MissingDatabaseUrlException_Returns503DatabaseNotConfigured_WithCorsHeader()
    {
        var repo = new FakeAdminRepository
        {
            ThrowOnGetAreaSegmentFeatures = new InvalidOperationException("DATABASE_URL is not configured."),
        };
        var handler = new FakeInsightHttpHandler(_ => new HttpResponseMessage(HttpStatusCode.OK));

        await using var factory = CreateInsightFactory(repo, handler);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());

        using var req = new HttpRequestMessage(HttpMethod.Post, "/admin/segments/recompute");
        req.Headers.Add("Origin", "http://localhost:3000");

        var resp = await client.SendAsync(req);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, resp.StatusCode);
        Assert.True(resp.Headers.TryGetValues("Access-Control-Allow-Origin", out var corsValues));
        Assert.Contains("http://localhost:3000", corsValues);
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
        Assert.Equal("database_not_configured", doc.RootElement.GetProperty("code").GetString());
    }

    [Fact]
    public async Task AnomalyScan_WhenInsightReturns401_Returns503WithApiKeyHint()
    {
        var repo = new FakeAdminRepository();
        var handler = new FakeInsightHttpHandler(_ => new HttpResponseMessage(HttpStatusCode.Unauthorized));

        await using var factory = CreateInsightFactory(repo, handler);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());

        var resp = await client.PostAsync("/admin/anomalies/scan?days=7", null);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, resp.StatusCode);
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
        Assert.Equal("insight_unavailable", doc.RootElement.GetProperty("code").GetString());
        Assert.Contains("INSIGHT_API_KEY", doc.RootElement.GetProperty("message").GetString());
    }
}
