import { haversineKm } from "@/lib/geo/helpers";

export interface LahorePlace {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
  aliases: string[];
}

export const LAHORE_PLACES: LahorePlace[] = [
  {
    id: "gulberg",
    name: "Gulberg II & III",
    subtitle: "Central Lahore · Liberty & MM Alam Road",
    lat: 31.5146,
    lng: 74.3489,
    aliases: ["gulberg", "gulberg 1", "gulberg 2", "gulberg 3", "liberty", "main boulevard"],
  },
  {
    id: "liberty-market",
    name: "Liberty Market",
    subtitle: "Gulberg III · Central Lahore",
    lat: 31.5112,
    lng: 74.3426,
    aliases: ["liberty market", "liberty roundabout", "gulberg"],
  },
  {
    id: "mm-alam",
    name: "MM Alam Road",
    subtitle: "Gulberg III · Central Lahore",
    lat: 31.5152,
    lng: 74.3517,
    aliases: ["mm alam", "m m alam", "gulberg"],
  },
  {
    id: "dha-phase-1",
    name: "DHA Phase 1",
    subtitle: "Defence Housing Authority · South East Lahore",
    lat: 31.4808,
    lng: 74.3847,
    aliases: ["dha 1", "dha phase 1", "defence phase 1"],
  },
  {
    id: "dha-phase-3",
    name: "DHA Phase 3 & 4",
    subtitle: "Defence Housing Authority · Lahore",
    lat: 31.4712,
    lng: 74.3775,
    aliases: ["dha", "dha 3", "dha phase 3", "dha 4", "dha phase 4", "y block", "z block"],
  },
  {
    id: "dha-phase-5",
    name: "DHA Phase 5",
    subtitle: "Defence Housing Authority · Ring Road Lahore",
    lat: 31.4547,
    lng: 74.3982,
    aliases: ["dha 5", "dha phase 5", "defence phase 5"],
  },
  {
    id: "dha-phase-6",
    name: "DHA Phase 6",
    subtitle: "Defence Housing Authority · Barki Road Lahore",
    lat: 31.4662,
    lng: 74.4426,
    aliases: ["dha 6", "dha phase 6", "defence phase 6"],
  },
  {
    id: "model-town",
    name: "Model Town",
    subtitle: "Central Park & Link Road · Lahore",
    lat: 31.4841,
    lng: 74.3277,
    aliases: ["model town", "model town link road", "itfaq"],
  },
  {
    id: "johar-town",
    name: "Johar Town",
    subtitle: "Expo Centre & Emporium · South West Lahore",
    lat: 31.4697,
    lng: 74.2728,
    aliases: ["johar town", "jt", "emporium", "expo centre", "g1 market"],
  },
  {
    id: "garden-town",
    name: "Garden Town",
    subtitle: "Barkat Market & Canal Bank · Lahore",
    lat: 31.4998,
    lng: 74.3245,
    aliases: ["garden town", "barkat market", "kalma chowk"],
  },
  {
    id: "faisal-town",
    name: "Faisal Town",
    subtitle: "Akbar Chowk & Kotha Pind · Lahore",
    lat: 31.4754,
    lng: 74.3075,
    aliases: ["faisal town", "akbar chowk", "maulana shaukat ali road"],
  },
  {
    id: "wapda-town",
    name: "Wapda Town",
    subtitle: "Phase 1 & 2 · South West Lahore",
    lat: 31.4388,
    lng: 74.2654,
    aliases: ["wapda town", "pia road", "wapda"],
  },
  {
    id: "cavalry-ground",
    name: "Cavalry Ground",
    subtitle: "Cantt · Central East Lahore",
    lat: 31.5008,
    lng: 74.3694,
    aliases: ["cavalry ground", "cavalry", "masood anwari"],
  },
  {
    id: "lahore-cantt",
    name: "Lahore Cantt",
    subtitle: "Fortress Stadium & Sarwar Road · Lahore",
    lat: 31.5256,
    lng: 74.3772,
    aliases: ["cantt", "lahore cantt", "fortress", "fortress stadium", "tufail road"],
  },
  {
    id: "shadman",
    name: "Shadman",
    subtitle: "Main Market & Canal Road · Lahore",
    lat: 31.5356,
    lng: 74.3318,
    aliases: ["shadman", "shadman 1", "shadman 2", "race course"],
  },
  {
    id: "jail-road",
    name: "Jail Road",
    subtitle: "Siddique Trade Centre & Kinnaird · Lahore",
    lat: 31.5315,
    lng: 74.3442,
    aliases: ["jail road", "shadman", "siddique trade", "race course park"],
  },
  {
    id: "mall-road",
    name: "Mall Road",
    subtitle: "Charing Cross & Alhamra · Central Lahore",
    lat: 31.5562,
    lng: 74.3248,
    aliases: ["mall road", "shahrah e quaid e azam", "charing cross", "regal"],
  },
  {
    id: "garhi-shahu",
    name: "Garhi Shahu",
    subtitle: "Allama Iqbal Road & Railway Station · Lahore",
    lat: 31.5582,
    lng: 74.3563,
    aliases: ["garhi shahu", "davis road", "empress road", "railway station"],
  },
  {
    id: "anarkali",
    name: "Anarkali & Lower Mall",
    subtitle: "Secretariat & Old Lahore",
    lat: 31.5685,
    lng: 74.3106,
    aliases: ["anarkali", "lower mall", "gc university", "urdu bazaar"],
  },
  {
    id: "iqbal-town",
    name: "Allama Iqbal Town",
    subtitle: "Moon Market & Karim Block · West Lahore",
    lat: 31.5137,
    lng: 74.2836,
    aliases: ["iqbal town", "allama iqbal town", "moon market", "karim block", "hunza block"],
  },
  {
    id: "township",
    name: "Township",
    subtitle: "Sector A–D & Madar-e-Millat Road · Lahore",
    lat: 31.4548,
    lng: 74.3037,
    aliases: ["township", "pindi stop", "college road"],
  },
  {
    id: "green-town",
    name: "Green Town",
    subtitle: "Bagrian & Hamdard Chowk · South Lahore",
    lat: 31.4342,
    lng: 74.3072,
    aliases: ["green town", "bagrian", "hamdard chowk"],
  },
  {
    id: "mughalpura",
    name: "Mughalpura",
    subtitle: "Canal Bank East & Shalimar Link · Lahore",
    lat: 31.5632,
    lng: 74.3742,
    aliases: ["mughalpura", "canal bank east", "ramgarh"],
  },
  {
    id: "shalimar",
    name: "Shalimar Town & Baghbanpura",
    subtitle: "GT Road & Shalimar Gardens · East Lahore",
    lat: 31.5844,
    lng: 74.3822,
    aliases: ["shalimar", "baghbanpura", "gt road", "shalimar gardens"],
  },
  {
    id: "kot-lakhpat",
    name: "Kot Lakhpat",
    subtitle: "Quaid-e-Azam Industrial Estate · South Lahore",
    lat: 31.4488,
    lng: 74.3442,
    aliases: ["kot lakhpat", "punjab society", "chungi amer sidhu"],
  },
  {
    id: "valencia",
    name: "Valencia Town",
    subtitle: "Defence Road · South West Lahore",
    lat: 31.4046,
    lng: 74.2602,
    aliases: ["valencia", "valencia town"],
  },
  {
    id: "askari-10",
    name: "Askari 10 & 11",
    subtitle: "Airport & Bedian Road · East Lahore",
    lat: 31.5228,
    lng: 74.4071,
    aliases: ["askari", "askari 10", "askari 11", "airport road", "allama iqbal airport"],
  },
  {
    id: "samnabad",
    name: "Samanabad",
    subtitle: "Main Boulevard & Mozang · West Central Lahore",
    lat: 31.5316,
    lng: 74.3022,
    aliases: ["samanabad", "samnabad", "mozang"],
  },
  {
    id: "sabzazar",
    name: "Sabzazar",
    subtitle: "Multan Road & Liaqat Chowk · West Lahore",
    lat: 31.5194,
    lng: 74.2598,
    aliases: ["sabzazar", "multan road"],
  },
  {
    id: "walton",
    name: "Walton Road",
    subtitle: "Walton Cantt & Defence Mor · Lahore",
    lat: 31.4878,
    lng: 74.3612,
    aliases: ["walton", "walton road", "defence mor", "qainchi"],
  },
  {
    id: "canal-road",
    name: "Canal Road & Muslim Town",
    subtitle: "Punjab University New Campus · Lahore",
    lat: 31.5136,
    lng: 74.3168,
    aliases: ["canal road", "muslim town", "muslim town mor", "campus", "fc college"],
  },
  {
    id: "ichhra",
    name: "Ichhra & Ferozepur Road",
    subtitle: "Main Ferozepur Road · Central Lahore",
    lat: 31.5295,
    lng: 74.3186,
    aliases: ["ichhra", "ferozepur road", "shama", "qartaba chowk"],
  },
];

