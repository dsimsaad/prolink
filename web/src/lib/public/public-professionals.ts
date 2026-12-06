import { getDefaultProfessionalImage } from "@/lib/customer/marketplace-images";
import {
  SEARCH_SYNONYMS,
  detectQueryIntent,
} from "@/lib/customer/professional-search";

export interface PublicLandingProfessional {
  profile_id: string;
  full_name: string;
  bio: string | null;
  image_url: string;
  years_experience: number;
  availability: "available" | "busy" | "offline";
  verified: boolean;
  rating_count: number;
  avg_rating: number | null;
  level: number;
  category_names: string[];
  skill_tags: string[];
  area_names: string[];
  is_live_db: boolean;
}

export interface PublicProfessionalSearchResponse {
  query: string;
  detectedIntent: string | null;
  totalCount: number;
  professionals: PublicLandingProfessional[];
  source: "supabase" | "seeded-fallback";
}

const URDU_TERM_MAPPINGS: Array<{ pattern: RegExp; english: string }> = [
  { pattern: /اے\s*سی/g, english: "ac air conditioner cooling" },
  { pattern: /کولنگ/g, english: "cooling ac refrigerator" },
  { pattern: /پلمب|پلمبر/g, english: "plumber plumbing" },
  { pattern: /پائپ/g, english: "pipe plumbing" },
  { pattern: /لیک|لیکیج/g, english: "leak water pipe" },
  { pattern: /واٹر\s*ٹینک|ٹینک/g, english: "water tank pump" },
  { pattern: /گیزر/g, english: "geyser water" },
  { pattern: /نل|نلک/g, english: "tap mixer sink" },
  { pattern: /الیکٹریشن|بجلی/g, english: "electrician electrical wiring" },
  { pattern: /یو\s*پی\s*ایس/g, english: "ups inverter wiring" },
  { pattern: /بریکر|ٹرپ/g, english: "breaker panel tripping short circuit" },
  { pattern: /وائرنگ/g, english: "wiring electrical" },
  { pattern: /پنکھا|لائٹ/g, english: "fan light electrical" },
  { pattern: /پینٹ|رنگ/g, english: "painting painter wall" },
  { pattern: /بڑھئی|لکڑی|دروازہ|الماری/g, english: "carpentry carpenter wood door cabinet" },
  { pattern: /ٹائل|ماربل|چنائی|پلستر|میسن/g, english: "masonry mason tile marble plaster" },
  { pattern: /صفائی|کلیننگ|صوفہ|قالین/g, english: "home cleaning deep clean sofa carpet" },
  { pattern: /فریج/g, english: "refrigerator fridge appliance" },
  { pattern: /واشنگ\s*مشین/g, english: "washing machine appliance" },
  { pattern: /مائیکروویو|اوون/g, english: "microwave oven appliance" },
  { pattern: /سولر/g, english: "solar panel inverter" },
  { pattern: /سی\s*سی\s*ٹی\s*وی|کیمرہ/g, english: "cctv camera security" },
  { pattern: /دیمک|کیڑے/g, english: "termite pest control" },
  { pattern: /جنریٹر/g, english: "generator repair" },
  { pattern: /ویلڈنگ|گیٹ/g, english: "welding gate grill" },
];

export function normalizeUrduSearchQuery(query: string): string {
  const trimmed = query.trim();
  if (!trimmed) return "";

  const extras: string[] = [];
  for (const mapping of URDU_TERM_MAPPINGS) {
    if (mapping.pattern.test(trimmed)) {
      extras.push(mapping.english);
    }
  }

  return extras.length > 0 ? `${trimmed} ${extras.join(" ")}` : trimmed;
}

const SEARCH_STOP_WORDS = new Set([
  "and",
  "or",
  "the",
  "for",
  "with",
  "from",
  "in",
  "on",
  "to",
  "of",
  "at",
  "by",
  "is",
  "are",
  "not",
  "repair",
  "installation",
  "home",
  "service",
  "fix",
]);

