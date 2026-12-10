"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";
import { RevealGroup, RevealText } from "@/components/motion";
import { siteConfig } from "@/config/site";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface FaqItem {
  id: string;
  category: "customers" | "pros" | "payments" | "trust";
  question: string;
  questionUr: string;
  answer: string;
  answerUr: string;
}

const faqs: FaqItem[] = [
  {
    id: "pricing",
    category: "payments",
    question: "How does pricing work on ProLink?",
    questionUr: "ProLink پر قیمتوں اور ریٹس کا نظام کیسے کام کرتا ہے؟",
    answer:
      "Professionals submit upfront itemised quotes showing their estimated price, arrival window, and any inspection fee before you hire them, so you can compare offers side by side before work begins.",
    answerUr:
      "پروفیشنلز کام شروع کرنے سے پہلے واضح اور تفصیلی کوٹیشن بھیجتے ہیں جس میں اندازاً قیمت، پہنچنے کا وقت اور معائنہ فیس درج ہوتی ہے، تاکہ آپ پیشکشوں کا موازنہ کر کے فیصلہ کر سکیں۔",
  },
  {
    id: "review-process",
    category: "trust",
    question: "How are professionals reviewed before they offer services?",
    questionUr: "سروس دینے سے پہلے پروفیشنلز کا جائزہ کیسے لیا جاتا ہے؟",
    answer:
      "Applicants submit their trade categories, service areas, years of experience, and profile details. Our team reviews each application before enabling professional tools on the account. Because ProLink is a university semester project, government ID, biometric, or police checks are not performed.",
    answerUr:
      "درخواست دہندگان اپنی سروس کیٹیگریز، لاہور کے علاقے، تجربہ اور پروفائل تفصیلات جمع کراتے ہیں۔ ہماری ٹیم ہر درخواست کا جائزہ لینے کے بعد ہی پروفیشنل سہولیات فعال کرتی ہے۔ چونکہ ProLink ایک یونیورسٹی سمسٹر پروجیکٹ ہے، اس لیے شناختی کارڈ یا پولیس ویریفکیشن نہیں کی جاتی۔",
  },
  {
    id: "privacy",
    category: "trust",
    question: "Who can see my phone number when I post a job?",
    questionUr: "جب میں کام پوسٹ کروں تو میرا فون نمبر کون دیکھ سکتا ہے؟",
    answer:
      "Your phone number stays private by default while professionals view your job request and send offers. It is shared only after you accept an offer from the professional you choose.",
    answerUr:
      "جب ماہرین آپ کا کام دیکھتے ہیں اور پیشکش بھیجتے ہیں تو آپ کا فون نمبر مکمل طور پر پوشیدہ رہتا ہے۔ نمبر صرف اس وقت شیئر ہوتا ہے جب آپ کسی ماہر کی پیشکش منظور کر لیں۔",
  },
  {
    id: "job-free",
    category: "customers",
    question: "Is posting a job request free?",
    questionUr: "کیا کام کی درخواست پوسٹ کرنا مفت ہے؟",
    answer: `Yes, posting a job request is free for customers. Choose a category, describe what needs attention in ${siteConfig.city}, and compare itemised offers with no obligation to accept.`,
    answerUr:
      "جی ہاں، صارفین کے لیے کام پوسٹ کرنا بالکل مفت ہے۔ کیٹیگری منتخب کریں، لاہور میں اپنے کام کی تفصیل لکھیں اور بغیر کسی پابندی کے پیشکشوں کا موازنہ کریں۔",
  },
  {
    id: "urgent-jobs",
    category: "customers",
    question: "What does marking a job urgent do?",
    questionUr: "کام کو 'فوری' (Urgent) نشان زد کرنے سے کیا ہوتا ہے؟",
    answer:
      "When you mark a job urgent while posting, it is prioritised in matching so nearby professionals who cover your area see it first.",
    answerUr:
      "جب آپ کام پوسٹ کرتے وقت اسے 'فوری' منتخب کرتے ہیں تو اسے ترجیح دی جاتی ہے تاکہ آپ کے علاقے کے قریبی ماہرین اسے سب سے پہلے دیکھ سکیں۔",
  },
  {
    id: "apply-pro",
    category: "pros",
    question: "How do I apply to offer services as a professional?",
    questionUr: "بطور پروفیشنل خدمات فراہم کرنے کے لیے کیسے اپلائی کروں؟",
    answer:
      "Any signed-in ProLink user can open 'Become a Professional' to submit an application with their trade categories (1 to 5), coverage areas, years of experience, and short bio for team review.",
    answerUr:
      "کوئی بھی سائن ان صارف 'پروفیشنل بنیں' صفحے پر جا کر اپنی 1 سے 5 کیٹیگریز، سروس علاقے، تجربہ اور مختصر تعارف کے ساتھ درخواست جمع کرا سکتا ہے۔",
  },
  {
    id: "dual-role",
    category: "pros",
    question: "Can one ProLink account be both a customer and a professional?",
    questionUr: "کیا ایک ہی ProLink اکاؤنٹ صارف اور پروفیشنل دونوں کے طور پر استعمال ہو سکتا ہے؟",
    answer:
      "Yes. ProLink uses a unified dual-role account model. Every account can post household jobs, and approved applicants also get access to professional tools to view matching requests and send offers.",
    answerUr:
      "جی ہاں، ProLink پر ایک ہی اکاؤنٹ دونوں مقاصد کے لیے استعمال ہو سکتا ہے۔ ہر صارف گھریلو کام پوسٹ کر سکتا ہے اور منظور شدہ پروفیشنلز اسی اکاؤنٹ سے کام کی پیشکشیں بھی بھیج سکتے ہیں۔",
  },
  {
    id: "quotes",
    category: "customers",
    question: "How do inspection fees work?",
    questionUr: "معائنہ (وزٹ) فیس کا طریقہ کار کیا ہے؟",
    answer:
      "If an on-site diagnostic check is needed before quoting a complex repair, the professional lists their inspection fee upfront inside the offer so you know the cost before accepting.",
    answerUr:
      "اگر کسی پیچیدہ مرمت سے پہلے موقع پر معائنہ ضروری ہو تو پروفیشنل اپنی پیشکش میں وزٹ فیس پہلے ہی واضح کر دیتا ہے تاکہ منظوری سے پہلے آپ کو کل لاگت کا علم ہو۔",
  },
  {
    id: "coverage",
    category: "trust",
    question: "Which city does ProLink currently cover?",
    questionUr: "ProLink اس وقت کس شہر میں دستیاب ہے؟",
    answer: `ProLink's active pilot city is ${siteConfig.city}, organised into neighbourhood areas so professionals can select the specific sectors they serve.`,
    answerUr:
      "اس وقت ProLink کا فعال شہر لاہور ہے، جسے مختلف علاقوں اور سیکٹرز میں تقسیم کیا گیا ہے تاکہ ماہرین اپنے قریبی علاقے منتخب کر سکیں۔",
  },
  {
    id: "platform-commission",
    category: "payments",
    question: "How much commission does ProLink take from each job?",
    questionUr: "ProLink ہر کام پر کتنا کمیشن لیتا ہے؟",
    answer:
      "ProLink charges a flat 10% platform commission on the total revenue of each completed job. Professionals keep 90% as their net profit, and both gross revenue and net profit are tracked automatically in the Professional dashboard.",
    answerUr:
      "ProLink ہر مکمل شدہ کام کی کل آمدنی پر 10% پلیٹ فارم کمیشن لیتا ہے۔ پروفیشنلز کو 90% خالص منافع ملتا ہے، اور کل آمدنی و خالص منافع دونوں پروفیشنل ڈیش بورڈ میں واضح طور پر دکھائے جاتے ہیں۔",
  },
  {
    id: "payment-methods",
    category: "payments",
    question: "Does ProLink process online payments?",
    questionUr: "کیا ProLink آن لائن ادائیگیاں وصول کرتا ہے؟",
    answer:
      "Not yet. ProLink is a university semester project and does not process online payments or hold funds on the platform. You review and accept an itemised offer on ProLink and settle payment directly with your hired professional.",
    answerUr:
      "فی الحال نہیں۔ ProLink ایک یونیورسٹی سمسٹر پروجیکٹ ہے اور پلیٹ فارم پر آن لائن ادائیگی یا رقم محفوظ نہیں کرتا۔ آپ پیشکش منظور کر کے ادائیگی براہِ راست اپنے منتخب ماہر کو کرتے ہیں۔",
  },
  {
    id: "reapply",
    category: "pros",
    question: "What happens if my professional application needs updates?",
    questionUr: "اگر میری پروفیشنل درخواست میں ترمیم درکار ہو تو کیا کروں؟",
    answer:
      "If an application needs changes, our team leaves feedback in a review note. You can read the note on your application page, update your details, and resubmit.",
    answerUr:
      "اگر درخواست میں کسی تبدیلی کی ضرورت ہو تو ہماری ٹیم وجہ تحریر کر دیتی ہے۔ آپ اپنی درخواست کے صفحے پر نوٹ پڑھ کر تفصیلات اپڈیٹ کر کے دوبارہ جمع کرا سکتے ہیں۔",
  },
];

