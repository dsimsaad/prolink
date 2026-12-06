"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Crosshair,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
  Trash2,
} from "lucide-react";
import {
  boundsCenter,
  computeFallbackBounds,
  fetchServiceAreaBounds,
  findNearestAreaPreview,
  getMapAttribution,
  getMapTileUrl,
  isInsideServiceArea,
  type GeoArea,
  type LatLngPoint,
  type MapCoverageCircle,
  type MapDemandCircle,
  type MapOpportunityMarker,
  type ServiceAreaBounds,
} from "@/lib/geo/helpers";
import {
  formatAreaDisplayName,
  resolveNearestLahorePlace,
  searchLocalLahorePlaces,
  type LocationSearchResult,
} from "@/lib/geo/lahore-places";
import { syncMapLayers } from "@/components/map/map-layers";

export interface MapPickerProps {
  mode: "pick" | "view";
  areas: GeoArea[];
  value?: LatLngPoint | null;
  onChange?: (point: LatLngPoint | null) => void;
  onLocationLabelChange?: (label: string | null) => void;
  selectedLabel?: string | null;
  approximateCircle?: (LatLngPoint & { label?: string }) | null;
  coverageCircles?: MapCoverageCircle[];
  markers?: MapOpportunityMarker[];
  demandCircles?: MapDemandCircle[];
  onMarkerNavigate?: (href: string) => void;
  heightClassName?: string;
  instructionsText?: string;
}

function getGeolocationErrorMessage(code: number): string {
  if (code === 1) {
    return "Location permission was denied. Type your location above or click directly on the map.";
  }
  if (code === 2) {
    return "Your device could not determine a location right now. Type your location above or click the map.";
  }
  if (code === 3) {
    return "Location lookup timed out after 10 seconds. Type your location above or click the map.";
  }
  return "Could not read your current location. Type your location above or click the map.";
}

