"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, LocateFixed, MapPin, Search, Trash2 } from "lucide-react";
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
import { syncMapLayers } from "@/components/map/map-layers";

export interface MapPickerProps {
  mode: "pick" | "view";
  areas: GeoArea[];
  value?: LatLngPoint | null;
  onChange?: (point: LatLngPoint | null) => void;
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
    return "Location permission was denied. Pick a point on the map or use the service area list.";
  }
  if (code === 2) {
    return "Your device could not determine a location right now. Pick a point on the map instead.";
  }
  if (code === 3) {
    return "Location lookup timed out after 10 seconds. Pick a point on the map instead.";
  }
  return "Could not read your current location. Pick a point on the map instead.";
}

export function MapPicker({
  mode,
  areas,
  value = null,
  onChange,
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

  const [bounds, setBounds] = useState<ServiceAreaBounds>(() =>
    computeFallbackBounds(areas)
  );
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [tileError, setTileError] = useState<boolean>(false);
  const [locating, setLocating] = useState<boolean>(false);
  const [areaQuery, setAreaQuery] = useState<string>("");

  const boundsRef = useRef(bounds);
  const areasRef = useRef(areas);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    boundsRef.current = bounds;
    areasRef.current = areas;
    onChangeRef.current = onChange;
  }, [bounds, areas, onChange]);

  // Client-side centroid preview only; the server snap via snap_to_area is authoritative.
  const previewArea = useMemo(() => {
    if (!value) return null;
    return findNearestAreaPreview(value.lat, value.lng, areas);
  }, [value, areas]);

  const filteredAreas = useMemo(() => {
    const q = areaQuery.trim().toLowerCase();
    const withCoords = areas.filter(
      (a): a is GeoArea & { lat: number; lng: number } =>
        typeof a.lat === "number" && typeof a.lng === "number"
    );
    if (!q) return [];
    return withCoords
      .filter((a) => a.name.toLowerCase().includes(q))
      .slice(0, 6);
  }, [areas, areaQuery]);

  const applyCandidatePoint = useCallback((lat: number, lng: number) => {
    const activeBounds = boundsRef.current;
    if (!isInsideServiceArea(lat, lng, activeBounds)) {
      setErrorMessage("That point is outside our current service area.");
      setStatusMessage("Selected point is outside our current service area.");
      return false;
    }

    const rounded: LatLngPoint = {
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
    };
    const nearest = findNearestAreaPreview(
      rounded.lat,
      rounded.lng,
      areasRef.current
    );
    setErrorMessage(null);
    setStatusMessage(
      nearest ? `Pin placed. Area: ${nearest.name}.` : "Pin placed."
    );
    onChangeRef.current?.(rounded);
    return true;
  }, []);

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
    setErrorMessage(null);
    setStatusMessage("Pin cleared.");
    onChange?.(null);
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

  function handleJumpToArea(area: GeoArea) {
    if (typeof area.lat !== "number" || typeof area.lng !== "number") return;
    mapRef.current?.flyTo([area.lat, area.lng], 14, { duration: 0.4 });
    setAreaQuery(area.name);
    setStatusMessage(`Moved map view to ${area.name}.`);
  }

  return (
    <div className="space-y-3">
      {mode === "pick" && (
        <div className="space-y-2.5">
          <p className="text-xs text-[#34453B]">
            {instructionsText ??
              "Click the map or drag the pin to set a location. You can also search an area or place a pin at the map centre."}
          </p>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-3.5 h-3.5 w-3.5 text-[#4E6357]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={areaQuery}
                onChange={(e) => setAreaQuery(e.target.value)}
                aria-label="Search service areas on map"
                placeholder="Search service area to jump..."
                className="min-h-[44px] w-full rounded-xl border border-[#DCE8E0] bg-white pl-9 pr-3 text-xs text-[#0C2A1B] placeholder:text-[#4E6357] focus:border-[#0F6B3E] focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={locating}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE8E0] bg-white px-3.5 py-2 text-xs font-semibold text-[#0C2A1B] hover:bg-[#F4FAF6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F6B3E] disabled:opacity-60"
            >
              <LocateFixed className="h-4 w-4 text-[#0F6B3E]" aria-hidden="true" />
              <span>{locating ? "Locating..." : "Use my current location"}</span>
            </button>
          </div>

          {filteredAreas.length > 0 && (
            <div className="flex flex-wrap gap-1.5" role="list" aria-label="Matching areas">
              {filteredAreas.map((area) => (
                <button
                  key={area.id}
                  type="button"
                  onClick={() => handleJumpToArea(area)}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#DCE8E0] bg-[#F8FBF9] px-3 py-1.5 text-xs font-semibold text-[#0C2A1B] hover:bg-[#E6F4EA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F6B3E]"
                >
                  <MapPin className="h-3.5 w-3.5 text-[#0F6B3E]" aria-hidden="true" />
                  <span>{area.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="relative overflow-hidden rounded-xl border border-[#DCE8E0]">
        <div
          ref={containerRef}
          className={`prolink-map-canvas w-full ${heightClassName}`}
          aria-label={mode === "pick" ? "Interactive service area map" : "Location map"}
        />
        {mode === "pick" && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <span className="h-3 w-3 rounded-full border-2 border-[#0F6B3E] bg-white/80 shadow-xs" />
          </div>
        )}
      </div>

      {tileError && (
        <p
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
        >
          Map tiles could not load. You can still select a service area from the list.
        </p>
      )}

      {errorMessage && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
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
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DCE8E0] bg-white px-3.5 py-2 text-xs font-semibold text-[#0C2A1B] hover:bg-[#F4FAF6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F6B3E]"
            >
              <Crosshair className="h-4 w-4 text-[#0F6B3E]" aria-hidden="true" />
              <span>Place pin at map centre</span>
            </button>

            {value && (
              <button
                type="button"
                onClick={handleClearPin}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F6B3E]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Clear pin</span>
              </button>
            )}
          </div>

          {previewArea && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C5E6D0] bg-[#E6F4EA] px-3 py-1 text-xs font-semibold text-[#0A4F30]">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Area: {previewArea.name}</span>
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
