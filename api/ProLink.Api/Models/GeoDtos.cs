namespace ProLink.Api.Models;

public sealed record JobLocationInput(double? Lat, double? Lng, string? AddressNote);

public sealed record JobLocationWrite(decimal Lat, decimal Lng, string? AddressNote);

public sealed record ServiceAreaRecord(
    decimal MinLat,
    decimal MaxLat,
    decimal MinLng,
    decimal MaxLng,
    string Label);

public sealed record AreaRecord(long Id, string Name, decimal? Lat, decimal? Lng);

public sealed record AreaEdgeRecord(long FromArea, long ToArea, int Minutes);

public sealed record ProLocationRequest(double? Lat, double? Lng, int TravelMinutes);

public sealed record HomeAreaDto(long Id, string Name);

public sealed record CoveredAreaDto(long AreaId, string Name, int Minutes);

public sealed record ProLocationResponse(
    HomeAreaDto HomeArea,
    IReadOnlyList<CoveredAreaDto> Covered,
    bool Truncated);

public sealed record VisibleJobAreaRecord(Guid JobId, long AreaId);

public sealed record OfferBaseAreaRecord(Guid OfferId, long BaseAreaId);
