namespace ProLink.Engine.Structures;

public readonly record struct AreaEdge(long ToAreaId, int Minutes);

// Directed travel-time adjacency list over service area IDs backed by GrowableArray.
public sealed class AreaGraph
{
    private readonly Dictionary<long, GrowableArray<AreaEdge>> _adjacency = new();

    public int NodeCount => _adjacency.Count;

    public int EdgeCount { get; private set; }

    public void AddNode(long areaId)
    {
        if (!_adjacency.ContainsKey(areaId))
        {
            _adjacency[areaId] = new GrowableArray<AreaEdge>(4);
        }
    }

    public void AddEdge(long fromAreaId, long toAreaId, int minutes)
    {
        if (minutes <= 0 || fromAreaId == toAreaId)
        {
            return;
        }

        AddNode(fromAreaId);
        AddNode(toAreaId);
        _adjacency[fromAreaId].Add(new AreaEdge(toAreaId, minutes));
        EdgeCount++;
    }

    public bool ContainsNode(long areaId) => _adjacency.ContainsKey(areaId);

    public bool TryGetNeighbors(long areaId, out GrowableArray<AreaEdge> neighbors) =>
        _adjacency.TryGetValue(areaId, out neighbors!);
}
