import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import {
  Dice5,
  Trophy,
  Smartphone,
  Users,
  QrCode,
  Award,
  Navigation,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { NavLogo } from "@/components/landing/nav-logo";
import {
  APP_NAME,
  APP_STORE_URL,
  COMPANY_NAME,
  CONTACT_EMAIL,
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  DOWNLOAD_URL,
  SITE_NAME,
  SITE_URL,
  jsonLd,
} from "@/lib/seo";

const RED = "#D12D34";
const SALMON = "#FCA581";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "en_PH",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    url: "/",
  },
};

// Structured data for the home page: who publishes the site, the site itself,
// and the iOS app with its real pricing (free download + Unlimited Pass).
// No ratings or review counts: only add those once they come from a real
// source. The App Store URL is included only when NEXT_PUBLIC_APP_STORE_URL
// is set.
const ORG_ID = `${SITE_URL}/#organization`;
const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": ORG_ID,
      name: COMPANY_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/icon-1024.png`,
      email: CONTACT_EMAIL,
      brand: { "@type": "Brand", name: SITE_NAME },
      contactPoint: {
        "@type": "ContactPoint",
        contactType: "customer support",
        email: CONTACT_EMAIL,
        url: `${SITE_URL}/help`,
      },
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: SITE_NAME,
      alternateName: APP_NAME,
      description: DEFAULT_DESCRIPTION,
      inLanguage: "en-PH",
      publisher: { "@id": ORG_ID },
    },
    {
      "@type": "MobileApplication",
      "@id": `${SITE_URL}/#app`,
      name: APP_NAME,
      alternateName: SITE_NAME,
      description:
        "A gamified travel companion for the Philippines. Roll the dice for your next stop, take quests and challenges at local businesses, collect digital stamp cards, and earn real rewards.",
      url: SITE_URL,
      image: `${SITE_URL}/icon-1024.png`,
      operatingSystem: "iOS",
      applicationCategory: "TravelApplication",
      author: { "@id": ORG_ID },
      publisher: { "@id": ORG_ID },
      ...(APP_STORE_URL
        ? { installUrl: APP_STORE_URL, downloadUrl: APP_STORE_URL, sameAs: [APP_STORE_URL] }
        : {}),
      offers: [
        {
          "@type": "Offer",
          name: "Free download",
          price: "0",
          priceCurrency: "USD",
          category: "free",
        },
        {
          "@type": "Offer",
          name: "Unlimited Pass (monthly)",
          description: "No ads and unlimited skips. Includes a 1-week free trial.",
          price: "1.99",
          priceCurrency: "USD",
          category: "subscription",
          priceSpecification: {
            "@type": "UnitPriceSpecification",
            price: "1.99",
            priceCurrency: "USD",
            referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: "MON" },
          },
        },
        {
          "@type": "Offer",
          name: "Unlimited Pass (yearly)",
          description: "No ads and unlimited skips. Includes a 1-week free trial.",
          price: "4.99",
          priceCurrency: "USD",
          category: "subscription",
          priceSpecification: {
            "@type": "UnitPriceSpecification",
            price: "4.99",
            priceCurrency: "USD",
            referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: "ANN" },
          },
        },
      ],
    },
  ],
};

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-zinc-950 text-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(STRUCTURED_DATA) }}
      />
      <Nav />
      <main>
        <Hero />
        <HowItWorks />
        <Features />
        <ForMerchants />
        <CTA />
      </main>
      <Footer />
    </div>
  );
}

/* ───────────────────────── Nav ───────────────────────── */

