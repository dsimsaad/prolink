using System.Security.Claims;
using System.Text.Json;
using Npgsql;
using ProLink.Api.Data;
using ProLink.Api.Models;
using ProLink.Api.Services;
using ProLink.Engine.Abstractions;
using ProLink.Engine.Rules;

namespace ProLink.Api.Endpoints;

public static class CustomerJobsEndpoints
{
    private static readonly JsonSerializerOptions WebJsonOptions = new(JsonSerializerDefaults.Web);

    public static void MapCustomerJobsEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/jobs").RequireAuthorization("Customer");

        group.MapPost("", CreateJobAsync);
        group.MapGet("/{id}", GetJobDetailAsync);
        group.MapPatch("/{id}", UpdateDraftJobAsync);
        group.MapDelete("/{id}", DeleteJobAsync);
        group.MapPost("/{id}/publish", PublishJobAsync);
        group.MapPost("/{id}/cancel", CancelJobAsync);
        group.MapPost("/{id}/offers/{offerId}/accept", AcceptOfferAsync);
        group.MapGet("/{id}/offers/travel-hints", GetOfferTravelHintsAsync);
        group.MapPost("/{id}/complete", CompleteJobAsync);
        group.MapPost("/{id}/dispute", DisputeJobAsync);
        group.MapPost("/{id}/review", CreateReviewAsync);
        group.MapGet("/suggest-category", SuggestCategoryAsync);
    }

    private static async Task<IResult?> ValidateCustomerProfileCompletenessAsync(
        Guid customerId,
        IAdminRepository repo,
        CancellationToken ct)
    {
        var profile = await repo.GetCustomerProfileCompletenessAsync(customerId, ct);
        var missingFields = CustomerProfileCompletenessRules.GetMissingFields(profile);
        if (missingFields.Count > 0)
        {
            return Results.BadRequest(new ProfileIncompleteErrorResponse(
                "PROFILE_INCOMPLETE",
                $"Please complete your profile before posting a job or hiring. Missing: {string.Join(", ", missingFields)}.",
                missingFields));
        }
        return null;
    }

    private static async Task<IResult> CreateJobAsync(
        CreateJobRequest? request,
        HttpContext ctx,
        IAdminRepository repo,
        IJobMatcher matcher,
        AdminEngineService engine,
        GeoService geo,
        IClock clock,
        CancellationToken ct)
    {
        if (!TryGetCustomerId(ctx, out Guid customerId))
        {
            return Results.Unauthorized();
        }

        Guid? targetProfessionalId = request?.TargetProfessionalId;
        bool shouldCheckTargetPro = targetProfessionalId.HasValue && targetProfessionalId.Value != customerId;

        var profileGateTask = ValidateCustomerProfileCompletenessAsync(customerId, repo, ct);
        var locTask = ResolveInputLocationAsync(
            request?.Location,
            request?.AreaId ?? 0,
            geo,
            ct);
        Task<bool>? targetProTask = shouldCheckTargetPro
            ? repo.IsApprovedProfessionalAsync(targetProfessionalId!.Value, ct)
            : null;

        await Task.WhenAll(targetProTask is not null
            ? new Task[] { profileGateTask, locTask, targetProTask }
            : new Task[] { profileGateTask, locTask });

        var profileGateError = await profileGateTask;
        if (profileGateError is not null)
        {
            return profileGateError;
        }

        var (okLoc, locationWrite, resolvedAreaId, areaName, locErr) = await locTask;
        if (!okLoc)
        {
            return locErr!;
        }

        var validationError = await ValidateJobFieldsAsync(
            request?.Title,
            request?.Description,
            request?.CategoryId ?? 0,
            resolvedAreaId,
            request?.BudgetMin,
            request?.BudgetMax,
            request?.Urgency,
            repo,
            checkAreaExists: locationWrite is null,
            ct);

        if (validationError is not null)
        {
            return validationError;
        }

        if (targetProfessionalId.HasValue)
        {
            if (targetProfessionalId.Value == customerId)
            {
                return Results.BadRequest(new ApiErrorResponse(
                    "self_targeted_request",
                    "You cannot send a direct job request to yourself."));
            }

            if (!await targetProTask!)
            {
                return Results.NotFound(new ApiErrorResponse(
                    "professional_not_found",
                    "The selected professional is not currently available to accept requests."));
            }
        }

        DateOnly? preferredDate = request?.PreferredDate;
        if (preferredDate.HasValue && preferredDate.Value < DateOnly.FromDateTime(clock.UtcNow.UtcDateTime.AddDays(-1)))
        {
            return Results.BadRequest(new ApiErrorResponse(
                "invalid_preferred_date",
                "Preferred date cannot be in the past."));
        }

        IResult? imagesError = ValidateJobImages(request?.Images, customerId);
        if (imagesError is not null)
        {
            return imagesError;
        }

        string cleanTitle = request!.Title!.Trim();
        string cleanDescription = request.Description!.Trim();
        string cleanUrgency = request.Urgency!.Trim().ToLowerInvariant();
        DateTimeOffset? expiresAt = request.Publish ? clock.UtcNow.AddDays(7) : null;

        var created = await repo.CreateCustomerJobAsync(
            customerId,
            cleanTitle,
            cleanDescription,
            request.CategoryId,
            resolvedAreaId,
            request.BudgetMin,
            request.BudgetMax,
            cleanUrgency,
            request.Publish,
            expiresAt,
            locationWrite,
            targetProfessionalId,
            preferredDate,
            request.Images,
            ct);

        Task<string?> areaNameTask = areaName is not null
            ? Task.FromResult<string?>(areaName)
            : geo.GetAreaNameAsync(created.AreaId, ct);

        int matchedProfessionals = 0;
        if (request.Publish)
        {
            if (created.TargetProfessionalId.HasValue)
            {
                await Task.WhenAll(
                    repo.InsertDirectJobRequestNotificationAsync(
                        created.Id,
                        created.Title,
                        created.Urgency,
                        created.TargetProfessionalId.Value,
                        ct),
                    areaNameTask);
                matchedProfessionals = 1;
            }
            else
            {
                var matchTask = SafeMatchAsync(matcher, created, ct);
                await Task.WhenAll(matchTask, areaNameTask);
                matchedProfessionals = await matchTask;
            }
        }

        areaName = await areaNameTask;
        engine.InvalidateAfterJobMutation(created.Id);
        return Results.Created($"/jobs/{created.Id}", FormatJobResponse(created, matchedProfessionals, areaName));
    }

    private static async Task<IResult> GetJobDetailAsync(
        string id,
        HttpContext ctx,
        IAdminRepository repo,
        GeoService geo,
        CancellationToken ct)
    {
        if (!TryParseJobAndCustomer(id, ctx, out Guid jobId, out Guid customerId, out IResult? idError))
        {
            return idError!;
        }

        var job = await repo.GetCustomerJobAsync(jobId, customerId, ct);
        if (job is null)
        {
            return NotFoundJob();
        }

        string? areaName = await geo.GetAreaNameAsync(job.AreaId, ct);
        return Results.Ok(FormatJobResponse(job, areaName: areaName));
    }

    private static async Task<IResult> UpdateDraftJobAsync(
        string id,
        UpdateDraftJobRequest? request,
        HttpContext ctx,
        IAdminRepository repo,
        AdminEngineService engine,
        GeoService geo,
        CancellationToken ct)
    {
        if (!TryParseJobAndCustomer(id, ctx, out Guid jobId, out Guid customerId, out IResult? idError))
        {
            return idError!;
        }

        var job = await repo.GetCustomerJobAsync(jobId, customerId, ct);
        if (job is null)
        {
            return NotFoundJob();
        }

        if (job.Status is not (JobStateMachine.Draft or JobStateMachine.Open or JobStateMachine.OffersReceived))
        {
            return ConflictTransition("Only unconfirmed jobs (Draft, Open, or Offers received) can be edited.");
        }

        var (okPatchLoc, locationWrite, clearLocation, parsedInputErr) = ParsePatchLocation(request?.Location ?? default);
        if (!okPatchLoc)
        {
            return parsedInputErr!;
        }

        var (okLoc, resolvedWrite, resolvedAreaId, areaName, locErr) = await ResolveInputLocationAsync(
            locationWrite,
            request?.AreaId ?? 0,
            geo,
            ct);
        if (!okLoc)
        {
            return locErr!;
        }

        var validationError = await ValidateJobFieldsAsync(
            request?.Title,
            request?.Description,
            request?.CategoryId ?? 0,
            resolvedAreaId,
            request?.BudgetMin,
            request?.BudgetMax,
            request?.Urgency,
            repo,
            checkAreaExists: resolvedWrite is null,
            ct);

        if (validationError is not null)
        {
            return validationError;
        }

        IResult? imagesError = ValidateJobImages(request?.Images, customerId);
        if (imagesError is not null)
        {
            return imagesError;
        }

        var updated = await repo.UpdateDraftJobAsync(
            jobId,
            customerId,
            request!.Title!.Trim(),
            request.Description!.Trim(),
            request.CategoryId,
            resolvedAreaId,
            request.BudgetMin,
            request.BudgetMax,
            request.Urgency!.Trim().ToLowerInvariant(),
            resolvedWrite,
            clearLocation,
            request.Images,
            ct);

        areaName ??= await geo.GetAreaNameAsync(updated.AreaId, ct);
        engine.InvalidateAfterJobMutation(jobId);
        return Results.Ok(FormatJobResponse(updated, areaName: areaName));
    }

    private static async Task<IResult> DeleteJobAsync(
        string id,
        HttpContext ctx,
        IAdminRepository repo,
        AdminEngineService engine,
        CancellationToken ct)
    {
        if (!TryParseJobAndCustomer(id, ctx, out Guid jobId, out Guid customerId, out IResult? idError))
        {
            return idError!;
        }

        var job = await repo.GetCustomerJobAsync(jobId, customerId, ct);
        if (job is null)
        {
            return NotFoundJob();
        }

        if (job.Status is not (JobStateMachine.Draft or JobStateMachine.Open or JobStateMachine.OffersReceived or JobStateMachine.Cancelled or JobStateMachine.Expired))
        {
            return ConflictTransition("Confirmed or completed jobs cannot be deleted.");
        }

        var deleted = await repo.DeleteCustomerJobAsync(jobId, customerId, ct);
        if (!deleted)
        {
            return ConflictTransition("This job could not be deleted in its current state.");
        }

        engine.InvalidateAfterJobMutation(jobId);
        return Results.Ok(new { id = jobId, deleted = true });
    }

    private static async Task<IResult> PublishJobAsync(
        string id,
        HttpContext ctx,
        IAdminRepository repo,
        IJobMatcher matcher,
        AdminEngineService engine,
        IClock clock,
        CancellationToken ct)
    {
        if (!TryParseJobAndCustomer(id, ctx, out Guid jobId, out Guid customerId, out IResult? idError))
        {
            return idError!;
        }

        var profileGateTask = ValidateCustomerProfileCompletenessAsync(customerId, repo, ct);
        var jobTask = repo.GetCustomerJobAsync(jobId, customerId, ct);
        await Task.WhenAll(profileGateTask, jobTask);

        var profileGateError = await profileGateTask;
        if (profileGateError is not null)
        {
            return profileGateError;
        }

        var job = await jobTask;
        if (job is null)
        {
            return NotFoundJob();
        }

        if (job.Status != JobStateMachine.Draft || !engine.StateMachine.CanTransition(job.Status, JobStateMachine.Open))
        {
            return ConflictTransition($"Cannot publish a job from status '{job.Status}'.");
        }

        DateTimeOffset expiresAt = clock.UtcNow.AddDays(7);
        var updated = await repo.PublishCustomerJobAsync(jobId, customerId, expiresAt, ct);
        int matchedProfessionals = 0;
        if (updated.TargetProfessionalId.HasValue)
        {
            await repo.InsertDirectJobRequestNotificationAsync(
                updated.Id,
                updated.Title,
                updated.Urgency,
                updated.TargetProfessionalId.Value,
                ct);
            matchedProfessionals = 1;
        }
        else
        {
            matchedProfessionals = await SafeMatchAsync(matcher, updated, ct);
        }

        engine.InvalidateAfterJobMutation(jobId);
        return Results.Ok(new
        {
            id = updated.Id,
            previousStatus = job.Status,
            status = updated.Status,
            expiresAt = updated.ExpiresAt,
            matchedProfessionals,
            updatedAt = updated.UpdatedAt,
        });
    }

    private static async Task<IResult> CancelJobAsync(
        string id,
        CancelJobRequest? request,
        HttpContext ctx,
        IAdminRepository repo,
        AdminEngineService engine,
        CancellationToken ct)
    {
        if (!TryParseJobAndCustomer(id, ctx, out Guid jobId, out Guid customerId, out IResult? idError))
        {
            return idError!;
        }

        string? reason = string.IsNullOrWhiteSpace(request?.Reason) ? null : request!.Reason!.Trim();
        if (reason is not null && reason.Length > 500)
        {
            return ValidationError("Cancellation reason cannot exceed 500 characters.");
        }

        var job = await repo.GetCustomerJobAsync(jobId, customerId, ct);
        if (job is null)
        {
            return NotFoundJob();
        }

        if (!engine.StateMachine.CanCustomerCancel(job.Status))
        {
            return ConflictTransition($"Cannot cancel a job in status '{job.Status}'.");
        }

        var updated = await repo.CancelCustomerJobAsync(
            jobId,
            customerId,
            job.Status,
            job.AssignedProfessionalId,
            job.Title,
            reason,
            ct);

        engine.InvalidateAfterJobMutation(jobId);
        return Results.Ok(new
        {
            id = updated.Id,
            previousStatus = job.Status,
            status = updated.Status,
            workStartedAt = updated.WorkStartedAt,
            professionalMarkedDoneAt = updated.ProfessionalMarkedDoneAt,
            updatedAt = updated.UpdatedAt,
        });
    }

    private static async Task<IResult> AcceptOfferAsync(
        string id,
        string offerId,
        HttpContext ctx,
        IAdminRepository repo,
        AdminEngineService engine,
        CancellationToken ct)
    {
        if (!TryParseJobAndCustomer(id, ctx, out Guid jobId, out Guid customerId, out IResult? idError))
        {
            return idError!;
        }

        if (!Guid.TryParse(offerId, out Guid parsedOfferId))
        {
            return Results.BadRequest(new ApiErrorResponse("invalid_id", "Offer ID must be a valid UUID."));
        }

        var profileGateTask = ValidateCustomerProfileCompletenessAsync(customerId, repo, ct);
        var jobTask = repo.GetCustomerJobAsync(jobId, customerId, ct);
        var offerTask = repo.GetJobOfferAsync(jobId, parsedOfferId, ct);
        await Task.WhenAll(profileGateTask, jobTask, offerTask);

        var profileGateError = await profileGateTask;
        if (profileGateError is not null)
        {
            return profileGateError;
        }

        var job = await jobTask;
        if (job is null)
        {
            return NotFoundJob();
        }

        bool canAcceptOnStatus =
            (job.Status == JobStateMachine.Open || job.Status == JobStateMachine.OffersReceived)
            && engine.StateMachine.CanTransition(job.Status, JobStateMachine.Assigned);

        if (!canAcceptOnStatus)
        {
            return ConflictTransition($"Cannot accept an offer when job is in status '{job.Status}'.");
        }

        var offer = await offerTask;
        if (offer is null)
        {
            return Results.NotFound(new ApiErrorResponse("offer_not_found", "Offer not found for this job."));
        }

        if (!string.Equals(offer.Status, "pending", StringComparison.OrdinalIgnoreCase))
        {
            return Results.Conflict(new ApiErrorResponse("offer_not_pending", "Only a pending offer can be accepted."));
        }

        if (offer.ProfessionalId == customerId)
        {
            return Results.Conflict(new ApiErrorResponse("self_dealing_not_allowed", "You cannot accept an offer from your own account."));
        }

        var result = await repo.AcceptOfferAsync(
            jobId,
            customerId,
            job.Status,
            job.Title,
            offer.Id,
            offer.ProfessionalId,
            ct);

        engine.InvalidateAfterJobMutation(jobId);
        return Results.Ok(new
        {
            jobId = result.JobId,
            previousStatus = result.PreviousStatus,
            status = result.Status,
            acceptedOfferId = result.AcceptedOfferId,
            assignedProfessionalId = result.AssignedProfessionalId,
            conversationId = result.ConversationId,
            updatedAt = result.UpdatedAt,
        });
    }

    private static async Task<IResult> CompleteJobAsync(
        string id,
        HttpContext ctx,
        IAdminRepository repo,
        AdminEngineService engine,
        CancellationToken ct)
    {
        if (!TryParseJobAndCustomer(id, ctx, out Guid jobId, out Guid customerId, out IResult? idError))
        {
            return idError!;
        }

        var job = await repo.GetCustomerJobAsync(jobId, customerId, ct);
        if (job is null)
        {
            return NotFoundJob();
        }

        if (job.Status != JobStateMachine.InProgress || !engine.StateMachine.CanTransition(job.Status, JobStateMachine.Completed))
        {
            return ConflictTransition($"Cannot mark a job as completed when its status is '{job.Status}'.");
        }

        var updated = await repo.CompleteCustomerJobAsync(
            jobId,
            customerId,
            job.AssignedProfessionalId,
            job.Title,
            ct);

        engine.InvalidateAfterJobMutation(jobId);
        return Results.Ok(new
        {
            id = updated.Id,
            previousStatus = job.Status,
            status = updated.Status,
            workStartedAt = updated.WorkStartedAt,
            professionalMarkedDoneAt = updated.ProfessionalMarkedDoneAt,
            updatedAt = updated.UpdatedAt,
        });
    }

    private static async Task<IResult> DisputeJobAsync(
        string id,
        DisputeJobRequest? request,
        HttpContext ctx,
        IAdminRepository repo,
        AdminEngineService engine,
        CancellationToken ct)
    {
        if (!TryParseJobAndCustomer(id, ctx, out Guid jobId, out Guid customerId, out IResult? idError))
        {
            return idError!;
        }

        string reason = (request?.Reason ?? string.Empty).Trim();
        if (reason.Length < 10 || reason.Length > 1000)
        {
            return ValidationError("Dispute reason must be between 10 and 1000 characters.");
        }

        var job = await repo.GetCustomerJobAsync(jobId, customerId, ct);
        if (job is null)
        {
            return NotFoundJob();
        }

        bool canDispute =
            (job.Status == JobStateMachine.Assigned || job.Status == JobStateMachine.InProgress)
            && engine.StateMachine.CanTransition(job.Status, JobStateMachine.Disputed);

        if (!canDispute)
        {
            return ConflictTransition($"Cannot open a dispute when the job status is '{job.Status}'.");
        }

        var updated = await repo.DisputeCustomerJobAsync(
            jobId,
            customerId,
            job.Status,
            job.AssignedProfessionalId,
            job.Title,
            reason,
            ct);

        engine.InvalidateAfterJobMutation(jobId);
        return Results.Ok(new
        {
            id = updated.Id,
            previousStatus = job.Status,
            status = updated.Status,
            workStartedAt = updated.WorkStartedAt,
            professionalMarkedDoneAt = updated.ProfessionalMarkedDoneAt,
            updatedAt = updated.UpdatedAt,
        });
    }

    private static async Task<IResult> CreateReviewAsync(
        string id,
        CreateReviewRequest? request,
        HttpContext ctx,
        IAdminRepository repo,
        CancellationToken ct)
    {
        if (!TryParseJobAndCustomer(id, ctx, out Guid jobId, out Guid customerId, out IResult? idError))
        {
            return idError!;
        }

        if (request is null || request.Rating < 1 || request.Rating > 5)
        {
            return ValidationError("Rating must be an integer between 1 and 5.");
        }

        string? comment = string.IsNullOrWhiteSpace(request.Comment) ? null : request.Comment.Trim();
        if (comment is not null && comment.Length > 1000)
        {
            return ValidationError("Review comment cannot exceed 1000 characters.");
        }

        var jobTask = repo.GetCustomerJobAsync(jobId, customerId, ct);
        var hasReviewTask = repo.HasReviewForJobAsync(jobId, ct);
        await Task.WhenAll(jobTask, hasReviewTask);

        var job = await jobTask;
        if (job is null)
        {
            return NotFoundJob();
        }

        if (job.Status != JobStateMachine.Completed || !job.AssignedProfessionalId.HasValue)
        {
            return ConflictTransition("Reviews can only be submitted for completed jobs.");
        }

        if (await hasReviewTask)
        {
            return Results.Conflict(new ApiErrorResponse("duplicate_review", "A review has already been submitted for this job."));
        }

        try
        {
            var review = await repo.CreateReviewAsync(
                jobId,
                customerId,
                job.AssignedProfessionalId.Value,
                request.Rating,
                comment,
                ct);

            return Results.Created($"/jobs/{jobId}/review", new
            {
                id = review.Id,
                jobId = review.JobId,
                reviewerId = review.ReviewerId,
                professionalId = review.ProfessionalId,
                rating = review.Rating,
                comment = review.Comment,
                createdAt = review.CreatedAt,
            });
        }
        catch (PostgresException ex) when (ex.SqlState is "23505" or "22023" or "42501")
        {
            return Results.Conflict(new ApiErrorResponse("duplicate_review", "A review has already been submitted for this job."));
        }
    }

    private static async Task<IResult> SuggestCategoryAsync(
        string? text,
        IConfiguration config,
        IHttpClientFactory httpClientFactory,
        IAdminRepository repo,
        CancellationToken ct)
    {
        string cleanText = (text ?? string.Empty).Trim();
        string? insightUrl = (Environment.GetEnvironmentVariable("INSIGHT_URL") ?? config["INSIGHT_URL"])?.TrimEnd('/');

        if (cleanText.Length < 10 || string.IsNullOrWhiteSpace(insightUrl))
        {
            return EmptyCategorySuggestion();
        }

        try
        {
            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeoutCts.CancelAfter(TimeSpan.FromSeconds(3));

            var client = httpClientFactory.CreateClient("Insight");
            string titleSnippet = cleanText.Length > 120 ? cleanText[..120] : cleanText;
            var classifyTask = client.PostAsJsonAsync(
                $"{insightUrl}/classify",
                new { title = titleSnippet, description = cleanText },
                timeoutCts.Token);
            var categoriesTask = repo.GetActiveCategoriesAsync(timeoutCts.Token);

            using var response = await classifyTask;
            if (!response.IsSuccessStatusCode)
            {
                return EmptyCategorySuggestion();
            }

            var payload = await response.Content.ReadFromJsonAsync<InsightClassifyResponse>(cancellationToken: timeoutCts.Token);
            if (payload is null || string.IsNullOrWhiteSpace(payload.SuggestedCategory) || payload.Confidence <= 0)
            {
                return EmptyCategorySuggestion();
            }

            var categories = await categoriesTask;
            var matched = categories.FirstOrDefault(c =>
                string.Equals(c.Name, payload.SuggestedCategory.Trim(), StringComparison.OrdinalIgnoreCase));

            if (matched is null)
            {
                return EmptyCategorySuggestion();
            }

            return Results.Ok(new
            {
                suggestedCategoryId = (long?)matched.Id,
                suggestedCategoryName = matched.Name,
                confidence = payload.Confidence,
            });
        }
        catch
        {
            return EmptyCategorySuggestion();
        }
    }

    private static async Task<IResult> GetOfferTravelHintsAsync(
        string id,
        HttpContext ctx,
        IAdminRepository repo,
        GeoService geo,
        CancellationToken ct)
    {
        if (!TryParseJobAndCustomer(id, ctx, out Guid jobId, out Guid customerId, out IResult? idError))
        {
            return idError!;
        }

        var jobTask = repo.GetCustomerJobAsync(jobId, customerId, ct);
        var offerBaseAreasTask = repo.GetJobOfferBaseAreasAsync(jobId, ct);
        await Task.WhenAll(jobTask, offerBaseAreasTask);

        var job = await jobTask;
        if (job is null)
        {
            return NotFoundJob();
        }

        var offerBaseAreas = await offerBaseAreasTask;
        var hints = new Dictionary<string, int>(offerBaseAreas.Count);
        var distancesByBaseArea = new Dictionary<long, Dictionary<long, int>>();

        for (int i = 0; i < offerBaseAreas.Count; i++)
        {
            var entry = offerBaseAreas[i];
            if (!distancesByBaseArea.TryGetValue(entry.BaseAreaId, out var distances))
            {
                distances = await geo.GetDistancesFromAreaAsync(entry.BaseAreaId, ct);
                distancesByBaseArea[entry.BaseAreaId] = distances;
            }

            if (entry.BaseAreaId == job.AreaId)
            {
                hints[entry.OfferId.ToString()] = 0;
            }
            else if (distances.TryGetValue(job.AreaId, out int minutes))
            {
                hints[entry.OfferId.ToString()] = minutes;
            }
        }

        return Results.Ok(hints);
    }

    private static (bool Ok, JobLocationInput? Location, bool ClearLocation, IResult? Error) ParsePatchLocation(
        JsonElement rawLocation)
    {
        if (rawLocation.ValueKind == JsonValueKind.Undefined)
        {
            return (true, null, false, null);
        }

        if (rawLocation.ValueKind == JsonValueKind.Null)
        {
            return (true, null, true, null);
        }

        if (rawLocation.ValueKind != JsonValueKind.Object)
        {
            return (false, null, false, Results.BadRequest(
                new ApiErrorResponse("invalid_location", "Location must be an object or null.")));
        }

        try
        {
            var parsed = rawLocation.Deserialize<JobLocationInput>(WebJsonOptions);
            if (parsed is null)
            {
                return (false, null, false, Results.BadRequest(
                    new ApiErrorResponse("invalid_location", "Location payload is invalid.")));
            }
            return (true, parsed, false, null);
        }
        catch (JsonException)
        {
            return (false, null, false, Results.BadRequest(
                new ApiErrorResponse("invalid_location", "Location payload contains invalid field types.")));
        }
    }

    private static async Task<(bool Ok, JobLocationWrite? Write, long AreaId, string? AreaName, IResult? Error)>
        ResolveInputLocationAsync(
            JobLocationInput? input,
            long fallbackAreaId,
            GeoService geo,
            CancellationToken ct)
    {
        if (input is null)
        {
            return (true, null, fallbackAreaId, null, null);
        }

        var (ok, write, err) = await geo.ValidateJobLocationAsync(input, ct);
        if (!ok || write is null)
        {
            return (false, null, fallbackAreaId, null, err);
        }

        var (snappedAreaId, areaName) = await geo.SnapToAreaAsync(write.Lat, write.Lng, ct);
        if (!snappedAreaId.HasValue)
        {
            return (false, null, fallbackAreaId, null, ValidationError("No service areas are available to resolve this location."));
        }

        return (true, write, snappedAreaId.Value, areaName, null);
    }

    private static async Task<int> SafeMatchAsync(IJobMatcher matcher, CustomerJobRecord job, CancellationToken ct)
    {
        try
        {
            return await matcher.NotifyMatchingProfessionalsAsync(job, ct);
        }
        catch
        {
            return 0;
        }
    }

    private static async Task<IResult?> ValidateJobFieldsAsync(
        string? title,
        string? description,
        long categoryId,
        long areaId,
        decimal? budgetMin,
        decimal? budgetMax,
        string? urgency,
        IAdminRepository repo,
        bool checkAreaExists,
        CancellationToken ct)
    {
        string cleanTitle = (title ?? string.Empty).Trim();
        if (cleanTitle.Length < 5 || cleanTitle.Length > 120)
        {
            return ValidationError("Title must be between 5 and 120 characters.");
        }

        string cleanDescription = (description ?? string.Empty).Trim();
        if (cleanDescription.Length < 20 || cleanDescription.Length > 2000)
        {
            return ValidationError("Description must be between 20 and 2000 characters.");
        }

        if (budgetMin.HasValue && budgetMin.Value < 0)
        {
            return ValidationError("Minimum budget cannot be negative.");
        }

        if (budgetMax.HasValue && budgetMax.Value < 0)
        {
            return ValidationError("Maximum budget cannot be negative.");
        }

        if (budgetMin.HasValue && budgetMax.HasValue && budgetMin.Value > budgetMax.Value)
        {
            return ValidationError("Minimum budget cannot exceed maximum budget.");
        }

        string cleanUrgency = (urgency ?? string.Empty).Trim().ToLowerInvariant();
        if (cleanUrgency != "normal" && cleanUrgency != "urgent")
        {
            return ValidationError("Urgency must be 'normal' or 'urgent'.");
        }

        if (categoryId <= 0)
        {
            return ValidationError("Selected category does not exist or is inactive.");
        }

        if (checkAreaExists && areaId <= 0)
        {
            return ValidationError("Selected service area does not exist.");
        }

        if (checkAreaExists)
        {
            var categoryTask = repo.IsActiveCategoryAsync(categoryId, ct);
            var areaTask = repo.AreaExistsAsync(areaId, ct);
            await Task.WhenAll(categoryTask, areaTask);
            if (!await categoryTask)
            {
                return ValidationError("Selected category does not exist or is inactive.");
            }
            if (!await areaTask)
            {
                return ValidationError("Selected service area does not exist.");
            }
        }
        else if (!await repo.IsActiveCategoryAsync(categoryId, ct))
        {
            return ValidationError("Selected category does not exist or is inactive.");
        }

        return null;
    }

    private static bool TryParseJobAndCustomer(
        string id,
        HttpContext ctx,
        out Guid jobId,
        out Guid customerId,
        out IResult? error)
    {
        customerId = Guid.Empty;
        if (!Guid.TryParse(id, out jobId))
        {
            error = Results.BadRequest(new ApiErrorResponse("invalid_id", "Job ID must be a valid UUID."));
            return false;
        }

        if (!TryGetCustomerId(ctx, out customerId))
        {
            error = Results.Unauthorized();
            return false;
        }

        error = null;
        return true;
    }

    private static bool TryGetCustomerId(HttpContext ctx, out Guid customerId)
    {
        string? sub = ctx.User.FindFirst("sub")?.Value
                      ?? ctx.User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        return Guid.TryParse(sub, out customerId);
    }

    private static IResult? ValidateJobImages(IReadOnlyList<JobImageMetadata>? images, Guid customerId)
    {
        if (images is null || images.Count == 0)
        {
            return null;
        }

        if (images.Count > 3)
        {
            return ValidationError("At most 3 images can be attached to a job.");
        }

        string requiredPrefix = $"{customerId}/";
        foreach (var img in images)
        {
            if (img is null
                || string.IsNullOrWhiteSpace(img.Path)
                || img.Path.Contains("..", StringComparison.Ordinal)
                || !img.Path.StartsWith(requiredPrefix, StringComparison.OrdinalIgnoreCase)
                || string.IsNullOrWhiteSpace(img.Name)
                || (img.Mime != "image/jpeg" && img.Mime != "image/png" && img.Mime != "image/webp")
                || img.Size < 1
                || img.Size > 5_242_880
                || img.Width < 1
                || img.Height < 1)
            {
                return ValidationError("One or more attached images have invalid metadata or exceed the 5 MB limit.");
            }
        }

        return null;
    }

    private static IResult ValidationError(string message) =>
        Results.BadRequest(new ApiErrorResponse("validation_error", message));

    private static IResult NotFoundJob() =>
        Results.NotFound(new ApiErrorResponse("job_not_found", "Job not found."));

    private static IResult ConflictTransition(string message) =>
        Results.Conflict(new ApiErrorResponse("invalid_transition", message));

    private static IResult EmptyCategorySuggestion() =>
        Results.Ok(new
        {
            suggestedCategoryId = (long?)null,
            suggestedCategoryName = (string?)null,
            confidence = 0d,
        });

    private static object FormatJobResponse(
        CustomerJobRecord job,
        int? matchedProfessionals = null,
        string? areaName = null) =>
        new
        {
            id = job.Id,
            customerId = job.CustomerId,
            title = job.Title,
            description = job.Description,
            categoryId = job.CategoryId,
            areaId = job.AreaId,
            areaName,
            approxLat = job.ApproxLat,
            approxLng = job.ApproxLng,
            budgetMin = job.BudgetMin,
            budgetMax = job.BudgetMax,
            urgency = job.Urgency,
            status = job.Status,
            assignedProfessionalId = job.AssignedProfessionalId,
            targetProfessionalId = job.TargetProfessionalId,
            preferredDate = job.PreferredDate?.ToString("yyyy-MM-dd"),
            workStartedAt = job.WorkStartedAt,
            professionalMarkedDoneAt = job.ProfessionalMarkedDoneAt,
            expiresAt = job.ExpiresAt,
            createdAt = job.CreatedAt,
            updatedAt = job.UpdatedAt,
            matchedProfessionals,
            images = job.Images,
        };

    private sealed record InsightClassifyResponse(
        [property: System.Text.Json.Serialization.JsonPropertyName("suggested_category")] string? SuggestedCategory,
        [property: System.Text.Json.Serialization.JsonPropertyName("confidence")] double Confidence);
}
