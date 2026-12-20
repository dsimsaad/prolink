export interface TradeTheme {
  badgeBg: string;
  badgeText: string;
  pillBorder: string;
  accentBar: string;
}

const TRADE_IMAGES: Array<{ keywords: string[]; image: string }> = [
  {
    keywords: ["plumb", "pipe", "leak", "water", "drain"],
    image: "/images/services/plumbing.webp?v=3",
  },
  {
    keywords: ["electr", "wiring", "ups", "generator", "switch"],
    image: "/images/trades/electrical.webp",
  },
  {
    keywords: ["paint", "wall", "polish", "distemper"],
    image: "/images/trades/painting.webp",
  },
  {
    keywords: ["carpen", "wood", "furniture", "door", "cabinet"],
    image: "/images/trades/carpentry.webp",
  },
  {
    keywords: ["ac", "air conditioner", "hvac", "cooling"],
    image: "/images/services/ac-repair.webp?v=3",
  },
  {
    keywords: ["mason", "tile", "marble", "brick", "cement"],
    image: "/images/trades/masonry.webp",
  },
  {
    keywords: ["clean", "maid", "deep clean", "sanit"],
    image: "/images/services/home-cleaning.webp?v=3",
  },
  {
    keywords: ["appliance", "fridge", "washing machine", "oven"],
    image: "/images/trades/appliance-repair.webp",
  },
  {
    keywords: ["pest", "termite", "fumigat"],
    image: "/images/services/pest-control.webp",
  },
  {
    keywords: ["mover", "packer", "shift"],
    image: "/images/services/movers-packers.webp",
  },
  {
    keywords: ["tutor", "tuition"],
    image: "/images/services/home-tutoring.webp?v=2",
  },
];

const DEFAULT_PRO_PORTRAITS: Array<{ keywords: string[]; images: string[] }> = [
  {
    keywords: ["plumb", "pipe", "water", "drain"],
    images: [
      "/images/services/plumbing.webp?v=3",
      "/portal/pro_plumber_action_1791024711564.webp?v=2",
    ],
  },
  {
    keywords: ["electr", "wiring", "ups", "generator"],
    images: [
      "/images/home-hero.webp",
      "/images/trades/electrical.webp",
    ],
  },
  {
    keywords: ["ac", "air conditioner", "hvac", "cooling"],
    images: [
      "/images/services/ac-repair.webp?v=3",
      "/portal/pro_ac_repair_1791024725723.webp?v=2",
    ],
  },
  {
    keywords: ["clean", "maid", "deep clean"],
    images: ["/images/services/home-cleaning.webp?v=3"],
  },
  {
    keywords: ["paint"],
    images: ["/images/trades/painting.webp"],
  },
  {
    keywords: ["carpen", "wood", "furniture"],
    images: ["/images/trades/carpentry.webp"],
  },
  {
    keywords: ["mason", "tile", "marble"],
    images: ["/images/trades/masonry.webp"],
  },
  {
    keywords: ["appliance", "fridge", "washing"],
    images: ["/images/trades/appliance-repair.webp"],
  },
];

const FALLBACK_PRO_IMAGES = [
  "/portal/pro_plumber_action_1791024711564.webp?v=2",
  "/portal/pro_ac_repair_1791024725723.webp?v=2",
  "/images/home-hero.webp",
  "/images/trades/electrical.webp",
];

const TRADE_THEMES: Array<{ keywords: string[]; theme: TradeTheme }> = [
  {
    keywords: ["plumb"],
    theme: {
      badgeBg: "bg-[var(--tile-cobalt-bg)]",
      badgeText: "text-[var(--tile-cobalt-fg)]",
      pillBorder: "border-[var(--brand-soft-border)]",
      accentBar: "bg-[var(--brand)]",
    },
  },
  {
    keywords: ["electr"],
    theme: {
      badgeBg: "bg-[var(--tile-saffron-bg)]",
      badgeText: "text-[var(--tile-saffron-fg)]",
      pillBorder: "border-[var(--accent-border)]",
      accentBar: "bg-[var(--accent)]",
    },
  },
  {
    keywords: ["paint"],
    theme: {
      badgeBg: "bg-[var(--tile-coral-bg)]",
      badgeText: "text-[var(--tile-coral-fg)]",
      pillBorder: "border-[var(--secondary-border)]",
      accentBar: "bg-[var(--secondary)]",
    },
  },
  {
    keywords: ["carpen"],
    theme: {
      badgeBg: "bg-[var(--tile-sky-bg)]",
      badgeText: "text-[var(--tile-sky-fg)]",
      pillBorder: "border-[var(--brand-soft-border)]",
      accentBar: "bg-[var(--brand-highlight)]",
    },
  },
  {
    keywords: ["ac", "hvac"],
    theme: {
      badgeBg: "bg-[var(--tile-sage-bg)]",
      badgeText: "text-[var(--tile-sage-fg)]",
      pillBorder: "border-[var(--success-border)]",
      accentBar: "bg-[var(--success)]",
    },
  },
  {
    keywords: ["mason"],
    theme: {
      badgeBg: "bg-[var(--tile-cobalt-bg)]",
      badgeText: "text-[var(--tile-cobalt-fg)]",
      pillBorder: "border-[var(--brand-soft-border)]",
      accentBar: "bg-[var(--brand)]",
    },
  },
  {
    keywords: ["clean"],
    theme: {
      badgeBg: "bg-[var(--tile-saffron-bg)]",
      badgeText: "text-[var(--tile-saffron-fg)]",
      pillBorder: "border-[var(--accent-border)]",
      accentBar: "bg-[var(--accent)]",
    },
  },
  {
    keywords: ["appliance"],
    theme: {
      badgeBg: "bg-[var(--tile-coral-bg)]",
      badgeText: "text-[var(--tile-coral-fg)]",
      pillBorder: "border-[var(--secondary-border)]",
      accentBar: "bg-[var(--secondary)]",
    },
  },
];

const DEFAULT_THEME: TradeTheme = {
  badgeBg: "bg-[var(--brand-soft)]",
  badgeText: "text-[var(--brand)]",
  pillBorder: "border-[var(--brand-soft-border)]",
  accentBar: "bg-[var(--brand)]",
};

function hashSeed(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getJobCardImage(categoryName: string): string {
  const lower = categoryName.trim().toLowerCase();
  for (const item of TRADE_IMAGES) {
    if (item.keywords.some((kw) => lower.includes(kw))) {
      return item.image;
    }
  }
  return "/images/home-hero.webp";
}

export function getDefaultProfessionalImage(
  categoryNames: readonly string[],
  profileId: string
): string {
  const joined = categoryNames.join(" ").toLowerCase();
  const seed = hashSeed(profileId || joined || "pro");

  for (const group of DEFAULT_PRO_PORTRAITS) {
    if (group.keywords.some((kw) => joined.includes(kw))) {
      return group.images[seed % group.images.length];
    }
  }
  return FALLBACK_PRO_IMAGES[seed % FALLBACK_PRO_IMAGES.length];
}

export function getTradeTheme(categoryName: string): TradeTheme {
  const lower = categoryName.trim().toLowerCase();
  for (const item of TRADE_THEMES) {
    if (item.keywords.some((kw) => lower.includes(kw))) {
      return item.theme;
    }
  }
  return DEFAULT_THEME;
}
