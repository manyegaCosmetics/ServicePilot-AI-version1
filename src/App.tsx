import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoginPage, OnboardingWorkspace, RegisterPage } from './components/AuthPages';
import {
  AboutPage,
  ContactPage,
  FeaturesPage,
  HomePage,
  PricingPage,
  PublicFooter,
  PublicHeader,
  SolutionsPage,
} from './components/PublicSite';
import { WorkspaceShell } from './components/app/WorkspaceShell';
import { EstimateApprovalPortal } from './components/EstimateApprovalPortal';
import { CustomerPortal } from './components/CustomerPortal';
import { PublicContractorSite } from './components/PublicContractorSite';
import { MarketingUnsubscribePage } from './components/MarketingUnsubscribePage';
import { JobSignOffPortal } from './components/JobSignOffPortal';
import type { PublicRoute } from './types/domain';

function AppRouter() {
  const { user, authReady, org, orgLoading } = useAuth();
  const [route, setRoute] = useState<PublicRoute>('home');
  const [view, setView] = useState<'public' | 'app'>('public');
  const [approvalToken, setApprovalToken] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('estimateApproval') || '';
    } catch {
      return '';
    }
  });
  const [portalInviteToken, setPortalInviteToken] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('portalInvite') || '';
    } catch {
      return '';
    }
  });
  const [portalMode, setPortalMode] = useState<boolean>(() => {
    try {
      const qs = new URLSearchParams(window.location.search);
      return Boolean(qs.get('portal') || qs.get('portalInvite'));
    } catch {
      return false;
    }
  });

  const [publicSiteSlug, setPublicSiteSlug] = useState<string>(() => {
    try {
      const pathMatch = window.location.pathname.match(/^\/sites\/([a-z0-9-]+)\/?$/i);
      if (pathMatch) return pathMatch[1].toLowerCase();
      return (new URLSearchParams(window.location.search).get('site') || '').toLowerCase();
    } catch {
      return '';
    }
  });
  const [marketingUnsubToken, setMarketingUnsubToken] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('marketingUnsub') || '';
    } catch {
      return '';
    }
  });
  const [jobSignOffToken, setJobSignOffToken] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('jobSignOff') || '';
    } catch {
      return '';
    }
  });

  if (jobSignOffToken) {
    return (
      <JobSignOffPortal
        token={jobSignOffToken}
        onReturnHome={() => {
          window.history.replaceState({}, '', '/');
          setJobSignOffToken('');
        }}
      />
    );
  }

  if (marketingUnsubToken) {
    return (
      <MarketingUnsubscribePage
        token={marketingUnsubToken}
        onReturnHome={() => {
          window.history.replaceState({}, '', '/');
          setMarketingUnsubToken('');
        }}
      />
    );
  }

  if (publicSiteSlug) {
    return (
      <PublicContractorSite
        slug={publicSiteSlug}
        onReturnHome={() => {
          window.history.replaceState({}, '', '/');
          setPublicSiteSlug('');
        }}
      />
    );
  }

  if (approvalToken) {
    return (
      <EstimateApprovalPortal
        token={approvalToken}
        onReturnHome={() => {
          window.history.replaceState({}, '', window.location.pathname);
          setApprovalToken('');
        }}
      />
    );
  }

  if (portalMode) {
    return (
      <CustomerPortal
        inviteToken={portalInviteToken}
        onClearInvite={() => {
          setPortalInviteToken('');
          window.history.replaceState({}, '', `${window.location.pathname}?portal=1`);
        }}
        onReturnHome={() => {
          window.history.replaceState({}, '', window.location.pathname);
          setPortalInviteToken('');
          setPortalMode(false);
        }}
      />
    );
  }

  function navigatePublic(next: PublicRoute) {
    setRoute(next);
    setView('public');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function enterApp() {
    setView('app');
    window.scrollTo({ top: 0 });
  }

  if (view === 'app') {
    if (!authReady || orgLoading) {
      return (
        <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center">
          <div className="text-center space-y-2">
            <div className="w-8 h-8 border-2 border-[#087FE8] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm text-slate-600">Loading workspace...</p>
          </div>
        </div>
      );
    }

    if (!user) {
      return (
        <div className="min-h-screen flex flex-col bg-[#F4F7FB]">
          <PublicHeader
            route="login"
            onNavigate={navigatePublic}
            isAuthenticated={false}
            onEnterApp={enterApp}
          />
          <main className="flex-1">
            <LoginPage onNavigate={navigatePublic} onSuccess={enterApp} />
          </main>
          <PublicFooter onNavigate={navigatePublic} />
        </div>
      );
    }

    if (!org) {
      return <OnboardingWorkspace onBackHome={() => navigatePublic('home')} />;
    }

    return <WorkspaceShell onBackHome={() => navigatePublic('home')} />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F7FB]">
      <PublicHeader
        route={route}
        onNavigate={navigatePublic}
        isAuthenticated={Boolean(user)}
        onEnterApp={enterApp}
      />
      <main className="flex-1">
        {route === 'home' && <HomePage onNavigate={navigatePublic} />}
        {route === 'features' && <FeaturesPage onNavigate={navigatePublic} />}
        {route === 'solutions' && <SolutionsPage onNavigate={navigatePublic} />}
        {route === 'pricing' && <PricingPage onNavigate={navigatePublic} />}
        {route === 'about' && <AboutPage onNavigate={navigatePublic} />}
        {route === 'contact' && <ContactPage />}
        {route === 'login' && <LoginPage onNavigate={navigatePublic} onSuccess={enterApp} />}
        {route === 'register' && <RegisterPage onNavigate={navigatePublic} onSuccess={enterApp} />}
      </main>
      <PublicFooter onNavigate={navigatePublic} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppRouter />
    </AuthProvider>
  );
}
