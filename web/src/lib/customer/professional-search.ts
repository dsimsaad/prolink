import type { MarketplaceProfessional } from "@/lib/customer/types";

export const SEARCH_SYNONYMS: Record<string, string[]> = {
  plumber: ["plumbing", "pipe", "leak", "drain", "faucet", "tap", "geyser", "sink"],
  plumbing: ["plumber", "pipe", "leak", "drain", "water", "sink"],
  electrician: ["electrical", "wiring", "breaker", "switch", "ups", "generator", "socket"],
  electrical: ["electrician", "wiring", "lights", "fan", "circuit"],
  painter: ["painting", "paint", "wall", "distemper", "polish", "whitewash"],
  painting: ["painter", "paint", "interior", "exterior", "wall"],
  carpenter: ["carpentry", "wood", "door", "cabinet", "furniture", "lock", "hinge"],
  carpentry: ["carpenter", "woodwork", "furniture", "door"],
  ac: ["ac repair and installation", "air conditioner", "hvac", "cooling", "compressor", "gas"],
  hvac: ["ac repair and installation", "air conditioner", "cooling"],
  mason: ["masonry", "tile", "marble", "cement", "brick", "plaster", "grout"],
  masonry: ["mason", "tiles", "construction", "cement"],
  cleaner: ["home cleaning", "cleaning", "deep clean", "sofa", "carpet", "kitchen"],
  maid: ["home cleaning", "cleaning"],
  cleaning: ["cleaner", "deep clean", "sanitization"],
  appliance: [
    "appliance repair",
    "fridge",
    "refrigerator",
    "washing machine",
    "microwave",
    "oven",
  ],
  fridge: ["appliance repair", "refrigerator", "freezer"],
  washer: ["appliance repair", "washing machine"],
  pest: ["pest control", "termite", "cockroach", "fumigation"],
};

const INTENT_RULES: Array<{ category: string; keywords: string[] }> = [
  {
    category: "Plumbing",
    keywords: ["plumber", "plumbing", "pipe", "leak", "sink", "drain", "tap", "faucet", "geyser", "toilet", "bathroom"],
  },
  {
    category: "Electrical",
    keywords: ["electrician", "electrical", "wiring", "short circuit", "breaker", "switch", "socket", "ups", "generator", "fan", "light"],
  },
  {
    category: "AC repair and installation",
    keywords: ["ac", "air conditioner", "hvac", "cooling", "compressor", "refrigerant", "split ac"],
  },
  {
    category: "Painting",
    keywords: ["painter", "painting", "paint", "wall", "distemper", "polish", "primer"],
  },
  {
    category: "Carpentry",
    keywords: ["carpenter", "carpentry", "wood", "door", "lock", "hinge", "cabinet", "cupboard", "furniture"],
  },
  {
    category: "Masonry",
    keywords: ["mason", "masonry", "tile", "tiles", "marble", "cement", "brick", "plaster", "grout"],
  },
  {
    category: "Home cleaning",
    keywords: ["cleaner", "cleaning", "maid", "deep clean", "sofa", "carpet", "kitchen clean"],
  },
  {
    category: "Appliance repair",
    keywords: ["appliance", "fridge", "refrigerator", "washer", "washing machine", "microwave", "oven", "dispenser"],
  },
];

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

export function detectQueryIntent(query: string): string | null {
  const lower = query.trim().toLowerCase();
  if (!lower) return null;

  let bestCategory: string | null = null;
  let bestScore = 0;
  for (const rule of INTENT_RULES) {
    let hits = 0;
    for (const kw of rule.keywords) {
      if (lower.includes(kw)) {
        hits += kw.includes(" ") ? 2 : 1;
      }
    }
    if (hits > bestScore) {
      bestScore = hits;
      bestCategory = rule.category;
    }
  }
  return bestScore > 0 ? bestCategory : null;
}

