namespace ProLink.Api.Services;

// Warms JWKS signing keys, service-area Dijkstra cache, and AdminEngineService snapshots in the background
// after Kestrel starts listening so /health responds immediately during cold starts.
public sealed class EngineWarmupService : BackgroundService
{
    private readonly SupabaseKeys _keys;
    private readonly GeoService _geoService;
    private readonly AdminEngineService _engineService;
    private readonly ILogger<EngineWarmupService> _logger;

    public EngineWarmupService(
        SupabaseKeys keys,
        GeoService geoService,
        AdminEngineService engineService,
        ILogger<EngineWarmupService> logger)
    {
        _keys = keys;
        _geoService = geoService;
        _engineService = engineService;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await Task.Yield();

        var jwksTask = WarmStepAsync("JWKS", () => _keys.WarmAsync(stoppingToken));
        var geoTask = WarmStepAsync("GeoService", () => _geoService.WarmAsync(stoppingToken));
        var engineTask = WarmStepAsync("AdminEngine", () => _engineService.ReloadAllAsync(stoppingToken));

        await Task.WhenAll(jwksTask, geoTask, engineTask);
    }

    private async Task WarmStepAsync(string stepName, Func<Task> work)
    {
        try
        {
            await work();
        }
        catch (OperationCanceledException)
        {
            // Ignore shutdown cancellations cleanly
        }
        catch (Exception ex)
        {
            // Unconfigured local/test runs intentionally omit DATABASE_URL or SUPABASE_URL
            _logger.LogDebug("Startup warmup skipped {Step}: {ErrorType}", stepName, ex.GetType().Name);
        }
    }
}
