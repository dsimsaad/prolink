import type { TradeCategory } from "@/config/site";
import type { Language } from "@/lib/i18n/LanguageContext";

export const UR_CATEGORY_DETAILS: Record<
  string,
  { overview: string; tasks: string[] }
> = {
  plumbing: {
    overview:
      "پائپ لیکیج کی مرمت، نل اور مکسر کی تبدیلی، واٹر موٹر فٹنگ، نالیوں کی صفائی اور باتھ روم سینیٹری تنصیب۔",
    tasks: [
      "پائپ لیکیج کی نشاندہی اور فٹنگ مرمت",
      "مکسر نل، شاور اور فلش ٹینک کی تبدیلی",
      "کچن اور باتھ روم کی بند نالیاں کھولنا",
      "واٹر پمپ اور اوور ہیڈ ٹینک کی پائپنگ",
      "گیزر کے ان لیٹ/آؤٹ لیٹ پلمبنگ کنکشن",
    ],
  },
  electrical: {
    overview:
      "سوئچ بورڈ مرمت، سرکٹ بریکر کی تبدیلی، پنکھوں اور لائٹس کی تنصیب، یو پی ایس وائرنگ اور فالٹ کی تشخیص۔",
    tasks: [
      "ڈسٹری بیوشن بورڈ اور سرکٹ بریکر کی مرمت",
      "وال ساکٹ، ڈمر اور سوئچ بورڈ کی تبدیلی",
      "سیلنگ فین، ایگزاسٹ فین اور لائٹس کی تنصیب",
      "یو پی ایس اور انورٹر چینج اوور وائرنگ",
      "شارٹ سرکٹ اور بار بار ٹرپنگ کا حل",
    ],
  },
  painting: {
    overview:
      "کمروں کی اندرونی پینٹنگ، وال پٹی اور سطح کی تیاری، سیم کے دھبوں کی مرمت، چھتوں اور دروازوں پر انیمل پینٹ۔",
    tasks: [
      "ایک کمرے یا پورے گھر کی اندرونی پینٹنگ",
      "وال پٹی، رگڑائی اور پرائمر کی تیاری",
      "چھت کا پینٹ اور نمی کے داغ ٹھیک کرنا",
      "لکڑی کے دروازوں اور کھڑکیوں کی پالش یا انیمل",
      "بیرونی دیواروں اور لوہے کے گیٹ پر ویدر پروف پینٹ",
    ],
  },
  carpentry: {
    overview:
      "دروازوں کے لاک اور قبضوں کی درستگی، الماری اور کچن کیبنٹ کی مرمت، شیلف لگانا اور گھریلو لکڑی کا کام۔",
    tasks: [
      "دروازے کی سیٹنگ، چٹخنی اور لاک کی تبدیلی",
      "کچن کیبنٹ کے قبضے اور دراز چینل کی مرمت",
      "الماری کی شیلف اور سلائیڈنگ دروازوں کی ایڈجسٹمنٹ",
      "بیڈ، میز اور لکڑی کی کرسیوں کی مضبوطی و مرمت",
      "دیوار پر لکڑی کی شیلف اور پردہ راڈز لگانا",
    ],
  },
  "ac-repair-and-installation": {
    overview:
      "اسپلٹ اے سی کی سروس، کولنگ کی جانچ، گیس لیکیج چیک، ڈرین لائن کی صفائی اور انڈور/آؤٹ ڈور یونٹ کی تنصیب۔",
    tasks: [
      "اسپلٹ اے سی کے انڈور کوائل اور فلٹر کی سروس",
      "کولنگ چیک اور گیس لیکیج کا معائنہ",
      "انڈور اور آؤٹ ڈور یونٹ لگانا یا اتارنا",
      "پانی ٹپکنے اور ڈرین پائپ کی صفائی",
      "تھرموسٹیٹ، کیپیسٹر اور فین موٹر کی مرمت",
    ],
  },
  masonry: {
    overview:
      "اینٹوں کی چنائی و مرمت، دیواروں کا پلستر، فرش اور باتھ روم کی ٹائلیں لگانا، گراؤٹنگ اور چھوٹے تعمیراتی کام۔",
    tasks: [
      "چنائی اور دیواروں کی مرمت",
      "اندرونی و بیرونی سیمنٹ پلستر کی مرمت",
      "فرش، کچن اور باتھ روم کی ٹائلز کی تبدیلی",
      "ٹائلز کی ری گراؤٹنگ اور چوکھٹ سیٹنگ",
      "صحن اور ڈرائیو وے کے پیورز ہموار کرنا",
    ],
  },
  "home-cleaning": {
    overview:
      "کچن اور باتھ روم کی گہری صفائی، نئے گھر یا پینٹ کے بعد صفائی، فرش دھونا، شیشے صاف کرنا اور صوفہ کیئر۔",
    tasks: [
      "پورے گھر یا اپارٹمنٹ کے کمروں کی مکمل صفائی",
      "کچن کاؤنٹر، چولہے اور کیبنٹس سے چکنائی کی صفائی",
      "باتھ روم ٹائلز، سنک اور نلوں کی گہری صفائی",
      "منتقلی یا پینٹنگ کے بعد مکمل صفائی",
      "کھڑکیوں کے شیشے، گرلز اور بالکونی کی دھلائی",
    ],
  },
  "appliance-repair": {
    overview:
      "واشنگ مشین، فریج، مائیکروویو اوون، واٹر ڈسپنسر اور گیس چولہوں کی خرابی کی تشخیص اور پرزوں کی تبدیلی۔",
    tasks: [
      "آٹومیٹک اور سیمی آٹومیٹک واشنگ مشین کی مرمت",
      "فریج اور ڈیپ فریزر کی کولنگ مرمت",
      "مائیکروویو اوون ہیٹنگ اور پلیٹ کی خرابی",
      "واٹر ڈسپنسر تھرموسٹیٹ اور نل کی تبدیلی",
      "کچن رینج ہڈ اور گیس چولہے کی سروس",
    ],
  },
};