function Nav() {
  return (
    <nav aria-label="Main" className="fixed top-0 z-50 w-full border-b border-zinc-800/50 bg-zinc-950/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <NavLogo />
        <div className="hidden md:flex items-center gap-8 text-sm text-zinc-400">
          <a href="#how-it-works" className="hover:text-white transition-colors">
            How It Works
          </a>
          <a href="#features" className="hover:text-white transition-colors">
            Features
          </a>
          <a href="#merchants" className="hover:text-white transition-colors">
            For Merchants
          </a>
          <Link href="/admin/login" className="hover:text-white transition-colors">
            Dashboard
          </Link>
        </div>
        <a href={DOWNLOAD_URL} target="_blank" rel="noopener noreferrer">
          <Button
            className="text-sm rounded-full px-5 text-white"
            style={{ backgroundColor: RED }}
          >
            Download App
          </Button>
        </a>
      </div>
    </nav>
  );
}

/* ───────────────────────── Hero ───────────────────────── */

function Hero() {
  return (
    <section className="relative pt-28 pb-0 overflow-hidden">
      {/* Background gradient */}
      <div
        className="absolute inset-0"
        style={{
          background: `linear-gradient(to bottom, ${RED}33 0%, ${RED}1a 40%, transparent 100%)`,
        }}
      />

      <div className="relative mx-auto max-w-6xl px-6">
        <div className="grid md:grid-cols-2 gap-8 items-center">
          {/* Left copy */}
          <div className="pb-16 md:pb-24">
            <div
              className="inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium text-white mb-8"
              style={{ backgroundColor: RED }}
            >
              <Image src="/star.png" alt="" width={16} height={16} />
              Now live in Angeles City, Pampanga
            </div>

            <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight leading-[1.1] mb-6">
              Explore the Philippines
              <br />
              <span style={{ color: SALMON }}>like a game.</span>
            </h1>

            <p className="max-w-lg text-base md:text-lg text-zinc-400 leading-relaxed mb-8">
              Roll the dice. Discover hidden gems. Complete challenges.
              Earn real rewards from local businesses.
              TravelTomo turns every trip into an adventure.
            </p>

            <div className="flex items-center gap-4">
              <a href={DOWNLOAD_URL} target="_blank" rel="noopener noreferrer">
                <Button
                  size="lg"
                  className="text-sm font-semibold rounded-full px-6 h-11 text-white"
                  style={{ backgroundColor: RED }}
                >
                  <Smartphone className="h-4 w-4 mr-2" />
                  Download for iOS
                </Button>
              </a>
              <span className="text-sm text-zinc-500">Available on Android Soon</span>
            </div>
          </div>

          {/* Right phone mockup */}
          <div className="relative flex justify-center md:justify-end">
            <Image
              src="/hero-phone.png"
              alt="TravelTomo app on an iPhone showing the tagline Explore. Play. Earn. Repeat."
              width={400}
              height={418}
              className="relative z-10 max-w-[320px] md:max-w-[400px] h-auto drop-shadow-2xl"
              priority
            />
          </div>
        </div>
      </div>

      {/* Divider curve */}
      <div className="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-zinc-950 to-transparent" />
    </section>
  );
}

/* ───────────────────── How It Works ─────────────────── */

