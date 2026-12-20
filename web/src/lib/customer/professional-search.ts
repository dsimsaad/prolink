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

type SearchableProfessional = Pick<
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
>;

interface IndexedProfessionalDoc {
  id: string;
  tf: Map<string, number>;
  normDenom: number;
  haystack: string;
  categoriesLower: string[];
  baseQualityBoost: number;
}

export interface ProfessionalSearchIndex {
  docs: IndexedProfessionalDoc[];
  df: Map<string, number>;
  allIds: string[];
}

export function buildProfessionalSearchIndex(
  professionals: readonly SearchableProfessional[]
): ProfessionalSearchIndex {
  const df = new Map<string, number>();
  const docs: IndexedProfessionalDoc[] = new Array(professionals.length);
  const allIds: string[] = new Array(professionals.length);

  for (let i = 0; i < professionals.length; i += 1) {
    const p = professionals[i];
    allIds[i] = p.profile_id;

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
    const docToks = tokenize(weighted);
    const tf = new Map<string, number>();
    for (const tok of docToks) {
      tf.set(tok, (tf.get(tok) ?? 0) + 1);
    }
    for (const uniqTok of tf.keys()) {
      df.set(uniqTok, (df.get(uniqTok) ?? 0) + 1);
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

    docs[i] = {
      id: p.profile_id,
      tf,
      normDenom: Math.max(1, Math.sqrt(docToks.length)),
      haystack,
      categoriesLower: p.category_names.map((c) => c.toLowerCase()),
      baseQualityBoost:
        ((p.avg_rating ?? 3.5) / 5) * 0.4 +
        Math.min(p.years_experience, 20) * 0.015 +
        (p.availability === "available" ? 0.15 : 0),
    };
  }

  return { docs, df, allIds };
}

export function rankIndexedProfessionals(
  index: ProfessionalSearchIndex,
  query: string
): SearchRankResult {
  const clean = query.trim();
  if (!clean || index.docs.length === 0) {
    return {
      ids: index.allIds,
      detectedIntent: null,
      engine: "local-tfidf",
    };
  }

  const detectedIntent = detectQueryIntent(clean);
  const queryTerms = buildExpandedTerms(clean, detectedIntent);
  const rawTokens = tokenize(clean);
  const nDocs = index.docs.length;
  const intentLower = (detectedIntent ?? "").toLowerCase();

  // Precompute IDF once per query term rather than per (doc, term)
  const queryIdfs = queryTerms.map(
    (q) => Math.log((1 + nDocs) / (1 + (index.df.get(q) ?? 0))) + 1
  );

  const scored: Array<{ id: string; score: number }> = [];

  for (let i = 0; i < nDocs; i += 1) {
    const doc = index.docs[i];

    let tfidfScore = 0;
    for (let j = 0; j < queryTerms.length; j += 1) {
      const freq = doc.tf.get(queryTerms[j]) ?? 0;
      if (freq > 0) {
        tfidfScore += (1 + Math.log(freq)) * queryIdfs[j];
      }
    }

    let directTokenHits = 0;
    for (let j = 0; j < rawTokens.length; j += 1) {
      if (doc.haystack.includes(rawTokens[j])) directTokenHits += 1;
    }

    const hasIntentCategory =
      intentLower.length > 0 &&
      doc.categoriesLower.some((c) => c.includes(intentLower));

    if (tfidfScore <= 0 && directTokenHits === 0 && !hasIntentCategory) {
      continue;
    }

    const qualityBoost =
      doc.baseQualityBoost +
      (hasIntentCategory ? 1.5 : 0) +
      directTokenHits * 0.8;

    scored.push({
      id: doc.id,
      score: tfidfScore / doc.normDenom + qualityBoost,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return {
    ids: scored.map((s) => s.id),
    detectedIntent,
    engine: "local-tfidf",
  };
}

export function rankProfessionalsLocally(
  professionals: readonly SearchableProfessional[],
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
  return rankIndexedProfessionals(
    buildProfessionalSearchIndex(professionals),
    clean
  );
}
