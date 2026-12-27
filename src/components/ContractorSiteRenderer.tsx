import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  Mail,
  MapPin,
  Menu,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import { getWebsiteTemplate, sanitizeSafeUrl } from '../lib/websiteBuilder';
import type { WebsiteContent, WebsiteServiceItem, WebsiteTemplateId } from '../types/domain';

function isLightHex(hex: string): boolean {
  const clean = (hex || '#09172D').replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
}

function SafeImage({
  src,
  alt,
  className,
  fallbackColor,
}: {
  src?: string;
  alt: string;
  className: string;
  fallbackColor: string;
}) {
  const [failed, setFailed] = useState(false);
  const safeSrc = sanitizeSafeUrl(src);

  if (!safeSrc || failed) {
    return (
      <div
        className={`${className} flex items-center justify-center`}
        style={{ background: `linear-gradient(135deg, ${fallbackColor} 0%, ${fallbackColor}CC 100%)` }}
        role="img"
        aria-label={alt}
      >
        <span className="text-xs font-medium tracking-wide uppercase text-white/75 px-4 text-center">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export interface PublicLeadFormValues {
  name: string;
  email: string;
  phone: string;
  serviceRequested: string;
  serviceAddress: string;
  preferredContactTime: string;
  problemDescription: string;
  website_url?: string;
}

export function ContractorSiteRenderer({
  templateId,
  content,
  previewMode = false,
  viewport = 'desktop',
  privacyNoticeText,
  analyticsEnabled = true,
  analyticsOptedOut = false,
  onToggleAnalyticsConsent,
  onServiceView,
  onCtaClick,
  onLeadSubmit,
}: {
  templateId: WebsiteTemplateId;
  content: WebsiteContent;
  previewMode?: boolean;
  viewport?: 'desktop' | 'tablet' | 'mobile';
  privacyNoticeText?: string;
  analyticsEnabled?: boolean;
  analyticsOptedOut?: boolean;
  onToggleAnalyticsConsent?: () => void;
  onServiceView?: (service: WebsiteServiceItem) => void;
  onCtaClick?: (label: string) => void;
  onLeadSubmit?: (payload: PublicLeadFormValues) => Promise<{ referenceCode: string; message: string }>;
}) {
  const template = useMemo(() => getWebsiteTemplate(templateId), [templateId]);
  const [navOpen, setNavOpen] = useState(false);
  const [openFaqId, setOpenFaqId] = useState<string | null>(content.faqs[0]?.id || null);

  // Lead form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [serviceRequested, setServiceRequested] = useState(content.services[0]?.name || 'General Inquiry');
  const [serviceAddress, setServiceAddress] = useState('');
  const [preferredContactTime, setPreferredContactTime] = useState('Morning (8 AM – 12 PM)');
  const [problemDescription, setProblemDescription] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<{ referenceCode: string; message: string } | null>(null);

  const primary = content.colors?.primary || template.colors.primary;
  const accent = content.colors?.accent || template.colors.accent;
  const surface = content.colors?.surface || template.colors.surface;
  const textColor = content.colors?.text || template.colors.text;
  const primaryText = isLightHex(primary) ? '#0F172A' : '#FFFFFF';
  const accentText = isLightHex(accent) ? '#0F172A' : '#FFFFFF';

  // Strictly display only contractor-approved testimonials
  const approvedTestimonials = useMemo(
    () => (Array.isArray(content.testimonials) ? content.testimonials.filter((t) => t && t.approved === true) : []),
    [content.testimonials]
  );

  const isMobilePreview = previewMode && viewport === 'mobile';
  const isTabletPreview = previewMode && viewport === 'tablet';
  const compact = isMobilePreview || isTabletPreview;

  function scrollToSection(id: string, ctaLabel?: string) {
    if (ctaLabel) onCtaClick?.(ctaLabel);
    setNavOpen(false);
    if (previewMode) return;
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleSelectService(svc: WebsiteServiceItem) {
    setServiceRequested(svc.name);
    onServiceView?.(svc);
    scrollToSection('request-form', `service:${svc.name}`);
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    if (previewMode) {
      setSubmitError('Lead capture is disabled in preview mode. Publish this site to receive real CRM leads.');
      return;
    }

    if (!onLeadSubmit) return;

    if (name.trim().length < 2) {
      setSubmitError('Please enter your full name.');
      return;
    }
    if (!email.trim() && !phone.trim()) {
      setSubmitError('Please enter either an email address or phone number.');
      return;
    }
    if (serviceAddress.trim().length < 5) {
      setSubmitError('Please enter the service address or city.');
      return;
    }
    if (problemDescription.trim().length < 5) {
      setSubmitError('Please briefly describe the issue or request.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await onLeadSubmit({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        serviceRequested: serviceRequested.trim() || 'General Service',
        serviceAddress: serviceAddress.trim(),
        preferredContactTime,
        problemDescription: problemDescription.trim(),
        website_url: honeypot,
      });
      setSubmitSuccess(result);
      setName('');
      setEmail('');
      setPhone('');
      setServiceAddress('');
      setProblemDescription('');
      setHoneypot('');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to submit request right now.');
    } finally {
      setSubmitting(false);
    }
  }

  const navLinks = [
    { label: 'Services', target: 'services' },
    { label: 'About', target: 'about' },
    { label: 'Areas', target: 'locations' },
    ...(content.faqs.length > 0 ? [{ label: 'FAQ', target: 'faq' }] : []),
  ];

  const isOverlayHero = template.layoutVariant === 'industrial' || template.layoutVariant === 'architectural';
  const isCenteredHero = template.layoutVariant === 'airy';
  const isStructuredHero = template.layoutVariant === 'precision';
  const logoSrc = sanitizeSafeUrl(content.logoUrl);

  return (
    <div
      className="min-h-full w-full flex flex-col antialiased selection:opacity-90"
      style={{ backgroundColor: '#FFFFFF', color: textColor }}
    >
      {/* Emergency / Priority Banner */}
      {content.showEmergencyBanner && content.emergencyBannerText && (
        <div
          className="px-4 py-2 text-center text-xs sm:text-sm font-medium"
          style={{ backgroundColor: primary, color: primaryText }}
        >
          <span>{content.emergencyBannerText}</span>
          {content.contactPhone && (
            <span className="ml-2 whitespace-nowrap opacity-90 tabular-nums">
              · {content.contactPhone}
            </span>
          )}
        </div>
      )}

      {/* Clean 3-Zone Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/80">
        <div
          className={`max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4`}
        >
          {/* Zone 1: Brand Wordmark */}
          <a
            href={previewMode ? undefined : '#top'}
            onClick={(e) => {
              if (previewMode) e.preventDefault();
            }}
            className="flex items-center gap-2.5 min-w-0 shrink-0"
          >
            {logoSrc ? (
              <img
                src={logoSrc}
                alt={`${content.businessName} logo`}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded object-contain bg-slate-50 border border-slate-200"
              />
            ) : (
              <span
                className="w-8 h-8 rounded flex items-center justify-center text-sm font-bold shrink-0"
                style={{ backgroundColor: primary, color: primaryText }}
              >
                {(content.businessName || 'S').trim().charAt(0).toUpperCase()}
              </span>
            )}
            <span className="font-bold text-sm sm:text-base tracking-tight truncate max-w-[200px]">
              {content.businessName}
            </span>
          </a>

          {/* Zone 2: Minimal Nav Links */}
          <nav
            aria-label="Primary"
            className={compact ? 'hidden' : 'hidden md:flex items-center gap-6'}
          >
            {navLinks.map((link) => (
              <button
                key={link.target}
                type="button"
                onClick={() => scrollToSection(link.target)}
                className="text-sm font-medium text-slate-600 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {link.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Primary CTA + Mobile Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => scrollToSection('request-form', 'header_cta')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 cursor-pointer ${
                isMobilePreview ? 'hidden' : 'hidden sm:inline-flex items-center gap-1.5'
              }`}
              style={{ backgroundColor: accent, color: accentText }}
            >
              <span>{content.primaryCtaLabel || 'Request Service'}</span>
            </button>
            <button
              type="button"
              onClick={() => setNavOpen((v) => !v)}
              aria-label={navOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={navOpen}
              className={`p-2 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer ${
                compact ? 'inline-flex' : 'md:hidden inline-flex'
              }`}
            >
              {navOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {navOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 space-y-1">
            {navLinks.map((link) => (
              <button
                key={link.target}
                type="button"
                onClick={() => scrollToSection(link.target)}
                className="block w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {link.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => scrollToSection('request-form', 'mobile_nav_cta')}
              className="mt-2 w-full px-4 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
              style={{ backgroundColor: accent, color: accentText }}
            >
              {content.primaryCtaLabel || 'Request Service'}
            </button>
          </div>
        )}
      </header>

      <main id="top" className="flex-1">
        {/* HERO — Distinct layouts per trade variant */}
        {isOverlayHero ? (
          <section className="relative overflow-hidden" style={{ backgroundColor: primary }}>
            <div className="relative max-w-6xl mx-auto">
              <div className={`relative ${isMobilePreview ? 'min-h-[420px]' : 'min-h-[480px] lg:min-h-[540px]'} flex items-end`}>
                <SafeImage
                  src={content.heroImageUrl}
                  alt={content.businessName}
                  fallbackColor={primary}
                  className="absolute inset-0 w-full h-full object-cover object-center"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      template.layoutVariant === 'architectural'
                        ? `linear-gradient(180deg, ${primary}33 0%, ${primary}CC 65%, ${primary}F5 100%)`
                        : `linear-gradient(90deg, ${primary}EE 0%, ${primary}B8 55%, ${primary}40 100%)`,
                  }}
                />
                <div className={`relative z-10 w-full px-6 py-12 sm:px-10 ${isMobilePreview ? '' : 'max-w-2xl lg:py-16'}`}>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/80 mb-3">
                    {template.trade} · {content.serviceLocations.slice(0, 2).join(', ') || 'Local Service'}
                  </p>
                  <h1 className={`${isMobilePreview ? 'text-3xl' : 'text-3xl sm:text-5xl'} font-bold text-white leading-[1.08] tracking-tight`}>
                    {content.heroHeading}
                  </h1>
                  <p className="mt-4 text-sm sm:text-base text-white/85 leading-relaxed max-w-xl">
                    {content.heroDescription}
                  </p>
                  <div className="mt-7 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => scrollToSection('request-form', 'hero_primary_cta')}
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                      style={{ backgroundColor: accent, color: accentText }}
                    >
                      <span>{content.primaryCtaLabel}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollToSection('services', 'hero_secondary_cta')}
                      className="inline-flex items-center px-5 py-3 rounded-lg text-sm font-semibold text-white border border-white/35 hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      {content.secondaryCtaLabel}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        ) : isCenteredHero ? (
          <section className="border-b border-slate-200/70" style={{ backgroundColor: surface }}>
            <div className="max-w-5xl mx-auto px-6 py-12 sm:py-16 text-center">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] mb-3" style={{ color: accent }}>
                {content.tagline}
              </p>
              <h1 className={`${isMobilePreview ? 'text-3xl' : 'text-3xl sm:text-5xl'} font-bold tracking-tight leading-[1.1] max-w-3xl mx-auto`}>
                {content.heroHeading}
              </h1>
              <p className="mt-4 text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl mx-auto">
                {content.heroDescription}
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => scrollToSection('request-form', 'hero_primary_cta')}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                  style={{ backgroundColor: accent, color: accentText }}
                >
                  <span>{content.primaryCtaLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('services', 'hero_secondary_cta')}
                  className="inline-flex items-center px-5 py-3 rounded-lg text-sm font-semibold border border-slate-300 bg-white hover:bg-slate-50 transition-colors cursor-pointer"
                  style={{ color: textColor }}
                >
                  {content.secondaryCtaLabel}
                </button>
              </div>
              <div className="mt-10 rounded-2xl overflow-hidden border border-slate-200/80 aspect-[16/9] max-w-4xl mx-auto">
                <SafeImage
                  src={content.heroImageUrl}
                  alt={content.businessName}
                  fallbackColor={primary}
                  className="w-full h-full object-cover object-center"
                />
              </div>
            </div>
          </section>
        ) : (
          <section className="border-b border-slate-200/70" style={{ backgroundColor: surface }}>
            <div
              className={`max-w-6xl mx-auto px-6 py-12 sm:py-16 grid gap-10 items-center ${
                isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
              }`}
            >
              <div className={isMobilePreview ? '' : 'lg:col-span-6'}>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] mb-3" style={{ color: accent }}>
                  {template.trade}
                  {content.serviceLocations[0] ? ` · ${content.serviceLocations[0]}` : ''}
                </p>
                <h1 className={`${isMobilePreview ? 'text-3xl' : 'text-3xl sm:text-5xl'} font-bold tracking-tight leading-[1.08]`}>
                  {content.heroHeading}
                </h1>
                <p className="mt-4 text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                  {content.heroDescription}
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => scrollToSection('request-form', 'hero_primary_cta')}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                    style={{ backgroundColor: accent, color: accentText }}
                  >
                    <span>{content.primaryCtaLabel}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection('services', 'hero_secondary_cta')}
                    className="inline-flex items-center px-5 py-3 rounded-lg text-sm font-semibold border border-slate-300 bg-white hover:bg-slate-50 transition-colors cursor-pointer"
                    style={{ color: textColor }}
                  >
                    {content.secondaryCtaLabel}
                  </button>
                </div>
                {(content.contactPhone || content.contactAddress) && (
                  <p className="mt-6 text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                    {content.contactPhone && (
                      <span className="inline-flex items-center gap-1.5 tabular-nums font-medium">
                        <Phone className="w-3.5 h-3.5" style={{ color: accent }} />
                        {content.contactPhone}
                      </span>
                    )}
                    {content.contactPhone && content.contactAddress && <span>·</span>}
                    {content.contactAddress && (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5" style={{ color: accent }} />
                        {content.contactAddress}
                      </span>
                    )}
                  </p>
                )}
              </div>

              <div className={isMobilePreview ? '' : 'lg:col-span-6'}>
                <div className="rounded-xl overflow-hidden border border-slate-200 bg-white aspect-[16/10]">
                  <SafeImage
                    src={content.heroImageUrl}
                    alt={content.businessName}
                    fallbackColor={primary}
                    className="w-full h-full object-cover object-center"
                  />
                </div>
                {isStructuredHero && content.services.length > 0 && (
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600">
                    {content.services.slice(0, 4).map((svc) => (
                      <button
                        key={svc.id}
                        type="button"
                        onClick={() => handleSelectService(svc)}
                        className="text-left px-3 py-2 rounded-lg bg-white border border-slate-200 hover:border-slate-300 truncate cursor-pointer"
                      >
                        {svc.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* SERVICES */}
        <section id="services" className="max-w-6xl mx-auto px-6 py-14 sm:py-20">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: accent }}>
              Services
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight">
              What we help with
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Select a service to start your request and receive follow-up from our scheduling team.
            </p>
          </div>

          <div
            className={`grid gap-5 ${
              isMobilePreview
                ? 'grid-cols-1'
                : isTabletPreview
                ? 'grid-cols-2'
                : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            {content.services.map((svc) => (
              <div
                key={svc.id}
                className="flex flex-col justify-between p-6 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-lg font-semibold tracking-tight">{svc.name}</h3>
                    {svc.priceNote && (
                      <span className="text-xs font-medium text-slate-600 whitespace-nowrap tabular-nums">
                        {svc.priceNote}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    {svc.shortDescription}
                  </p>
                  {svc.fullDescription && (
                    <p className="mt-2 text-xs text-slate-500 leading-relaxed">
                      {svc.fullDescription}
                    </p>
                  )}
                </div>
                <div className="mt-5 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => handleSelectService(svc)}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold hover:opacity-80 cursor-pointer"
                    style={{ color: accent }}
                  >
                    <span>Request {svc.name}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ABOUT */}
        <section id="about" className="border-y border-slate-200/70" style={{ backgroundColor: surface }}>
          <div
            className={`max-w-6xl mx-auto px-6 py-14 sm:py-20 grid gap-10 items-center ${
              isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
            }`}
          >
            <div className={isMobilePreview ? '' : 'lg:col-span-5'}>
              <div className="rounded-xl overflow-hidden border border-slate-200 aspect-[4/3]">
                <SafeImage
                  src={content.aboutImageUrl || template.aboutImageUrl}
                  alt={`About ${content.businessName}`}
                  fallbackColor={primary}
                  className="w-full h-full object-cover object-center"
                />
              </div>
            </div>
            <div className={isMobilePreview ? '' : 'lg:col-span-7'}>
              <p className="text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: accent }}>
                About {content.businessName}
              </p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight">
                {content.aboutHeading}
              </h2>
              <p className="mt-4 text-sm sm:text-base text-slate-600 leading-relaxed whitespace-pre-line">
                {content.aboutBody}
              </p>
            </div>
          </div>
        </section>

        {/* LOCATIONS & HOURS */}
        <section id="locations" className="max-w-6xl mx-auto px-6 py-14 sm:py-20">
          <div className={`grid gap-10 ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: accent }}>
                Service Areas
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight">Areas we serve</h2>
              <p className="mt-2 text-sm text-slate-600">
                Contact us to confirm scheduling availability for your neighborhood.
              </p>
              <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-sm text-slate-800">
                {content.serviceLocations.map((loc) => (
                  <span key={loc} className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" style={{ color: accent }} />
                    <span>{loc}</span>
                  </span>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: accent }}>
                Hours & Contact
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight">Business hours</h2>
              <div className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
                {content.businessHours.map((h) => (
                  <div key={h.day} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                    <span className="font-medium text-slate-800 inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      {h.day}
                    </span>
                    <span className={`tabular-nums ${h.closed ? 'text-slate-500' : 'text-slate-700'}`}>
                      {h.hours}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-700">
                {content.contactPhone && (
                  <a
                    href={previewMode ? undefined : `tel:${content.contactPhone.replace(/[^0-9+]/g, '')}`}
                    className="inline-flex items-center gap-1.5 font-medium tabular-nums hover:opacity-80"
                  >
                    <Phone className="w-4 h-4" style={{ color: accent }} />
                    {content.contactPhone}
                  </a>
                )}
                {content.contactEmail && (
                  <a
                    href={previewMode ? undefined : `mailto:${content.contactEmail}`}
                    className="inline-flex items-center gap-1.5 font-medium hover:opacity-80"
                  >
                    <Mail className="w-4 h-4" style={{ color: accent }} />
                    {content.contactEmail}
                  </a>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* APPROVED TESTIMONIALS ONLY */}
        {approvedTestimonials.length > 0 && (
          <section className="border-t border-slate-200/70" style={{ backgroundColor: surface }}>
            <div className="max-w-6xl mx-auto px-6 py-14 sm:py-20">
              <p className="text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: accent }}>
                Customer Feedback
              </p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight">
                What customers say
              </h2>
              <div className={`mt-8 grid gap-5 ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-3'}`}>
                {approvedTestimonials.map((t) => (
                  <blockquote key={t.id} className="p-6 rounded-xl bg-white border border-slate-200 flex flex-col justify-between">
                    <p className="text-sm text-slate-700 leading-relaxed">&ldquo;{t.quote}&rdquo;</p>
                    <footer className="mt-4 pt-3 border-t border-slate-100 text-xs">
                      <span className="font-semibold text-slate-900">{t.authorName}</span>
                      {t.locationOrRole && (
                        <span className="text-slate-500"> · {t.locationOrRole}</span>
                      )}
                    </footer>
                  </blockquote>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* FAQ */}
        {content.faqs.length > 0 && (
          <section id="faq" className="max-w-4xl mx-auto px-6 py-14 sm:py-20">
            <div className="mb-8">
              <p className="text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: accent }}>
                Questions
              </p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight">
                Frequently asked questions
              </h2>
            </div>
            <div className="divide-y divide-slate-200 border-y border-slate-200">
              {content.faqs.map((faq) => {
                const open = openFaqId === faq.id;
                return (
                  <div key={faq.id}>
                    <button
                      type="button"
                      onClick={() => setOpenFaqId(open ? null : faq.id)}
                      aria-expanded={open}
                      className="w-full py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <span className="text-sm sm:text-base font-semibold text-slate-900">{faq.question}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {open && (
                      <p className="pb-4 text-sm text-slate-600 leading-relaxed pr-8">
                        {faq.answer}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* LEAD CAPTURE FORM */}
        <section id="request-form" className="border-t border-slate-200" style={{ backgroundColor: primary }}>
          <div
            className={`max-w-6xl mx-auto px-6 py-14 sm:py-20 grid gap-10 items-start ${
              isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
            }`}
          >
            <div className={isMobilePreview ? '' : 'lg:col-span-5'} style={{ color: primaryText }}>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] opacity-80">
                Get Started
              </p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight">
                {content.primaryCtaLabel || 'Request Service'}
              </h2>
              <p className="mt-3 text-sm opacity-85 leading-relaxed">
                Share a few details about the service you need and your preferred contact window. Our team reviews every request and follows up directly.
              </p>
              <div className="mt-6 space-y-2.5 text-sm opacity-90">
                {content.contactPhone && (
                  <p className="flex items-center gap-2 tabular-nums">
                    <Phone className="w-4 h-4 shrink-0" />
                    <span>{content.contactPhone}</span>
                  </p>
                )}
                {content.contactEmail && (
                  <p className="flex items-center gap-2">
                    <Mail className="w-4 h-4 shrink-0" />
                    <span>{content.contactEmail}</span>
                  </p>
                )}
                {content.contactAddress && (
                  <p className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 shrink-0" />
                    <span>{content.contactAddress}</span>
                  </p>
                )}
              </div>
              <p className="mt-6 text-xs opacity-70 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Your contact details are used solely to respond to this service inquiry.</span>
              </p>
            </div>

            <div className={isMobilePreview ? '' : 'lg:col-span-7'}>
              <form
                onSubmit={handleFormSubmit}
                className="bg-white text-slate-900 rounded-xl p-6 sm:p-8 border border-slate-200 space-y-4"
                noValidate
              >
                {/* Honeypot anti-spam trap */}
                <div className="sr-only" aria-hidden="true">
                  <label htmlFor="sp-website-url">Leave blank</label>
                  <input
                    id="sp-website-url"
                    name="website_url"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </div>

                {submitSuccess && (
                  <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-start gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Request received</p>
                      <p className="mt-0.5 text-xs sm:text-sm text-emerald-800">{submitSuccess.message}</p>
                      {submitSuccess.referenceCode && (
                        <p className="mt-1.5 text-xs font-medium tabular-nums text-emerald-900">
                          Reference: {submitSuccess.referenceCode}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {submitError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm">
                    {submitError}
                  </div>
                )}

                <div className={`grid gap-4 ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Jordan Ellis"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Service Requested *</label>
                    <select
                      value={serviceRequested}
                      onChange={(e) => setServiceRequested(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    >
                      {content.services.map((svc) => (
                        <option key={svc.id} value={svc.name}>
                          {svc.name}
                        </option>
                      ))}
                      <option value="General Inquiry">General Inquiry / Other</option>
                    </select>
                  </div>
                </div>

                <div className={`grid gap-4 ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Email *</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Phone *</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="(512) 555-0192"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                </div>

                <div className={`grid gap-4 ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Service Address *</label>
                    <input
                      type="text"
                      required
                      value={serviceAddress}
                      onChange={(e) => setServiceAddress(e.target.value)}
                      placeholder="Street address or city"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Preferred Contact Time</label>
                    <select
                      value={preferredContactTime}
                      onChange={(e) => setPreferredContactTime(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    >
                      <option value="Morning (8 AM – 12 PM)">Morning (8 AM – 12 PM)</option>
                      <option value="Afternoon (12 PM – 5 PM)">Afternoon (12 PM – 5 PM)</option>
                      <option value="Late Afternoon (4 PM – 6 PM)">Late Afternoon (4 PM – 6 PM)</option>
                      <option value="Anytime during business hours">Anytime during business hours</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Description of the Problem or Project *
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={problemDescription}
                    onChange={(e) => setProblemDescription(e.target.value)}
                    placeholder="Briefly describe what is happening, equipment type if known, or what you would like quoted."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>

                <div className="pt-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-2.5 rounded-lg text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-60 cursor-pointer"
                    style={{ backgroundColor: accent, color: accentText }}
                  >
                    {submitting ? 'Sending Request...' : content.primaryCtaLabel || 'Submit Request'}
                  </button>
                  <span className="text-xs text-slate-500">
                    Provide email or phone so our team can confirm.
                  </span>
                </div>
              </form>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="bg-white border-t border-slate-200 px-6 py-8">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <p className="font-semibold text-slate-800">{content.businessName}</p>
            <p className="mt-1">{content.footerNote || `© ${new Date().getFullYear()} ${content.businessName}.`}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {analyticsEnabled && onToggleAnalyticsConsent && (
              <button
                type="button"
                onClick={onToggleAnalyticsConsent}
                className="underline hover:text-slate-800 cursor-pointer"
              >
                {analyticsOptedOut ? 'Enable anonymous visit stats' : 'Opt out of visit stats'}
              </button>
            )}
            {privacyNoticeText && (
              <span className="max-w-xs truncate" title={privacyNoticeText}>
                {privacyNoticeText}
              </span>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
