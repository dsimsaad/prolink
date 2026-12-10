namespace ProLink.Engine.Structures;

// Dynamic array backed by a raw T[] buffer that doubles when full.
// Needed by InvertedIndex posting lists to maintain sorted document IDs without framework collections.
// Complexity: Add is O(1) amortized, InsertAt is O(n), indexer is O(1).
public sealed class GrowableArray<T>
{
    private T[] _items;
    private int _count;

    public GrowableArray(int initialCapacity = 4)
    {
        int capacity = initialCapacity < 1 ? 4 : initialCapacity;
        _items = new T[capacity];
        _count = 0;
    }

    public int Count => _count;

    public T this[int index]
    {
        get
        {
            if (index < 0 || index >= _count)
            {
                throw new ArgumentOutOfRangeException(nameof(index));
            }
            return _items[index];
        }
        set
        {
            if (index < 0 || index >= _count)
            {
                throw new ArgumentOutOfRangeException(nameof(index));
            }
            _items[index] = value;
        }
    }

    public void Add(T item)
    {
        EnsureCapacity(_count + 1);
        _items[_count] = item;
        _count++;
    }

    public void InsertAt(int index, T item)
    {
        if (index < 0 || index > _count)
        {
            throw new ArgumentOutOfRangeException(nameof(index));
        }

        EnsureCapacity(_count + 1);
        if (index < _count)
        {
            Array.Copy(_items, index, _items, index + 1, _count - index);
        }

        _items[index] = item;
        _count++;
    }

    public T[] ToArray()
    {
        if (_count == 0)
        {
            return Array.Empty<T>();
        }

        var result = new T[_count];
        Array.Copy(_items, 0, result, 0, _count);
        return result;
    }

    // Sorts and deduplicates in-place using hand-written MergeSort.
    internal void SortUniqueInPlace(Comparison<T> comparison)
    {
        if (_count <= 1)
        {
            return;
        }

        bool alreadyStrictAscending = true;
        for (int i = 1; i < _count; i++)
        {
            if (comparison(_items[i - 1], _items[i]) >= 0)
            {
                alreadyStrictAscending = false;
                break;
            }
        }
        if (alreadyStrictAscending)
        {
            return;
        }

        var slice = new T[_count];
        Array.Copy(_items, 0, slice, 0, _count);
        Algorithms.MergeSort.Sort(slice, comparison);

        int write = 0;
        for (int read = 0; read < slice.Length; read++)
        {
            if (write == 0 || comparison(_items[write - 1], slice[read]) != 0)
            {
                _items[write] = slice[read];
                write++;
            }
        }

        if (write < _count)
        {
            Array.Clear(_items, write, _count - write);
            _count = write;
        }
    }

    private void EnsureCapacity(int required)
    {
        if (required <= _items.Length)
        {
            return;
        }

        int newCapacity = _items.Length * 2;
        if (newCapacity < required)
        {
            newCapacity = required;
        }

        var next = new T[newCapacity];
        Array.Copy(_items, 0, next, 0, _count);
        _items = next;
    }
}
