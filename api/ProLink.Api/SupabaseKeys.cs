using System.Text;
using Microsoft.IdentityModel.Tokens;

public class SupabaseKeys
{
    private sealed record JwksSnapshot(IReadOnlyList<SecurityKey> SigningKeys, JsonWebKeySet RawSet, DateTime FetchedAt);

    private readonly string _jwksUrl;
    private readonly string? _legacySecret;
    private readonly SecurityKey[]? _legacyKeys;
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(10) };
    private readonly object _refreshSync = new();
    private volatile JwksSnapshot? _snapshot;

    public SupabaseKeys(string jwksUrl, string? legacySecret)
    {
        _jwksUrl = jwksUrl;
        _legacySecret = legacySecret;
        if (!string.IsNullOrEmpty(legacySecret))
        {
            _legacyKeys = new[] { new SymmetricSecurityKey(Encoding.UTF8.GetBytes(legacySecret)) };
        }
    }

    public async Task WarmAsync(CancellationToken ct = default)
    {
        if (_legacyKeys is not null || string.IsNullOrWhiteSpace(_jwksUrl) || !_jwksUrl.StartsWith("http", StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        string json = await _http.GetStringAsync(_jwksUrl, ct);
        var set = new JsonWebKeySet(json);
        _snapshot = new JwksSnapshot(set.GetSigningKeys().ToArray(), set, DateTime.UtcNow);
    }

    public IEnumerable<SecurityKey> Resolve(string? kid)
    {
        if (_legacyKeys is not null)
        {
            return _legacyKeys;
        }

        var current = _snapshot;
        if (current is not null)
        {
            var age = DateTime.UtcNow - current.FetchedAt;
            bool unknownKid = kid is not null && !current.RawSet.Keys.Any(k => k.Kid == kid) && age > TimeSpan.FromMinutes(1);
            if (age <= TimeSpan.FromHours(1) && !unknownKid)
            {
                return current.SigningKeys;
            }
        }

        lock (_refreshSync)
        {
            current = _snapshot;
            var age = current is null ? TimeSpan.MaxValue : DateTime.UtcNow - current.FetchedAt;
            bool unknownKid = current is not null && kid is not null
                              && !current.RawSet.Keys.Any(k => k.Kid == kid) && age > TimeSpan.FromMinutes(1);

            if (current is null || age > TimeSpan.FromHours(1) || unknownKid)
            {
                string json = _http.GetStringAsync(_jwksUrl).GetAwaiter().GetResult();
                var set = new JsonWebKeySet(json);
                current = new JwksSnapshot(set.GetSigningKeys().ToArray(), set, DateTime.UtcNow);
                _snapshot = current;
            }

            return current.SigningKeys;
        }
    }
}
