using System.Security.Claims;
using ProLink.Api.Data;
using ProLink.Api.Models;
using ProLink.Api.Services;

namespace ProLink.Api.Endpoints;

public static class AdminAnnouncementEndpoints
{
    public static void MapAdminAnnouncementEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/admin").RequireAuthorization("Admin");

        group.MapPost("/announcements", async (
            CreateAdminAnnouncementRequest? request,
            HttpContext ctx,
            IAdminRepository repo,
            AdminEngineService engine,
            CancellationToken ct) =>
        {
            if (!TryGetAdminId(ctx, out Guid adminId))
            {
                return Results.Unauthorized();
            }

            string audience = (request?.Audience ?? string.Empty).Trim().ToLowerInvariant();
            if (audience is not ("customers" or "professionals" or "both"))
            {
                return Results.BadRequest(new ApiErrorResponse(
                    "validation_error",
                    "Audience must be 'customers', 'professionals', or 'both'."));
            }

            string title = (request?.Title ?? string.Empty).Trim();
            if (title.Length < 3 || title.Length > 120)
            {
                return Results.BadRequest(new ApiErrorResponse(
                    "validation_error",
                    "Announcement title must be between 3 and 120 characters."));
            }

            string message = (request?.Message ?? string.Empty).Trim();
            if (message.Length < 5 || message.Length > 1000)
            {
                return Results.BadRequest(new ApiErrorResponse(
                    "validation_error",
                    "Announcement message must be between 5 and 1000 characters."));
            }

            var created = await repo.CreateAdminAnnouncementAsync(
                adminId,
                audience,
                title,
                message,
                ct);

            engine.InvalidateAuditCache();

            return Results.Created($"/admin/announcements/{created.Id}", new
            {
                id = created.Id,
                audience = created.Audience,
                title = created.Title,
                message = created.Message,
                recipientCount = created.RecipientCount,
                createdAt = created.CreatedAt,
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
