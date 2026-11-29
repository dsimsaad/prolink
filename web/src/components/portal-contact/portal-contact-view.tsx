"use client";

import "@/app/(public)/contact/contact.css";
import "./portal-contact.css";
import { useState } from "react";
import { ChevronDown, Clock, Mail, MapPin, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { ContactForm } from "@/components/prolink/contact-form";
import { siteConfig } from "@/config/site";

interface CuratedFaqItem {
  id: string;
  question: string;
  answer: string;
}

const CUSTOMER_FAQS: CuratedFaqItem[] = [
  {
    id: "pricing",
    question: "How does pricing work on ProLink?",
    answer:
      "Professionals submit upfront itemised quotes showing their estimated price, arrival window, and any inspection fee before you hire them, so you can compare offers side by side before work begins.",
  },
  {
    id: "privacy",
    question: "Who can see my phone number when I post a job?",
    answer:
      "Your phone number stays private by default while professionals view your job request and send offers. It is shared only after you accept an offer from the professional you choose.",
  },
  {
    id: "job-free",
    question: "Is posting a job request free?",
    answer: `Yes, posting a job request is free for customers. Choose a category, describe what needs attention in ${siteConfig.city}, and compare itemised offers with no obligation to accept.`,
  },
  {
    id: "quotes",
    question: "How do inspection fees work?",
    answer:
      "If an on-site diagnostic check is needed before quoting a complex repair, the professional lists their inspection fee upfront inside the offer so you know the cost before accepting.",
  },
  {
    id: "payment-methods",
    question: "Does ProLink process online payments?",
    answer:
      "Not yet. ProLink is a university semester project and does not process online payments or hold funds on the platform. You review and accept an itemised offer on ProLink and settle payment directly with your hired professional.",
  },
];

const PROFESSIONAL_FAQS: CuratedFaqItem[] = [
  {
    id: "pricing",
    question: "How does pricing work on ProLink?",
    answer:
      "Professionals submit upfront itemised quotes showing their estimated price, arrival window, and any inspection fee before you hire them, so you can compare offers side by side before work begins.",
  },
  {
    id: "quotes",
    question: "How do inspection fees work?",
    answer:
      "If an on-site diagnostic check is needed before quoting a complex repair, the professional lists their inspection fee upfront inside the offer so you know the cost before accepting.",
  },
  {
    id: "dual-role",
    question: "Can one ProLink account be both a customer and a professional?",
    answer:
      "Yes. ProLink uses a unified dual-role account model. Every account can post household jobs, and approved applicants also get access to professional tools to view matching requests and send offers.",
  },
  {
    id: "review-process",
    question: "How are professionals reviewed before they offer services?",
    answer:
      "Applicants submit their trade categories, service areas, years of experience, and profile details. Our team reviews each application before enabling professional tools on the account. Because ProLink is a university semester project, government ID, biometric, or police checks are not performed.",
  },
  {
    id: "payment-methods",
    question: "Does ProLink process online payments?",
    answer:
      "Not yet. ProLink is a university semester project and does not process online payments or hold funds on the platform. You review and accept an itemised offer on ProLink and settle payment directly with your hired professional.",
  },
];

export function PortalContactView({
  portal,
}: {
  portal: "customer" | "professional";
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const faqs = portal === "professional" ? PROFESSIONAL_FAQS : CUSTOMER_FAQS;

  const toggleItem = (id: string) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  return (
    <div className="portal-contact-shell space-y-8">
      <PageHeader
        title={`Contact ${siteConfig.name} Support`}
        description={`Have a question about posting a job, your account, or professional applications? Send our team in ${siteConfig.city} a direct inquiry.`}
      />

      <section
        aria-label="Contact form and support information"
        className="contact-layout-grid"
      >
        <div className="contact-form-column">
          <ContactForm />
        </div>

        <aside className="contact-info-stack" aria-label="Support Information">
          <div className="contact-card contact-card-highlight">
            <span className="icon-tile tile-hue-emerald">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="contact-card-content">
              <h3>Direct Support Email</h3>
              <p>
                Send questions about jobs, account assistance, or dispute
                reviews.
              </p>
              <a
                href={`mailto:${siteConfig.supportEmail}`}
                className="contact-highlight-text"
              >
                {siteConfig.supportEmail}
              </a>
              <div className="contact-sub-text">
                Inquiries are answered via email by our desk
              </div>
            </div>
          </div>

          <div className="contact-card">
            <span className="icon-tile tile-hue-sky">
              <Clock className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="contact-card-content">
              <h3>Response Hours</h3>
              <p>Monday through Saturday: 9:00 AM – 8:00 PM PKT</p>
              <div className="contact-note-accent">
                Inquiries sent outside hours are answered next morning
              </div>
            </div>
          </div>

          <div className="contact-card">
            <span className="icon-tile tile-hue-teal">
              <MapPin className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="contact-card-content">
              <h3>Project Hub</h3>
              <p>
                {siteConfig.name} Operations Hub
                <br />
                {siteConfig.city}, Pakistan
              </p>
            </div>
          </div>

          <div className="contact-card">
            <span className="icon-tile tile-hue-amber">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="contact-card-content">
              <h3>Spam Protection</h3>
              <p>
                Daily inquiries are limited to 3 per client to protect our
                support inbox and ensure timely responses.
              </p>
            </div>
          </div>
        </aside>
      </section>

      <section
        aria-labelledby="portal-contact-faqs-heading"
        className="portal-contact-faqs"
      >
        <div className="portal-contact-faqs-header">
          <h2
            id="portal-contact-faqs-heading"
            className="portal-contact-faqs-title"
          >
            Frequently Asked Questions
          </h2>
          <p className="portal-contact-faqs-intro">
            Quick answers from our main FAQ guide about jobs, itemised quotes,
            privacy, and accounts in {siteConfig.city}.
          </p>
        </div>

        <div className="portal-faqs-accordion-group">
          {faqs.map((faq) => {
            const isOpen = openId === faq.id;
            return (
              <div
                key={faq.id}
                className={`portal-faqs-accordion-card ${isOpen ? "open" : ""}`}
              >
                <button
                  type="button"
                  className="portal-faqs-question-trigger"
                  onClick={() => toggleItem(faq.id)}
                  aria-expanded={isOpen}
                  aria-controls={`portal-faq-answer-${faq.id}`}
                >
                  <span>{faq.question}</span>
                  <ChevronDown
                    className="portal-faqs-chevron-icon"
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div
                    id={`portal-faq-answer-${faq.id}`}
                    className="portal-faqs-answer-content"
                  >
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
