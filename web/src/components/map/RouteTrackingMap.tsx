"use client";

import "leaflet/dist/leaflet.css";
import "@/styles/map-overrides.css";
import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import {
  getMapAttribution,
  getMapTileUrl,
  type LatLngPoint,
} from "@/lib/geo/helpers";
import { cn } from "@/components/ui/cn";

export interface RouteTrackingMapProps {
  destination: LatLngPoint;
  destinationLabel: string;
  startPoint?: LatLngPoint | null;
  currentPosition?: LatLngPoint | null;
  currentLabel?: string;
  routeCoordinates: [number, number][];
  traveledTrail: [number, number][];
  isLive?: boolean;
  recenterToken?: number;
  heightClassName?: string;
}

function readCssToken(name: string): string {
  if (typeof window === "undefined") return "";
  return getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
}

function createStartIcon(): L.DivIcon {
  return L.divIcon({
    className: "",
    html: '<span class="prolink-map-pin-start" aria-hidden="true"></span>',
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    popupAnchor: [0, -10],
  });
}

function createDestinationIcon(): L.DivIcon {
  return L.divIcon({
    className: "",
    html: '<span class="prolink-map-pin-dest" aria-hidden="true"></span>',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -16],
  });
}

function createLiveProIcon(isLive: boolean): L.DivIcon {
  return L.divIcon({
    className: "",
    html: isLive
      ? '<span class="prolink-map-pin-live-wrap" aria-hidden="true"><span class="prolink-map-pin-live-pulse"></span><span class="prolink-map-pin-live"></span></span>'
      : '<span class="prolink-map-pin-live-wrap" aria-hidden="true"><span class="prolink-map-pin-live"></span></span>',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -18],
  });
}

export function RouteTrackingMap({
  destination,
  destinationLabel,
  startPoint = null,
  currentPosition = null,
  currentLabel = "Professional",
  routeCoordinates,
  traveledTrail,
  isLive = false,
  recenterToken = 0,
  heightClassName = "h-80 sm:h-96",
}: RouteTrackingMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const staticLayerRef = useRef<L.LayerGroup | null>(null);
  const liveMarkerRef = useRef<L.Marker | null>(null);
  const liveMarkerStateRef = useRef<boolean | null>(null);
  const hasFittedInitialRef = useRef<boolean>(false);
  const lastRecenterTokenRef = useRef<number>(recenterToken);

  const [tileError, setTileError] = useState(false);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [destination.lat, destination.lng],
      zoom: 13,
      zoomControl: true,
    });

    const tileLayer = L.tileLayer(getMapTileUrl(), {
      attribution: getMapAttribution(),
      maxZoom: 19,
    });
    tileLayer.on("tileerror", () => {
      setTileError(true);
    });
    tileLayer.on("load", () => {
      setTileError(false);
    });
    tileLayer.addTo(map);

    const staticLayer = L.layerGroup().addTo(map);
    mapRef.current = map;
    staticLayerRef.current = staticLayer;

    return () => {
      map.remove();
      mapRef.current = null;
      staticLayerRef.current = null;
      liveMarkerRef.current = null;
      liveMarkerStateRef.current = null;
      hasFittedInitialRef.current = false;
    };
  }, [destination.lat, destination.lng]);

  // Sync polylines & static pins
  useEffect(() => {
    const map = mapRef.current;
    const layer = staticLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    const brandColor = readCssToken("--brand") || "currentColor";
    const successColor = readCssToken("--success") || "currentColor";

    const boundPoints: L.LatLngExpression[] = [
      [destination.lat, destination.lng],
    ];

    if (routeCoordinates.length >= 2) {
      L.polyline(routeCoordinates, {
        color: brandColor,
        weight: 5,
        opacity: 0.88,
        lineJoin: "round",
        lineCap: "round",
      }).addTo(layer);
      for (const pt of routeCoordinates) {
        boundPoints.push(pt);
      }
    }

    if (traveledTrail.length >= 2) {
      L.polyline(traveledTrail, {
        color: successColor,
        weight: 5,
        opacity: 0.95,
        lineJoin: "round",
        lineCap: "round",
      }).addTo(layer);
      for (const pt of traveledTrail) {
        boundPoints.push(pt);
      }
    }

    if (startPoint) {
      const startMarker = L.marker([startPoint.lat, startPoint.lng], {
        icon: createStartIcon(),
      });
      startMarker.bindTooltip("Start location", { direction: "top" });
      startMarker.addTo(layer);
      boundPoints.push([startPoint.lat, startPoint.lng]);
    }

    const destMarker = L.marker([destination.lat, destination.lng], {
      icon: createDestinationIcon(),
    });
    destMarker.bindTooltip(destinationLabel, { direction: "top" });
    destMarker.addTo(layer);

    if (currentPosition) {
      boundPoints.push([currentPosition.lat, currentPosition.lng]);
    }

    const shouldRecenter =
      recenterToken !== lastRecenterTokenRef.current ||
      (!hasFittedInitialRef.current && boundPoints.length > 1);

    if (shouldRecenter) {
      lastRecenterTokenRef.current = recenterToken;
      if (boundPoints.length > 1) {
        hasFittedInitialRef.current = true;
        map.fitBounds(L.latLngBounds(boundPoints), {
          padding: [42, 42],
          maxZoom: 16,
        });
      } else {
        map.setView([destination.lat, destination.lng], 14);
      }
    }
  }, [
    destination.lat,
    destination.lng,
    destinationLabel,
    startPoint,
    currentPosition,
    routeCoordinates,
    traveledTrail,
    recenterToken,
  ]);

  // Smoothly update live professional marker without recreating map/layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!currentPosition) {
      if (liveMarkerRef.current) {
        liveMarkerRef.current.remove();
        liveMarkerRef.current = null;
        liveMarkerStateRef.current = null;
      }
      return;
    }

    if (!liveMarkerRef.current) {
      const marker = L.marker([currentPosition.lat, currentPosition.lng], {
        icon: createLiveProIcon(isLive),
        zIndexOffset: 500,
      });
      marker.bindTooltip(currentLabel, { direction: "top" });
      marker.addTo(map);
      liveMarkerRef.current = marker;
      liveMarkerStateRef.current = isLive;
    } else {
      liveMarkerRef.current.setLatLng([
        currentPosition.lat,
        currentPosition.lng,
      ]);
      if (liveMarkerStateRef.current !== isLive) {
        liveMarkerRef.current.setIcon(createLiveProIcon(isLive));
        liveMarkerStateRef.current = isLive;
      }
      liveMarkerRef.current.setTooltipContent(currentLabel);
    }
  }, [currentPosition, currentLabel, isLive]);

  return (
    <div className="relative overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface-muted)]">
      <div
        ref={containerRef}
        className={cn("w-full", heightClassName)}
        aria-label="Route and live tracking map"
      />
      {tileError && (
        <div
          role="status"
          className="flex items-center gap-2 border-t border-[var(--border)] bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--warning)]"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Map tiles could not load right now, but live route coordinates and
            progress metrics remain active.
          </span>
        </div>
      )}
    </div>
  );
}