export function MapPicker({
  mode,
  areas,
  value = null,
  onChange,
  onLocationLabelChange,
  selectedLabel = null,
  approximateCircle = null,
  coverageCircles,
  markers,
  demandCircles,
  onMarkerNavigate,
  heightClassName = "h-72",
  instructionsText,
}: MapPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const initialCenterRef = useRef<LatLngPoint | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const reverseSeqRef = useRef(0);

  const [bounds, setBounds] = useState<ServiceAreaBounds>(() =>
    computeFallbackBounds(areas)
  );
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [tileError, setTileError] = useState<boolean>(false);
  const [locating, setLocating] = useState<boolean>(false);

  const [areaQuery, setAreaQuery] = useState<string>("");
  const [resultsOpen, setResultsOpen] = useState<boolean>(false);
  const [remoteResults, setRemoteResults] = useState<LocationSearchResult[]>(
    []
  );
  const [searchingPlaces, setSearchingPlaces] = useState<boolean>(false);
  const [resolvedPlaceLabel, setResolvedPlaceLabel] = useState<string | null>(
    null
  );
  const [flyTarget, setFlyTarget] = useState<{
    lat: number;
    lng: number;
    zoom: number;
    seq: number;
  } | null>(null);

  const boundsRef = useRef(bounds);
  const areasRef = useRef(areas);
  const onChangeRef = useRef(onChange);
  const onLocationLabelChangeRef = useRef(onLocationLabelChange);

  useEffect(() => {
    boundsRef.current = bounds;
    areasRef.current = areas;
    onChangeRef.current = onChange;
    onLocationLabelChangeRef.current = onLocationLabelChange;
  }, [bounds, areas, onChange, onLocationLabelChange]);

  const previewArea = useMemo(() => {
    if (!value) return null;
    return findNearestAreaPreview(value.lat, value.lng, areas);
  }, [value, areas]);

  const displayLocationLabel = useMemo(() => {
    if (!value) return null;
    if (resolvedPlaceLabel) return resolvedPlaceLabel;
    if (selectedLabel) return selectedLabel;
    if (previewArea) {
      return formatAreaDisplayName(
        previewArea.name,
        previewArea.lat,
        previewArea.lng
      );
    }
    return resolveNearestLahorePlace(value.lat, value.lng);
  }, [value, resolvedPlaceLabel, selectedLabel, previewArea]);

  const localMatches = useMemo(
    () => searchLocalLahorePlaces(areaQuery),
    [areaQuery]
  );

  const combinedResults = useMemo(() => {
    const merged: LocationSearchResult[] = [];
    const seen = new Set<string>();

    for (const item of [...localMatches, ...remoteResults]) {
      const key = item.label.trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
      if (merged.length >= 8) break;
    }

    return merged;
  }, [localMatches, remoteResults]);

  useEffect(() => {
    const q = areaQuery.trim();
    if (mode !== "pick" || !resultsOpen || q.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearchingPlaces(true);
      void fetch(`/api/geo/search?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) return { results: [] as LocationSearchResult[] };
          return (await res.json()) as { results?: LocationSearchResult[] };
        })
        .then((data) => {
          if (Array.isArray(data.results)) {
            setRemoteResults(data.results);
          }
        })
        .catch(() => {
          // Local matches remain visible even if remote lookup fails/aborts
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setSearchingPlaces(false);
          }
        });
    }, 280);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [areaQuery, resultsOpen, mode]);

  useEffect(() => {
    if (!resultsOpen) return;

    function handleOutsideClick(e: MouseEvent) {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setResultsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [resultsOpen]);

  const applyCandidatePoint = useCallback(
    (lat: number, lng: number, explicitLabel?: string) => {
      const activeBounds = boundsRef.current;
      if (!isInsideServiceArea(lat, lng, activeBounds)) {
        setErrorMessage(
          "That location is outside our current service area in Lahore."
        );
        setStatusMessage("Selected location is outside our service area.");
        return false;
      }

      const rounded: LatLngPoint = {
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
      };
      const quickLabel =
        explicitLabel?.trim() || resolveNearestLahorePlace(rounded.lat, rounded.lng);

      setErrorMessage(null);
      setResolvedPlaceLabel(quickLabel);
      setStatusMessage(`Location selected: ${quickLabel}.`);
      onChangeRef.current?.(rounded);
      onLocationLabelChangeRef.current?.(quickLabel);

      if (!explicitLabel) {
        const seq = ++reverseSeqRef.current;
        void fetch(
          `/api/geo/reverse?lat=${encodeURIComponent(rounded.lat)}&lng=${encodeURIComponent(rounded.lng)}`
        )
          .then(async (res) => {
            if (!res.ok) return null;
            return (await res.json()) as { label?: string };
          })
          .then((data) => {
            if (seq !== reverseSeqRef.current || !data?.label) return;
            setResolvedPlaceLabel(data.label);
            onLocationLabelChangeRef.current?.(data.label);
          })
          .catch(() => {
            // Quick nearest-place label already set
          });
      } else {
        reverseSeqRef.current += 1;
      }

      return true;
    },
    []
  );

  useEffect(() => {
    let active = true;
    void fetchServiceAreaBounds(areas).then((loaded) => {
      if (!active) return;
      setBounds(loaded);
      const map = mapRef.current;
      if (map) {
        map.setMaxBounds(
          L.latLngBounds(
            [loaded.minLat, loaded.minLng],
            [loaded.maxLat, loaded.maxLng]
          )
        );
      }
    });
    return () => {
      active = false;
    };
  }, [areas]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const initialBounds = boundsRef.current;
    const center =
      value ??
      approximateCircle ??
      (markers && markers.length > 0
        ? { lat: markers[0].lat, lng: markers[0].lng }
        : boundsCenter(initialBounds));
    initialCenterRef.current = center;

    const map = L.map(el, {
      center: [center.lat, center.lng],
      zoom: value || approximateCircle ? 14 : 12,
      minZoom: 10,
      maxZoom: 18,
      attributionControl: true,
      maxBounds: L.latLngBounds(
        [initialBounds.minLat, initialBounds.minLng],
        [initialBounds.maxLat, initialBounds.maxLng]
      ),
      maxBoundsViscosity: 0.8,
    });

    const tiles = L.tileLayer(getMapTileUrl(), {
      attribution: getMapAttribution(),
      maxZoom: 18,
      minZoom: 10,
      keepBuffer: 1,
      updateWhenIdle: true,
    });
    tiles.on("tileerror", () => {
      setTileError(true);
    });
    tiles.addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = layerGroup;

    if (mode === "pick") {
      map.on("click", (ev: L.LeafletMouseEvent) => {
        applyCandidatePoint(ev.latlng.lat, ev.latlng.lng);
      });
    }

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObserver.observe(el);
    const sizeTimer = setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 80);

    return () => {
      clearTimeout(sizeTimer);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // Map initializes once on mount; dynamic prop updates sync via the layer effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, applyCandidatePoint]);

  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    const fitBounds = syncMapLayers(group, {
      mode,
      value,
      approximateCircle,
      coverageCircles,
      markers,
      demandCircles,
      onNavigate: onMarkerNavigate,
      onPickDragEnd: (lat, lng) => {
        if (!applyCandidatePoint(lat, lng)) {
          // Re-sync layers so an out-of-bounds dragged pin returns to the previous valid position.
          syncMapLayers(group, {
            mode,
            value,
            approximateCircle,
            coverageCircles,
            markers,
            demandCircles,
            onNavigate: onMarkerNavigate,
          });
        }
      },
    });

    if (mode === "view" && fitBounds && fitBounds.isValid()) {
      map.fitBounds(fitBounds, { padding: [28, 28], maxZoom: 14 });
    }
  }, [
    mode,
    value,
    approximateCircle,
    coverageCircles,
    markers,
    demandCircles,
    onMarkerNavigate,
    applyCandidatePoint,
  ]);

  function handlePlaceAtCenter() {
    const map = mapRef.current;
    if (!map) return;
    const center = map.getCenter();
    applyCandidatePoint(center.lat, center.lng);
  }

  function handleClearPin() {
    reverseSeqRef.current += 1;
    setErrorMessage(null);
    setResolvedPlaceLabel(null);
    setStatusMessage("Pin cleared.");
    onChange?.(null);
    onLocationLabelChange?.(null);
  }

  function handleUseCurrentLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setErrorMessage("This browser does not support location lookup.");
      return;
    }

    setLocating(true);
    setErrorMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        if (applyCandidatePoint(lat, lng)) {
          mapRef.current?.flyTo([lat, lng], 15, { duration: 0.4 });
        }
      },
      (err) => {
        setLocating(false);
        setErrorMessage(getGeolocationErrorMessage(err.code));
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 }
    );
  }

  useEffect(() => {
    if (!flyTarget) return;
    mapRef.current?.flyTo([flyTarget.lat, flyTarget.lng], flyTarget.zoom, {
      duration: 0.45,
    });
  }, [flyTarget]);

  function handleSelectSearchResult(result: LocationSearchResult) {
    if (!isInsideServiceArea(result.lat, result.lng, bounds)) {
      setErrorMessage(
        "That location is outside our current service area in Lahore."
      );
      setStatusMessage("Selected location is outside our service area.");
      return;
    }

    const rounded: LatLngPoint = {
      lat: Number(result.lat.toFixed(6)),
      lng: Number(result.lng.toFixed(6)),
    };
    setErrorMessage(null);
    setResolvedPlaceLabel(result.label);
    setStatusMessage(`Location selected: ${result.label}.`);
    setAreaQuery(result.label);
    setResultsOpen(false);
    setFlyTarget((prev) => ({
      lat: rounded.lat,
      lng: rounded.lng,
      zoom: 15,
      seq: (prev?.seq ?? 0) + 1,
    }));
    onChange?.(rounded);
    onLocationLabelChange?.(result.label);
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setResultsOpen(false);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (combinedResults.length === 0) return;
      const firstInBounds = combinedResults.find((item) =>
        isInsideServiceArea(item.lat, item.lng, bounds)
      );
      if (firstInBounds) {
        handleSelectSearchResult(firstInBounds);
      } else {
        setErrorMessage(
          "No matching place inside our Lahore service area. Try another neighborhood or click on the map."
        );
      }
    }
  }

  return (
    <div className="space-y-3">
      {mode === "pick" && (
        <div className="space-y-2.5">
          <p className="text-xs text-[var(--text-muted)]">
            {instructionsText ??
              "Type your location to check if it is in our Lahore service area, click on the map, or use GPS."}
          </p>

          <div ref={searchBoxRef} className="relative">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={areaQuery}
                  onFocus={() => {
                    if (areaQuery.trim().length >= 2) {
                      setResultsOpen(true);
                    }
                  }}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setAreaQuery(nextVal);
                    if (nextVal.trim().length >= 2) {
                      setResultsOpen(true);
                    } else {
                      setResultsOpen(false);
                      setRemoteResults([]);
                      setSearchingPlaces(false);
                    }
                  }}
                  onKeyDown={handleSearchKeyDown}
                  aria-label="Type your location in Lahore"
                  placeholder="Type your location (e.g. Gulberg, DHA Phase 5, Model Town)..."
                  className="min-h-[44px] w-full rounded-full border-[1.5px] border-[var(--border)] bg-[var(--surface-tint)] pl-10 pr-9 text-sm text-[var(--text)] placeholder:text-[var(--muted)] shadow-[0_1px_2px_color-mix(in_srgb,_var(--ink)_4%,_transparent)] transition-all duration-150 hover:border-[var(--brand-soft-border)] hover:bg-[var(--surface-white)] focus:border-[var(--brand)] focus:bg-[var(--surface-white)] focus:outline-none focus:ring-4 focus:ring-[var(--brand)]/12"
                />
                {searchingPlaces && (
                  <Loader2
                    className="pointer-events-none absolute right-3.5 top-3.5 h-4 w-4 animate-spin text-[var(--primary)]"
                    aria-hidden="true"
                  />
                )}
              </div>

              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={locating}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-muted)] disabled:opacity-60"
              >
                <LocateFixed
                  className="h-4 w-4 text-[var(--primary)]"
                  aria-hidden="true"
                />
                <span>{locating ? "Locating..." : "Use my location"}</span>
              </button>
            </div>

            {resultsOpen && areaQuery.trim().length >= 2 && (
              <div
                role="listbox"
                aria-label="Matching locations"
                className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-64 overflow-y-auto rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-popover)]"
              >
                {combinedResults.length === 0 ? (
                  <div className="px-3 py-2.5 text-xs text-[var(--text-muted)]">
                    {searchingPlaces
                      ? "Searching Lahore locations..."
                      : "No matching place found — try another neighborhood name or click directly on the map."}
                  </div>
                ) : (
                  combinedResults.map((item) => {
                    const inside = isInsideServiceArea(
                      item.lat,
                      item.lng,
                      bounds
                    );
                    if (!inside) {
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] px-3 py-2 text-left opacity-75"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <AlertCircle
                              className="h-4 w-4 shrink-0 text-[var(--danger)]"
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-[var(--text)]">
                                {item.label}
                              </p>
                              {item.subtitle && (
                                <p className="truncate text-xs text-[var(--text-muted)]">
                                  {item.subtitle}
                                </p>
                              )}
                            </div>
                          </div>
                          <span className="shrink-0 rounded-full bg-[var(--danger-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--danger)]">
                            Outside service area
                          </span>
                        </div>
                      );
                    }

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectSearchResult(item)}
                        className="flex w-full items-center justify-between gap-3 rounded-[var(--radius-control)] px-3 py-2 text-left transition-colors duration-150 hover:bg-[var(--surface-muted)]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <MapPin
                            className="h-4 w-4 shrink-0 text-[var(--brand)]"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-[var(--text)]">
                              {item.label}
                            </p>
                            {item.subtitle && (
                              <p className="truncate text-xs text-[var(--text-muted)]">
                                {item.subtitle}
                              </p>
                            )}
                          </div>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--brand-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--brand)]">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          <span>In service area</span>
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="relative overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)]">
        <div
          ref={containerRef}
          className={`prolink-map-canvas w-full ${heightClassName}`}
          aria-label={
            mode === "pick" ? "Interactive service area map" : "Location map"
          }
        />
        {mode === "pick" && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <span className="h-3 w-3 rounded-full border-2 border-[var(--primary)] bg-[var(--surface)]/80" />
          </div>
        )}
      </div>

      {tileError && (
        <p
          role="status"
          className="rounded-[var(--radius-control)] border border-[var(--warning)]/25 bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--warning)]"
        >
          Map tiles could not load. You can still type your neighborhood above to
          select a covered location.
        </p>
      )}

      {errorMessage && (
        <p
          role="alert"
          className="rounded-[var(--radius-control)] border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-3 py-2 text-xs font-medium text-[var(--danger)]"
        >
          {errorMessage}
        </p>
      )}

      {mode === "pick" && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePlaceAtCenter}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-muted)]"
            >
              <Crosshair
                className="h-4 w-4 text-[var(--primary)]"
                aria-hidden="true"
              />
              <span>Place pin at map centre</span>
            </button>

            {value && (
              <button
                type="button"
                onClick={handleClearPin}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--danger)]/30 bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Clear pin</span>
              </button>
            )}
          </div>

          {displayLocationLabel && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-soft)] px-3 py-1 text-xs font-semibold text-[var(--brand)]">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Selected: {displayLocationLabel}</span>
            </span>
          )}
        </div>
      )}

      <div className="sr-only" aria-live="polite">
        {statusMessage}
      </div>
    </div>
  );
}