function buildExpandedTerms(query: string, detectedIntent: string | null): string[] {
  const baseTokens = tokenize(query);
  const expanded = new Set<string>(baseTokens);

  for (const tok of baseTokens) {
    const directSyns = SEARCH_SYNONYMS[tok];
    if (directSyns) {
      for (const s of directSyns) {
        for (const t of tokenize(s)) expanded.add(t);
      }
    }
    for (const [key, syns] of Object.entries(SEARCH_SYNONYMS)) {
      if (tok.length >= 4 && (key.startsWith(tok) || tok.startsWith(key))) {
        expanded.add(key);
        for (const s of syns.slice(0, 4)) {
          for (const t of tokenize(s)) expanded.add(t);
        }
      }
    }
  }

  if (detectedIntent) {
    for (const t of tokenize(detectedIntent)) expanded.add(t);
  }

  return Array.from(expanded);
}

export interface SearchRankResult {
  ids: string[];
  detectedIntent: string | null;
  engine: "local-tfidf" | "python-insight";
}

export function rankProfessionalsLocally(
  professionals: readonly Pick<
    MarketplaceProfessional,
    | "profile_id"
    | "full_name"
    | "bio"
    | "category_names"
    | "skill_tags"
    | "area_names"
    | "avg_rating"
    | "years_experience"
    | "availability"
  >[],
  query: string
): SearchRankResult {
  const clean = query.trim();
  if (!clean || professionals.length === 0) {
    return {
      ids: professionals.map((p) => p.profile_id),
      detectedIntent: null,
      engine: "local-tfidf",
    };
  }

  const detectedIntent = detectQueryIntent(clean);
  const queryTerms = buildExpandedTerms(clean, detectedIntent);
  const rawTokens = tokenize(clean);

  // Build corpus TF-IDF inverse document frequency across real professional docs
  const docsTokens = professionals.map((p) => {
    const weighted = [
      p.full_name,
      ...p.category_names,
      ...p.category_names,
      ...p.category_names,
      ...p.skill_tags,
      ...p.skill_tags,
      p.bio ?? "",
      ...p.area_names,
    ].join(" ");
    return tokenize(weighted);
  });

  const df = new Map<string, number>();
  for (const tokens of docsTokens) {
    const uniq = new Set(tokens);
    for (const t of uniq) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
  }

  const nDocs = professionals.length;
  const intentLower = (detectedIntent ?? "").toLowerCase();

  const scored: Array<{ id: string; score: number }> = [];

  for (let i = 0; i < professionals.length; i += 1) {
    const p = professionals[i];
    const docToks = docsTokens[i];
    const tf = new Map<string, number>();
    for (const t of docToks) {
      tf.set(t, (tf.get(t) ?? 0) + 1);
    }

    let tfidfScore = 0;
    for (const q of queryTerms) {
      const freq = tf.get(q) ?? 0;
      if (freq > 0) {
        const idf = Math.log((1 + nDocs) / (1 + (df.get(q) ?? 0))) + 1;
        tfidfScore += (1 + Math.log(freq)) * idf;
      }
    }

    const haystack = [
      p.full_name,
      ...p.category_names,
      ...p.skill_tags,
      p.bio ?? "",
      ...p.area_names,
    ]
      .join(" ")
      .toLowerCase();

    let directTokenHits = 0;
    for (const tok of rawTokens) {
      if (haystack.includes(tok)) directTokenHits += 1;
    }

    const hasIntentCategory =
      intentLower.length > 0 &&
      p.category_names.some((c) => c.toLowerCase().includes(intentLower));

    if (tfidfScore <= 0 && directTokenHits === 0 && !hasIntentCategory) {
      continue;
    }

    const qualityBoost =
      ((p.avg_rating ?? 3.5) / 5) * 0.4 +
      Math.min(p.years_experience, 20) * 0.015 +
      (p.availability === "available" ? 0.15 : 0) +
      (hasIntentCategory ? 1.5 : 0) +
      directTokenHits * 0.8;

    scored.push({
      id: p.profile_id,
      score: tfidfScore / Math.max(1, Math.sqrt(docToks.length)) + qualityBoost,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return {
    ids: scored.map((s) => s.id),
    detectedIntent,
    engine: "local-tfidf",
  };
}

export function matchesProfessionalSearch(
  pro: Pick<
    MarketplaceProfessional,
    | "profile_id"
    | "full_name"
    | "bio"
    | "category_names"
    | "skill_tags"
    | "area_names"
    | "avg_rating"
    | "years_experience"
    | "availability"
  >,
  query: string
): boolean {
  if (!query.trim()) return true;
  const res = rankProfessionalsLocally([pro], query);
  return res.ids.length > 0;
}
