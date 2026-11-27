using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ProLink.Api.Data;
using ProLink.Api.Models;
using ProLink.Engine.Rules;

namespace ProLink.Api.Tests;

public sealed class GeoApiIntegrationTests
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
    public async Task GeoEndpoints_Return401WithoutToken_AndRejectInvalidOrOutsideLocations()
    {
        var repo = new FakeAdminRepository();
        await using var factory = CreateFactory(repo);
        using var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("/pro/location/preview", new
        {
            lat = 31.5204,
            lng = 74.3587,
            travelMinutes = 30,
        })).StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PutAsJsonAsync("/pro/location", new
        {
            lat = 31.5204,
            lng = 74.3587,
            travelMinutes = 30,
        })).StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/pro/opportunities/travel-hints")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync($"/jobs/{Guid.NewGuid()}/offers/travel-hints")).StatusCode);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.NormalUserId.ToString());

        var badLat = await client.PostAsJsonAsync("/jobs", new
        {
            title = "Fix kitchen pipe leak",
            description = "Water is leaking from the P-trap under the kitchen sink.",
            categoryId = 1,
            areaId = 1,
            urgency = "normal",
            publish = false,
            location = new { lat = 95.0, lng = 74.35, addressNote = "Gate 1" },
        });
        Assert.Equal(HttpStatusCode.BadRequest, badLat.StatusCode);
        using var badLatDoc = JsonDocument.Parse(await badLat.Content.ReadAsStringAsync());
        Assert.Equal("invalid_location", badLatDoc.RootElement.GetProperty("code").GetString());

        var longNote = await client.PostAsJsonAsync("/jobs", new
        {
            title = "Fix kitchen pipe leak",
            description = "Water is leaking from the P-trap under the kitchen sink.",
            categoryId = 1,
            areaId = 1,
            urgency = "normal",
            publish = false,
            location = new { lat = 31.5204, lng = 74.3587, addressNote = new string('a', 201) },
        });
        Assert.Equal(HttpStatusCode.BadRequest, longNote.StatusCode);
        using var longNoteDoc = JsonDocument.Parse(await longNote.Content.ReadAsStringAsync());
        Assert.Equal("invalid_location", longNoteDoc.RootElement.GetProperty("code").GetString());

        var outsideResp = await client.PostAsJsonAsync("/jobs", new
        {
            title = "Fix kitchen pipe leak",
            description = "Water is leaking from the P-trap under the kitchen sink.",
            categoryId = 1,
            areaId = 1,
            urgency = "normal",
            publish = false,
            location = new { lat = 31.9900, lng = 74.3587, addressNote = "Outside bounds" },
        });
        Assert.Equal(HttpStatusCode.BadRequest, outsideResp.StatusCode);
        using var outsideDoc = JsonDocument.Parse(await outsideResp.Content.ReadAsStringAsync());
        Assert.Equal("outside_service_area", outsideDoc.RootElement.GetProperty("code").GetString());
    }

    [Fact]
    public async Task CustomerJobWithLocation_SnapsArea_StoresApproxAndExact_AndSupportsDraftEditAndClear()
    {
        var repo = new FakeAdminRepository();
        await using var factory = CreateFactory(repo);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.NormalUserId.ToString());

        // Area 02 is at (31.530000, 74.340000); pass areaId=1 in request and verify server snaps to Area 02.
        var createResp = await client.PostAsJsonAsync("/jobs", new
        {
            title = "Replace bathroom mixer tap",
            description = "The hot water mixer tap in the main bathroom is dripping constantly.",
            categoryId = 1,
            areaId = 1,
            urgency = "normal",
            publish = false,
            location = new
            {
                lat = 31.5299,
                lng = 74.3402,
                addressNote = "  Street 4,\u0007 House 12  ",
            },
        });
        Assert.Equal(HttpStatusCode.Created, createResp.StatusCode);

        using var createdDoc = JsonDocument.Parse(await createResp.Content.ReadAsStringAsync());
        Guid jobId = createdDoc.RootElement.GetProperty("id").GetGuid();
        Assert.Equal(2, createdDoc.RootElement.GetProperty("areaId").GetInt64());
        Assert.Equal("Area 02", createdDoc.RootElement.GetProperty("areaName").GetString());
        Assert.Equal(31.52500m, createdDoc.RootElement.GetProperty("approxLat").GetDecimal());
        Assert.Equal(74.34500m, createdDoc.RootElement.GetProperty("approxLng").GetDecimal());

        Assert.True(repo.JobLocations.TryGetValue(jobId, out var storedLoc));
        Assert.Equal(31.5299m, storedLoc!.Lat);
        Assert.Equal(74.3402m, storedLoc.Lng);
        Assert.Equal("Street 4, House 12", storedLoc.AddressNote);

        // Omit location during draft patch -> preserves exact and approx locations
        var omitLocPatch = await client.PatchAsJsonAsync($"/jobs/{jobId}", new
        {
            title = "Replace bathroom mixer tap and pipe",
            description = "The hot water mixer tap and angle valve need replacement.",
            categoryId = 1,
            areaId = 2,
            urgency = "urgent",
        });
        Assert.Equal(HttpStatusCode.OK, omitLocPatch.StatusCode);
        Assert.True(repo.JobLocations.ContainsKey(jobId));

        // Update draft with explicit location: null -> clears exact and approx locations
        var clearLocPatch = await client.PatchAsJsonAsync($"/jobs/{jobId}", new
        {
            title = "Replace bathroom mixer tap and pipe",
            description = "The hot water mixer tap and angle valve need replacement.",
            categoryId = 1,
            areaId = 1,
            urgency = "urgent",
            location = (object?)null,
        });
        Assert.Equal(HttpStatusCode.OK, clearLocPatch.StatusCode);
        using var clearedDoc = JsonDocument.Parse(await clearLocPatch.Content.ReadAsStringAsync());
        Assert.Equal(1, clearedDoc.RootElement.GetProperty("areaId").GetInt64());
        Assert.Equal(JsonValueKind.Null, clearedDoc.RootElement.GetProperty("approxLat").ValueKind);
        Assert.Equal(JsonValueKind.Null, clearedDoc.RootElement.GetProperty("approxLng").ValueKind);
        Assert.False(repo.JobLocations.ContainsKey(jobId));
    }

    [Fact]
    public async Task ProLocationPreview_ComputesGraphCoverageAndNearest12WithoutWriting()
    {
        var repo = new FakeAdminRepository();
        repo.Areas = Enumerable.Range(1, 15)
            .Select(i => new AreaRecord(i, $"Area {i:00}", 31.50m + (i * 0.002m), 74.30m + (i * 0.002m)))
            .ToList();
        repo.AreaEdges = new List<AreaEdgeRecord>();
        for (long i = 2; i <= 15; i++)
        {
            repo.AreaEdges.Add(new AreaEdgeRecord(1, i, (int)(i * 3)));
        }

        await using var factory = CreateFactory(repo);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.Pro1Id.ToString());

        var previewResp = await client.PostAsJsonAsync("/pro/location/preview", new
        {
            lat = 31.5021,
            lng = 74.3021,
            travelMinutes = 60,
        });
        Assert.Equal(HttpStatusCode.OK, previewResp.StatusCode);

        using var doc = JsonDocument.Parse(await previewResp.Content.ReadAsStringAsync());
        Assert.Equal(1, doc.RootElement.GetProperty("homeArea").GetProperty("id").GetInt64());
        Assert.True(doc.RootElement.GetProperty("truncated").GetBoolean());

        var covered = doc.RootElement.GetProperty("covered").EnumerateArray().ToArray();
        Assert.Equal(12, covered.Length);
        Assert.Equal(1, covered[0].GetProperty("areaId").GetInt64());
        Assert.Equal(0, covered[0].GetProperty("minutes").GetInt32());
        Assert.Equal(12, covered[11].GetProperty("areaId").GetInt64());
        Assert.Equal(36, covered[11].GetProperty("minutes").GetInt32());

        Assert.Empty(repo.ProfessionalLocations);
        Assert.Empty(repo.ProfessionalAreas);
    }

    [Fact]
    public async Task PutProLocation_RequiresApprovedPro_AndReplacesServiceAreas()
    {
        var repo = new FakeAdminRepository();
        repo.ProfessionalAreas[FakeAdminRepository.Pro1Id] = new List<long> { 3 };

        await using var factory = CreateFactory(repo);
        using var client = factory.CreateClient();

        // Pending pro -> 403 not_approved
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.PendingProId.ToString());
        var pendingResp = await client.PutAsJsonAsync("/pro/location", new
        {
            lat = 31.5204,
            lng = 74.3587,
            travelMinutes = 15,
        });
        Assert.Equal(HttpStatusCode.Forbidden, pendingResp.StatusCode);
        using var pendingDoc = JsonDocument.Parse(await pendingResp.Content.ReadAsStringAsync());
        Assert.Equal("not_approved", pendingDoc.RootElement.GetProperty("code").GetString());

        // Approved pro -> 200 OK and replaces areas (Area 01 at 0 min, Area 03 at 12 min, Area 02 at 15 min)
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.Pro1Id.ToString());
        var okResp = await client.PutAsJsonAsync("/pro/location", new
        {
            lat = 31.5204,
            lng = 74.3587,
            travelMinutes = 15,
        });
        Assert.Equal(HttpStatusCode.OK, okResp.StatusCode);
        Assert.True(repo.ProfessionalLocations.TryGetValue(FakeAdminRepository.Pro1Id, out var savedLoc));
        Assert.Equal(1, savedLoc.BaseAreaId);
        Assert.Equal(new long[] { 1, 2, 3 }, repo.ProfessionalAreas[FakeAdminRepository.Pro1Id].ToArray());
    }

    [Fact]
    public async Task TravelHints_RespectVisibility50IdLimitAndOfferOwnership()
    {
        var repo = new FakeAdminRepository();
        var openJob = new CustomerJobRecord(
            Guid.NewGuid(),
            FakeAdminRepository.NormalUserId,
            "Open kitchen repair",
            "Replace pipe under sink in kitchen.",
            1,
            3,
            null,
            null,
            "normal",
            JobStateMachine.Open,
            null,
            DateTimeOffset.UtcNow.AddDays(5),
            DateTimeOffset.UtcNow,
            DateTimeOffset.UtcNow);
        var draftJob = openJob with { Id = Guid.NewGuid(), Status = JobStateMachine.Draft };
        var otherAssignedJob = openJob with
        {
            Id = Guid.NewGuid(),
            Status = JobStateMachine.Assigned,
            AssignedProfessionalId = FakeAdminRepository.Pro2Id,
        };
        repo.CustomerJobs[openJob.Id] = openJob;
        repo.CustomerJobs[draftJob.Id] = draftJob;
        repo.CustomerJobs[otherAssignedJob.Id] = otherAssignedJob;

        var offerId = Guid.NewGuid();
        repo.JobOffers[openJob.Id] = new List<JobOfferRecord>
        {
            new(offerId, openJob.Id, FakeAdminRepository.Pro1Id, "pending", 2500m, 0m, 25),
        };

        await using var factory = CreateFactory(repo);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.Pro1Id.ToString());

        // No base location saved yet -> empty object
        var emptyHintsResp = await client.GetAsync($"/pro/opportunities/travel-hints?jobIds={openJob.Id}");
        Assert.Equal(HttpStatusCode.OK, emptyHintsResp.StatusCode);
        Assert.Equal("{}", await emptyHintsResp.Content.ReadAsStringAsync());

        // Save base location at Area 01
        repo.ProfessionalLocations[FakeAdminRepository.Pro1Id] = (31.5204m, 74.3587m, 1, 30);

        // Over 50 IDs -> 400 invalid_query
        string tooManyIds = string.Join(",", Enumerable.Range(0, 51).Select(_ => Guid.NewGuid()));
        var overLimitResp = await client.GetAsync($"/pro/opportunities/travel-hints?jobIds={tooManyIds}");
        Assert.Equal(HttpStatusCode.BadRequest, overLimitResp.StatusCode);
        using var overLimitDoc = JsonDocument.Parse(await overLimitResp.Content.ReadAsStringAsync());
        Assert.Equal("invalid_query", overLimitDoc.RootElement.GetProperty("code").GetString());

        // Returns minutes for open job only; omits draft and job assigned to another pro
        var hintsResp = await client.GetAsync($"/pro/opportunities/travel-hints?jobIds={openJob.Id},{draftJob.Id},{otherAssignedJob.Id}");
        Assert.Equal(HttpStatusCode.OK, hintsResp.StatusCode);
        using var hintsDoc = JsonDocument.Parse(await hintsResp.Content.ReadAsStringAsync());
        Assert.Equal(12, hintsDoc.RootElement.GetProperty(openJob.Id.ToString()).GetInt32());
        Assert.False(hintsDoc.RootElement.TryGetProperty(draftJob.Id.ToString(), out _));
        Assert.False(hintsDoc.RootElement.TryGetProperty(otherAssignedJob.Id.ToString(), out _));

        // Customer offer travel hints: non-owner gets 404; owner gets minutes only
        var nonOwnerResp = await client.GetAsync($"/jobs/{openJob.Id}/offers/travel-hints");
        Assert.Equal(HttpStatusCode.NotFound, nonOwnerResp.StatusCode);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.NormalUserId.ToString());
        var ownerResp = await client.GetAsync($"/jobs/{openJob.Id}/offers/travel-hints");
        Assert.Equal(HttpStatusCode.OK, ownerResp.StatusCode);
        using var ownerDoc = JsonDocument.Parse(await ownerResp.Content.ReadAsStringAsync());
        Assert.Equal(12, ownerDoc.RootElement.GetProperty(offerId.ToString()).GetInt32());
    }

    [Fact]
    public async Task GeoEndpoints_EnforceRateLimit_AndEngineReloadClearsGeoCache()
    {
        var repo = new FakeAdminRepository();
        await using var factory = CreateFactory(repo, permitLimit: 2);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.Pro1Id.ToString());

        var r1 = await client.PostAsJsonAsync("/pro/location/preview", new { lat = 31.5204, lng = 74.3587, travelMinutes = 20 });
        Assert.Equal(HttpStatusCode.OK, r1.StatusCode);

        // Mutate graph edge in repository; cached graph still sees 15 min until engine reload
        repo.AreaEdges[0] = new AreaEdgeRecord(1, 2, 7);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.AdminId.ToString());
        var reloadResp = await client.PostAsync("/admin/engine/reload", null);
        Assert.Equal(HttpStatusCode.OK, reloadResp.StatusCode);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", FakeAdminRepository.Pro1Id.ToString());
        var r2 = await client.PostAsJsonAsync("/pro/location/preview", new { lat = 31.5204, lng = 74.3587, travelMinutes = 20 });
        Assert.Equal(HttpStatusCode.OK, r2.StatusCode);
        using var r2Doc = JsonDocument.Parse(await r2.Content.ReadAsStringAsync());
        var area2 = r2Doc.RootElement.GetProperty("covered").EnumerateArray().First(e => e.GetProperty("areaId").GetInt64() == 2);
        Assert.Equal(7, area2.GetProperty("minutes").GetInt32());

        // Third request for Pro1 within window -> 429
        var r3 = await client.PostAsJsonAsync("/pro/location/preview", new { lat = 31.5204, lng = 74.3587, travelMinutes = 20 });
        Assert.Equal(HttpStatusCode.TooManyRequests, r3.StatusCode);
    }
}
