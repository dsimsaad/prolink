using ProLink.Engine.Structures;

namespace ProLink.Engine.Algorithms;

public readonly record struct AreaDistance(long AreaId, int Minutes);

// Shortest-path travel-time computation over AreaGraph using IndexedPriorityQueue, MinHeap.TopK, and MergeSort.
public static class Dijkstra
{
    public static Dictionary<long, int> ShortestMinutesFrom(AreaGraph graph, long sourceAreaId)
    {
        if (graph is null)
        {
            throw new ArgumentNullException(nameof(graph));
        }

        var distances = new Dictionary<long, int>();
        if (!graph.ContainsNode(sourceAreaId))
        {
            return distances;
        }

        var queue = new IndexedPriorityQueue<long, int>((a, b) => a.CompareTo(b), Math.Max(16, graph.NodeCount));
        var settled = new HashSet<long>();

        distances[sourceAreaId] = 0;
        queue.Insert(sourceAreaId, 0);

        while (queue.Count > 0)
        {
            var current = queue.ExtractMin();
            long areaId = current.Key;
            int currentMinutes = current.Priority;

            if (!settled.Add(areaId))
            {
                continue;
            }

            if (!graph.TryGetNeighbors(areaId, out var neighbors))
            {
                continue;
            }

            for (int i = 0; i < neighbors.Count; i++)
            {
                var edge = neighbors[i];
                if (settled.Contains(edge.ToAreaId))
                {
                    continue;
                }

                int nextMinutes = currentMinutes + edge.Minutes;
                if (!distances.TryGetValue(edge.ToAreaId, out int knownMinutes))
                {
                    distances[edge.ToAreaId] = nextMinutes;
                    queue.Insert(edge.ToAreaId, nextMinutes);
                }
                else if (nextMinutes < knownMinutes)
                {
                    distances[edge.ToAreaId] = nextMinutes;
                    queue.UpdatePriority(edge.ToAreaId, nextMinutes);
                }
            }
        }

        return distances;
    }

    public static AreaDistance[] ReachableWithin(
        Dictionary<long, int> distances,
        long homeAreaId,
        int maxMinutes,
        int maxResults,
        out bool truncated)
    {
        if (distances is null)
        {
            throw new ArgumentNullException(nameof(distances));
        }

        var eligible = new List<AreaDistance> { new(homeAreaId, 0) };
        foreach (var pair in distances)
        {
            if (pair.Key != homeAreaId && pair.Value <= maxMinutes)
            {
                eligible.Add(new AreaDistance(pair.Key, pair.Value));
            }
        }

        truncated = eligible.Count > maxResults;
        if (maxResults <= 0)
        {
            return Array.Empty<AreaDistance>();
        }

        static int CompareDistance(AreaDistance a, AreaDistance b)
        {
            int byMinutes = a.Minutes.CompareTo(b.Minutes);
            return byMinutes != 0 ? byMinutes : a.AreaId.CompareTo(b.AreaId);
        }

        // MinHeap.TopK already extracts items ordered by CompareDistance
        return MinHeap<AreaDistance>.TopK(eligible, maxResults, CompareDistance);
    }
}