function tokenizeClean(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !SEARCH_STOP_WORDS.has(t));
}

export function rankPublicProfessionals(
  professionals: readonly PublicLandingProfessional[],
  rawQuery: string
): {
  matched: PublicLandingProfessional[];
  detectedIntent: string | null;
} {
  const normalized = normalizeUrduSearchQuery(rawQuery);
  const clean = normalized.trim();
  if (!clean) {
    return { matched: [...professionals], detectedIntent: null };
  }

  const detectedIntent = detectQueryIntent(clean);
  const baseTokens = tokenizeClean(clean);
  const expanded = new Set<string>(baseTokens);

  for (const tok of baseTokens) {
    const directSyns = SEARCH_SYNONYMS[tok];
    if (directSyns) {
      for (const syn of directSyns) {
        for (const st of tokenizeClean(syn)) {
          expanded.add(st);
        }
      }
    }
    for (const [key, syns] of Object.entries(SEARCH_SYNONYMS)) {
      if (tok.length >= 4 && (key.startsWith(tok) || tok.startsWith(key))) {
        expanded.add(key);
        for (const syn of syns.slice(0, 4)) {
          for (const st of tokenizeClean(syn)) {
            expanded.add(st);
          }
        }
      }
    }
  }

  const intentLower = (detectedIntent ?? "").toLowerCase();
  const rawLower = rawQuery.trim().toLowerCase();

  const docsTokens = professionals.map((p) => {
    const weighted = [
      p.full_name,
      ...p.category_names,
      ...p.category_names,
      ...p.skill_tags,
      ...p.skill_tags,
      p.bio ?? "",
      ...p.area_names,
    ].join(" ");
    return tokenizeClean(weighted);
  });

  const df = new Map<string, number>();
  for (const tokens of docsTokens) {
    for (const t of new Set(tokens)) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
  }

  const nDocs = professionals.length;
  const scored: Array<{ pro: PublicLandingProfessional; score: number }> = [];

  for (let i = 0; i < professionals.length; i += 1) {
    const p = professionals[i];
    const docToks = docsTokens[i];
    const tf = new Map<string, number>();
    for (const t of docToks) {
      tf.set(t, (tf.get(t) ?? 0) + 1);
    }

    let tfidfScore = 0;
    for (const q of expanded) {
      const freq = tf.get(q) ?? 0;
      if (freq > 0) {
        const idf = Math.log((1 + nDocs) / (1 + (df.get(q) ?? 0))) + 1;
        tfidfScore += (1 + Math.log(freq)) * idf;
      }
    }

    const nameLower = p.full_name.toLowerCase();
    const areaJoined = p.area_names.join(" ").toLowerCase();
    const skillJoined = p.skill_tags.join(" ").toLowerCase();
    const catJoined = p.category_names.join(" ").toLowerCase();

    let directHits = 0;
    for (const tok of baseTokens) {
      if (
        nameLower.includes(tok) ||
        catJoined.includes(tok) ||
        skillJoined.includes(tok) ||
        areaJoined.includes(tok)
      ) {
        directHits += 1;
      }
    }

    const exactNameMatch = rawLower.length >= 2 && nameLower.includes(rawLower);
    const hasIntentCategory =
      intentLower.length > 0 &&
      p.category_names.some((c) => c.toLowerCase() === intentLower);

    if (
      tfidfScore <= 0 &&
      directHits === 0 &&
      !exactNameMatch &&
      !hasIntentCategory
    ) {
      continue;
    }

    const qualityBoost =
      ((p.avg_rating ?? 3.5) / 5) * 0.4 +
      Math.min(p.years_experience, 20) * 0.015 +
      (p.availability === "available" ? 0.15 : 0) +
      (hasIntentCategory ? 2.0 : 0) +
      (exactNameMatch ? 2.5 : 0) +
      directHits * 0.9;

    scored.push({
      pro: p,
      score: tfidfScore / Math.max(1, Math.sqrt(docToks.length)) + qualityBoost,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return {
    matched: scored.map((s) => s.pro),
    detectedIntent,
  };
}

interface RawSeedPro {
  idx: number;
  full_name: string;
  primary_category: string;
  secondary_category: string | null;
  skill_tags: string[];
  years_experience: number;
  availability: "available" | "busy" | "offline";
  rating_count: number;
  rating_sum: number;
  area_names: string[];
  bio: string;
}

const RAW_SEED_PROS: RawSeedPro[] = [
  // 1. PLUMBING
  {
    idx: 1,
    full_name: "Muhammad Tariq Mehmood",
    primary_category: "Plumbing",
    secondary_category: null,
    skill_tags: ["PPRC Piping", "Geyser Installation", "Water Motor Repair", "Leak Detection"],
    years_experience: 11,
    availability: "available",
    rating_count: 28,
    rating_sum: 136,
    area_names: ["Cavalry Ground", "Gulberg", "Lahore Cantt"],
    bio: "Master plumber with 11 years of experience in PPRC/uPVC piping, underground tank valves, bathroom concealed fittings, and instant/gas geyser servicing across Lahore.",
  },
  {
    idx: 2,
    full_name: "Bilal Ahmed Qureshi",
    primary_category: "Plumbing",
    secondary_category: "Appliance repair",
    skill_tags: ["Kitchen Sink Mixer", "Drain Unblocking", "Flush Tank Repair", "Pressure Pump"],
    years_experience: 7,
    availability: "available",
    rating_count: 19,
    rating_sum: 89,
    area_names: ["Gulberg II", "Model Town", "Garden Town"],
    bio: "Reliable residential plumber specializing in concealed cistern repairs, kitchen drain traps, pressure booster pumps, and emergency pipe leak fixes.",
  },
  {
    idx: 3,
    full_name: "Sajid Hussain Bhatti",
    primary_category: "Plumbing",
    secondary_category: null,
    skill_tags: ["Borewell Pump", "Overhead Tank", "Sanitary Fitting", "Sewerage Line"],
    years_experience: 14,
    availability: "available",
    rating_count: 34,
    rating_sum: 162,
    area_names: ["Johar Town", "Faisal Town", "Wapda Town"],
    bio: "Senior sanitary and plumbing contractor handling full house bathroom renovations, automatic tank level controllers, and main water line replacements.",
  },
  {
    idx: 4,
    full_name: "Imran Raza Gillani",
    primary_category: "Plumbing",
    secondary_category: null,
    skill_tags: ["Gas Geyser", "Thermostat Valve", "Tap Replacement", "Pipe Welding"],
    years_experience: 5,
    availability: "busy",
    rating_count: 11,
    rating_sum: 50,
    area_names: ["Lahore Cantt", "Walton", "DHA"],
    bio: "Quick-response plumber for geyser servicing, washroom mixer installations, and kitchen sink blockages with clean, mess-free workmanship.",
  },

  // 2. ELECTRICAL
  {
    idx: 5,
    full_name: "Usman Ghani Butt",
    primary_category: "Electrical",
    secondary_category: null,
    skill_tags: ["DB Board Wiring", "UPS Changeover", "Earthing", "Breaker Panel"],
    years_experience: 12,
    availability: "available",
    rating_count: 31,
    rating_sum: 151,
    area_names: ["Model Town", "Gulberg", "Faisal Town"],
    bio: "Licensed electrician experienced in three-phase distribution boards, UPS/generator automatic changeover switches, surge protection, and fault tracing.",
  },
  {
    idx: 6,
    full_name: "Kamran Akmal Sheikh",
    primary_category: "Electrical",
    secondary_category: "Appliance repair",
    skill_tags: ["Short Circuit Fix", "Ceiling Fan", "Chandelier Fitting", "LED Lighting"],
    years_experience: 8,
    availability: "available",
    rating_count: 22,
    rating_sum: 103,
    area_names: ["DHA Phase 3", "Lahore Cantt", "Cavalry Ground"],
    bio: "DHA and Cantt electrical specialist for short-circuit diagnostics, concealed house wiring, smart dimmer switches, and outdoor security floodlights.",
  },
  {
    idx: 7,
    full_name: "Hamza Bin Khalid",
    primary_category: "Electrical",
    secondary_category: null,
    skill_tags: ["Inverter Wiring", "Single Phase", "Socket Installation", "Voltage Check"],
    years_experience: 6,
    availability: "available",
    rating_count: 15,
    rating_sum: 69,
    area_names: ["Wapda Town", "Johar Town", "Township"],
    bio: "Dependable electrician for home wiring upgrades, dedicated AC and microwave power lines, ceiling fan capacitor replacements, and meter board repairs.",
  },
  {
    idx: 8,
    full_name: "Nadeem Ashraf Dar",
    primary_category: "Electrical",
    secondary_category: "AC repair and installation",
    skill_tags: ["Three Phase", "Sub-Meter", "Earthing Rod", "Industrial Panel"],
    years_experience: 15,
    availability: "available",
    rating_count: 26,
    rating_sum: 124,
    area_names: ["Shadman", "Muslim Town", "Gulberg"],
    bio: "15 years of commercial and residential electrical experience including sub-meter installation, earthing pit testing, and heavy load balancing.",
  },

  // 3. PAINTING
  {
    idx: 9,
    full_name: "Asif Ali Warraich",
    primary_category: "Painting",
    secondary_category: null,
    skill_tags: ["Weather Shield", "Interior Emulsion", "Wood Polish", "Wall Putty"],
    years_experience: 10,
    availability: "available",
    rating_count: 21,
    rating_sum: 99,
    area_names: ["Bahria Town", "Valencia Town", "Lake City"],
    bio: "Interior and exterior house painter specializing in Nippon/Dulux emulsions, exterior weather shield, damp-wall primer treatment, and door deco polish.",
  },
  {
    idx: 10,
    full_name: "Shoaib Akhtar Mughal",
    primary_category: "Painting",
    secondary_category: "Masonry",
    skill_tags: ["Texture Paint", "Accent Wall", "Enamel Paint", "Crack Filling"],
    years_experience: 8,
    availability: "available",
    rating_count: 14,
    rating_sum: 64,
    area_names: ["Allama Iqbal Town", "Sabzazar", "Samanabad"],
    bio: "Detail-oriented painter offering accent texture walls, metal gate enamel painting, ceiling distemper, and smooth wall putty finishing.",
  },
  {
    idx: 11,
    full_name: "Faisal Nawaz Gondal",
    primary_category: "Painting",
    secondary_category: null,
    skill_tags: ["Deco Finish", "Lacquer Polish", "Apartment Repaint", "Waterproofing Primer"],
    years_experience: 13,
    availability: "busy",
    rating_count: 24,
    rating_sum: 114,
    area_names: ["Garden Town", "Model Town", "Gulberg"],
    bio: "Full-apartment and villa repainting team lead with expertise in furniture lacquer polish, stair railing enamel, and fast move-in turnarounds.",
  },

  // 4. CARPENTRY
  {
    idx: 12,
    full_name: "Rizwan Haider Chughtai",
    primary_category: "Carpentry",
    secondary_category: null,
    skill_tags: ["Kitchen Cabinets", "Wardrobe Hinges", "Door Lock Fitting", "Wood Polish"],
    years_experience: 14,
    availability: "available",
    rating_count: 29,
    rating_sum: 141,
    area_names: ["Gulberg III", "Model Town", "Cavalry Ground"],
    bio: "Skilled carpenter crafting and repairing modular kitchen cabinets, sliding wardrobe tracks, solid wood main doors, and hydraulic soft-close hinges.",
  },
  {
    idx: 13,
    full_name: "Waqas Ahmad Dogar",
    primary_category: "Carpentry",
    secondary_category: null,
    skill_tags: ["Furniture Repair", "Custom Shelving", "Curtain Rods", "Bed Frame Fix"],
    years_experience: 9,
    availability: "available",
    rating_count: 17,
    rating_sum: 78,
    area_names: ["Samanabad", "Allama Iqbal Town", "Ichhra"],
    bio: "Experienced woodworker for custom study desks, wall bookshelves, wooden bed frame reinforcement, and antique dining table restoration.",
  },
  {
    idx: 14,
    full_name: "Zeeshan Raza Ansari",
    primary_category: "Carpentry",
    secondary_category: "Painting",
    skill_tags: ["Smart Lock Mortise", "Wooden Flooring", "TV Console", "Drawer Channels"],
    years_experience: 7,
    availability: "available",
    rating_count: 16,
    rating_sum: 76,
    area_names: ["DHA Phase 5", "DHA Phase 6", "Lahore Cantt"],
    bio: "Precision carpenter specializing in smart door lock mortise cutting, laminate wooden flooring, media walls, and telescopic drawer channel replacements.",
  },

  // 5. AC REPAIR AND INSTALLATION
  {
    idx: 15,
    full_name: "Salman Akram Bajwa",
    primary_category: "AC repair and installation",
    secondary_category: "Electrical",
    skill_tags: ["Inverter AC", "Gas Refill R32/R410A", "Master Service", "PCB Repair"],
    years_experience: 10,
    availability: "available",
    rating_count: 37,
    rating_sum: 180,
    area_names: ["Faisal Town", "Model Town", "Johar Town"],
    bio: "HVAC technician specializing in DC inverter split ACs (Gree, Haier, Orient, Dawlance), nitrogen leak testing, R32/R410A gas charging, and PCB diagnostics.",
  },
  {
    idx: 16,
    full_name: "Farhan Mahmood Virk",
    primary_category: "AC repair and installation",
    secondary_category: null,
    skill_tags: ["Split AC Installation", "Copper Piping", "Water Leakage Fix", "Jet Wash"],
    years_experience: 8,
    availability: "available",
    rating_count: 25,
    rating_sum: 118,
    area_names: ["Valencia Town", "Wapda Town", "Bahria Town"],
    bio: "Complete split and floor-standing AC installation, concealed copper piping, drain line unclogging, and high-pressure coil jet washing.",
  },
  {
    idx: 17,
    full_name: "Daniyal Baig Mirza",
    primary_category: "AC repair and installation",
    secondary_category: "Appliance repair",
    skill_tags: ["Cassette AC", "Compressor Change", "Capacitor Fix", "Seasonal Tuning"],
    years_experience: 12,
    availability: "available",
    rating_count: 23,
    rating_sum: 110,
    area_names: ["Lahore Cantt", "DHA", "Gulberg"],
    bio: "Commercial and residential HVAC specialist handling cassette ACs, chiller maintenance, compressor replacements, and multi-unit seasonal servicing.",
  },
  {
    idx: 18,
    full_name: "Saadullah Jan Afridi",
    primary_category: "AC repair and installation",
    secondary_category: null,
    skill_tags: ["AC Uninstallation", "Gas Top-up", "Outdoor Bracket", "Fan Motor"],
    years_experience: 6,
    availability: "busy",
    rating_count: 13,
    rating_sum: 60,
    area_names: ["Township", "Green Town", "Johar Town"],
    bio: "Fast AC uninstallation/relocation service, outdoor unit bracket mounting, flare nut sealing, and cooling efficiency tune-ups.",
  },

  // 6. MASONRY
  {
    idx: 19,
    full_name: "Ghulam Mustafa Kharal",
    primary_category: "Masonry",
    secondary_category: null,
    skill_tags: ["Tile Fixing", "Marble Polishing", "Plaster Repair", "Brickwork"],
    years_experience: 16,
    availability: "available",
    rating_count: 20,
    rating_sum: 94,
    area_names: ["Green Town", "Township", "Johar Town"],
    bio: "Veteran mason with 16 years of experience in porcelain/ceramic tile laying, bathroom floor leveling, boundary wall brickwork, and cement plastering.",
  },
  {
    idx: 20,
    full_name: "Noman Tariq Randhawa",
    primary_category: "Masonry",
    secondary_category: "Painting",
    skill_tags: ["Tile Grouting", "Driveway Concrete", "Parapet Repair", "Marble Countertop"],
    years_experience: 9,
    availability: "available",
    rating_count: 14,
    rating_sum: 65,
    area_names: ["Lake City", "Bahria Town", "Valencia Town"],
    bio: "Precision tile and marble installer handling kitchen granite countertops, epoxy tile grouting, patio paving, and balcony parapet repairs.",
  },
  {
    idx: 21,
    full_name: "Arslan Javed Cheema",
    primary_category: "Masonry",
    secondary_category: null,
    skill_tags: ["Bathroom Remodel", "Seepage Plaster", "Ramp Construction", "Tuff Tiles"],
    years_experience: 11,
    availability: "available",
    rating_count: 18,
    rating_sum: 86,
    area_names: ["Johar Town", "Wapda Town", "Faisal Town"],
    bio: "Residential civil & masonry specialist for washroom remodeling, car porch tuff-tile laying, and damp-wall saltpeter (kallar) plaster treatment.",
  },

  // 7. HOME CLEANING
  {
    idx: 22,
    full_name: "Ayesha Siddiqui",
    primary_category: "Home cleaning",
    secondary_category: null,
    skill_tags: ["Deep Cleaning", "Kitchen Degreasing", "Move-In Sanitization", "Bathroom Scrub"],
    years_experience: 6,
    availability: "available",
    rating_count: 27,
    rating_sum: 132,
    area_names: ["Gulberg III", "Model Town", "DHA"],
    bio: "Supervisor of a vetted home-cleaning crew offering post-renovation deep cleaning, kitchen hood degreasing, and full apartment sanitization.",
  },
  {
    idx: 23,
    full_name: "Sana Malik",
    primary_category: "Home cleaning",
    secondary_category: null,
    skill_tags: ["Sofa Steam Clean", "Carpet Washing", "Mattress Sanitize", "Window Glass"],
    years_experience: 5,
    availability: "available",
    rating_count: 22,
    rating_sum: 106,
    area_names: ["DHA Phase 4", "DHA Phase 5", "Lahore Cantt"],
    bio: "Specializes in mechanized sofa shampooing, Persian carpet deep extraction, mattress dust-mite sanitization, and high-glass window cleaning.",
  },
  {
    idx: 24,
    full_name: "Hina Bukhari",
    primary_category: "Home cleaning",
    secondary_category: null,
    skill_tags: ["Water Tank Cleaning", "Villa Cleaning", "Floor Buffing", "Cabinet Wipe"],
    years_experience: 7,
    availability: "available",
    rating_count: 15,
    rating_sum: 71,
    area_names: ["Wapda Town", "Johar Town", "Valencia Town"],
    bio: "Thorough residential cleaning and underground/overhead water tank chlorination & pressure scrubbing service with eco-safe disinfectants.",
  },

  // 8. APPLIANCE REPAIR
  {
    idx: 25,
    full_name: "Kashif Iqbal Lodhi",
    primary_category: "Appliance repair",
    secondary_category: "Electrical",
    skill_tags: ["Washing Machine", "Automatic Washer", "Dryer Belt", "Drain Pump"],
    years_experience: 11,
    availability: "available",
    rating_count: 24,
    rating_sum: 115,
    area_names: ["Ichhra", "Shadman", "Muslim Town"],
    bio: "Doorstep repair technician for front-load and top-load automatic washing machines (Haier, LG, Samsung, Dawlance), drum bearings, and drain pumps.",
  },
  {
    idx: 26,
    full_name: "Omar Farooq Khokhar",
    primary_category: "Appliance repair",
    secondary_category: "AC repair and installation",
    skill_tags: ["Refrigerator", "Deep Freezer", "Thermostat", "Compressor Relay"],
    years_experience: 13,
    availability: "available",
    rating_count: 29,
    rating_sum: 139,
    area_names: ["Mughalpura", "Lahore Cantt", "Gulberg"],
    bio: "Inverter refrigerator and deep freezer specialist handling cooling coil leaks, R600a gas charging, digital thermostats, and defrost timers.",
  },
  {
    idx: 27,
    full_name: "Hassan Javed Rathore",
    primary_category: "Appliance repair",
    secondary_category: null,
    skill_tags: ["Microwave Oven", "Water Dispenser", "Dishwasher", "Cooking Range"],
    years_experience: 8,
    availability: "available",
    rating_count: 18,
    rating_sum: 84,
    area_names: ["Muslim Town", "Garden Town", "Model Town"],
    bio: "Kitchen appliance specialist repairing microwave magnetrons, water dispenser cooling compressors, built-in hobs, and dishwasher circulation pumps.",
  },
  {
    idx: 28,
    full_name: "Adnan Samiullah Qazi",
    primary_category: "Appliance repair",
    secondary_category: null,
    skill_tags: ["LED TV Repair", "UPS Inverter", "RO Water Filter", "Kitchen Hood"],
    years_experience: 9,
    availability: "busy",
    rating_count: 12,
    rating_sum: 55,
    area_names: ["Askari XI", "DHA", "Lahore Cantt"],
    bio: "Electronics and home appliance technician covering RO water purifier filter changes, kitchen chimney motor repair, and home UPS troubleshooting.",
  },

  // 9. SPECIALTY TRADES ('Others')
  {
    idx: 29,
    full_name: "Zainab Bibi Rajput",
    primary_category: "Others",
    secondary_category: "Electrical",
    skill_tags: ["Solar Panel Installation", "Hybrid Inverter Setup", "Net Metering", "Lithium Battery"],
    years_experience: 7,
    availability: "available",
    rating_count: 26,
    rating_sum: 127,
    area_names: ["DHA Phase 6", "DHA Phase 5", "Lahore Cantt"],
    bio: "Custom Profession: Solar Panel & Hybrid Inverter Technician. Designs and installs 5kW-15kW rooftop solar systems, DC earthing, and LESCO net-metering setups.",
  },
  {
    idx: 30,
    full_name: "Taimoor Hassan Kayani",
    primary_category: "Others",
    secondary_category: "Electrical",
    skill_tags: ["CCTV Camera Installation", "Smart Door Locks", "Intercom Systems", "WiFi Mesh"],
    years_experience: 8,
    availability: "available",
    rating_count: 21,
    rating_sum: 102,
    area_names: ["Cavalry Ground", "Gulberg", "DHA"],
    bio: "Custom Profession: CCTV & Smart Home Security Installer. Installs IP cameras, NVR mobile viewing, biometric locks, and video doorbells.",
  },
  {
    idx: 31,
    full_name: "Waseem Akram Sandhu",
    primary_category: "Others",
    secondary_category: "Home cleaning",
    skill_tags: ["Termite Treatment", "Pest Control", "Fumigation", "Rodent Control"],
    years_experience: 10,
    availability: "available",
    rating_count: 23,
    rating_sum: 110,
    area_names: ["Wahdat Colony", "Allama Iqbal Town", "Johar Town"],
    bio: "Custom Profession: Pest Control & Termite Proofing Specialist. Odorless pre/post-construction anti-termite drilling, cockroach gel treatment, and spray.",
  },
  {
    idx: 32,
    full_name: "Iftikhar Ahmad Tarrar",
    primary_category: "Others",
    secondary_category: "Carpentry",
    skill_tags: ["Arc Welding", "Custom Iron Gates", "Window Grills", "Staircase Railings"],
    years_experience: 15,
    availability: "available",
    rating_count: 19,
    rating_sum: 90,
    area_names: ["Kot Lakhpat", "Township", "Model Town"],
    bio: "Custom Profession: Welding, Iron Gate & Grill Fabricator. Custom wrought-iron main gates, security window grills, car porch shades, and hinge welding.",
  },
  {
    idx: 33,
    full_name: "Mahnoor Fatima Gillani",
    primary_category: "Others",
    secondary_category: "Painting",
    skill_tags: ["POP False Ceiling", "Gypsum Partition", "Cove Lighting", "Media Wall"],
    years_experience: 6,
    availability: "available",
    rating_count: 16,
    rating_sum: 78,
    area_names: ["Bahria Town", "Lake City", "Johar Town"],
    bio: "Custom Profession: False Ceiling & Gypsum Interior Specialist. Designs modern gypsum board false ceilings, LED cove profiles, and custom TV media walls.",
  },
  {
    idx: 34,
    full_name: "Shahzad Anwar Kamboh",
    primary_category: "Others",
    secondary_category: "Masonry",
    skill_tags: ["Roof Waterproofing", "Heat Proofing", "Bitumen Coating", "Seepage Chemical"],
    years_experience: 12,
    availability: "available",
    rating_count: 20,
    rating_sum: 95,
    area_names: ["Sabzazar", "Allama Iqbal Town", "Samanabad"],
    bio: "Custom Profession: Waterproofing & Roof Heat Proofing Expert. Elastomeric roof cool coatings, washroom chemical grouting, and underground tank waterproofing.",
  },
  {
    idx: 35,
    full_name: "Fahad Mustafa Awan",
    primary_category: "Others",
    secondary_category: null,
    skill_tags: ["UPVC Windows", "Aluminium Sliding Doors", "Tempered Glass", "Mosquito Mesh"],
    years_experience: 9,
    availability: "available",
    rating_count: 14,
    rating_sum: 66,
    area_names: ["Johar Town", "Wapda Town", "Faisal Town"],
    bio: "Custom Profession: Aluminium & UPVC Window Fabricator. Double-glazed soundproof UPVC windows, tempered glass shower enclosures, and pleated mosquito mesh.",
  },
  {
    idx: 36,
    full_name: "Junaid Jamshed Tiwana",
    primary_category: "Others",
    secondary_category: "Electrical",
    skill_tags: ["Generator Repair", "ATS Panel", "Stabilizer Service", "Diesel Tuning"],
    years_experience: 14,
    availability: "available",
    rating_count: 25,
    rating_sum: 121,
    area_names: ["DHA", "Model Town", "Gulberg"],
    bio: "Custom Profession: Home Generator & Heavy Stabilizer Mechanic. Servicing 5kVA-25kVA petrol/gas/diesel generators, ATS panels, and servo voltage stabilizers.",
  },
];

export const SEEDED_LANDING_PROFESSIONALS: PublicLandingProfessional[] =
  RAW_SEED_PROS.map((raw) => {
    const categories = raw.secondary_category
      ? [raw.primary_category, raw.secondary_category]
      : [raw.primary_category];
    const profileId = `seeded-${raw.idx}`;
    const avgRating =
      raw.rating_count > 0
        ? Math.round(
            Math.min(5, Math.max(1, raw.rating_sum / raw.rating_count)) * 100
          ) / 100
        : null;

    return {
      profile_id: profileId,
      full_name: raw.full_name,
      bio: raw.bio,
      image_url: getDefaultProfessionalImage(categories, profileId),
      years_experience: raw.years_experience,
      availability: raw.availability,
      verified: true,
      rating_count: raw.rating_count,
      avg_rating: avgRating,
      level: raw.rating_count >= 25 ? 4 : raw.rating_count >= 18 ? 3 : 2,
      category_names: categories,
      skill_tags: raw.skill_tags,
      area_names: raw.area_names,
      is_live_db: false,
    };
  });
