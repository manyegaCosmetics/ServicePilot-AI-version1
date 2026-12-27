import React, { useEffect, useRef, useState } from 'react';
import { Globe, ArrowLeft } from 'lucide-react';
import {
  fetchPublicWebsite,
  submitPublicWebsiteLead,
  trackPublicWebsiteEvent,
} from '../services/firestoreService';
import type { PublicWebsiteSnapshot } from '../types/domain';
import { ContractorSiteRenderer } from './ContractorSiteRenderer';

const CONSENT_KEY = 'sp_site_analytics_optout';

function setMetaTag(attr: 'name' | 'property', key: string, value: string) {
  let el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
}

export function PublicContractorSite({
  slug,
  onReturnHome,
}: {
  slug: string;
  onReturnHome: () => void;
}) {
  const [site, setSite] = useState<PublicWebsiteSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [optedOut, setOptedOut] = useState<boolean>(() => {
    try {
      return localStorage.getItem(CONSENT_KEY) === '1';
    } catch {
      return false;
    }
  });
  const trackedPageViewRef = useRef(false);

  const dntEnabled =
    typeof navigator !== 'undefined' &&
    (navigator.doNotTrack === '1' || (window as unknown as { doNotTrack?: string }).doNotTrack === '1');

  useEffect(() => {
    let cancelled = false;
    trackedPageViewRef.current = false;
    setLoading(true);
    setNotFound(false);

    void (async () => {
      try {
        const res = await fetchPublicWebsite(slug);
        if (cancelled) return;
        setSite(res.site);

        const seoTitle =
          res.site.content.seo?.pageTitle ||
          `${res.site.content.businessName} | ${res.site.content.tagline}`;
        const seoDesc =
          res.site.content.seo?.metaDescription ||
          res.site.content.heroDescription.slice(0, 160);
        const ogImage = res.site.content.seo?.ogImageUrl || res.site.content.heroImageUrl;

        document.title = seoTitle;
        setMetaTag('name', 'description', seoDesc);
        setMetaTag('property', 'og:title', seoTitle);
        setMetaTag('property', 'og:description', seoDesc);
        if (ogImage) setMetaTag('property', 'og:image', ogImage);
        setMetaTag('name', 'robots', res.site.content.seo?.noIndex ? 'noindex,nofollow' : 'index,follow');
      } catch {
        if (cancelled) return;
        setSite(null);
        setNotFound(true);
        document.title = 'Website Not Available';
        setMetaTag('name', 'robots', 'noindex,nofollow');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    if (!site || trackedPageViewRef.current) return;
    if (!site.analyticsEnabled || optedOut || dntEnabled) return;
    trackedPageViewRef.current = true;
    void trackPublicWebsiteEvent(slug, { eventType: 'page_view', consent: true });
  }, [site, slug, optedOut, dntEnabled]);

  function handleToggleConsent() {
    const next = !optedOut;
    setOptedOut(next);
    try {
      if (next) localStorage.setItem(CONSENT_KEY, '1');
      else localStorage.removeItem(CONSENT_KEY);
    } catch {
      // Ignore storage failures
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-[#087FE8] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-600">Loading website...</p>
        </div>
      </div>
    );
  }

  if (notFound || !site) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center px-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Globe className="w-6 h-6" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-[#09172D]">Website not available</h1>
          <p className="mt-2 text-sm text-slate-600">
            This contractor website is either unpublished, still in draft, or does not exist.
          </p>
          <button
            type="button"
            onClick={onReturnHome}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-[#09172D] hover:bg-[#102746] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to ServicePilot AI</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <ContractorSiteRenderer
      templateId={site.templateId}
      content={site.content}
      privacyNoticeText={site.privacyNoticeText}
      analyticsEnabled={site.analyticsEnabled}
      analyticsOptedOut={optedOut || dntEnabled}
      onToggleAnalyticsConsent={dntEnabled ? undefined : handleToggleConsent}
      onServiceView={(svc) => {
        if (site.analyticsEnabled && !optedOut && !dntEnabled) {
          void trackPublicWebsiteEvent(slug, {
            eventType: 'service_view',
            serviceId: svc.id,
            serviceName: svc.name,
            consent: true,
          });
        }
      }}
      onCtaClick={() => {
        if (site.analyticsEnabled && !optedOut && !dntEnabled) {
          void trackPublicWebsiteEvent(slug, { eventType: 'cta_click', consent: true });
        }
      }}
      onLeadSubmit={(payload) => submitPublicWebsiteLead(slug, payload)}
    />
  );
}