const SYNTHETIC_AREA_LABELS: Record<number, string> = {
  1: "Gulberg / Liberty",
  2: "Shadman / Jail Road",
  3: "Cavalry Ground / Cantt",
  4: "Model Town / Walton",
  5: "Garden Town / Faisal Town",
  6: "Mall Road / Garhi Shahu",
  7: "Johar Town",
  8: "DHA Phase 3 & 4",
  9: "Anarkali / Lower Mall",
  10: "Township / Green Town",
  11: "Mughalpura / Shalimar",
  12: "DHA Phase 5 / Kot Lakhpat",
};

/**
 * Replaces placeholder database labels like "Area 01" .. "Area 12" with
 * real Lahore locality names while leaving genuine neighborhood names intact.
 */
export function formatAreaDisplayName(
  rawName: string | null | undefined,
  lat?: number | null,
  lng?: number | null
): string {
  const clean = (rawName ?? "").trim();
  if (!clean) return "Lahore";

  const match = /^area\s+0?(\d+)$/i.exec(clean);
  if (!match) {
    return clean;
  }

  const num = Number(match[1]);
  if (SYNTHETIC_AREA_LABELS[num]) {
    return SYNTHETIC_AREA_LABELS[num];
  }

  if (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  ) {
    return resolveNearestLahorePlace(lat, lng);
  }

  return `Sector ${num}, Lahore`;
}

