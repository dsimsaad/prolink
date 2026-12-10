using System.Diagnostics;
using ProLink.Engine.Admin;
using ProLink.Engine.Algorithms;
using ProLink.Engine.Search;
using ProLink.Engine.Structures;

// Dependency-free micro-benchmarks for ProLink.Engine hot paths.
// Run with: dotnet run -c Release --project api/ProLink.Bench/ProLink.Bench.csproj

Console.WriteLine("ProLink.Engine Benchmarks (.NET 8 Release)");
Console.WriteLine("------------------------------------------------------------");

Benchmark("MergeSort 10k random ints", () =>
{
    var rng = new Random(42);
    var items = new int[10_000];
    for (int i = 0; i < items.Length; i++) items[i] = rng.Next();
    MergeSort.Sort(items, (a, b) => a.CompareTo(b));
}, iterations: 50);

Benchmark("MergeSort 10k already-sorted ints", () =>
{
    var items = new int[10_000];
    for (int i = 0; i < items.Length; i++) items[i] = i;
    MergeSort.Sort(items, (a, b) => a.CompareTo(b));
}, iterations: 100);

var docs = Enumerable.Range(0, 5_000)
    .Select(i => (Id: Guid.NewGuid().ToString(), Text: $"urgent plumbing repair pipe leak area {i % 12}"))
    .ToArray();

InvertedIndex? builtIndex = null;
Benchmark("InvertedIndex build (5k docs) + 1st Search", () =>
{
    var idx = new InvertedIndex();
    for (int i = 0; i < docs.Length; i++) idx.Add(docs[i].Id, docs[i].Text);
    idx.Search("plumbing pipe leak");
    builtIndex = idx;
}, iterations: 10);

Benchmark("InvertedIndex multi-token Search (5k docs)", () =>
{
    builtIndex!.Search("urgent plumbing pipe leak");
}, iterations: 500);

Benchmark("InvertedIndex CountTokenMatchesWithQueryCount", () =>
{
    builtIndex!.CountTokenMatchesWithQueryCount("urgent plumbing pipe leak", out _);
}, iterations: 500);

var trie = new Trie();
for (int i = 0; i < 5_000; i++) trie.Insert($"User Name {i}", $"u-{i}");
Benchmark("Trie StartsWith prefix lookup (5k users)", () =>
{
    trie.StartsWith("user name 12", 10);
}, iterations: 5_000);

var graph = new AreaGraph();
for (int i = 1; i <= 40; i++)
{
    for (int j = 1; j <= 4; j++)
    {
        graph.AddEdge(i, ((i + j) % 40) + 1, (i % 7) + 2);
    }
}
Benchmark("Dijkstra + IndexedPriorityQueue (40 areas, 160 edges)", () =>
{
    Dijkstra.ShortestMinutesFrom(graph, 1);
}, iterations: 2_000);

var now = DateTimeOffset.UtcNow;
var auditDesc = Enumerable.Range(0, 5_000)
    .Select(i => new AuditEntry($"id-{i:D5}", "adm", "Admin", "action", "job", "t", "{}", now.AddMinutes(-i)))
    .ToArray();
var auditIndex = new AuditIndex();
Benchmark("AuditIndex.Load (5k pre-sorted DESC rows)", () =>
{
    auditIndex.Load(auditDesc);
}, iterations: 100);

Benchmark("AuditIndex.CountPerDay (30 days)", () =>
{
    auditIndex.CountPerDay(30, now);
}, iterations: 5_000);

var queue = new ReviewQueue();
var queueItems = Enumerable.Range(0, 500)
    .Select(i => new ReviewQueueItem($"rep:{i}", (ReviewItemKind)((i % 3) + 1), $"{i}", "Item", "Sub", now.AddHours(-i), "/admin"))
    .ToArray();
queue.Load(queueItems, now);
Benchmark("ReviewQueue.Peek(20, now) over 500 items", () =>
{
    queue.Peek(20, now);
}, iterations: 2_000);

static void Benchmark(string name, Action action, int iterations)
{
    action(); // Warmup JIT
    GC.Collect();
    long allocBefore = GC.GetAllocatedBytesForCurrentThread();
    var sw = Stopwatch.StartNew();
    for (int i = 0; i < iterations; i++)
    {
        action();
    }
    sw.Stop();
    long allocAfter = GC.GetAllocatedBytesForCurrentThread();
    double avgMs = sw.Elapsed.TotalMilliseconds / iterations;
    double kbPerOp = (allocAfter - allocBefore) / 1024.0 / iterations;
    Console.WriteLine($"{name,-52} {avgMs,8:F4} ms/op   {kbPerOp,8:F2} KB/op");
}
