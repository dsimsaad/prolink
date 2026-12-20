using System.Text.Json;
using Npgsql;
using NpgsqlTypes;
using ProLink.Api.Models;
using ProLink.Engine.Admin;
using ProLink.Engine.Rules;

namespace ProLink.Api.Data;

// PostgreSQL data access implementation for the Admin API.
// Security Note: DATABASE_URL connects via the Supabase session pooler as the database owner role (postgres),
// which has BYPASSRLS privileges and bypasses PostgreSQL Row Level Security. Therefore, every /admin endpoint
// MUST enforce authorization in C# via the "Admin" authorization policy before calling this repository.
// All SQL statements use parameterized NpgsqlCommand queries with zero string concatenation.
public sealed class AdminRepository : IAdminRepository, IDisposable, IAsyncDisposable
{
    private static readonly JsonSerializerOptions WebJsonOptions = new(JsonSerializerDefaults.Web);
    private readonly string _connectionString;
    private readonly NpgsqlDataSource? _dataSource;

    public AdminRepository(string connectionString)
    {
        _connectionString = connectionString ?? string.Empty;
        if (!string.IsNullOrWhiteSpace(_connectionString))
        {
            _dataSource = new NpgsqlDataSourceBuilder(_connectionString).Build();
        }
    }

    private NpgsqlConnection CreateConnection()
    {
        if (_dataSource is null)
        {
            throw new InvalidOperationException("DATABASE_URL is not configured.");
        }
        return _dataSource.CreateConnection();
    }

    public void Dispose() => _dataSource?.Dispose();

    public ValueTask DisposeAsync() => _dataSource is not null ? _dataSource.DisposeAsync() : ValueTask.CompletedTask;

    public async Task<AdminAuthRecord?> GetUserAuthRecordAsync(Guid userId, CancellationToken ct = default)
    {
        const string sql = @"
            SELECT p.id, p.role, COALESCE(p.is_suspended, false), pp.status, p.full_name
            FROM public.profiles p
            LEFT JOIN public.professional_profiles pp ON pp.profile_id = p.id
            WHERE p.id = @userId
            LIMIT 1;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("userId", userId);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
        {
            return null;
        }

        return new AdminAuthRecord(
            reader.GetGuid(0),
            reader.GetString(1),
            reader.GetBoolean(2),
            reader.IsDBNull(3) ? null : reader.GetString(3),
            reader.IsDBNull(4) ? null : reader.GetString(4));
    }

    public async Task<IReadOnlyList<PendingApplicationRecord>> GetPendingApplicationsAsync(CancellationToken ct = default)
    {
        const string sql = @"
            SELECT pp.profile_id, p.full_name, COALESCE(pp.years_experience, 0), pp.applied_at
            FROM public.professional_profiles pp
            JOIN public.profiles p ON p.id = pp.profile_id
            WHERE pp.status = 'pending'
            ORDER BY pp.applied_at ASC;";

        var results = new List<PendingApplicationRecord>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        await using var reader = await cmd.ExecuteReaderAsync(ct);

        while (await reader.ReadAsync(ct))
        {
            results.Add(new PendingApplicationRecord(
                reader.GetGuid(0),
                reader.GetString(1),
                reader.GetInt32(2),
                reader.GetFieldValue<DateTimeOffset>(3)));
        }

        return results;
    }

    public async Task<IReadOnlyList<OpenReportRecord>> GetOpenReportsAsync(CancellationToken ct = default)
    {
        const string sql = @"
            SELECT id, reason, status, created_at
            FROM public.reports
            WHERE status IN ('open', 'reviewing')
            ORDER BY created_at ASC;";

        var results = new List<OpenReportRecord>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        await using var reader = await cmd.ExecuteReaderAsync(ct);

        while (await reader.ReadAsync(ct))
        {
            results.Add(new OpenReportRecord(
                reader.GetGuid(0),
                reader.GetString(1),
                reader.GetString(2),
                reader.GetFieldValue<DateTimeOffset>(3)));
        }

        return results;
    }

    public async Task<IReadOnlyList<DisputedJobRecord>> GetDisputedJobsAsync(CancellationToken ct = default)
    {
        const string sql = @"
            SELECT j.id, j.title, COALESCE(a.name, 'Unknown Area'), j.updated_at
            FROM public.jobs j
            LEFT JOIN public.areas a ON a.id = j.area_id
            WHERE j.status = 'Disputed'
            ORDER BY j.updated_at ASC;";

        var results = new List<DisputedJobRecord>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        await using var reader = await cmd.ExecuteReaderAsync(ct);

        while (await reader.ReadAsync(ct))
        {
            results.Add(new DisputedJobRecord(
                reader.GetGuid(0),
                reader.GetString(1),
                reader.GetString(2),
                reader.GetFieldValue<DateTimeOffset>(3)));
        }

        return results;
    }

    public async Task<IReadOnlyList<AuditEntry>> GetRecentAuditEntriesAsync(int maxRows = 5000, CancellationToken ct = default)
    {
        int safeLimit = maxRows < 1 ? 100 : (maxRows > 5000 ? 5000 : maxRows);
        const string sql = @"
            SELECT a.id, a.admin_id, COALESCE(p.full_name, 'Admin'), a.action, a.target_type, a.target_id, COALESCE(a.details::text, '{}'), a.created_at
            FROM public.admin_actions a
            LEFT JOIN public.profiles p ON p.id = a.admin_id
            ORDER BY a.created_at DESC
            LIMIT @maxRows;";

        var results = new List<AuditEntry>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("maxRows", safeLimit);
        await using var reader = await cmd.ExecuteReaderAsync(ct);

        while (await reader.ReadAsync(ct))
        {
            results.Add(new AuditEntry(
                reader.GetGuid(0).ToString(),
                reader.GetGuid(1).ToString(),
                reader.GetString(2),
                reader.GetString(3),
                reader.GetString(4),
                reader.GetString(5),
                reader.GetString(6),
                reader.GetFieldValue<DateTimeOffset>(7)));
        }

        return results;
    }

    public async Task<IReadOnlyList<UserSearchEntry>> GetAllUsersForSearchAsync(CancellationToken ct = default)
    {
        const string sql = @"
            SELECT id, full_name, created_at
            FROM public.profiles
            ORDER BY created_at DESC;";

        var results = new List<UserSearchEntry>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        await using var reader = await cmd.ExecuteReaderAsync(ct);

        while (await reader.ReadAsync(ct))
        {
            results.Add(new UserSearchEntry(
                reader.GetGuid(0).ToString(),
                reader.GetString(1),
                reader.GetFieldValue<DateTimeOffset>(2)));
        }

        return results;
    }

    public async Task<IReadOnlyList<JobSearchEntry>> GetAllJobsForSearchAsync(CancellationToken ct = default)
    {
        const string sql = @"
            SELECT id, title, description, created_at
            FROM public.jobs
            ORDER BY created_at DESC;";

        var results = new List<JobSearchEntry>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        await using var reader = await cmd.ExecuteReaderAsync(ct);

        while (await reader.ReadAsync(ct))
        {
            results.Add(new JobSearchEntry(
                reader.GetGuid(0).ToString(),
                reader.GetString(1),
                reader.GetString(2),
                reader.GetFieldValue<DateTimeOffset>(3)));
        }

        return results;
    }

    public async Task<IReadOnlyList<GroupJobCountRecord>> GetCategoryJobCountsAsync(CancellationToken ct = default)
    {
        const string sql = @"
            SELECT c.id, c.name, COUNT(j.id)::int AS job_count
            FROM public.categories c
            LEFT JOIN public.jobs j ON j.category_id = c.id
            GROUP BY c.id, c.name;";

        var results = new List<GroupJobCountRecord>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        await using var reader = await cmd.ExecuteReaderAsync(ct);

        while (await reader.ReadAsync(ct))
        {
            results.Add(new GroupJobCountRecord(
                reader.GetInt64(0),
                reader.GetString(1),
                reader.GetInt32(2)));
        }

        return results;
    }

    public async Task<IReadOnlyList<GroupJobCountRecord>> GetAreaJobCountsAsync(CancellationToken ct = default)
    {
        const string sql = @"
            SELECT a.id, a.name, COUNT(j.id)::int AS job_count
            FROM public.areas a
            LEFT JOIN public.jobs j ON j.area_id = a.id
            GROUP BY a.id, a.name;";

        var results = new List<GroupJobCountRecord>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        await using var reader = await cmd.ExecuteReaderAsync(ct);

        while (await reader.ReadAsync(ct))
        {
            results.Add(new GroupJobCountRecord(
                reader.GetInt64(0),
                reader.GetString(1),
                reader.GetInt32(2)));
        }

        return results;
    }

    public async Task<FunnelCountsRecord> GetFunnelCountsAsync(CancellationToken ct = default)
    {
        const string sql = @"
            WITH offered_jobs AS (
                SELECT DISTINCT job_id
                FROM public.offers
            )
            SELECT
                COUNT(*) FILTER (WHERE j.status <> 'Draft')::int AS posted,
                COUNT(*) FILTER (WHERE j.status IN ('Offers received', 'Assigned', 'In progress', 'Completed', 'Disputed') OR o.job_id IS NOT NULL)::int AS received_offers,
                COUNT(*) FILTER (WHERE j.status IN ('Assigned', 'In progress', 'Completed', 'Disputed') OR j.assigned_professional_id IS NOT NULL)::int AS assigned,
                COUNT(*) FILTER (WHERE j.status = 'Completed')::int AS completed
            FROM public.jobs j
            LEFT JOIN offered_jobs o ON o.job_id = j.id;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        await using var reader = await cmd.ExecuteReaderAsync(ct);

        if (!await reader.ReadAsync(ct))
        {
            return new FunnelCountsRecord(0, 0, 0, 0);
        }

        return new FunnelCountsRecord(
            reader.GetInt32(0),
            reader.GetInt32(1),
            reader.GetInt32(2),
            reader.GetInt32(3));
    }

    public async Task<JobStatusRecord?> GetJobStatusAsync(Guid jobId, CancellationToken ct = default)
    {
        const string sql = @"
            SELECT id, status
            FROM public.jobs
            WHERE id = @jobId
            LIMIT 1;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("jobId", jobId);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
        {
            return null;
        }

        return new JobStatusRecord(reader.GetGuid(0), reader.GetString(1));
    }

    public async Task TransitionJobWithAuditAsync(
        Guid jobId,
        string fromStatus,
        string toStatus,
        Guid adminId,
        string note,
        string auditAction,
        string auditDetailsJson,
        CancellationToken ct = default)
    {
        const string updateJobSql = @"
            UPDATE public.jobs
            SET status = @toStatus,
                updated_at = now()
            WHERE id = @jobId
            RETURNING title, customer_id, assigned_professional_id;";

        const string insertEventSql = @"
            INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
            VALUES (@jobId, @fromStatus, @toStatus, @adminId, @note, now());";

        const string insertAuditSql = @"
            INSERT INTO public.admin_actions (admin_id, action, target_type, target_id, details, created_at)
            VALUES (@adminId, @auditAction, 'job', @targetId, @details::jsonb, now());";

        const string insertNotificationSql = @"
            INSERT INTO public.notifications (user_id, type, payload, created_at)
            VALUES (@userId, @type, @payload::jsonb, now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        string jobTitle = "Job";
        Guid? customerId = null;
        Guid? assignedProfessionalId = null;

        await using (var updateCmd = new NpgsqlCommand(updateJobSql, conn, tx))
        {
            updateCmd.Parameters.AddWithValue("toStatus", toStatus);
            updateCmd.Parameters.AddWithValue("jobId", jobId);
            await using var reader = await updateCmd.ExecuteReaderAsync(ct);
            if (await reader.ReadAsync(ct))
            {
                jobTitle = reader.IsDBNull(0) ? "Job" : reader.GetString(0);
                customerId = reader.IsDBNull(1) ? null : reader.GetGuid(1);
                assignedProfessionalId = reader.IsDBNull(2) ? null : reader.GetGuid(2);
            }
        }

        await using (var eventCmd = new NpgsqlCommand(insertEventSql, conn, tx))
        {
            eventCmd.Parameters.AddWithValue("jobId", jobId);
            eventCmd.Parameters.AddWithValue("fromStatus", fromStatus);
            eventCmd.Parameters.AddWithValue("toStatus", toStatus);
            eventCmd.Parameters.AddWithValue("adminId", adminId);
            eventCmd.Parameters.AddWithValue("note", note);
            await eventCmd.ExecuteNonQueryAsync(ct);
        }

        await using (var auditCmd = new NpgsqlCommand(insertAuditSql, conn, tx))
        {
            auditCmd.Parameters.AddWithValue("adminId", adminId);
            auditCmd.Parameters.AddWithValue("auditAction", auditAction);
            auditCmd.Parameters.AddWithValue("targetId", jobId.ToString());
            auditCmd.Parameters.Add(new NpgsqlParameter("details", NpgsqlDbType.Jsonb) { Value = auditDetailsJson });
            await auditCmd.ExecuteNonQueryAsync(ct);
        }

        string notifType;
        string notifPayloadJson;
        if (string.Equals(auditAction, "job_force_cancelled", StringComparison.Ordinal))
        {
            notifType = "job_force_cancelled";
            notifPayloadJson = JsonSerializer.Serialize(new
            {
                job_id = jobId,
                title = jobTitle,
                from_status = fromStatus,
                status = toStatus,
                reason = note,
                note,
            });
        }
        else if (auditAction.StartsWith("dispute_resolved_", StringComparison.Ordinal))
        {
            notifType = "dispute_resolved";
            string outcome = auditAction["dispute_resolved_".Length..];
            notifPayloadJson = JsonSerializer.Serialize(new
            {
                job_id = jobId,
                title = jobTitle,
                from_status = fromStatus,
                status = toStatus,
                outcome,
                note,
            });
        }
        else
        {
            notifType = "job_status_changed";
            notifPayloadJson = JsonSerializer.Serialize(new
            {
                job_id = jobId,
                title = jobTitle,
                from_status = fromStatus,
                status = toStatus,
                note,
            });
        }

        if (customerId.HasValue)
        {
            await using var custNotifCmd = new NpgsqlCommand(insertNotificationSql, conn, tx);
            custNotifCmd.Parameters.AddWithValue("userId", customerId.Value);
            custNotifCmd.Parameters.AddWithValue("type", notifType);
            custNotifCmd.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = notifPayloadJson });
            await custNotifCmd.ExecuteNonQueryAsync(ct);
        }

