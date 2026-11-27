using ProLink.Engine.Algorithms;
using ProLink.Engine.Structures;
using Xunit;

namespace ProLink.Engine.Tests;

public sealed class GeoAndGraphTests
{
    [Fact]
    public void GeoMath_ComputesHaversineAndGridCentre()
    {
        Assert.Equal(0d, GeoMath.HaversineKm(31.52, 74.35, 31.52, 74.35), 6);

        double km = GeoMath.HaversineKm(31.5200, 74.3500, 31.5300, 74.3500);
        Assert.InRange(km, 1.05, 1.15);

        Assert.Equal(31.52500m, GeoMath.RoundToGrid(31.5234m, 0.01m));
        Assert.Equal(74.35500m, GeoMath.RoundToGrid(74.3587m, 0.01m));
    }

    [Fact]
    public void Dijkstra_FindsShortestPathOverMultiHopEdges_AndOmitsUnreachableNodes()
    {
        var graph = new AreaGraph();
        graph.AddEdge(1, 2, 10);
        graph.AddEdge(1, 3, 25);
        graph.AddEdge(2, 3, 8);
        graph.AddEdge(3, 4, 7);
        graph.AddNode(99);

        var distances = Dijkstra.ShortestMinutesFrom(graph, 1);

        Assert.Equal(0, distances[1]);
        Assert.Equal(10, distances[2]);
        Assert.Equal(18, distances[3]);
        Assert.Equal(25, distances[4]);
        Assert.False(distances.ContainsKey(99));

        Assert.Empty(Dijkstra.ShortestMinutesFrom(graph, 777));
    }

    [Fact]
    public void Dijkstra_ReachableWithin_LimitsTo12NearestWithDeterministicOrdering()
    {
        var graph = new AreaGraph();
        for (long id = 2; id <= 15; id++)
        {
            int minutes = (int)((id - 1) * 4);
            graph.AddEdge(1, id, minutes);
        }

        var distances = Dijkstra.ShortestMinutesFrom(graph, 1);
        var covered = Dijkstra.ReachableWithin(distances, 1, 90, 12, out bool truncated);

        Assert.True(truncated);
        Assert.Equal(12, covered.Length);
        Assert.Equal(1, covered[0].AreaId);
        Assert.Equal(0, covered[0].Minutes);
        Assert.Equal(12, covered[11].AreaId);
        Assert.Equal(44, covered[11].Minutes);
    }
}
