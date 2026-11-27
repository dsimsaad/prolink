namespace ProLink.Engine.Algorithms;

// Great-circle distance and grid-cell rounding helpers used for area snapping and privacy rounding.
public static class GeoMath
{
    private const double EarthRadiusKm = 6371.0;

    public static double HaversineKm(double lat1, double lng1, double lat2, double lng2)
    {
        double dLat = ToRadians(lat2 - lat1);
        double dLng = ToRadians(lng2 - lng1);
        double rLat1 = ToRadians(lat1);
        double rLat2 = ToRadians(lat2);

        double sinLat = Math.Sin(dLat / 2.0);
        double sinLng = Math.Sin(dLng / 2.0);
        double a = (sinLat * sinLat) + (Math.Cos(rLat1) * Math.Cos(rLat2) * sinLng * sinLng);
        double clamped = Math.Min(1.0, Math.Max(0.0, a));
        return 2.0 * EarthRadiusKm * Math.Asin(Math.Sqrt(clamped));
    }

    public static decimal RoundToGrid(decimal value, decimal step = 0.01m)
    {
        if (step <= 0m)
        {
            throw new ArgumentOutOfRangeException(nameof(step), "Grid step must be positive.");
        }

        decimal cellIndex = Math.Floor(value / step);
        decimal center = (cellIndex + 0.5m) * step;
        return Math.Round(center, 5, MidpointRounding.AwayFromZero);
    }

    private static double ToRadians(double degrees) => degrees * (Math.PI / 180.0);
}