function HowItWorks() {
  const steps = [
    {
      icon: "/icon-dice.png",
      title: "Roll the Dice",
      description:
        "Start your adventure with a dice roll that determines your next destination on the map.",
    },
    {
      icon: "/icon-discover.png",
      title: "Discover",
      description:
        "Follow the path to real locations — restaurants, landmarks, hidden spots curated by locals.",
    },
    {
      icon: "/icon-challenge.png",
      title: "Complete Challenges",
      description:
        "Check in, snap photos, scan QR codes, or answer trivia to prove you were there.",
    },
    {
      icon: "/icon-reward.png",
      title: "Earn Rewards",
      description:
        "Collect XP, badges, and real discounts from the businesses you visit.",
    },
  ];

  return (
    <section id="how-it-works" className="py-24">
      <div className="mx-auto max-w-6xl px-6">
        <div className="text-center mb-16">
          <p className="text-zinc-500 text-sm mb-2">Here&apos;s how it works</p>
          <h2 className="text-3xl md:text-4xl font-bold">
            Your adventure in 4 steps.
          </h2>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
          {steps.map((step, i) => (
            <div key={i} className="text-center">
              <div className="flex justify-center mb-5">
                <Image
                  src={step.icon}
                  alt=""
                  width={80}
                  height={80}
                  className="h-20 w-20 object-contain"
                />
              </div>
              <div className="text-xs font-bold text-zinc-500 mb-1 tracking-wider">
                STEP {i + 1}
              </div>
              <h3 className="text-base font-bold mb-2">{step.title}</h3>
              <p className="text-sm text-zinc-400 leading-relaxed">
                {step.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ───────────────────── Features ──────────────────────── */

function Features() {
  const features = [
    {
      icon: <Dice5 className="h-5 w-5" />,
      title: "3D Dice Rolls",
      desc: "Start your adventure with a dice roll that determines your next destination on the map.",
    },
    {
      icon: <Navigation className="h-5 w-5" />,
      title: "Real-Time Navigation",
      desc: "Follow routes to curated locations with live maps.",
    },
    {
      icon: <Trophy className="h-5 w-5" />,
      title: "Challenge System",
      desc: "GPS check-ins and photo proofs at real places.",
    },
    {
      icon: <QrCode className="h-5 w-5" />,
      title: "Stamp Cards & QR Rewards",
      desc: "Scan a shop's QR to collect stamps and earn freebies. Many shops don't even need the app.",
    },
    {
      icon: <Award className="h-5 w-5" />,
      title: "XP & Badges",
      desc: "Level up your explorer profile with every adventure.",
    },
    {
      icon: <Users className="h-5 w-5" />,
      title: "Local Partnerships",
      desc: "Challenges created by real businesses in your area.",
    },
  ];

  return (
    <section id="features" className="py-24 border-t border-zinc-800/50">
      <div className="mx-auto max-w-6xl px-6">
        <div className="text-center mb-16">
          <p className="font-medium text-sm mb-3" style={{ color: RED }}>Features</p>
          <h2 className="text-3xl md:text-4xl font-bold">
            Everything you need to explore
          </h2>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          {features.map((f, i) => (
            <div
              key={i}
              className="rounded-xl border border-zinc-800 bg-zinc-900/30 p-5 hover:border-zinc-700 transition-colors"
            >
              <div className="flex items-center gap-3 mb-3">
                <div
                  className="flex h-9 w-9 items-center justify-center rounded-lg"
                  style={{ backgroundColor: `${RED}1a`, color: RED }}
                >
                  {f.icon}
                </div>
                <h3 className="font-semibold">{f.title}</h3>
              </div>
              <p className="text-sm text-zinc-400 leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ──────────────────── For Merchants ──────────────────── */

function ForMerchants() {
  const checklist = [
    "Make a quest in 3 steps: pick rewards, tap 6 nearby places, publish",
    "Stamp cards: customers scan your QR each visit and earn a freebie, no app needed",
    "Photo and GPS check-ins prove travelers really visited",
    "Track visits and freebies in real time",
  ];

  const steps = [
    { step: "1", text: "Create your business profile" },
    { step: "2", text: "Get verified" },
    { step: "3", text: "Make a quest or a stamp card" },
    { step: "4", text: "It goes live right away" },
    { step: "5", text: "Travelers discover your business" },
  ];

  return (
    <section id="merchants" className="relative py-24 overflow-hidden bg-zinc-900">
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `linear-gradient(135deg, ${RED}26 0%, transparent 60%)`,
        }}
      />

      <div className="relative mx-auto max-w-6xl px-6">
        <div className="grid md:grid-cols-2 gap-12 items-center">
          {/* Left copy */}
          <div>
            <p className="font-medium text-sm mb-3" style={{ color: RED }}>
              For Businesses
            </p>
            <h2 className="text-3xl md:text-4xl font-bold mb-6 text-white">
              Drive foot traffic with gamified challenges.
            </h2>
            <p className="text-zinc-400 leading-relaxed mb-8">
              Create challenges that bring travelers to your door. Set up
              QR-based rewards, track redemptions, and watch your business
              grow — all from the TravelTomo merchant dashboard.
            </p>
            <ul className="space-y-3 text-sm text-zinc-300 mb-8">
              {checklist.map((item, i) => (
                <li key={i} className="flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" style={{ color: RED }} />
                  {item}
                </li>
              ))}
            </ul>
            <div className="flex items-center gap-4">
              <Link href="/admin/register">
                <Button
                  className="text-white font-semibold rounded-full px-6"
                  style={{ backgroundColor: RED }}
                >
                  Register as a Merchant
                </Button>
              </Link>
              <Link
                href="/admin/register"
                className="text-sm text-zinc-400 underline underline-offset-4 hover:text-white"
              >
                Register as a User
              </Link>
            </div>
          </div>

          {/* Right steps card */}
          <div className="relative">
            <div className="rounded-2xl bg-zinc-800/60 backdrop-blur-sm p-8 border border-zinc-700/50">
              <div className="space-y-5">
                {steps.map((s, i) => (
                  <div key={i} className="flex items-center gap-4">
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                      style={{ backgroundColor: RED }}
                    >
                      {s.step}
                    </div>
                    <span className="text-zinc-200 font-medium">{s.text}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ─────────────────────── CTA ────────────────────────── */

function CTA() {
  return (
    <section className="relative py-24 overflow-hidden">
      {/* Background illustration */}
      <div className="absolute inset-0 flex items-center justify-center opacity-20 pointer-events-none">
        <Image
          src="/cta-bg.png"
          alt=""
          width={1436}
          height={722}
          className="max-w-none w-[120%] object-cover"
        />
      </div>

      <div className="relative mx-auto max-w-3xl px-6 text-center">
        <h2 className="text-3xl md:text-5xl font-bold mb-4">
          Ready to Explore?
        </h2>
        <p className="text-zinc-400 text-lg mb-10">
          Download TravelTomo and start your first adventure today.
          Currently available in Angeles City, Pampanga.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <a href={DOWNLOAD_URL} target="_blank" rel="noopener noreferrer">
            <Button
              size="lg"
              className="text-sm font-semibold rounded-full px-8 h-12 text-white"
              style={{ backgroundColor: RED }}
            >
              <Smartphone className="h-4 w-4 mr-2" />
              Download on iOS
            </Button>
          </a>
          <Link href="/admin/register">
            <Button
              size="lg"
              variant="outline"
              className="text-sm rounded-full px-8 h-12 bg-transparent hover:bg-white/5"
              style={{ borderColor: SALMON, color: SALMON }}
            >
              Become a Merchant Partner
            </Button>
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ────────────────────── Footer ───────────────────────── */

function Footer() {
  return (
    <footer className="border-t border-zinc-800/50 py-12">
      <div className="mx-auto max-w-6xl px-6">
        <div className="flex flex-col items-center gap-6">
          {/* Tagline + logo */}
          <p className="text-zinc-500 text-sm italic">
            Explore. Play. Earn. Repeat.
          </p>
          <Link href="/" aria-label="TravelTomo home" className="inline-flex">
            <Image src="/logo.svg" alt="TravelTomo" width={140} height={40} className="h-10 w-auto" />
          </Link>

          {/* Links */}
          <nav aria-label="Footer" className="flex flex-wrap items-center justify-center gap-6 text-sm text-zinc-500">
            <Link href="/privacy" className="hover:text-white transition-colors">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-white transition-colors">
              Terms
            </Link>
            <Link href="/help" className="hover:text-white transition-colors">
              Help
            </Link>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="hover:text-white transition-colors"
            >
              Contact
            </a>
            <Link
              href="/admin/login"
              className="hover:text-white transition-colors"
            >
              Dashboard
            </Link>
          </nav>

          <p className="text-xs text-zinc-600">
            &copy; 2026 {COMPANY_NAME}. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