        if (assignedProfessionalId.HasValue && assignedProfessionalId.Value != customerId)
        {
            await using var proNotifCmd = new NpgsqlCommand(insertNotificationSql, conn, tx);
            proNotifCmd.Parameters.AddWithValue("userId", assignedProfessionalId.Value);
            proNotifCmd.Parameters.AddWithValue("type", notifType);
            proNotifCmd.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = notifPayloadJson });
            await proNotifCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
    }

    public async Task<bool> IsActiveCategoryAsync(long categoryId, CancellationToken ct = default)
    {
        const string sql = @"
            SELECT EXISTS (
                SELECT 1
                FROM public.categories
                WHERE id = @categoryId
                  AND is_active = true
            );";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("categoryId", categoryId);
        object? result = await cmd.ExecuteScalarAsync(ct);
        return result is true;
    }

    public async Task<bool> AreaExistsAsync(long areaId, CancellationToken ct = default)
    {
        const string sql = @"
            SELECT EXISTS (
                SELECT 1
                FROM public.areas
                WHERE id = @areaId
            );";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("areaId", areaId);
        object? result = await cmd.ExecuteScalarAsync(ct);
        return result is true;
    }

    public async Task<long?> FindInvalidActiveCategoryAsync(IReadOnlyList<long> categoryIds, CancellationToken ct = default)
    {
        if (categoryIds.Count == 0)
        {
            return null;
        }

        const string sql = @"
            SELECT req.id
            FROM unnest(@ids::bigint[]) AS req(id)
            WHERE NOT EXISTS (
                SELECT 1
                FROM public.categories c
                WHERE c.id = req.id
                  AND c.is_active = true
            )
            LIMIT 1;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.Add(new NpgsqlParameter("ids", NpgsqlDbType.Array | NpgsqlDbType.Bigint)
        {
            Value = categoryIds as long[] ?? categoryIds.ToArray(),
        });
        object? missing = await cmd.ExecuteScalarAsync(ct);
        return missing is long id ? id : null;
    }

    public async Task<long?> FindMissingAreaAsync(IReadOnlyList<long> areaIds, CancellationToken ct = default)
    {
        if (areaIds.Count == 0)
        {
            return null;
        }

        const string sql = @"
            SELECT req.id
            FROM unnest(@ids::bigint[]) AS req(id)
            WHERE NOT EXISTS (
                SELECT 1
                FROM public.areas a
                WHERE a.id = req.id
            )
            LIMIT 1;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.Add(new NpgsqlParameter("ids", NpgsqlDbType.Array | NpgsqlDbType.Bigint)
        {
            Value = areaIds as long[] ?? areaIds.ToArray(),
        });
        object? missing = await cmd.ExecuteScalarAsync(ct);
        return missing is long id ? id : null;
    }

    public async Task<IReadOnlyList<ActiveCategoryRecord>> GetActiveCategoriesAsync(CancellationToken ct = default)
    {
        const string sql = @"
            SELECT id, name
            FROM public.categories
            WHERE is_active = true
            ORDER BY name ASC;";

        var items = new List<ActiveCategoryRecord>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        await using var reader = await cmd.ExecuteReaderAsync(ct);

        while (await reader.ReadAsync(ct))
        {
            items.Add(new ActiveCategoryRecord(reader.GetInt64(0), reader.GetString(1)));
        }

        return items;
    }

    public async Task<CustomerJobRecord?> GetCustomerJobAsync(Guid jobId, Guid customerId, CancellationToken ct = default)
    {
        const string sql = @"
            SELECT id, customer_id, title, description, category_id, area_id,
                   budget_min, budget_max, urgency, status, assigned_professional_id,
                   expires_at, created_at, updated_at, work_started_at, professional_marked_done_at,
                   approx_lat, approx_lng, target_professional_id, preferred_date
            FROM public.jobs
            WHERE id = @jobId
              AND customer_id = @customerId
            LIMIT 1;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("jobId", jobId);
        cmd.Parameters.AddWithValue("customerId", customerId);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
        {
            return null;
        }

        return ReadCustomerJobRecord(reader);
    }

    public async Task<CustomerJobRecord> CreateCustomerJobAsync(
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
        string targetStatus = publish ? JobStateMachine.Open : JobStateMachine.Draft;
        string eventNote = targetProfessionalId.HasValue
            ? (publish ? "Direct job request sent" : "Direct request saved as draft")
            : (publish ? "Job published" : "Saved as draft");

        const string insertJobSql = @"
            INSERT INTO public.jobs (
                customer_id, title, description, category_id, area_id,
                budget_min, budget_max, urgency, status, expires_at,
                approx_lat, approx_lng, target_professional_id, preferred_date,
                created_at, updated_at
            )
            VALUES (
                @customerId, @title, @description, @categoryId, @areaId,
                @budgetMin, @budgetMax, @urgency, @status, @expiresAt,
                CASE WHEN @hasLocation THEN public.round_to_grid(@lat) ELSE NULL END,
                CASE WHEN @hasLocation THEN public.round_to_grid(@lng) ELSE NULL END,
                @targetProfessionalId, @preferredDate,
                now(), now()
            )
            RETURNING id, customer_id, title, description, category_id, area_id,
                      budget_min, budget_max, urgency, status, assigned_professional_id,
                      expires_at, created_at, updated_at, work_started_at, professional_marked_done_at,
                      approx_lat, approx_lng, target_professional_id, preferred_date;";

        const string insertLocationSql = @"
            INSERT INTO public.job_locations (job_id, lat, lng, address_note, created_at, updated_at)
            VALUES (@jobId, @lat, @lng, @addressNote, now(), now());";

        const string insertEventSql = @"
            INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
            VALUES (@jobId, NULL, @toStatus, @actorId, @note, now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        CustomerJobRecord created;
        await using (var cmd = new NpgsqlCommand(insertJobSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("customerId", customerId);
            cmd.Parameters.AddWithValue("title", title);
            cmd.Parameters.AddWithValue("description", description);
            cmd.Parameters.AddWithValue("categoryId", categoryId);
            cmd.Parameters.AddWithValue("areaId", areaId);
            cmd.Parameters.AddWithValue("budgetMin", (object?)budgetMin ?? DBNull.Value);
            cmd.Parameters.AddWithValue("budgetMax", (object?)budgetMax ?? DBNull.Value);
            cmd.Parameters.AddWithValue("urgency", urgency);
            cmd.Parameters.AddWithValue("status", targetStatus);
            cmd.Parameters.AddWithValue("expiresAt", (object?)expiresAt ?? DBNull.Value);
            cmd.Parameters.AddWithValue("hasLocation", location is not null);
            cmd.Parameters.AddWithValue("lat", location is not null ? location.Lat : 0m);
            cmd.Parameters.AddWithValue("lng", location is not null ? location.Lng : 0m);
            cmd.Parameters.AddWithValue("targetProfessionalId", (object?)targetProfessionalId ?? DBNull.Value);
            cmd.Parameters.AddWithValue("preferredDate", (object?)preferredDate ?? DBNull.Value);

            await using var reader = await cmd.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            created = ReadCustomerJobRecord(reader);
        }

        await using (var batch = new NpgsqlBatch(conn, tx))
        {
            if (location is not null)
            {
                var locCmd = new NpgsqlBatchCommand(insertLocationSql);
                locCmd.Parameters.AddWithValue("jobId", created.Id);
                locCmd.Parameters.AddWithValue("lat", location.Lat);
                locCmd.Parameters.AddWithValue("lng", location.Lng);
                locCmd.Parameters.AddWithValue("addressNote", (object?)location.AddressNote ?? DBNull.Value);
                batch.BatchCommands.Add(locCmd);
            }

            var eventCmd = new NpgsqlBatchCommand(insertEventSql);
            eventCmd.Parameters.AddWithValue("jobId", created.Id);
            eventCmd.Parameters.AddWithValue("toStatus", targetStatus);
            eventCmd.Parameters.AddWithValue("actorId", customerId);
            eventCmd.Parameters.AddWithValue("note", eventNote);
            batch.BatchCommands.Add(eventCmd);

            if (images is not null && images.Count > 0)
            {
                const string updateImagesSql = @"
                    UPDATE public.jobs
                    SET images = @images::jsonb
                    WHERE id = @jobId
                      AND customer_id = @customerId;";
                var imgCmd = new NpgsqlBatchCommand(updateImagesSql);
                imgCmd.Parameters.AddWithValue("jobId", created.Id);
                imgCmd.Parameters.AddWithValue("customerId", customerId);
                imgCmd.Parameters.AddWithValue("images", JsonSerializer.Serialize(images, WebJsonOptions));
                batch.BatchCommands.Add(imgCmd);
                created = created with { Images = images };
            }

            await batch.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return created;
    }

    public async Task<bool> DeleteCustomerJobAsync(
        Guid jobId,
        Guid customerId,
        CancellationToken ct = default)
    {
        const string sql = @"
            DELETE FROM public.jobs
            WHERE id = @jobId
              AND customer_id = @customerId
              AND status IN ('Draft', 'Open', 'Offers received', 'Cancelled', 'Expired');";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("jobId", jobId);
        cmd.Parameters.AddWithValue("customerId", customerId);
        var affected = await cmd.ExecuteNonQueryAsync(ct);
        return affected > 0;
    }

    public async Task<CustomerJobRecord> UpdateDraftJobAsync(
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
        const string updateSql = @"
            UPDATE public.jobs
            SET title = @title,
                description = @description,
                category_id = @categoryId,
                area_id = @areaId,
                budget_min = @budgetMin,
                budget_max = @budgetMax,
                urgency = @urgency,
                approx_lat = CASE
                    WHEN @hasLocation THEN public.round_to_grid(@lat)
                    WHEN @clearLocation THEN NULL
                    ELSE approx_lat
                END,
                approx_lng = CASE
                    WHEN @hasLocation THEN public.round_to_grid(@lng)
                    WHEN @clearLocation THEN NULL
                    ELSE approx_lng
                END,
                updated_at = now()
            WHERE id = @jobId
              AND customer_id = @customerId
              AND status IN ('Draft', 'Open', 'Offers received')
            RETURNING id, customer_id, title, description, category_id, area_id,
                      budget_min, budget_max, urgency, status, assigned_professional_id,
                      expires_at, created_at, updated_at, work_started_at, professional_marked_done_at,
                      approx_lat, approx_lng;";

        const string upsertLocationSql = @"
            INSERT INTO public.job_locations (job_id, lat, lng, address_note, created_at, updated_at)
            VALUES (@jobId, @lat, @lng, @addressNote, now(), now())
            ON CONFLICT (job_id) DO UPDATE
            SET lat = EXCLUDED.lat,
                lng = EXCLUDED.lng,
                address_note = EXCLUDED.address_note,
                updated_at = now();";

        const string deleteLocationSql = @"
            DELETE FROM public.job_locations
            WHERE job_id = @jobId;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        CustomerJobRecord updated;
        await using (var cmd = new NpgsqlCommand(updateSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("jobId", jobId);
            cmd.Parameters.AddWithValue("customerId", customerId);
            cmd.Parameters.AddWithValue("title", title);
            cmd.Parameters.AddWithValue("description", description);
            cmd.Parameters.AddWithValue("categoryId", categoryId);
            cmd.Parameters.AddWithValue("areaId", areaId);
            cmd.Parameters.AddWithValue("budgetMin", (object?)budgetMin ?? DBNull.Value);
            cmd.Parameters.AddWithValue("budgetMax", (object?)budgetMax ?? DBNull.Value);
            cmd.Parameters.AddWithValue("urgency", urgency);
            cmd.Parameters.AddWithValue("hasLocation", location is not null);
            cmd.Parameters.AddWithValue("clearLocation", clearLocation);
            cmd.Parameters.AddWithValue("lat", location is not null ? location.Lat : 0m);
            cmd.Parameters.AddWithValue("lng", location is not null ? location.Lng : 0m);

            await using var reader = await cmd.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            updated = ReadCustomerJobRecord(reader);
        }

        if (location is not null || clearLocation || images is not null)
        {
            await using var batch = new NpgsqlBatch(conn, tx);
            if (location is not null)
            {
                var locCmd = new NpgsqlBatchCommand(upsertLocationSql);
                locCmd.Parameters.AddWithValue("jobId", jobId);
                locCmd.Parameters.AddWithValue("lat", location.Lat);
                locCmd.Parameters.AddWithValue("lng", location.Lng);
                locCmd.Parameters.AddWithValue("addressNote", (object?)location.AddressNote ?? DBNull.Value);
                batch.BatchCommands.Add(locCmd);
            }
            else if (clearLocation)
            {
                var delCmd = new NpgsqlBatchCommand(deleteLocationSql);
                delCmd.Parameters.AddWithValue("jobId", jobId);
                batch.BatchCommands.Add(delCmd);
            }

            if (images is not null)
            {
                const string updateImagesSql = @"
                    UPDATE public.jobs
                    SET images = @images::jsonb
                    WHERE id = @jobId
                      AND customer_id = @customerId;";
                var imgCmd = new NpgsqlBatchCommand(updateImagesSql);
                imgCmd.Parameters.AddWithValue("jobId", jobId);
                imgCmd.Parameters.AddWithValue("customerId", customerId);
                imgCmd.Parameters.AddWithValue("images", JsonSerializer.Serialize(images, WebJsonOptions));
                batch.BatchCommands.Add(imgCmd);
                updated = updated with { Images = images };
            }

            await batch.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return updated;
    }

    public async Task<CustomerJobRecord> PublishCustomerJobAsync(
        Guid jobId,
        Guid customerId,
        DateTimeOffset expiresAt,
        CancellationToken ct = default)
    {
        const string updateSql = @"
            UPDATE public.jobs
            SET status = 'Open',
                expires_at = @expiresAt,
                updated_at = now()
            WHERE id = @jobId
              AND customer_id = @customerId
            RETURNING id, customer_id, title, description, category_id, area_id,
                      budget_min, budget_max, urgency, status, assigned_professional_id,
                      expires_at, created_at, updated_at, work_started_at, professional_marked_done_at,
                      approx_lat, approx_lng;";

        const string insertEventSql = @"
            INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
            VALUES (@jobId, 'Draft', 'Open', @actorId, 'Job published', now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        CustomerJobRecord updated;
        await using (var cmd = new NpgsqlCommand(updateSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("jobId", jobId);
            cmd.Parameters.AddWithValue("customerId", customerId);
            cmd.Parameters.AddWithValue("expiresAt", expiresAt);
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            updated = ReadCustomerJobRecord(reader);
        }

        await using (var eventCmd = new NpgsqlCommand(insertEventSql, conn, tx))
        {
            eventCmd.Parameters.AddWithValue("jobId", jobId);
            eventCmd.Parameters.AddWithValue("actorId", customerId);
            await eventCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return updated;
    }

    public async Task<CustomerJobRecord> CancelCustomerJobAsync(
        Guid jobId,
        Guid customerId,
        string fromStatus,
        Guid? assignedProfessionalId,
        string jobTitle,
        string? reason,
        CancellationToken ct = default)
    {
        const string rejectOffersSql = @"
            UPDATE public.offers
            SET status = 'rejected',
                updated_at = now()
            WHERE job_id = @jobId
              AND status = 'pending';";

        const string updateJobSql = @"
            UPDATE public.jobs
            SET status = 'Cancelled',
                updated_at = now()
            WHERE id = @jobId
              AND customer_id = @customerId
            RETURNING id, customer_id, title, description, category_id, area_id,
                      budget_min, budget_max, urgency, status, assigned_professional_id,
                      expires_at, created_at, updated_at, work_started_at, professional_marked_done_at,
                      approx_lat, approx_lng;";

        const string insertEventSql = @"
            INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
            VALUES (@jobId, @fromStatus, 'Cancelled', @actorId, @note, now());";

        const string insertNotificationSql = @"
            INSERT INTO public.notifications (user_id, type, payload, created_at)
            VALUES (@userId, 'job_status_changed', @payload::jsonb, now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        await using (var rejectCmd = new NpgsqlCommand(rejectOffersSql, conn, tx))
        {
            rejectCmd.Parameters.AddWithValue("jobId", jobId);
            await rejectCmd.ExecuteNonQueryAsync(ct);
        }

        CustomerJobRecord updated;
        await using (var jobCmd = new NpgsqlCommand(updateJobSql, conn, tx))
        {
            jobCmd.Parameters.AddWithValue("jobId", jobId);
            jobCmd.Parameters.AddWithValue("customerId", customerId);
            await using var reader = await jobCmd.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            updated = ReadCustomerJobRecord(reader);
        }

        await using (var eventCmd = new NpgsqlCommand(insertEventSql, conn, tx))
        {
            eventCmd.Parameters.AddWithValue("jobId", jobId);
            eventCmd.Parameters.AddWithValue("fromStatus", fromStatus);
            eventCmd.Parameters.AddWithValue("actorId", customerId);
            eventCmd.Parameters.AddWithValue("note", (object?)reason ?? DBNull.Value);
            await eventCmd.ExecuteNonQueryAsync(ct);
        }

        if (assignedProfessionalId.HasValue)
        {
            string payloadJson = JsonSerializer.Serialize(new
            {
                job_id = jobId,
                title = jobTitle,
                status = JobStateMachine.Cancelled,
            });

            await using var notifCmd = new NpgsqlCommand(insertNotificationSql, conn, tx);
            notifCmd.Parameters.AddWithValue("userId", assignedProfessionalId.Value);
            notifCmd.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = payloadJson });
            await notifCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return updated;
    }

    public async Task<JobOfferRecord?> GetJobOfferAsync(Guid jobId, Guid offerId, CancellationToken ct = default)
    {
        const string sql = @"
            SELECT id, job_id, professional_id, status, price, COALESCE(inspection_fee, 0), eta_minutes
            FROM public.offers
            WHERE id = @offerId
              AND job_id = @jobId
            LIMIT 1;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("offerId", offerId);
        cmd.Parameters.AddWithValue("jobId", jobId);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
        {
            return null;
        }

        return new JobOfferRecord(
            reader.GetGuid(0),
            reader.GetGuid(1),
            reader.GetGuid(2),
            reader.GetString(3),
            reader.GetDecimal(4),
            reader.GetDecimal(5),
            reader.GetInt32(6));
    }

    public async Task<AcceptOfferResult> AcceptOfferAsync(
        Guid jobId,
        Guid customerId,
        string fromStatus,
        string jobTitle,
        Guid offerId,
        Guid professionalId,
        CancellationToken ct = default)
    {
        const string acceptOfferSql = @"
            UPDATE public.offers
            SET status = 'accepted',
                updated_at = now()
            WHERE id = @offerId
              AND job_id = @jobId;";

        const string rejectOthersSql = @"
            UPDATE public.offers
            SET status = 'rejected',
                updated_at = now()
            WHERE job_id = @jobId
              AND id <> @offerId
              AND status = 'pending'
            RETURNING professional_id;";

        const string updateJobSql = @"
            UPDATE public.jobs
            SET status = 'Assigned',
                assigned_professional_id = @professionalId,
                updated_at = now()
            WHERE id = @jobId
              AND customer_id = @customerId
            RETURNING updated_at;";

        const string upsertConversationSql = @"
            INSERT INTO public.conversations (job_id, customer_id, professional_id, created_at)
            VALUES (@jobId, @customerId, @professionalId, now())
            ON CONFLICT (job_id) DO UPDATE
            SET professional_id = EXCLUDED.professional_id
            RETURNING id;";

        const string insertEventSql = @"
            INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
            VALUES (@jobId, @fromStatus, 'Assigned', @actorId, 'Offer accepted by customer', now());";

        const string insertNotificationSql = @"
            INSERT INTO public.notifications (user_id, type, payload, created_at)
            VALUES (@userId, @type, @payload::jsonb, now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        string acceptedPayload = JsonSerializer.Serialize(new
        {
            job_id = jobId,
            offer_id = offerId,
            title = jobTitle,
            status = JobStateMachine.Assigned,
        });

        var rejectedPros = new List<Guid>();
        DateTimeOffset updatedAt = DateTimeOffset.UtcNow;
        Guid conversationId = Guid.Empty;

        await using (var batch = new NpgsqlBatch(conn, tx))
        {
            var acceptCmd = new NpgsqlBatchCommand(acceptOfferSql);
            acceptCmd.Parameters.AddWithValue("offerId", offerId);
            acceptCmd.Parameters.AddWithValue("jobId", jobId);
            batch.BatchCommands.Add(acceptCmd);

            var rejectCmd = new NpgsqlBatchCommand(rejectOthersSql);
            rejectCmd.Parameters.AddWithValue("jobId", jobId);
            rejectCmd.Parameters.AddWithValue("offerId", offerId);
            batch.BatchCommands.Add(rejectCmd);

            var jobCmd = new NpgsqlBatchCommand(updateJobSql);
            jobCmd.Parameters.AddWithValue("jobId", jobId);
            jobCmd.Parameters.AddWithValue("customerId", customerId);
            jobCmd.Parameters.AddWithValue("professionalId", professionalId);
            batch.BatchCommands.Add(jobCmd);

            var convCmd = new NpgsqlBatchCommand(upsertConversationSql);
            convCmd.Parameters.AddWithValue("jobId", jobId);
            convCmd.Parameters.AddWithValue("customerId", customerId);
            convCmd.Parameters.AddWithValue("professionalId", professionalId);
            batch.BatchCommands.Add(convCmd);

            var eventCmd = new NpgsqlBatchCommand(insertEventSql);
            eventCmd.Parameters.AddWithValue("jobId", jobId);
            eventCmd.Parameters.AddWithValue("fromStatus", fromStatus);
            eventCmd.Parameters.AddWithValue("actorId", customerId);
            batch.BatchCommands.Add(eventCmd);

            var notifCmd = new NpgsqlBatchCommand(insertNotificationSql);
            notifCmd.Parameters.AddWithValue("userId", professionalId);
            notifCmd.Parameters.AddWithValue("type", "offer_accepted");
            notifCmd.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = acceptedPayload });
            batch.BatchCommands.Add(notifCmd);

            await using var reader = await batch.ExecuteReaderAsync(ct);
            // Result set 1: rejectOthersSql (acceptOfferSql has no result set)
            while (await reader.ReadAsync(ct))
            {
                rejectedPros.Add(reader.GetGuid(0));
            }
            // Result set 2: updateJobSql RETURNING updated_at
            if (await reader.NextResultAsync(ct) && await reader.ReadAsync(ct) && !reader.IsDBNull(0))
            {
                updatedAt = reader.GetFieldValue<DateTimeOffset>(0);
            }
            // Result set 3: upsertConversationSql RETURNING id
            if (await reader.NextResultAsync(ct) && await reader.ReadAsync(ct) && !reader.IsDBNull(0))
            {
                conversationId = reader.GetGuid(0);
            }
        }

        if (rejectedPros.Count > 0)
        {
            const string insertRejectedBatchSql = @"
                INSERT INTO public.notifications (user_id, type, payload, created_at)
                SELECT u, 'job_status_changed', @payload::jsonb, now()
                FROM unnest(@userIds::uuid[]) AS u;";

            string rejectedPayload = JsonSerializer.Serialize(new
            {
                job_id = jobId,
                title = jobTitle,
                status = "Offer not selected",
            });

            await using var rejNotifCmd = new NpgsqlCommand(insertRejectedBatchSql, conn, tx);
            rejNotifCmd.Parameters.Add(new NpgsqlParameter("userIds", NpgsqlDbType.Array | NpgsqlDbType.Uuid)
            {
                Value = rejectedPros.ToArray(),
            });
            rejNotifCmd.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = rejectedPayload });
            await rejNotifCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);

        return new AcceptOfferResult(
            jobId,
            fromStatus,
            JobStateMachine.Assigned,
            offerId,
            professionalId,
            conversationId,
            rejectedPros,
            updatedAt);
    }

    public async Task<CustomerJobRecord> CompleteCustomerJobAsync(
        Guid jobId,
        Guid customerId,
        Guid? assignedProfessionalId,
        string jobTitle,
        CancellationToken ct = default)
    {
        const string updateJobSql = @"
            UPDATE public.jobs
            SET status = 'Completed',
                updated_at = now()
            WHERE id = @jobId
              AND customer_id = @customerId
            RETURNING id, customer_id, title, description, category_id, area_id,
                      budget_min, budget_max, urgency, status, assigned_professional_id,
                      expires_at, created_at, updated_at, work_started_at, professional_marked_done_at,
                      approx_lat, approx_lng;";

        const string insertEventSql = @"
            INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
            VALUES (@jobId, 'In progress', 'Completed', @actorId, 'Customer confirmed job completion', now());";

        const string insertNotificationSql = @"
            INSERT INTO public.notifications (user_id, type, payload, created_at)
            VALUES (@userId, 'job_status_changed', @payload::jsonb, now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        CustomerJobRecord updated;
        await using (var cmd = new NpgsqlCommand(updateJobSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("jobId", jobId);
            cmd.Parameters.AddWithValue("customerId", customerId);
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            updated = ReadCustomerJobRecord(reader);
        }

        await using (var eventCmd = new NpgsqlCommand(insertEventSql, conn, tx))
        {
            eventCmd.Parameters.AddWithValue("jobId", jobId);
            eventCmd.Parameters.AddWithValue("actorId", customerId);
            await eventCmd.ExecuteNonQueryAsync(ct);
        }

        if (assignedProfessionalId.HasValue)
        {
            string payloadJson = JsonSerializer.Serialize(new
            {
                job_id = jobId,
                title = jobTitle,
                status = JobStateMachine.Completed,
            });

            await using var notifCmd = new NpgsqlCommand(insertNotificationSql, conn, tx);
            notifCmd.Parameters.AddWithValue("userId", assignedProfessionalId.Value);
            notifCmd.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = payloadJson });
            await notifCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return updated;
    }

    public async Task<CustomerJobRecord> DisputeCustomerJobAsync(
        Guid jobId,
        Guid customerId,
        string fromStatus,
        Guid? assignedProfessionalId,
        string jobTitle,
        string reason,
        CancellationToken ct = default)
    {
        const string updateJobSql = @"
            UPDATE public.jobs
            SET status = 'Disputed',
                updated_at = now()
            WHERE id = @jobId
              AND customer_id = @customerId
            RETURNING id, customer_id, title, description, category_id, area_id,
                      budget_min, budget_max, urgency, status, assigned_professional_id,
                      expires_at, created_at, updated_at, work_started_at, professional_marked_done_at,
                      approx_lat, approx_lng;";

        const string insertEventSql = @"
            INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
            VALUES (@jobId, @fromStatus, 'Disputed', @actorId, @note, now());";

        const string insertNotificationSql = @"
            INSERT INTO public.notifications (user_id, type, payload, created_at)
            VALUES (@userId, 'job_status_changed', @payload::jsonb, now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        CustomerJobRecord updated;
        await using (var cmd = new NpgsqlCommand(updateJobSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("jobId", jobId);
            cmd.Parameters.AddWithValue("customerId", customerId);
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            updated = ReadCustomerJobRecord(reader);
        }

        await using (var eventCmd = new NpgsqlCommand(insertEventSql, conn, tx))
        {
            eventCmd.Parameters.AddWithValue("jobId", jobId);
            eventCmd.Parameters.AddWithValue("fromStatus", fromStatus);
            eventCmd.Parameters.AddWithValue("actorId", customerId);
            eventCmd.Parameters.AddWithValue("note", reason);
            await eventCmd.ExecuteNonQueryAsync(ct);
        }

        if (assignedProfessionalId.HasValue)
        {
            string payloadJson = JsonSerializer.Serialize(new
            {
                job_id = jobId,
                title = jobTitle,
                status = JobStateMachine.Disputed,
            });

            await using var notifCmd = new NpgsqlCommand(insertNotificationSql, conn, tx);
            notifCmd.Parameters.AddWithValue("userId", assignedProfessionalId.Value);
            notifCmd.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = payloadJson });
            await notifCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return updated;
    }

    public async Task<bool> HasReviewForJobAsync(Guid jobId, CancellationToken ct = default)
    {
        const string sql = @"
            SELECT EXISTS (
                SELECT 1
                FROM public.reviews
                WHERE job_id = @jobId
            );";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("jobId", jobId);
        object? scalar = await cmd.ExecuteScalarAsync(ct);
        return scalar is true;
    }

    public async Task<ReviewRecord> CreateReviewAsync(
        Guid jobId,
        Guid reviewerId,
        Guid professionalId,
        int rating,
        string? comment,
        CancellationToken ct = default)
    {
        const string insertSql = @"
            INSERT INTO public.reviews (job_id, reviewer_id, professional_id, rating, comment, created_at)
            VALUES (@jobId, @reviewerId, @professionalId, @rating, @comment, now())
            RETURNING id, job_id, reviewer_id, professional_id, rating, comment, created_at;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);

        await using var cmd = new NpgsqlCommand(insertSql, conn);
        cmd.Parameters.AddWithValue("jobId", jobId);
        cmd.Parameters.AddWithValue("reviewerId", reviewerId);
        cmd.Parameters.AddWithValue("professionalId", professionalId);
        cmd.Parameters.AddWithValue("rating", rating);
        cmd.Parameters.AddWithValue("comment", (object?)comment ?? DBNull.Value);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        await reader.ReadAsync(ct);
        return new ReviewRecord(
            reader.GetGuid(0),
            reader.GetGuid(1),
            reader.GetGuid(2),
            reader.GetGuid(3),
            reader.GetInt32(4),
            reader.IsDBNull(5) ? null : reader.GetString(5),
            reader.GetFieldValue<DateTimeOffset>(6));
    }

    public async Task<IReadOnlyList<Guid>> FindMatchingProfessionalsAsync(
        long categoryId,
        long areaId,
        Guid excludeCustomerId,
        int limit,
        CancellationToken ct = default)
    {
        int safeLimit = limit < 1 ? 5 : (limit > 100 ? 100 : limit);
        const string sql = @"
            SELECT pp.profile_id
            FROM public.professional_profiles pp
            JOIN public.profiles p ON p.id = pp.profile_id
            WHERE pp.status = 'approved'
              AND COALESCE(pp.availability, 'available') <> 'offline'
              AND COALESCE(p.is_suspended, false) = false
              AND pp.profile_id <> @excludeCustomerId
              AND (
                  EXISTS (
                      SELECT 1
                      FROM public.professional_skills ps
                      WHERE ps.professional_id = pp.profile_id
                        AND ps.category_id = @categoryId
                  )
                  OR COALESCE(pp.notification_preference, 'matching_only') = 'all_jobs'
              )
            ORDER BY
                CASE
                    WHEN EXISTS (
                        SELECT 1
                        FROM public.professional_areas pa
                        WHERE pa.professional_id = pp.profile_id
                          AND pa.area_id = @areaId
                    ) THEN 0
                    ELSE 1
                END,
                CASE WHEN COALESCE(pp.availability, 'available') = 'available' THEN 0 ELSE 1 END,
                COALESCE(pp.avg_rating_bayes, 0) DESC,
                pp.applied_at ASC
            LIMIT @limit;";

        var ids = new List<Guid>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("categoryId", categoryId);
        cmd.Parameters.AddWithValue("areaId", areaId);
        cmd.Parameters.AddWithValue("excludeCustomerId", excludeCustomerId);
        cmd.Parameters.AddWithValue("limit", safeLimit);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            ids.Add(reader.GetGuid(0));
        }

        return ids;
    }

    public async Task InsertJobMatchNotificationsAsync(
        Guid jobId,
        string jobTitle,
        string urgency,
        IReadOnlyList<Guid> professionalIds,
        CancellationToken ct = default)
    {
        if (professionalIds.Count == 0)
        {
            return;
        }

        const string insertBatchSql = @"
            WITH meta AS (
                SELECT c.name AS category_name, a.name AS area_name
                FROM public.jobs j
                LEFT JOIN public.categories c ON c.id = j.category_id
                LEFT JOIN public.areas a ON a.id = j.area_id
                WHERE j.id = @jobId
                LIMIT 1
            ),
            payload_doc AS (
                SELECT jsonb_build_object(
                    'job_id', @jobIdText,
                    'title', @jobTitle,
                    'urgency', @urgency,
                    'category_name', (SELECT category_name FROM meta),
                    'area_name', (SELECT area_name FROM meta)
                ) AS payload
            )
            INSERT INTO public.notifications (user_id, type, payload, created_at)
            SELECT u, 'new_job_match', p.payload, now()
            FROM unnest(@userIds::uuid[]) AS u
            CROSS JOIN payload_doc p
            WHERE NOT EXISTS (
                SELECT 1
                FROM public.notifications n
                WHERE n.user_id = u
                  AND n.type = 'new_job_match'
                  AND n.payload->>'job_id' = @jobIdText
            );";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);

        string jobIdText = jobId.ToString();
        await using var cmd = new NpgsqlCommand(insertBatchSql, conn);
        cmd.Parameters.AddWithValue("jobId", jobId);
        cmd.Parameters.AddWithValue("jobIdText", jobIdText);
        cmd.Parameters.AddWithValue("jobTitle", jobTitle);
        cmd.Parameters.AddWithValue("urgency", urgency);
        cmd.Parameters.Add(new NpgsqlParameter("userIds", NpgsqlDbType.Array | NpgsqlDbType.Uuid)
        {
            Value = professionalIds as Guid[] ?? professionalIds.ToArray(),
        });
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task<CustomerJobRecord?> GetJobByIdAsync(Guid jobId, CancellationToken ct = default)
    {
        const string sql = @"
            SELECT id, customer_id, title, description, category_id, area_id,
                   budget_min, budget_max, urgency, status, assigned_professional_id,
                   expires_at, created_at, updated_at, work_started_at, professional_marked_done_at,
                   approx_lat, approx_lng, target_professional_id, preferred_date
            FROM public.jobs
            WHERE id = @jobId
            LIMIT 1;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("jobId", jobId);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
        {
            return null;
        }

        return ReadCustomerJobRecord(reader);
    }

    public async Task<CustomerJobRecord?> GetAssignedProfessionalJobAsync(
        Guid jobId,
        Guid professionalId,
        CancellationToken ct = default)
    {
        const string sql = @"
            SELECT id, customer_id, title, description, category_id, area_id,
                   budget_min, budget_max, urgency, status, assigned_professional_id,
                   expires_at, created_at, updated_at, work_started_at, professional_marked_done_at
            FROM public.jobs
            WHERE id = @jobId
              AND assigned_professional_id = @professionalId
            LIMIT 1;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("jobId", jobId);
        cmd.Parameters.AddWithValue("professionalId", professionalId);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
        {
            return null;
        }

        return ReadCustomerJobRecord(reader);
    }

    public async Task<bool> ProfessionalHasCategorySkillAsync(
        Guid professionalId,
        long categoryId,
        CancellationToken ct = default)
    {
        const string sql = @"
            SELECT EXISTS (
                SELECT 1
                FROM public.professional_skills
                WHERE professional_id = @professionalId
                  AND category_id = @categoryId
            );";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("professionalId", professionalId);
        cmd.Parameters.AddWithValue("categoryId", categoryId);
        object? result = await cmd.ExecuteScalarAsync(ct);
        return result is true;
    }

    public async Task<ProfessionalOfferRecord?> GetProfessionalOfferForJobAsync(
        Guid jobId,
        Guid professionalId,
        CancellationToken ct = default)
    {
        const string sql = @"
            SELECT o.id, o.job_id, o.professional_id, o.price, COALESCE(o.inspection_fee, 0),
                   COALESCE(o.eta_minutes, 0), o.message, o.status,
                   j.status, j.expires_at, j.customer_id, j.title,
                   o.created_at, o.updated_at
            FROM public.offers o
            JOIN public.jobs j ON j.id = o.job_id
            WHERE o.job_id = @jobId
              AND o.professional_id = @professionalId
            LIMIT 1;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("jobId", jobId);
        cmd.Parameters.AddWithValue("professionalId", professionalId);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
        {
            return null;
        }

        return ReadProfessionalOfferRecord(reader);
    }

    public async Task<ProfessionalOfferRecord?> GetProfessionalOfferByIdAsync(
        Guid offerId,
        Guid professionalId,
        CancellationToken ct = default)
    {
        const string sql = @"
            SELECT o.id, o.job_id, o.professional_id, o.price, COALESCE(o.inspection_fee, 0),
                   COALESCE(o.eta_minutes, 0), o.message, o.status,
                   j.status, j.expires_at, j.customer_id, j.title,
                   o.created_at, o.updated_at
            FROM public.offers o
            JOIN public.jobs j ON j.id = o.job_id
            WHERE o.id = @offerId
              AND o.professional_id = @professionalId
            LIMIT 1;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("offerId", offerId);
        cmd.Parameters.AddWithValue("professionalId", professionalId);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
        {
            return null;
        }

        return ReadProfessionalOfferRecord(reader);
    }

    public async Task<ProfessionalOfferRecord> CreateProfessionalOfferAsync(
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
        const string insertOfferSql = @"
            INSERT INTO public.offers (
                job_id, professional_id, price, inspection_fee, eta_minutes, message, status, created_at, updated_at
            )
            VALUES (
                @jobId, @professionalId, @price, @inspectionFee, @etaMinutes, @message, 'pending', now(), now()
            )
            RETURNING id, created_at, updated_at;";

        const string updateJobSql = @"
            UPDATE public.jobs
            SET status = @targetJobStatus,
                updated_at = now()
            WHERE id = @jobId;";

        const string insertEventSql = @"
            INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
            VALUES (@jobId, @fromStatus, @toStatus, @actorId, @note, now());";

        const string insertNotificationSql = @"
            INSERT INTO public.notifications (user_id, type, payload, created_at)
            VALUES (@userId, 'offer_received', @payload::jsonb, now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        Guid offerId;
        DateTimeOffset createdAt;
        DateTimeOffset updatedAt;

        await using (var cmd = new NpgsqlCommand(insertOfferSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("jobId", jobId);
            cmd.Parameters.AddWithValue("professionalId", professionalId);
            cmd.Parameters.AddWithValue("price", price);
            cmd.Parameters.AddWithValue("inspectionFee", inspectionFee);
            cmd.Parameters.AddWithValue("etaMinutes", etaMinutes);
            cmd.Parameters.AddWithValue("message", (object?)message ?? DBNull.Value);

            await using var reader = await cmd.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            offerId = reader.GetGuid(0);
            createdAt = reader.GetFieldValue<DateTimeOffset>(1);
            updatedAt = reader.GetFieldValue<DateTimeOffset>(2);
        }

        if (!string.Equals(currentJobStatus, targetJobStatus, StringComparison.Ordinal))
        {
            await using var jobCmd = new NpgsqlCommand(updateJobSql, conn, tx);
            jobCmd.Parameters.AddWithValue("targetJobStatus", targetJobStatus);
            jobCmd.Parameters.AddWithValue("jobId", jobId);
            await jobCmd.ExecuteNonQueryAsync(ct);
        }

        string eventNote = string.Equals(currentJobStatus, JobStateMachine.Open, StringComparison.Ordinal)
            ? "First offer submitted by professional"
            : "Offer submitted by professional";

        await using (var eventCmd = new NpgsqlCommand(insertEventSql, conn, tx))
        {
            eventCmd.Parameters.AddWithValue("jobId", jobId);
            eventCmd.Parameters.AddWithValue("fromStatus", currentJobStatus);
            eventCmd.Parameters.AddWithValue("toStatus", targetJobStatus);
            eventCmd.Parameters.AddWithValue("actorId", professionalId);
            eventCmd.Parameters.AddWithValue("note", eventNote);
            await eventCmd.ExecuteNonQueryAsync(ct);
        }

        string payloadJson = JsonSerializer.Serialize(new
        {
            job_id = jobId,
            offer_id = offerId,
            professional_name = professionalName,
            title = jobTitle,
            price,
        });

        await using (var notifCmd = new NpgsqlCommand(insertNotificationSql, conn, tx))
        {
            notifCmd.Parameters.AddWithValue("userId", customerId);
            notifCmd.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = payloadJson });
            await notifCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);

        return new ProfessionalOfferRecord(
            offerId,
            jobId,
            professionalId,
            price,
            inspectionFee,
            etaMinutes,
            message,
            "pending",
            targetJobStatus,
            null,
            customerId,
            jobTitle,
            createdAt,
            updatedAt);
    }

    public async Task<ProfessionalOfferRecord> UpdateProfessionalOfferAsync(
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
        const string updateSql = @"
            UPDATE public.offers
            SET price = @price,
                inspection_fee = @inspectionFee,
                eta_minutes = @etaMinutes,
                message = @message,
                updated_at = now()
            WHERE id = @offerId
              AND professional_id = @professionalId
            RETURNING created_at, updated_at;";

        const string insertEventSql = @"
            INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
            VALUES (@jobId, @fromStatus, @toStatus, @actorId, 'Offer updated by professional', now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        DateTimeOffset createdAt;
        DateTimeOffset updatedAt;

        await using (var cmd = new NpgsqlCommand(updateSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("offerId", offerId);
            cmd.Parameters.AddWithValue("professionalId", professionalId);
            cmd.Parameters.AddWithValue("price", price);
            cmd.Parameters.AddWithValue("inspectionFee", inspectionFee);
            cmd.Parameters.AddWithValue("etaMinutes", etaMinutes);
            cmd.Parameters.AddWithValue("message", (object?)message ?? DBNull.Value);

            await using var reader = await cmd.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            createdAt = reader.GetFieldValue<DateTimeOffset>(0);
            updatedAt = reader.GetFieldValue<DateTimeOffset>(1);
        }

        await using (var eventCmd = new NpgsqlCommand(insertEventSql, conn, tx))
        {
            eventCmd.Parameters.AddWithValue("jobId", jobId);
            eventCmd.Parameters.AddWithValue("fromStatus", currentJobStatus);
            eventCmd.Parameters.AddWithValue("toStatus", currentJobStatus);
            eventCmd.Parameters.AddWithValue("actorId", professionalId);
            await eventCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);

        return new ProfessionalOfferRecord(
            offerId,
            jobId,
            professionalId,
            price,
            inspectionFee,
            etaMinutes,
            message,
            "pending",
            currentJobStatus,
            null,
            Guid.Empty,
            string.Empty,
            createdAt,
            updatedAt);
    }

    public async Task<ProfessionalOfferRecord> WithdrawProfessionalOfferAsync(
        Guid offerId,
        Guid jobId,
        Guid professionalId,
        string currentJobStatus,
        CancellationToken ct = default)
    {
        const string updateSql = @"
            UPDATE public.offers
            SET status = 'withdrawn',
                updated_at = now()
            WHERE id = @offerId
              AND professional_id = @professionalId
            RETURNING price, COALESCE(inspection_fee, 0), COALESCE(eta_minutes, 0), message, created_at, updated_at;";

        const string insertEventSql = @"
            INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
            VALUES (@jobId, @fromStatus, @toStatus, @actorId, 'Offer withdrawn by professional', now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        decimal price;
        decimal fee;
        int eta;
        string? message;
        DateTimeOffset createdAt;
        DateTimeOffset updatedAt;

        await using (var cmd = new NpgsqlCommand(updateSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("offerId", offerId);
            cmd.Parameters.AddWithValue("professionalId", professionalId);

            await using var reader = await cmd.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            price = reader.GetDecimal(0);
            fee = reader.GetDecimal(1);
            eta = reader.GetInt32(2);
            message = reader.IsDBNull(3) ? null : reader.GetString(3);
            createdAt = reader.GetFieldValue<DateTimeOffset>(4);
            updatedAt = reader.GetFieldValue<DateTimeOffset>(5);
        }

        await using (var eventCmd = new NpgsqlCommand(insertEventSql, conn, tx))
        {
            eventCmd.Parameters.AddWithValue("jobId", jobId);
            eventCmd.Parameters.AddWithValue("fromStatus", currentJobStatus);
            eventCmd.Parameters.AddWithValue("toStatus", currentJobStatus);
            eventCmd.Parameters.AddWithValue("actorId", professionalId);
            await eventCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);

        return new ProfessionalOfferRecord(
            offerId,
            jobId,
            professionalId,
            price,
            fee,
            eta,
            message,
            "withdrawn",
            currentJobStatus,
            null,
            Guid.Empty,
            string.Empty,
            createdAt,
            updatedAt);
    }

    public async Task<CustomerJobRecord> StartProfessionalJobAsync(
        Guid jobId,
        Guid professionalId,
        Guid customerId,
        string jobTitle,
        CancellationToken ct = default)
    {
        const string updateJobSql = @"
            UPDATE public.jobs
            SET status = 'In progress',
                work_started_at = COALESCE(work_started_at, now()),
                updated_at = now()
            WHERE id = @jobId
              AND assigned_professional_id = @professionalId
            RETURNING id, customer_id, title, description, category_id, area_id,
                      budget_min, budget_max, urgency, status, assigned_professional_id,
                      expires_at, created_at, updated_at, work_started_at, professional_marked_done_at;";

        const string insertEventSql = @"
            INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
            VALUES (@jobId, 'Assigned', 'In progress', @actorId, 'Professional started work', now());";

        const string insertNotificationSql = @"
            INSERT INTO public.notifications (user_id, type, payload, created_at)
            VALUES (@userId, 'job_started', @payload::jsonb, now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        CustomerJobRecord updated;
        await using (var cmd = new NpgsqlCommand(updateJobSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("jobId", jobId);
            cmd.Parameters.AddWithValue("professionalId", professionalId);
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            updated = ReadCustomerJobRecord(reader);
        }

        await using (var eventCmd = new NpgsqlCommand(insertEventSql, conn, tx))
        {
            eventCmd.Parameters.AddWithValue("jobId", jobId);
            eventCmd.Parameters.AddWithValue("actorId", professionalId);
            await eventCmd.ExecuteNonQueryAsync(ct);
        }

        string payloadJson = JsonSerializer.Serialize(new
        {
            job_id = jobId,
            title = jobTitle,
            status = JobStateMachine.InProgress,
        });

        await using (var notifCmd = new NpgsqlCommand(insertNotificationSql, conn, tx))
        {
            notifCmd.Parameters.AddWithValue("userId", customerId);
            notifCmd.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = payloadJson });
            await notifCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return updated;
    }

    public async Task<CustomerJobRecord> MarkProfessionalJobDoneAsync(
        Guid jobId,
        Guid professionalId,
        Guid customerId,
        string jobTitle,
        string? note,
        CancellationToken ct = default)
    {
        const string updateJobSql = @"
            UPDATE public.jobs
            SET professional_marked_done_at = now(),
                updated_at = now()
            WHERE id = @jobId
              AND assigned_professional_id = @professionalId
            RETURNING id, customer_id, title, description, category_id, area_id,
                      budget_min, budget_max, urgency, status, assigned_professional_id,
                      expires_at, created_at, updated_at, work_started_at, professional_marked_done_at;";

        const string insertEventSql = @"
            INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
            VALUES (@jobId, 'In progress', 'In progress', @actorId, @note, now());";

        const string insertNotificationSql = @"
            INSERT INTO public.notifications (user_id, type, payload, created_at)
            VALUES (@userId, 'work_marked_done', @payload::jsonb, now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        CustomerJobRecord updated;
        await using (var cmd = new NpgsqlCommand(updateJobSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("jobId", jobId);
            cmd.Parameters.AddWithValue("professionalId", professionalId);
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            updated = ReadCustomerJobRecord(reader);
        }

        string eventNote = string.IsNullOrWhiteSpace(note)
            ? "Professional marked work as done"
            : note.Trim();

        await using (var eventCmd = new NpgsqlCommand(insertEventSql, conn, tx))
        {
            eventCmd.Parameters.AddWithValue("jobId", jobId);
            eventCmd.Parameters.AddWithValue("actorId", professionalId);
            eventCmd.Parameters.AddWithValue("note", eventNote);
            await eventCmd.ExecuteNonQueryAsync(ct);
        }

        string payloadJson = JsonSerializer.Serialize(new
        {
            job_id = jobId,
            title = jobTitle,
            status = JobStateMachine.InProgress,
            professional_marked_done_at = updated.ProfessionalMarkedDoneAt,
        });

        await using (var notifCmd = new NpgsqlCommand(insertNotificationSql, conn, tx))
        {
            notifCmd.Parameters.AddWithValue("userId", customerId);
            notifCmd.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = payloadJson });
            await notifCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return updated;
    }

    public async Task<CustomerJobRecord> DisputeProfessionalJobAsync(
        Guid jobId,
        Guid professionalId,
        Guid customerId,
        string fromStatus,
        string jobTitle,
        string reason,
        CancellationToken ct = default)
    {
        const string updateJobSql = @"
            UPDATE public.jobs
            SET status = 'Disputed',
                updated_at = now()
            WHERE id = @jobId
              AND assigned_professional_id = @professionalId
            RETURNING id, customer_id, title, description, category_id, area_id,
                      budget_min, budget_max, urgency, status, assigned_professional_id,
                      expires_at, created_at, updated_at, work_started_at, professional_marked_done_at;";

        const string insertEventSql = @"
            INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
            VALUES (@jobId, @fromStatus, 'Disputed', @actorId, @note, now());";

        const string insertNotificationSql = @"
            INSERT INTO public.notifications (user_id, type, payload, created_at)
            VALUES (@userId, 'job_status_changed', @payload::jsonb, now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        CustomerJobRecord updated;
        await using (var cmd = new NpgsqlCommand(updateJobSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("jobId", jobId);
            cmd.Parameters.AddWithValue("professionalId", professionalId);
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            updated = ReadCustomerJobRecord(reader);
        }

        await using (var eventCmd = new NpgsqlCommand(insertEventSql, conn, tx))
        {
            eventCmd.Parameters.AddWithValue("jobId", jobId);
            eventCmd.Parameters.AddWithValue("fromStatus", fromStatus);
            eventCmd.Parameters.AddWithValue("actorId", professionalId);
            eventCmd.Parameters.AddWithValue("note", reason);
            await eventCmd.ExecuteNonQueryAsync(ct);
        }

        string payloadJson = JsonSerializer.Serialize(new
        {
            job_id = jobId,
            title = jobTitle,
            status = JobStateMachine.Disputed,
        });

        await using (var notifCmd = new NpgsqlCommand(insertNotificationSql, conn, tx))
        {
            notifCmd.Parameters.AddWithValue("userId", customerId);
            notifCmd.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = payloadJson });
            await notifCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return updated;
    }

    public async Task<ServiceAreaRecord?> GetServiceAreaAsync(CancellationToken ct = default)
    {
        const string sql = @"
            SELECT min_lat, max_lat, min_lng, max_lng, label
            FROM public.service_area
            WHERE id = true
            LIMIT 1;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        await using var reader = await cmd.ExecuteReaderAsync(ct);

        if (!await reader.ReadAsync(ct))
        {
            return null;
        }

        return new ServiceAreaRecord(
            reader.GetDecimal(0),
            reader.GetDecimal(1),
            reader.GetDecimal(2),
            reader.GetDecimal(3),
            reader.GetString(4));
    }

    public async Task<IReadOnlyList<AreaRecord>> GetAllAreasAsync(CancellationToken ct = default)
    {
        const string sql = @"
            SELECT id, name, lat, lng
            FROM public.areas
            ORDER BY id ASC;";

        var items = new List<AreaRecord>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        await using var reader = await cmd.ExecuteReaderAsync(ct);

        while (await reader.ReadAsync(ct))
        {
            items.Add(new AreaRecord(
                reader.GetInt64(0),
                reader.GetString(1),
                reader.IsDBNull(2) ? null : reader.GetDecimal(2),
                reader.IsDBNull(3) ? null : reader.GetDecimal(3)));
        }

        return items;
    }

    public async Task<IReadOnlyList<AreaEdgeRecord>> GetAllAreaEdgesAsync(CancellationToken ct = default)
    {
        const string sql = @"
            SELECT from_area, to_area, minutes
            FROM public.area_edges;";

        var items = new List<AreaEdgeRecord>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        await using var reader = await cmd.ExecuteReaderAsync(ct);

        while (await reader.ReadAsync(ct))
        {
            items.Add(new AreaEdgeRecord(
                reader.GetInt64(0),
                reader.GetInt64(1),
                reader.GetInt32(2)));
        }

        return items;
    }

    public async Task<long?> SnapToAreaAsync(decimal lat, decimal lng, CancellationToken ct = default)
    {
        const string sql = "SELECT public.snap_to_area(@lat, @lng);";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("lat", lat);
        cmd.Parameters.AddWithValue("lng", lng);

        object? result = await cmd.ExecuteScalarAsync(ct);
        if (result is null || result is DBNull)
        {
            return null;
        }

        return Convert.ToInt64(result);
    }

    public async Task SaveProfessionalLocationAsync(
        Guid profileId,
        decimal lat,
        decimal lng,
        long baseAreaId,
        int travelMinutes,
        IReadOnlyList<long> coveredAreaIds,
        CancellationToken ct = default)
    {
        // Last save wins when service areas are also edited manually on the profile page.
        const string upsertSql = @"
            INSERT INTO public.professional_locations (profile_id, lat, lng, base_area_id, travel_minutes, updated_at)
            VALUES (@profileId, @lat, @lng, @baseAreaId, @travelMinutes, now())
            ON CONFLICT (profile_id) DO UPDATE
            SET lat = EXCLUDED.lat,
                lng = EXCLUDED.lng,
                base_area_id = EXCLUDED.base_area_id,
                travel_minutes = EXCLUDED.travel_minutes,
                updated_at = now();";

        const string deleteAreasSql = @"
            DELETE FROM public.professional_areas
            WHERE professional_id = @profileId;";

        const string insertAreasSql = @"
            INSERT INTO public.professional_areas (professional_id, area_id)
            SELECT @profileId, unnest(@areaIds::bigint[])
            ON CONFLICT (professional_id, area_id) DO NOTHING;";

        var distinctIds = new HashSet<long>(coveredAreaIds) { baseAreaId };
        long[] areaIdArray = distinctIds.ToArray();

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        await using (var upsertCmd = new NpgsqlCommand(upsertSql, conn, tx))
        {
            upsertCmd.Parameters.AddWithValue("profileId", profileId);
            upsertCmd.Parameters.AddWithValue("lat", lat);
            upsertCmd.Parameters.AddWithValue("lng", lng);
            upsertCmd.Parameters.AddWithValue("baseAreaId", baseAreaId);
            upsertCmd.Parameters.AddWithValue("travelMinutes", travelMinutes);
            await upsertCmd.ExecuteNonQueryAsync(ct);
        }

        await using (var delCmd = new NpgsqlCommand(deleteAreasSql, conn, tx))
        {
            delCmd.Parameters.AddWithValue("profileId", profileId);
            await delCmd.ExecuteNonQueryAsync(ct);
        }

        await using (var insCmd = new NpgsqlCommand(insertAreasSql, conn, tx))
        {
            insCmd.Parameters.AddWithValue("profileId", profileId);
            insCmd.Parameters.Add(new NpgsqlParameter("areaIds", NpgsqlDbType.Array | NpgsqlDbType.Bigint)
            {
                Value = areaIdArray,
            });
            await insCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
    }

    public async Task<long?> GetProfessionalBaseAreaAsync(Guid profileId, CancellationToken ct = default)
    {
        const string sql = @"
            SELECT base_area_id
            FROM public.professional_locations
            WHERE profile_id = @profileId
            LIMIT 1;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("profileId", profileId);

        object? result = await cmd.ExecuteScalarAsync(ct);
        if (result is null || result is DBNull)
        {
            return null;
        }

        return Convert.ToInt64(result);
    }

    public async Task<IReadOnlyList<VisibleJobAreaRecord>> GetVisibleOpportunityJobAreasAsync(
        Guid professionalId,
        IReadOnlyList<Guid> jobIds,
        CancellationToken ct = default)
    {
        if (jobIds.Count == 0)
        {
            return Array.Empty<VisibleJobAreaRecord>();
        }

        const string sql = @"
            SELECT id, area_id
            FROM public.jobs
            WHERE id = ANY(@jobIds::uuid[])
              AND (
                  (status IN ('Open', 'Offers received') AND customer_id <> @professionalId AND (target_professional_id IS NULL OR target_professional_id = @professionalId))
                  OR assigned_professional_id = @professionalId
              );";

        var items = new List<VisibleJobAreaRecord>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.Add(new NpgsqlParameter("jobIds", NpgsqlDbType.Array | NpgsqlDbType.Uuid)
        {
            Value = jobIds.ToArray(),
        });
        cmd.Parameters.AddWithValue("professionalId", professionalId);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            items.Add(new VisibleJobAreaRecord(reader.GetGuid(0), reader.GetInt64(1)));
        }

        return items;
    }

    public async Task<IReadOnlyList<OfferBaseAreaRecord>> GetJobOfferBaseAreasAsync(
        Guid jobId,
        CancellationToken ct = default)
    {
        const string sql = @"
            SELECT o.id, pl.base_area_id
            FROM public.offers o
            JOIN public.professional_locations pl ON pl.profile_id = o.professional_id
            WHERE o.job_id = @jobId
              AND o.status IN ('pending', 'accepted');";

        var items = new List<OfferBaseAreaRecord>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("jobId", jobId);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            items.Add(new OfferBaseAreaRecord(reader.GetGuid(0), reader.GetInt64(1)));
        }

        return items;
    }

    public async Task<bool> IsApprovedProfessionalAsync(
        Guid professionalId,
        CancellationToken ct = default)
    {
        const string sql = @"
            SELECT EXISTS (
                SELECT 1
                FROM public.professional_profiles pp
                JOIN public.profiles p ON p.id = pp.profile_id
                WHERE pp.profile_id = @professionalId
                  AND pp.status = 'approved'
                  AND COALESCE(p.is_suspended, false) = false
            );";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("professionalId", professionalId);
        object? result = await cmd.ExecuteScalarAsync(ct);
        return result is true;
    }

    public async Task InsertDirectJobRequestNotificationAsync(
        Guid jobId,
        string jobTitle,
        string urgency,
        Guid targetProfessionalId,
        CancellationToken ct = default)
    {
        const string insertSql = @"
            INSERT INTO public.notifications (user_id, type, payload, created_at)
            SELECT @userId, 'direct_job_request', @payload::jsonb, now()
            WHERE NOT EXISTS (
                SELECT 1
                FROM public.notifications n
                WHERE n.user_id = @userId
                  AND n.type = 'direct_job_request'
                  AND n.payload->>'job_id' = @jobIdText
            );";

        string payloadJson = JsonSerializer.Serialize(new
        {
            job_id = jobId,
            title = jobTitle,
            urgency,
            direct = true,
        });

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(insertSql, conn);
        cmd.Parameters.AddWithValue("userId", targetProfessionalId);
        cmd.Parameters.AddWithValue("jobIdText", jobId.ToString());
        cmd.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = payloadJson });
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task<IReadOnlyList<NotificationRecord>> GetUserNotificationsAsync(
        Guid userId,
        int limit = 50,
        string? targetRole = null,
        CancellationToken ct = default)
    {
        int safeLimit = Math.Clamp(limit, 1, 100);
        const string sql = @"
            SELECT id, user_id, type, payload::text, read_at, created_at, target_role
            FROM public.notifications
            WHERE user_id = @userId
              AND type NOT IN ('review_received', 'review')
              AND (@targetRole::text IS NULL OR target_role = @targetRole::text)
            ORDER BY created_at DESC
            LIMIT @limit;";

        var results = new List<NotificationRecord>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("userId", userId);
        cmd.Parameters.AddWithValue("targetRole", (object?)targetRole ?? DBNull.Value);
        cmd.Parameters.AddWithValue("limit", safeLimit);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            results.Add(new NotificationRecord(
                reader.GetGuid(0),
                reader.GetGuid(1),
                reader.GetString(2),
                reader.IsDBNull(3) ? "{}" : reader.GetString(3),
                reader.IsDBNull(4) ? null : reader.GetFieldValue<DateTimeOffset>(4),
                reader.GetFieldValue<DateTimeOffset>(5),
                reader.IsDBNull(6) ? "customer" : reader.GetString(6)));
        }

        return results;
    }

    public async Task<int> GetUnreadNotificationCountAsync(
        Guid userId,
        string? targetRole = null,
        CancellationToken ct = default)
    {
        const string sql = @"
            SELECT COUNT(*)::int
            FROM public.notifications
            WHERE user_id = @userId
              AND read_at IS NULL
              AND type NOT IN ('review_received', 'review')
              AND (@targetRole::text IS NULL OR target_role = @targetRole::text);";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("userId", userId);
        cmd.Parameters.AddWithValue("targetRole", (object?)targetRole ?? DBNull.Value);

        object? result = await cmd.ExecuteScalarAsync(ct);
        return result is int count ? count : Convert.ToInt32(result ?? 0);
    }

    public async Task<bool> MarkNotificationReadAsync(
        Guid userId,
        Guid notificationId,
        string? targetRole = null,
        CancellationToken ct = default)
    {
        const string sql = @"
            UPDATE public.notifications
            SET read_at = now()
            WHERE id = @notificationId
              AND user_id = @userId
              AND read_at IS NULL
              AND (@targetRole::text IS NULL OR target_role = @targetRole::text);";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("notificationId", notificationId);
        cmd.Parameters.AddWithValue("userId", userId);
        cmd.Parameters.AddWithValue("targetRole", (object?)targetRole ?? DBNull.Value);

        int affected = await cmd.ExecuteNonQueryAsync(ct);
        return affected > 0;
    }

    public async Task<int> MarkAllNotificationsReadAsync(
        Guid userId,
        string? targetRole = null,
        CancellationToken ct = default)
    {
        const string sql = @"
            UPDATE public.notifications
            SET read_at = now()
            WHERE user_id = @userId
              AND read_at IS NULL
              AND (@targetRole::text IS NULL OR target_role = @targetRole::text);";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("userId", userId);
        cmd.Parameters.AddWithValue("targetRole", (object?)targetRole ?? DBNull.Value);

        return await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task<AdminAnnouncementRecord> CreateAdminAnnouncementAsync(
        Guid adminId,
        string audience,
        string title,
        string message,
        CancellationToken ct = default)
    {
        const string insertAnnouncementSql = @"
            INSERT INTO public.admin_announcements (admin_id, audience, title, message, recipient_count)
            VALUES (@adminId, @audience, @title, @message, 0)
            RETURNING id, created_at;";

        const string insertNotificationsSql = @"
            INSERT INTO public.notifications (user_id, type, payload, created_at)
            SELECT
                p.id,
                'admin_announcement',
                @payload::jsonb,
                @createdAt
            FROM public.profiles p
            WHERE p.role <> 'admin'
              AND COALESCE(p.is_suspended, false) = false
              AND (
                  @audience = 'both'
                  OR (
                      @audience = 'professionals'
                      AND EXISTS (
                          SELECT 1
                          FROM public.professional_profiles pp
                          WHERE pp.profile_id = p.id
                            AND pp.status = 'approved'
                      )
                  )
                  OR (
                      @audience = 'customers'
                      AND NOT EXISTS (
                          SELECT 1
                          FROM public.professional_profiles pp
                          WHERE pp.profile_id = p.id
                            AND pp.status = 'approved'
                      )
                  )
              );";

        const string updateAnnouncementCountSql = @"
            UPDATE public.admin_announcements
            SET recipient_count = @recipientCount
            WHERE id = @announcementId;";

        const string insertAuditSql = @"
            INSERT INTO public.admin_actions (admin_id, action, target_type, target_id, details, created_at)
            VALUES (@adminId, 'admin_announcement_sent', 'announcement', @targetId, @details::jsonb, now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        Guid announcementId;
        DateTimeOffset createdAt;
        await using (var createCmd = new NpgsqlCommand(insertAnnouncementSql, conn, tx))
        {
            createCmd.Parameters.AddWithValue("adminId", adminId);
            createCmd.Parameters.AddWithValue("audience", audience);
            createCmd.Parameters.AddWithValue("title", title);
            createCmd.Parameters.AddWithValue("message", message);

            await using var reader = await createCmd.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            announcementId = reader.GetGuid(0);
            createdAt = reader.GetFieldValue<DateTimeOffset>(1);
        }

        string payloadJson = JsonSerializer.Serialize(new
        {
            announcement_id = announcementId,
            title,
            message,
            audience,
            created_at = createdAt,
        });

        int recipientCount;
        await using (var notifCmd = new NpgsqlCommand(insertNotificationsSql, conn, tx))
        {
            notifCmd.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = payloadJson });
            notifCmd.Parameters.AddWithValue("createdAt", createdAt);
            notifCmd.Parameters.AddWithValue("audience", audience);
            recipientCount = await notifCmd.ExecuteNonQueryAsync(ct);
        }

        await using (var updateCmd = new NpgsqlCommand(updateAnnouncementCountSql, conn, tx))
        {
            updateCmd.Parameters.AddWithValue("recipientCount", recipientCount);
            updateCmd.Parameters.AddWithValue("announcementId", announcementId);
            await updateCmd.ExecuteNonQueryAsync(ct);
        }

        string detailsJson = JsonSerializer.Serialize(new
        {
            audience,
            title,
            recipientCount,
        });

        await using (var auditCmd = new NpgsqlCommand(insertAuditSql, conn, tx))
        {
            auditCmd.Parameters.AddWithValue("adminId", adminId);
            auditCmd.Parameters.AddWithValue("targetId", announcementId.ToString());
            auditCmd.Parameters.Add(new NpgsqlParameter("details", NpgsqlDbType.Jsonb) { Value = detailsJson });
            await auditCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);

        return new AdminAnnouncementRecord(
            announcementId,
            adminId,
            audience,
            title,
            message,
            recipientCount,
            createdAt);
    }

    public async Task<string?> GetUserGenderAsync(Guid userId, CancellationToken ct = default)
    {
        const string sql = @"
            SELECT p.gender
            FROM public.profiles p
            WHERE p.id = @userId
            LIMIT 1;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);

        try
        {
            await using var cmd = new NpgsqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("userId", userId);
            object? value = await cmd.ExecuteScalarAsync(ct);
            return value is null or DBNull ? null : Convert.ToString(value);
        }
        catch (PostgresException ex) when (ex.SqlState == "42703")
        {
            // Graceful fallback when migration 028_profile_gender.sql has not yet been applied
            const string fallbackSql = @"
                SELECT u.raw_user_meta_data->>'gender'
                FROM auth.users u
                WHERE u.id = @userId
                LIMIT 1;";
            await using var fbCmd = new NpgsqlCommand(fallbackSql, conn);
            fbCmd.Parameters.AddWithValue("userId", userId);
            object? value = await fbCmd.ExecuteScalarAsync(ct);
            return value is null or DBNull ? null : Convert.ToString(value);
        }
    }

    public async Task<CustomerProfileCompletenessRecord?> GetCustomerProfileCompletenessAsync(
        Guid customerId,
        CancellationToken ct = default)
    {
        const string sql = @"
            SELECT
                p.gender,
                cd.phone,
                COALESCE(NULLIF(BTRIM(p.address), ''), NULLIF(BTRIM(pp.residential_address), ''))
            FROM public.profiles p
            LEFT JOIN public.contact_details cd ON cd.profile_id = p.id
            LEFT JOIN public.professional_profiles pp ON pp.profile_id = p.id
            WHERE p.id = @customerId
            LIMIT 1;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);

        try
        {
            await using var cmd = new NpgsqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("customerId", customerId);
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            if (!await reader.ReadAsync(ct))
            {
                return null;
            }

            return new CustomerProfileCompletenessRecord(
                reader.IsDBNull(0) ? null : reader.GetString(0),
                reader.IsDBNull(1) ? null : reader.GetString(1),
                reader.IsDBNull(2) ? null : reader.GetString(2));
        }
        catch (PostgresException ex) when (ex.SqlState == "42703")
        {
            // Graceful fallback when migration 028/029 columns are not yet present in remote DB
            const string fallbackSql = @"
                SELECT
                    u.raw_user_meta_data->>'gender',
                    cd.phone,
                    COALESCE(NULLIF(BTRIM(u.raw_user_meta_data->>'address'), ''), NULLIF(BTRIM(pp.residential_address), ''))
                FROM public.profiles p
                LEFT JOIN auth.users u ON u.id = p.id
                LEFT JOIN public.contact_details cd ON cd.profile_id = p.id
                LEFT JOIN public.professional_profiles pp ON pp.profile_id = p.id
                WHERE p.id = @customerId
                LIMIT 1;";
            await using var fbCmd = new NpgsqlCommand(fallbackSql, conn);
            fbCmd.Parameters.AddWithValue("customerId", customerId);
            await using var reader = await fbCmd.ExecuteReaderAsync(ct);
            if (!await reader.ReadAsync(ct))
            {
                return null;
            }

            return new CustomerProfileCompletenessRecord(
                reader.IsDBNull(0) ? null : reader.GetString(0),
                reader.IsDBNull(1) ? null : reader.GetString(1),
                reader.IsDBNull(2) ? null : reader.GetString(2));
        }
    }

    public async Task<bool> UpdateUserGenderAsync(Guid userId, string gender, CancellationToken ct = default)
    {
        const string sql = @"
            UPDATE public.profiles
            SET gender = @gender,
                updated_at = now()
            WHERE id = @userId;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("userId", userId);
        cmd.Parameters.AddWithValue("gender", gender);
        int affected = await cmd.ExecuteNonQueryAsync(ct);
        return affected > 0;
    }

    public async Task UpdateProfessionalProfileAsync(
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
        const string updateProfileGenderSql = @"
            UPDATE public.profiles
            SET gender = @gender,
                updated_at = now()
            WHERE id = @professionalId;";

        const string updateProSql = @"
            UPDATE public.professional_profiles
            SET bio = @bio,
                years_experience = @yearsExperience,
                availability = @availability,
                updated_at = now()
            WHERE profile_id = @professionalId;";

        const string selectExistingTagsSql = @"
            SELECT COALESCE(array_agg(DISTINCT t), '{}')
            FROM public.professional_skills ps,
                 LATERAL unnest(ps.skill_tags) AS t
            WHERE ps.professional_id = @professionalId;";

        const string deleteSkillsSql = @"
            DELETE FROM public.professional_skills
            WHERE professional_id = @professionalId;";

        const string insertSkillsSql = @"
            INSERT INTO public.professional_skills (professional_id, category_id, skill_tags)
            SELECT DISTINCT @professionalId, unnest(@categoryIds::bigint[]), @skillTags::text[];";

        const string deleteAreasSql = @"
            DELETE FROM public.professional_areas
            WHERE professional_id = @professionalId;";

        const string insertAreasSql = @"
            INSERT INTO public.professional_areas (professional_id, area_id)
            SELECT DISTINCT @professionalId, unnest(@areaIds::bigint[]);";

        const string upsertPhoneSql = @"
            INSERT INTO public.contact_details (profile_id, phone)
            VALUES (@professionalId, @phone)
            ON CONFLICT (profile_id) DO UPDATE
            SET phone = EXCLUDED.phone;";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        string[] existingTags = Array.Empty<string>();
        await using (var tagsCmd = new NpgsqlCommand(selectExistingTagsSql, conn, tx))
        {
            tagsCmd.Parameters.AddWithValue("professionalId", professionalId);
            object? tagsObj = await tagsCmd.ExecuteScalarAsync(ct);
            if (tagsObj is string[] arr)
            {
                existingTags = arr;
            }
        }

        await using (var batch = new NpgsqlBatch(conn, tx))
        {
            var genderCmd = new NpgsqlBatchCommand(updateProfileGenderSql);
            genderCmd.Parameters.AddWithValue("professionalId", professionalId);
            genderCmd.Parameters.AddWithValue("gender", gender);
            batch.BatchCommands.Add(genderCmd);

            var proCmd = new NpgsqlBatchCommand(updateProSql);
            proCmd.Parameters.AddWithValue("professionalId", professionalId);
            proCmd.Parameters.AddWithValue("bio", bio);
            proCmd.Parameters.AddWithValue("yearsExperience", yearsExperience);
            proCmd.Parameters.AddWithValue("availability", availability);
            batch.BatchCommands.Add(proCmd);

            var delSkillsCmd = new NpgsqlBatchCommand(deleteSkillsSql);
            delSkillsCmd.Parameters.AddWithValue("professionalId", professionalId);
            batch.BatchCommands.Add(delSkillsCmd);

            var insSkillsCmd = new NpgsqlBatchCommand(insertSkillsSql);
            insSkillsCmd.Parameters.AddWithValue("professionalId", professionalId);
            insSkillsCmd.Parameters.AddWithValue("categoryIds", categoryIds.ToArray());
            insSkillsCmd.Parameters.AddWithValue("skillTags", existingTags);
            batch.BatchCommands.Add(insSkillsCmd);

            var delAreasCmd = new NpgsqlBatchCommand(deleteAreasSql);
            delAreasCmd.Parameters.AddWithValue("professionalId", professionalId);
            batch.BatchCommands.Add(delAreasCmd);

            var insAreasCmd = new NpgsqlBatchCommand(insertAreasSql);
            insAreasCmd.Parameters.AddWithValue("professionalId", professionalId);
            insAreasCmd.Parameters.AddWithValue("areaIds", areaIds.ToArray());
            batch.BatchCommands.Add(insAreasCmd);

            if (!string.IsNullOrWhiteSpace(phone))
            {
                var phoneCmd = new NpgsqlBatchCommand(upsertPhoneSql);
                phoneCmd.Parameters.AddWithValue("professionalId", professionalId);
                phoneCmd.Parameters.AddWithValue("phone", phone);
                batch.BatchCommands.Add(phoneCmd);
            }

            await batch.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
    }

    private static CustomerJobRecord ReadCustomerJobRecord(NpgsqlDataReader reader)
    {
        DateTimeOffset? workStartedAt = null;
        DateTimeOffset? professionalMarkedDoneAt = null;
        decimal? approxLat = null;
        decimal? approxLng = null;
        Guid? targetProfessionalId = null;
        DateOnly? preferredDate = null;

        if (reader.FieldCount > 14 && !reader.IsDBNull(14))
        {
            workStartedAt = reader.GetFieldValue<DateTimeOffset>(14);
        }
        if (reader.FieldCount > 15 && !reader.IsDBNull(15))
        {
            professionalMarkedDoneAt = reader.GetFieldValue<DateTimeOffset>(15);
        }
        if (reader.FieldCount > 16 && !reader.IsDBNull(16))
        {
            approxLat = reader.GetDecimal(16);
        }
        if (reader.FieldCount > 17 && !reader.IsDBNull(17))
        {
            approxLng = reader.GetDecimal(17);
        }
        if (reader.FieldCount > 18 && !reader.IsDBNull(18))
        {
            targetProfessionalId = reader.GetGuid(18);
        }
        if (reader.FieldCount > 19 && !reader.IsDBNull(19))
        {
            preferredDate = reader.GetFieldValue<DateOnly>(19);
        }

        return new CustomerJobRecord(
            reader.GetGuid(0),
            reader.GetGuid(1),
            reader.GetString(2),
            reader.GetString(3),
            reader.GetInt64(4),
            reader.GetInt64(5),
            reader.IsDBNull(6) ? null : reader.GetDecimal(6),
            reader.IsDBNull(7) ? null : reader.GetDecimal(7),
            reader.GetString(8),
            reader.GetString(9),
            reader.IsDBNull(10) ? null : reader.GetGuid(10),
            reader.IsDBNull(11) ? null : reader.GetFieldValue<DateTimeOffset>(11),
            reader.GetFieldValue<DateTimeOffset>(12),
            reader.GetFieldValue<DateTimeOffset>(13),
            workStartedAt,
            professionalMarkedDoneAt,
            approxLat,
            approxLng,
            targetProfessionalId,
            preferredDate);
    }

    private static ProfessionalOfferRecord ReadProfessionalOfferRecord(NpgsqlDataReader reader)
    {
        return new ProfessionalOfferRecord(
            reader.GetGuid(0),
            reader.GetGuid(1),
            reader.GetGuid(2),
            reader.GetDecimal(3),
            reader.GetDecimal(4),
            reader.GetInt32(5),
            reader.IsDBNull(6) ? null : reader.GetString(6),
            reader.GetString(7),
            reader.GetString(8),
            reader.IsDBNull(9) ? null : reader.GetFieldValue<DateTimeOffset>(9),
            reader.GetGuid(10),
            reader.GetString(11),
            reader.GetFieldValue<DateTimeOffset>(12),
            reader.GetFieldValue<DateTimeOffset>(13));
    }

    public async Task<IReadOnlyList<OpenAnomalyFlagRecord>> GetOpenAnomalyFlagsAsync(CancellationToken ct = default)
    {
        const string sql = @"
            SELECT id, entity_type, entity_id, rule, score, COALESCE(reasons::text, '[]'), created_at
            FROM public.anomaly_flags
            WHERE status = 'open'
            ORDER BY score DESC, created_at ASC
            LIMIT 200;";

        var results = new List<OpenAnomalyFlagRecord>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        try
        {
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                results.Add(new OpenAnomalyFlagRecord(
                    reader.GetGuid(0),
                    reader.GetString(1),
                    reader.GetGuid(2),
                    reader.GetString(3),
                    reader.GetDecimal(4),
                    reader.GetString(5),
                    reader.GetFieldValue<DateTimeOffset>(6)));
            }
        }
        catch (PostgresException ex) when (ex.SqlState == "42P01")
        {
            // Table may not be migrated yet in older environments; treat as empty queue slice.
            return Array.Empty<OpenAnomalyFlagRecord>();
        }

        return results;
    }

    public async Task<AnomalyScanInputData> GetAnomalyScanInputAsync(
        int days,
        int maxTotalRows = 5000,
        CancellationToken ct = default)
    {
        int safeDays = Math.Clamp(days, 1, 30);
        int safeMaxTotal = Math.Clamp(maxTotalRows, 100, 5000);
        int maxJobs = safeMaxTotal / 2;

        // Compute normalized text duplicate counts inside PostgreSQL so job titles and descriptions
        // never leave the database when assembling the Python scan payload.
        const string jobsSql = @"
            WITH hashed_window AS (
                SELECT
                    j.id,
                    j.customer_id,
                    j.assigned_professional_id,
                    j.category_id,
                    j.area_id,
                    j.budget_min,
                    j.budget_max,
                    j.urgency,
                    j.status,
                    j.created_at,
                    md5(lower(regexp_replace(trim(coalesce(j.title, '') || ' ' || coalesce(j.description, '')), '\s+', ' ', 'g'))) AS text_hash
                FROM public.jobs j
                WHERE j.created_at >= now() - make_interval(days => @days) - interval '24 hours'
            ),
            recent_jobs AS (
                SELECT
                    h.id,
                    h.customer_id,
                    h.assigned_professional_id,
                    h.category_id,
                    c.name AS category_name,
                    h.area_id,
                    h.budget_min,
                    h.budget_max,
                    h.urgency,
                    h.status,
                    h.created_at,
                    h.text_hash
                FROM hashed_window h
                LEFT JOIN public.categories c ON c.id = h.category_id
                WHERE h.created_at >= now() - make_interval(days => @days)
                ORDER BY h.created_at DESC
                LIMIT @maxJobs
            )
            SELECT
                r.id,
                r.customer_id,
                r.assigned_professional_id,
                r.category_id,
                r.category_name,
                r.area_id,
                r.budget_min,
                r.budget_max,
                r.urgency,
                r.status,
                r.created_at,
                COUNT(j2.id)::int AS dup_count_24h
            FROM recent_jobs r
            LEFT JOIN hashed_window j2
              ON j2.customer_id = r.customer_id
             AND j2.text_hash = r.text_hash
             AND j2.created_at >= r.created_at - interval '24 hours'
             AND j2.created_at <= r.created_at + interval '24 hours'
            GROUP BY
                r.id,
                r.customer_id,
                r.assigned_professional_id,
                r.category_id,
                r.category_name,
                r.area_id,
                r.budget_min,
                r.budget_max,
                r.urgency,
                r.status,
                r.created_at
            ORDER BY r.created_at DESC;";

        var jobs = new List<AnomalyJobScanRow>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);

        await using (var jobsCmd = new NpgsqlCommand(jobsSql, conn))
        {
            jobsCmd.Parameters.AddWithValue("days", safeDays);
            jobsCmd.Parameters.AddWithValue("maxJobs", maxJobs);
            await using var reader = await jobsCmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                jobs.Add(new AnomalyJobScanRow(
                    reader.GetGuid(0),
                    reader.GetGuid(1),
                    reader.IsDBNull(2) ? null : reader.GetGuid(2),
                    reader.GetInt64(3),
                    reader.IsDBNull(4) ? null : reader.GetString(4),
                    reader.GetInt64(5),
                    reader.IsDBNull(6) ? null : reader.GetDecimal(6),
                    reader.IsDBNull(7) ? null : reader.GetDecimal(7),
                    reader.GetString(8),
                    reader.GetString(9),
                    reader.GetFieldValue<DateTimeOffset>(10),
                    reader.GetInt32(11)));
            }
        }

        int remainingRows = Math.Max(0, safeMaxTotal - jobs.Count);
        var offers = new List<AnomalyOfferScanRow>();
        if (remainingRows > 0)
        {
            const string offersSql = @"
                SELECT
                    o.id,
                    o.job_id,
                    o.professional_id,
                    j.category_id,
                    c.name AS category_name,
                    o.price,
                    COALESCE(o.inspection_fee, 0) AS inspection_fee,
                    o.eta_minutes,
                    o.status,
                    o.created_at
                FROM public.offers o
                JOIN public.jobs j ON j.id = o.job_id
                LEFT JOIN public.categories c ON c.id = j.category_id
                WHERE o.created_at >= now() - make_interval(days => @days)
                ORDER BY o.created_at DESC
                LIMIT @maxOffers;";

            await using var offersCmd = new NpgsqlCommand(offersSql, conn);
            offersCmd.Parameters.AddWithValue("days", safeDays);
            offersCmd.Parameters.AddWithValue("maxOffers", remainingRows);
            await using var reader = await offersCmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                offers.Add(new AnomalyOfferScanRow(
                    reader.GetGuid(0),
                    reader.GetGuid(1),
                    reader.GetGuid(2),
                    reader.IsDBNull(3) ? null : reader.GetInt64(3),
                    reader.IsDBNull(4) ? null : reader.GetString(4),
                    reader.GetDecimal(5),
                    reader.GetDecimal(6),
                    reader.IsDBNull(7) ? null : reader.GetInt32(7),
                    reader.GetString(8),
                    reader.GetFieldValue<DateTimeOffset>(9)));
            }
        }

        return new AnomalyScanInputData(jobs, offers);
    }

    public async Task<int> SaveAnomalyScanResultsAsync(
        Guid adminId,
        Guid scanId,
        int days,
        string provenance,
        IReadOnlyList<AnomalyFlagUpsertRecord> flags,
        string summaryJson,
        CancellationToken ct = default)
    {
        const string upsertSql = @"
            INSERT INTO public.anomaly_flags (
                scan_id, entity_type, entity_id, rule, score, reasons, evidence, provenance, status, created_at
            )
            VALUES (
                @scanId, @entityType, @entityId, @rule, @score, @reasons::jsonb, @evidence::jsonb, @provenance, 'open', now()
            )
            ON CONFLICT (entity_type, entity_id, rule) DO UPDATE
            SET scan_id = EXCLUDED.scan_id,
                score = EXCLUDED.score,
                reasons = EXCLUDED.reasons,
                evidence = EXCLUDED.evidence,
                provenance = EXCLUDED.provenance,
                created_at = now(),
                status = 'open',
                reviewed_by = NULL,
                reviewed_at = NULL,
                review_note = NULL
            WHERE public.anomaly_flags.status = 'open'
               OR EXCLUDED.score > public.anomaly_flags.score + 0.20;";

        const string auditSql = @"
            INSERT INTO public.admin_actions (admin_id, action, target_type, target_id, details, created_at)
            VALUES (@adminId, 'anomaly_scan', 'anomaly_scan', @targetId, @details::jsonb, now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        int upserted = 0;
        if (flags.Count > 0)
        {
            await using var batch = new NpgsqlBatch(conn, tx);
            for (int i = 0; i < flags.Count; i++)
            {
                var flag = flags[i];
                var cmd = new NpgsqlBatchCommand(upsertSql);
                cmd.Parameters.AddWithValue("scanId", scanId);
                cmd.Parameters.AddWithValue("entityType", flag.EntityType);
                cmd.Parameters.AddWithValue("entityId", flag.EntityId);
                cmd.Parameters.AddWithValue("rule", flag.Rule);
                cmd.Parameters.AddWithValue("score", flag.Score);
                cmd.Parameters.Add(new NpgsqlParameter("reasons", NpgsqlDbType.Jsonb) { Value = flag.ReasonsJson });
                cmd.Parameters.Add(new NpgsqlParameter("evidence", NpgsqlDbType.Jsonb) { Value = flag.EvidenceJson });
                cmd.Parameters.AddWithValue("provenance", flag.Provenance);
                batch.BatchCommands.Add(cmd);
            }
            upserted = await batch.ExecuteNonQueryAsync(ct);
        }

        using var summaryDoc = JsonDocument.Parse(string.IsNullOrWhiteSpace(summaryJson) ? "{}" : summaryJson);
        string detailsJson = JsonSerializer.Serialize(new
        {
            days,
            provenance,
            flagsReturned = flags.Count,
            flagsUpserted = upserted,
            summary = summaryDoc.RootElement,
        }, WebJsonOptions);

        await using (var auditCmd = new NpgsqlCommand(auditSql, conn, tx))
        {
            auditCmd.Parameters.AddWithValue("adminId", adminId);
            auditCmd.Parameters.AddWithValue("targetId", scanId.ToString());
            auditCmd.Parameters.Add(new NpgsqlParameter("details", NpgsqlDbType.Jsonb) { Value = detailsJson });
            await auditCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return upserted;
    }

    public async Task<IReadOnlyList<AreaSegmentFeatureRow>> GetAreaSegmentFeaturesAsync(
        int windowDays = 90,
        CancellationToken ct = default)
    {
        int safeDays = Math.Clamp(windowDays, 7, 365);
        decimal weeks = safeDays / 7.0m;

        const string sql = @"
            WITH recent_jobs AS (
                SELECT
                    j.id,
                    j.area_id,
                    j.status,
                    j.created_at,
                    COALESCE((j.budget_min + j.budget_max) / 2.0, j.budget_max, j.budget_min) AS budget_mid
                FROM public.jobs j
                WHERE j.created_at >= now() - make_interval(days => @windowDays)
            ),
            job_offer_stats AS (
                SELECT
                    o.job_id,
                    MIN(o.created_at) AS first_offer_at,
                    COUNT(*)::bigint AS offer_count
                FROM public.offers o
                JOIN recent_jobs rj ON rj.id = o.job_id
                GROUP BY o.job_id
            ),
            area_jobs AS (
                SELECT
                    rj.id,
                    rj.area_id,
                    rj.status,
                    rj.created_at,
                    rj.budget_mid,
                    jos.first_offer_at,
                    COALESCE(jos.offer_count, 0) AS offer_count
                FROM recent_jobs rj
                LEFT JOIN job_offer_stats jos ON jos.job_id = rj.id
            ),
            area_supply AS (
                SELECT
                    pa.area_id,
                    COUNT(DISTINCT pa.professional_id)::int AS active_pros
                FROM public.professional_areas pa
                JOIN public.professional_profiles pp ON pp.profile_id = pa.professional_id
                JOIN public.profiles p ON p.id = pa.professional_id
                WHERE pp.status = 'approved'
                  AND COALESCE(p.is_suspended, false) = false
                GROUP BY pa.area_id
            ),
            area_agg AS (
                SELECT
                    a.id AS area_id,
                    a.name AS area_name,
                    COUNT(aj.id)::int AS job_count,
                    ROUND((COUNT(aj.id)::numeric / @weeks), 4) AS jobs_per_week,
                    ROUND(COALESCE(AVG(aj.offer_count), 0)::numeric, 4) AS offers_per_job,
                    ROUND(
                        COALESCE(
                            SUM(CASE WHEN aj.status = 'Completed' THEN 1 ELSE 0 END)::numeric /
                            NULLIF(SUM(CASE WHEN aj.status NOT IN ('Draft', 'Open') THEN 1 ELSE 0 END), 0),
                            0
                        ),
                        4
                    ) AS completion_rate,
                    PERCENTILE_CONT(0.5) WITHIN GROUP (
                        ORDER BY EXTRACT(EPOCH FROM (aj.first_offer_at - aj.created_at)) / 3600.0
                    ) FILTER (WHERE aj.first_offer_at IS NOT NULL AND aj.first_offer_at >= aj.created_at) AS median_hours_to_first_offer,
                    COALESCE(sup.active_pros, 0)::int AS active_pros,
                    PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY aj.budget_mid)
                        FILTER (WHERE aj.budget_mid IS NOT NULL AND aj.budget_mid > 0) AS median_budget
                FROM public.areas a
                LEFT JOIN area_jobs aj ON aj.area_id = a.id
                LEFT JOIN area_supply sup ON sup.area_id = a.id
                GROUP BY a.id, a.name, sup.active_pros
            )
            SELECT
                area_id,
                area_name,
                job_count,
                jobs_per_week,
                offers_per_job,
                completion_rate,
                ROUND(median_hours_to_first_offer::numeric, 4) AS median_hours_to_first_offer,
                active_pros,
                ROUND((active_pros::numeric / GREATEST(jobs_per_week, 0.25)), 4) AS supply_to_demand_ratio,
                ROUND(median_budget::numeric, 2) AS median_budget
            FROM area_agg
            ORDER BY area_id ASC
            LIMIT 200;";

        var rows = new List<AreaSegmentFeatureRow>();
        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("windowDays", safeDays);
        cmd.Parameters.AddWithValue("weeks", weeks);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            rows.Add(new AreaSegmentFeatureRow(
                reader.GetInt64(0),
                reader.GetString(1),
                reader.GetInt32(2),
                reader.GetDecimal(3),
                reader.GetDecimal(4),
                reader.GetDecimal(5),
                reader.IsDBNull(6) ? null : reader.GetDecimal(6),
                reader.GetInt32(7),
                reader.GetDecimal(8),
                reader.IsDBNull(9) ? null : reader.GetDecimal(9)));
        }

        return rows;
    }

    public async Task SaveInsightSnapshotAsync(
        Guid adminId,
        string kind,
        string payloadJson,
        string provenance,
        string auditAction,
        string auditDetailsJson,
        CancellationToken ct = default)
    {
        const string upsertSql = @"
            INSERT INTO public.insight_snapshots (kind, payload, provenance, computed_at, computed_by)
            VALUES (@kind, @payload::jsonb, @provenance, now(), @adminId)
            ON CONFLICT (kind) DO UPDATE
            SET payload = EXCLUDED.payload,
                provenance = EXCLUDED.provenance,
                computed_at = now(),
                computed_by = EXCLUDED.computed_by;";

        const string auditSql = @"
            INSERT INTO public.admin_actions (admin_id, action, target_type, target_id, details, created_at)
            VALUES (@adminId, @auditAction, 'insight_snapshot', @kind, @details::jsonb, now());";

        await using var conn = CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        await using (var cmd = new NpgsqlCommand(upsertSql, conn, tx))
        {
            cmd.Parameters.AddWithValue("kind", kind);
            cmd.Parameters.Add(new NpgsqlParameter("payload", NpgsqlDbType.Jsonb) { Value = payloadJson });
            cmd.Parameters.AddWithValue("provenance", provenance);
            cmd.Parameters.AddWithValue("adminId", adminId);
            await cmd.ExecuteNonQueryAsync(ct);
        }

        await using (var auditCmd = new NpgsqlCommand(auditSql, conn, tx))
        {
            auditCmd.Parameters.AddWithValue("adminId", adminId);
            auditCmd.Parameters.AddWithValue("auditAction", auditAction);
            auditCmd.Parameters.AddWithValue("kind", kind);
            auditCmd.Parameters.Add(new NpgsqlParameter("details", NpgsqlDbType.Jsonb) { Value = auditDetailsJson });
            await auditCmd.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
    }
}