export function resolveNearestLahorePlace(lat: number, lng: number): string {
  let best = LAHORE_PLACES[0];
  let bestDist = Number.POSITIVE_INFINITY;

  for (const place of LAHORE_PLACES) {
    const dist = haversineKm(lat, lng, place.lat, place.lng);
    if (dist < bestDist) {
      bestDist = dist;
      best = place;
    }
  }

  return best ? best.name : "Lahore";
}

export interface LocationSearchResult {
  id: string;
  label: string;
  subtitle: string;
  lat: number;
  lng: number;
}

export function searchLocalLahorePlaces(query: string): LocationSearchResult[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];

  const scored: Array<{ score: number; place: LahorePlace }> = [];

  for (const place of LAHORE_PLACES) {
    const nameLower = place.name.toLowerCase();
    const subLower = place.subtitle.toLowerCase();
    const aliasMatch = place.aliases.some((a) => a.includes(q));
    const aliasExact = place.aliases.some((a) => a === q || a.startsWith(q));

    let score = 0;
    if (nameLower === q) score = 100;
    else if (nameLower.startsWith(q)) score = 90;
    else if (aliasExact) score = 80;
    else if (nameLower.includes(q)) score = 70;
    else if (aliasMatch) score = 60;
    else if (subLower.includes(q)) score = 40;

    if (score > 0) {
      scored.push({ score, place });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 6).map(({ place }) => ({
    id: `local-${place.id}`,
    label: place.name,
    subtitle: place.subtitle,
    lat: place.lat,
    lng: place.lng,
  }));
}
