export interface TradeTheme {
  badgeBg: string;
  badgeText: string;
  pillBorder: string;
  accentBar: string;
}

const TRADE_IMAGES: Array<{ keywords: string[]; image: string }> = [
  {
    keywords: ["plumb", "pipe", "leak", "water", "drain"],
    image: "/images/trades/plumbing.webp",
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
    image: "/images/trades/ac-repair-and-installation.webp",
  },
  {
    keywords: ["mason", "tile", "marble", "brick", "cement"],
    image: "/images/trades/masonry.webp",
  },
  {
    keywords: ["clean", "maid", "deep clean", "sanit"],
    image: "/images/trades/home-cleaning.webp",
  },
  {
    keywords: ["appliance", "fridge", "washing machine", "oven"],
    image: "/images/trades/appliance-repair.webp",
  },
  {
    keywords: ["pest", "termite", "fumigat"],
    image: "/images/services/pest-control.jpg",
  },
  {
    keywords: ["mover", "packer", "shift"],
    image: "/images/services/movers-packers.jpg",
  },
  {
    keywords: ["tutor", "tuition"],
    image: "/images/services/home-tutoring.jpg",
  },
];

const DEFAULT_PRO_PORTRAITS: Array<{ keywords: string[]; images: string[] }> = [
  {
    keywords: ["plumb", "pipe", "water", "drain"],
    images: [
      "/portal/pro_plumber_action_1791024711564.jpg",
      "/images/trades/plumbing.webp",
    ],
  },
  {
    keywords: ["electr", "wiring", "ups", "generator"],
    images: [
      "/portal/pro_electrician_headshot_1791024696030.jpg",
      "/images/trades/electrical.webp",
    ],
  },
  {
    keywords: ["ac", "air conditioner", "hvac", "cooling"],
    images: [
      "/portal/pro_ac_repair_1791024725723.jpg",
      "/images/trades/ac-repair-and-installation.webp",
    ],
  },
  {
    keywords: ["clean", "maid", "deep clean"],
    images: [
      "/portal/pro_cleaner_interior_1791024743673.jpg",
      "/images/trades/home-cleaning.webp",
    ],
  },
  {
    keywords: ["paint"],
    images: ["/images/trades/painting.webp"],
  },
  {
    keywords: ["carpen", "wood", "furniture"],
    images: [
      "/images/trades/carpentry.webp",
      "/portal/hero_craftsman_pro_1791024679723.jpg",
    ],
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
  "/portal/hero_craftsman_pro_1791024679723.jpg",
  "/images/hero-technician.jpg",
  "/portal/pro_electrician_headshot_1791024696030.jpg",
  "/portal/pro_plumber_action_1791024711564.jpg",
];

const TRADE_THEMES: Array<{ keywords: string[]; theme: TradeTheme }> = [
  {
    keywords: ["plumb"],
    theme: {
      badgeBg: "bg-[#E6F1FD]",
      badgeText: "text-[#16529A]",
      pillBorder: "border-[#B8D7FA]",
      accentBar: "from-[#1D6FC9] to-[#0EA5E9]",
    },
  },
  {
    keywords: ["electr"],
    theme: {
      badgeBg: "bg-[#FEF3C7]",
      badgeText: "text-[#92400E]",
      pillBorder: "border-[#FCD34D]",
      accentBar: "from-[#D97706] to-[#F59E0B]",
    },
  },
  {
    keywords: ["ac", "hvac"],
    theme: {
      badgeBg: "bg-[#E0F7FA]",
      badgeText: "text-[#0E606E]",
      pillBorder: "border-[#99E2EC]",
      accentBar: "from-[#0891B2] to-[#14B8A6]",
    },
  },
  {
    keywords: ["paint"],
    theme: {
      badgeBg: "bg-[#FCE7F3]",
      badgeText: "text-[#9D174D]",
      pillBorder: "border-[#F9A8D4]",
      accentBar: "from-[#DB2777] to-[#EC4899]",
    },
  },
  {
    keywords: ["carpen"],
    theme: {
      badgeBg: "bg-[#FFEDD5]",
      badgeText: "text-[#9A3412]",
      pillBorder: "border-[#FDBA74]",
      accentBar: "from-[#EA580C] to-[#F97316]",
    },
  },
  {
    keywords: ["clean"],
    theme: {
      badgeBg: "bg-[#E4F5EC]",
      badgeText: "text-[#0F6B3E]",
      pillBorder: "border-[#A7DFC0]",
      accentBar: "from-[#0F6B3E] to-[#10B981]",
    },
  },
  {
    keywords: ["mason"],
    theme: {
      badgeBg: "bg-[#EDE9FE]",
      badgeText: "text-[#5B21B6]",
      pillBorder: "border-[#C4B5FD]",
      accentBar: "from-[#6D28D9] to-[#8B5CF6]",
    },
  },
  {
    keywords: ["appliance"],
    theme: {
      badgeBg: "bg-[#DCFCE7]",
      badgeText: "text-[#166534]",
      pillBorder: "border-[#86EFAC]",
      accentBar: "from-[#15803D] to-[#22C55E]",
    },
  },
];

const DEFAULT_THEME: TradeTheme = {
  badgeBg: "bg-[#E6F0E9]",
  badgeText: "text-[#0F6B3E]",
  pillBorder: "border-[#B8D7C4]",
  accentBar: "from-[#0F6B3E] to-[#0D9488]",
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
  return "/images/hero-technician.jpg";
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