export const SHOWCASE_IMAGE_BY_SLUG: Record<string, string> = {
  plumbing: "/images/services/plumbing.webp?v=3",
  "ac-repair-and-installation": "/images/services/ac-repair.webp?v=3",
  "home-cleaning": "/images/services/home-cleaning.webp?v=3",
  electrical: "/images/trades/electrical.webp",
  painting: "/images/trades/painting.webp",
  carpentry: "/images/trades/carpentry.webp",
  masonry: "/images/trades/masonry.webp",
  "appliance-repair": "/images/trades/appliance-repair.webp",
};

export function getCategoryLocaleContent(
  category: TradeCategory,
  lang: Language
): { overview: string; tasks: string[] } {
  if (lang === "ur") {
    const localized = UR_CATEGORY_DETAILS[category.slug];
    if (localized) {
      return localized;
    }
  }
  return {
    overview: category.overview,
    tasks: [...category.tasks],
  };
}

export function splitHighlightSegments(
  text: string,
  query: string
): Array<{ text: string; match: boolean }> {
  const trimmed = query.trim();
  if (!trimmed) {
    return [{ text, match: false }];
  }

  const lowerText = text.toLowerCase();
  const lowerQuery = trimmed.toLowerCase();
  const directIdx = lowerText.indexOf(lowerQuery);

  if (directIdx !== -1) {
    const segments: Array<{ text: string; match: boolean }> = [];
    if (directIdx > 0) {
      segments.push({ text: text.slice(0, directIdx), match: false });
    }
    segments.push({
      text: text.slice(directIdx, directIdx + trimmed.length),
      match: true,
    });
    if (directIdx + trimmed.length < text.length) {
      segments.push({
        text: text.slice(directIdx + trimmed.length),
        match: false,
      });
    }
    return segments;
  }

  const tokens = trimmed
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2)
    .sort((a, b) => b.length - a.length);

  for (const tok of tokens) {
    const idx = lowerText.indexOf(tok);
    if (idx !== -1) {
      const segments: Array<{ text: string; match: boolean }> = [];
      if (idx > 0) {
        segments.push({ text: text.slice(0, idx), match: false });
      }
      segments.push({ text: text.slice(idx, idx + tok.length), match: true });
      if (idx + tok.length < text.length) {
        segments.push({ text: text.slice(idx + tok.length), match: false });
      }
      return segments;
    }
  }

  return [{ text, match: false }];
}