export function FaqsClient() {
  const { lang, t, pick } = useLanguage();
  const [activeCategory, setActiveCategory] = useState("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const city = t("common.city");

  const categories = [
    { id: "all", label: pick("All Questions", "تمام سوالات") },
    { id: "customers", label: pick("For Customers", "صارفین کے لیے") },
    { id: "pros", label: pick("For Professionals", "پروفیشنلز کے لیے") },
    { id: "payments", label: pick("Pricing & Payments", "قیمتیں اور ادائیگی") },
    { id: "trust", label: pick("Privacy & Review", "پرائیویسی اور جائزہ") },
  ];

  const toggleItem = (id: string) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  const filteredFaqs =
    activeCategory === "all"
      ? faqs
      : faqs.filter((f) => f.category === activeCategory);

  return (
    <>
      <section className="faqs-hero">
        <div className="container">
          <RevealText as="h1" mode="words" trigger="intro">
            {t("faqs.eyebrow")}
          </RevealText>
          <RevealText as="p" mode="block" trigger="intro" delay={120}>
            {pick(
              `Straightforward answers about posting jobs in ${siteConfig.city}, comparing itemised offers, privacy, and applying as a professional.`,
              `${city} میں کام پوسٹ کرنے، تفصیلی پیشکشوں کا موازنہ کرنے، پرائیویسی اور بطور پروفیشنل درخواست دینے کے بارے میں واضح جوابات۔`
            )}
          </RevealText>
        </div>
      </section>

      <section className="faqs-main-container">
        <div
          className="faqs-category-filter"
          role="tablist"
          aria-label={pick("Filter FAQs", "سوالات فلٹر کریں")}
        >
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={activeCategory === cat.id}
              className={`faqs-tab-btn ${activeCategory === cat.id ? "active" : ""}`}
              onClick={() => {
                setActiveCategory(cat.id);
                setOpenId(null);
              }}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <RevealGroup trigger="view" stagger={60} className="faqs-accordion-group">
          {filteredFaqs.map((faq) => {
            const isOpen = openId === faq.id;
            return (
              <div
                key={faq.id}
                className={`faqs-accordion-card ${isOpen ? "open" : ""}`}
              >
                <button
                  type="button"
                  className="faqs-question-trigger"
                  onClick={() => toggleItem(faq.id)}
                  aria-expanded={isOpen}
                  aria-controls={`faq-answer-${faq.id}`}
                >
                  <span>{lang === "ur" ? faq.questionUr : faq.question}</span>
                  <ChevronDown className="faqs-chevron-icon" aria-hidden="true" />
                </button>
                {isOpen && (
                  <div id={`faq-answer-${faq.id}`} className="faqs-answer-content">
                    {lang === "ur" ? faq.answerUr : faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </RevealGroup>

        <div className="faqs-support-cta-box">
          <RevealText as="h2" mode="words" trigger="view">
            {t("faqs.stillHaveQuestions")}
          </RevealText>
          <RevealText as="p" mode="block" trigger="view" delay={80}>
            {pick(
              `Send a message to our team in ${siteConfig.city} for help with your account, job requests, or professional application.`,
              `اپنے اکاؤنٹ، کام کی درخواستوں یا پروفیشنل اپلی کیشن میں مدد کے لیے ${city} میں ہماری ٹیم کو پیغام بھیجیں۔`
            )}
          </RevealText>
          <div className="faqs-cta-actions">
            <Link href="/contact" className="button">
              {t("nav.contactUs")}{" "}
              <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
            </Link>
            <Link href="/dashboard/jobs/new" className="text-link">
              {t("landing.postAJob")}{" "}
              <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
