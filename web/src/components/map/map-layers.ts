import L from "leaflet";
import type {
  LatLngPoint,
  MapCoverageCircle,
  MapDemandCircle,
  MapOpportunityMarker,
} from "@/lib/geo/helpers";

export interface MapLayerInput {
  mode: "pick" | "view";
  value: LatLngPoint | null;
  approximateCircle?: (LatLngPoint & { label?: string }) | null;
  coverageCircles?: MapCoverageCircle[];
  markers?: MapOpportunityMarker[];
  demandCircles?: MapDemandCircle[];
  onPickDragEnd?: (lat: number, lng: number) => void;
  onNavigate?: (href: string) => void;
}

function createPinIcon(className: string): L.DivIcon {
  return L.divIcon({
    className: "",
    html: `<span class="${className}" aria-hidden="true"></span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -14],
  });
}

function buildMarkerPopupElement(
  item: MapOpportunityMarker,
  onNavigate?: (href: string) => void
): HTMLElement {
  const root = document.createElement("div");
  root.className = "space-y-1.5 text-xs text-[#0C2A1B] min-w-[180px]";

  const meta = document.createElement("div");
  meta.className = "flex items-center gap-1.5 text-[11px] font-semibold text-[#34453B]";
  meta.textContent =
    item.urgency === "urgent"
      ? `${item.categoryName} · Urgent`
      : item.categoryName;

  const title = document.createElement("p");
  title.className = "font-bold text-[#0C2A1B] leading-snug";
  title.textContent = item.title;

  const link = document.createElement("a");
  link.href = item.href;
  link.className =
    "inline-block pt-0.5 font-semibold text-[#0F6B3E] underline";
  link.textContent = "View opportunity";
  if (onNavigate) {
    link.addEventListener("click", (ev) => {
      ev.preventDefault();
      onNavigate(item.href);
    });
  }

  root.append(meta, title, link);
  return root;
}

function addApproximateCircle(
  group: L.LayerGroup,
  circle: LatLngPoint & { label?: string }
): void {
  const ring = L.circle([circle.lat, circle.lng], {
    radius: 1000,
    color: "#0F6B3E",
    weight: 2,
    fillColor: "#2FAE60",
    fillOpacity: 0.16,
  });
  ring.bindTooltip(circle.label ?? "Approximate location", {
    direction: "top",
  });
  ring.addTo(group);
}

function addCoverageCircles(
  group: L.LayerGroup,
  circles: MapCoverageCircle[]
): void {
  for (const area of circles) {
    const ring = L.circle([area.lat, area.lng], {
      radius: 900,
      color: "#0D9488",
      weight: 1.5,
      fillColor: "#0D9488",
      fillOpacity: 0.18,
    });
    ring.bindTooltip(`${area.name}, ${area.minutes} min`, { direction: "top" });
    ring.addTo(group);
  }
}

function addDemandCircles(group: L.LayerGroup, items: MapDemandCircle[]): void {
  let maxCount = 1;
  for (const item of items) {
    if (item.jobCount > maxCount) {
      maxCount = item.jobCount;
    }
  }

  for (const item of items) {
    const ratio = item.jobCount / maxCount;
    const radius = item.jobCount > 0 ? 450 + Math.round(ratio * 1100) : 250;
    const ring = L.circle([item.lat, item.lng], {
      radius,
      color: item.jobCount > 0 ? "#0F6B3E" : "#6A7B70",
      weight: item.jobCount > 0 ? 2 : 1,
      fillColor: item.jobCount > 0 ? "#2FAE60" : "#94A3B8",
      fillOpacity: item.jobCount > 0 ? 0.28 : 0.12,
    });
    const label = `${item.name}: ${item.jobCount} ${item.jobCount === 1 ? "job" : "jobs"}`;
    ring.bindTooltip(label, { direction: "top" });
    ring.addTo(group);
  }
}

export function syncMapLayers(
  group: L.LayerGroup,
  input: MapLayerInput
): L.LatLngBounds | null {
  group.clearLayers();
  const points: L.LatLngExpression[] = [];

  if (input.approximateCircle) {
    addApproximateCircle(group, input.approximateCircle);
    points.push([input.approximateCircle.lat, input.approximateCircle.lng]);
  }

  if (input.coverageCircles && input.coverageCircles.length > 0) {
    addCoverageCircles(group, input.coverageCircles);
    for (const c of input.coverageCircles) {
      points.push([c.lat, c.lng]);
    }
  }

  if (input.demandCircles && input.demandCircles.length > 0) {
    addDemandCircles(group, input.demandCircles);
    for (const d of input.demandCircles) {
      points.push([d.lat, d.lng]);
    }
  }

  if (input.markers && input.markers.length > 0) {
    for (const item of input.markers.slice(0, 50)) {
      const icon = createPinIcon(
        item.urgency === "urgent" ? "prolink-map-pin-urgent" : "prolink-map-pin"
      );
      const marker = L.marker([item.lat, item.lng], { icon });
      marker.bindPopup(buildMarkerPopupElement(item, input.onNavigate));
      marker.addTo(group);
      points.push([item.lat, item.lng]);
    }
  }

  if (input.value) {
    const draggable = input.mode === "pick";
    const marker = L.marker([input.value.lat, input.value.lng], {
      icon: createPinIcon("prolink-map-pin"),
      draggable,
    });
    if (draggable && input.onPickDragEnd) {
      const handleDrag = input.onPickDragEnd;
      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        handleDrag(pos.lat, pos.lng);
      });
    }
    marker.addTo(group);
    points.push([input.value.lat, input.value.lng]);
  }

  return points.length > 1 ? L.latLngBounds(points) : null;
}
