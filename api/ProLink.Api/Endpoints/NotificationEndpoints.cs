using System.Security.Claims;
using System.Text.Json;
using ProLink.Api.Data;
using ProLink.Api.Models;

namespace ProLink.Api.Endpoints;

public static class NotificationEndpoints
{
    public static void MapNotificationEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/notifications").RequireAuthorization();

        group.MapGet("", async (
            int? limit,
            HttpContext ctx,
            IAdminRepository repo,
            CancellationToken ct) =>
        {
            if (!TryGetUserId(ctx, out Guid userId))
            {
                return Results.Unauthorized();
            }

            int requestedLimit = Math.Clamp(limit ?? 50, 1, 100);
            var notificationsTask = repo.GetUserNotificationsAsync(userId, requestedLimit, ct);
            var unreadCountTask = repo.GetUnreadNotificationCountAsync(userId, ct);
            await Task.WhenAll(notificationsTask, unreadCountTask);

            var rows = await notificationsTask;
            var unreadCount = await unreadCountTask;

            var items = new object[rows.Count];
            for (int i = 0; i < rows.Count; i++)
            {
                var n = rows[i];
                items[i] = new
                {
                    id = n.Id,
                    user_id = n.UserId,
                    type = n.Type,
                    payload = ParsePayloadElement(n.PayloadJson),
                    read_at = n.ReadAt,
                    created_at = n.CreatedAt,
                };
            }

            return Results.Ok(new
            {
                items,
                unreadCount,
            });
        });

        group.MapPost("/{id}/read", async (
            string id,
            HttpContext ctx,
            IAdminRepository repo,
            CancellationToken ct) =>
        {
            if (!TryGetUserId(ctx, out Guid userId))
            {
                return Results.Unauthorized();
            }

            if (!Guid.TryParse(id, out Guid notificationId))
            {
                return Results.BadRequest(new ApiErrorResponse("invalid_id", "Notification ID must be a valid UUID."));
            }

            bool markedRead = await repo.MarkNotificationReadAsync(userId, notificationId, ct);
            return Results.Ok(new
            {
                notificationId,
                markedRead,
                readAt = DateTimeOffset.UtcNow,
            });
        });

        group.MapPost("/mark-all-read", async (
            HttpContext ctx,
            IAdminRepository repo,
            CancellationToken ct) =>
        {
            if (!TryGetUserId(ctx, out Guid userId))
            {
                return Results.Unauthorized();
            }

            int updatedCount = await repo.MarkAllNotificationsReadAsync(userId, ct);
            return Results.Ok(new
            {
                updatedCount,
                readAt = DateTimeOffset.UtcNow,
            });
        });
    }

    private static bool TryGetUserId(HttpContext ctx, out Guid userId)
    {
        string? sub = ctx.User.FindFirst("sub")?.Value
                      ?? ctx.User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        return Guid.TryParse(sub, out userId);
    }

    private static JsonElement ParsePayloadElement(string payloadJson)
    {
        try
        {
            using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(payloadJson) ? "{}" : payloadJson);
            return doc.RootElement.Clone();
        }
        catch (JsonException)
        {
            using var fallback = JsonDocument.Parse("{}");
            return fallback.RootElement.Clone();
        }
    }
}
