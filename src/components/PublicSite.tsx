import React, { useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  FileText,
  Globe,
  Menu,
  ShieldCheck,
  Sparkles,
  Users,
  Wrench,
  X,
  BarChart3,
  Receipt,
  GitBranch,
} from 'lucide-react';
import type { PublicRoute } from '../types/domain';
import { ServicePilotMark } from './BrandUI';

const HERO_IMG = '/src/assets/images/hero_hvac_texas_1798301713705.jpg';
const FIELD_IMG = '/src/assets/images/feature_field_dispatch_1798301713828.jpg';
const COMMERCIAL_IMG = '/src/assets/images/solutions_commercial_hvac_1798301715759.jpg';
const OFFICE_IMG = '/src/assets/images/about_operations_office_1798301714181.jpg';

function ImageFrame({
  src,
  alt,
  className = '',
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        className={`bg-gradient-to-br from-[#09172D] via-[#102746] to-[#087FE8]/40 flex flex-col items-center justify-center p-8 text-center text-white ${className}`}
      >
        <Wrench className="w-8 h-8 text-[#35B6FF] mb-3" />
        <p className="text-sm font-medium text-white/90">{fallbackTitle}</p>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}

const NAV_ITEMS: { id: PublicRoute; label: string }[] = [
  { id: 'features', label: 'Features' },
  { id: 'solutions', label: 'Solutions' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'about', label: 'About' },
  { id: 'contact', label: 'Contact' },
];

const FAQS = [
  {
    q: 'Is ServicePilot AI built specifically for Texas HVAC contractors?',
    a: 'Every new workspace starts with Texas-first localization defaults: United States, Texas, USD, America/Chicago time zone, and MM/DD/YYYY date formatting. Your organization can adjust country, region, currency, time zone, and tax rates at any time inside Settings.',
  },
  {
    q: 'How are sales tax rates handled on estimates and invoices?',
    a: 'ServicePilot AI never hardcodes or assumes a tax rate. You configure your own tax label and percentage per organization in Settings and can override the tax rate on individual estimates and invoices to match local jurisdiction rules.',
  },
  {
    q: 'Are payments or SMS messages sent live during preview?',
    a: 'No. Invoice payment tracking in this release records manual or development-preview payment statuses without processing live card charges. No real SMS or automated marketing emails are dispatched during development.',
  },
  {
    q: 'How does multi-organization data separation work?',
    a: 'Every customer, lead, job, appointment, estimate, invoice, and activity record stores an organization identifier. Cloud Firestore security rules verify active organization membership and role permissions (Owner, Administrator, Manager, Technician) on database reads and writes.',
  },
  {
    q: 'How does the Gemini AI Assistant protect my business data?',
    a: 'AI requests are authenticated with your user session and routed through the server-side backend. API keys stay strictly on the server, prompts are not stored server-side after processing, and if the AI service is unavailable, the interface reports the real error rather than inventing fake output.',
  },
];

const PRICING_TIERS = [
  {
    name: 'Starter',
    audience: 'For owner-operators & small crews',
    monthly: 49,
    annual: 39,
    limits: 'Up to 3 team members · 1 organization',
    features: [
      'Customer directory & service history',
      'Lead pipeline & status tracking',
      'Job work orders & technician assignment',
      'Day, week & month appointment calendar',
      'Estimate & invoice PDF export',
    ],
    highlighted: false,
  },
  {
    name: 'Growth',
    audience: 'For expanding HVAC & trade teams',
    monthly: 119,
    annual: 95,
    limits: 'Up to 15 team members · 1 organization',
    features: [
      'Everything in Starter',
      'Gemini AI drafting & enquiry summaries',
      'Role-based permissions (Owner, Admin, Manager, Tech)',
      'Operational reporting & CSV exports',
      'Configurable multi-currency & tax defaults',
    ],
    highlighted: true,
  },
  {
    name: 'Enterprise',
    audience: 'For multi-branch & international contractors',
    monthly: 249,
    annual: 199,
    limits: 'Unlimited team members · Multi-org ready',
    features: [
      'Everything in Growth',
      'Dedicated onboarding configuration',
      'Custom region, timezone & currency setups',
      'Centralized activity audit feed',
      'Priority engineering support',
    ],
    highlighted: false,
  },
];

export function PublicHeader({
  route,
  onNavigate,
  isAuthenticated,
  onEnterApp,
}: {
  route: PublicRoute;
  onNavigate: (r: PublicRoute) => void;
  isAuthenticated: boolean;
  onEnterApp: () => void;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        <button
          onClick={() => {
            onNavigate('home');
            setMobileOpen(false);
          }}
          className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#09172D] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ServicePilotMark className="w-7 h-7" />
          <span className="font-[var(--font-display)]">ServicePilot AI</span>
        </button>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                route === item.id
                  ? 'border-[#087FE8] text-[#09172D]'
                  : 'border-transparent hover:text-[#09172D]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-4 shrink-0">
          {isAuthenticated ? (
            <button
              onClick={onEnterApp}
              className="px-4 py-2 text-sm font-medium text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Workspace
            </button>
          ) : (
            <>
              <button
                onClick={() => onNavigate('login')}
                className="text-sm font-medium text-[#09172D] hover:text-[#087FE8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Login
              </button>
              <button
                onClick={() => onNavigate('register')}
                className="px-4 py-2 text-sm font-medium text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Start Free
              </button>
            </>
          )}
        </div>

        <button
          onClick={() => setMobileOpen((v) => !v)}
          className="md:hidden p-2 rounded-lg text-[#09172D] hover:bg-slate-100"
          aria-label="Toggle navigation menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                onNavigate(item.id);
                setMobileOpen(false);
              }}
              className={`block w-full text-left px-3 py-2 rounded-lg text-sm font-medium ${
                route === item.id
                  ? 'bg-[#F4F7FB] text-[#087FE8]'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="pt-3 mt-2 border-t border-slate-200 flex flex-col gap-2">
            {isAuthenticated ? (
              <button
                onClick={() => {
                  onEnterApp();
                  setMobileOpen(false);
                }}
                className="w-full px-4 py-2.5 text-sm font-medium text-white bg-[#087FE8] rounded-lg"
              >
                Open Workspace
              </button>
            ) : (
              <>
                <button
                  onClick={() => {
                    onNavigate('login');
                    setMobileOpen(false);
                  }}
                  className="w-full px-4 py-2.5 text-sm font-medium text-[#09172D] border border-slate-200 rounded-lg"
                >
                  Login
                </button>
                <button
                  onClick={() => {
                    onNavigate('register');
                    setMobileOpen(false);
                  }}
                  className="w-full px-4 py-2.5 text-sm font-medium text-white bg-[#087FE8] rounded-lg"
                >
                  Start Free
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

export function PublicFooter({ onNavigate }: { onNavigate: (r: PublicRoute) => void }) {
  return (
    <footer className="bg-[#09172D] text-slate-300 border-t border-[#102746]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 md:grid-cols-4 gap-10">
        <div className="md:col-span-1">
          <div className="flex items-center gap-2.5 text-white font-bold text-lg">
            <ServicePilotMark className="w-7 h-7" light />
            <span>ServicePilot AI</span>
          </div>
          <p className="text-sm text-slate-400 mt-3 leading-relaxed">
            Your Business. Better Managed. Operations software built for HVAC and trade contractors, starting in Texas and architected for global teams.
          </p>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-white mb-4">Platform</h4>
          <ul className="space-y-2.5 text-sm">
            <li>
              <button onClick={() => onNavigate('features')} className="hover:text-[#35B6FF] transition-colors cursor-pointer">
                Features
              </button>
            </li>
            <li>
              <button onClick={() => onNavigate('solutions')} className="hover:text-[#35B6FF] transition-colors cursor-pointer">
                Solutions
              </button>
            </li>
            <li>
              <button onClick={() => onNavigate('pricing')} className="hover:text-[#35B6FF] transition-colors cursor-pointer">
                Pricing
              </button>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-white mb-4">Company</h4>
          <ul className="space-y-2.5 text-sm">
            <li>
              <button onClick={() => onNavigate('about')} className="hover:text-[#35B6FF] transition-colors cursor-pointer">
                About Us
              </button>
            </li>
            <li>
              <button onClick={() => onNavigate('contact')} className="hover:text-[#35B6FF] transition-colors cursor-pointer">
                Contact
              </button>
            </li>
            <li>
              <button onClick={() => onNavigate('login')} className="hover:text-[#35B6FF] transition-colors cursor-pointer">
                Sign In
              </button>
            </li>
            <li>
              <a href="?portal=1" className="hover:text-[#35B6FF] transition-colors">
                Customer Portal
              </a>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-white mb-4">Regional Defaults</h4>
          <p className="text-sm text-slate-400 leading-relaxed">
            Initial region: Texas, United States
            <br />
            Default time zone: America/Chicago
            <br />
            Default currency: USD (configurable globally)
          </p>
          <p className="text-xs text-slate-500 mt-4">
            Contact enquiries: use the Contact page form.
          </p>
        </div>
      </div>

      <div className="border-t border-[#102746]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
          <span>© {new Date().getFullYear()} ServicePilot AI. All rights reserved.</span>
          <span>Texas-first architecture · Global multi-currency ready</span>
        </div>
      </div>
    </footer>
  );
}

function DashboardPreviewCard() {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
      <div className="bg-[#09172D] px-5 py-3 flex items-center justify-between text-xs text-slate-300">
        <span className="font-semibold text-white">ServicePilot AI Workspace Preview</span>
        <span>Illustrative Sample Layout · USD</span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-12 min-h-[290px]">
        <div className="hidden md:flex md:col-span-3 bg-[#102746] p-4 flex-col gap-1.5 text-xs text-slate-300">
          {[
            'Dashboard',
            'Customers',
            'Leads',
            'Jobs',
            'Appointments',
            'Estimates',
            'Invoices',
            'AI Assistant',
            'Reports',
          ].map((label, i) => (
            <div
              key={label}
              className={`px-3 py-2 rounded-md ${
                i === 0 ? 'bg-[#087FE8] text-white font-medium' : 'text-slate-300/80'
              }`}
            >
              {label}
            </div>
          ))}
        </div>
        <div className="md:col-span-9 p-5 bg-[#F4F7FB]">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            {[
              { label: 'Customers', value: '24' },
              { label: 'Active Jobs', value: '7' },
              { label: 'Pending Estimates', value: '4' },
              { label: 'Outstanding Invoices', value: '$4,280' },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white rounded-lg border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500">{kpi.label}</p>
                <p className="text-lg font-bold text-[#09172D] mt-1 tabular-nums">{kpi.value}</p>
              </div>
            ))}
          </div>
          <div className="bg-white rounded-lg border border-slate-200 p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-[#09172D]">Today&apos;s Scheduled Dispatch</p>
              <span className="text-[11px] text-slate-500">America/Chicago</span>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {[
                { job: 'JOB-1001', title: 'Condenser Capacitor Replacement', time: '09:00', status: 'In Progress' },
                { job: 'JOB-1002', title: 'Rooftop Preventive Maintenance', time: '11:30', status: 'Scheduled' },
                { job: 'JOB-1003', title: 'Thermostat & Zoning Diagnostic', time: '14:00', status: 'Confirmed' },
              ].map((row) => (
                <div key={row.job} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <span className="font-mono text-slate-500 mr-2">{row.job}</span>
                    <span className="font-medium text-[#09172D]">{row.title}</span>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <span className="tabular-nums text-slate-500">{row.time}</span>
                    <span className="font-semibold text-[#087FE8]">{row.status}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function FaqAccordion() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  return (
    <div className="divide-y divide-slate-200 border-y border-slate-200">
      {FAQS.map((item, idx) => {
        const isOpen = openIdx === idx;
        return (
          <div key={item.q}>
            <button
              onClick={() => setOpenIdx(isOpen ? null : idx)}
              className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer"
            >
              <span className="text-base font-semibold text-[#09172D]">{item.q}</span>
              <ChevronDown
                className={`w-5 h-5 text-slate-500 shrink-0 transition-transform ${
                  isOpen ? 'rotate-180 text-[#087FE8]' : ''
                }`}
              />
            </button>
            {isOpen && (
              <p className="pb-5 text-sm text-slate-600 leading-relaxed max-w-3xl">{item.a}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function PricingSection({
  onSelectPlan,
}: {
  onSelectPlan: (planName: string) => void;
}) {
  const [annual, setAnnual] = useState(true);
  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-10">
        <div>
          <p className="text-xs font-semibold text-[#087FE8] mb-2">Transparent Pricing</p>
          <h2 className="text-3xl font-bold text-[#09172D] tracking-tight">
            Plans built for growing contracting crews
          </h2>
          <p className="text-sm text-slate-600 mt-2">
            Development preview pricing in USD. No credit card is charged during preview.
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            onClick={() => setAnnual(false)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              !annual ? 'bg-white text-[#09172D] shadow-sm' : 'text-slate-600 hover:text-[#09172D]'
            }`}
          >
            Monthly
          </button>
          <button
            onClick={() => setAnnual(true)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              annual ? 'bg-white text-[#09172D] shadow-sm' : 'text-slate-600 hover:text-[#09172D]'
            }`}
          >
            Annual (Save 20%)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {PRICING_TIERS.map((tier) => (
          <div
            key={tier.name}
            className={`rounded-xl p-7 flex flex-col justify-between border ${
              tier.highlighted
                ? 'bg-[#09172D] text-white border-[#09172D] shadow-lg'
                : 'bg-white text-[#09172D] border-slate-200'
            }`}
          >
            <div>
              <h3 className="text-xl font-bold">{tier.name}</h3>
              <p
                className={`text-sm mt-1 ${
                  tier.highlighted ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                {tier.audience}
              </p>
              <div className="mt-6 flex items-baseline gap-1.5">
                <span className="text-4xl font-bold tabular-nums">
                  ${annual ? tier.annual : tier.monthly}
                </span>
                <span
                  className={`text-sm ${
                    tier.highlighted ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  / month
                </span>
              </div>
              <p
                className={`text-xs mt-2 ${
                  tier.highlighted ? 'text-[#35B6FF]' : 'text-slate-500'
                }`}
              >
                {tier.limits}
              </p>

              <ul className="mt-6 space-y-3 text-sm">
                {tier.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5">
                    <Check
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        tier.highlighted ? 'text-[#35B6FF]' : 'text-[#087FE8]'
                      }`}
                    />
                    <span className={tier.highlighted ? 'text-slate-200' : 'text-slate-700'}>
                      {feat}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              onClick={() => onSelectPlan(tier.name)}
              className={`mt-8 w-full py-2.5 px-4 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                tier.highlighted
                  ? 'bg-[#087FE8] hover:bg-[#35B6FF] hover:text-[#09172D] text-white'
                  : 'bg-[#09172D] hover:bg-[#102746] text-white'
              }`}
            >
              Start with {tier.name}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HomePage({ onNavigate }: { onNavigate: (r: PublicRoute) => void }) {
  return (
    <div>
      {/* Hero */}
      <section className="bg-[#09172D] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-medium text-[#35B6FF] mb-4">
              Your Business. Better Managed.
            </p>
            <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-tight leading-[1.08] text-white">
              Run Your Contracting Business Smarter.
            </h1>
            <p className="text-base sm:text-lg text-slate-300 mt-6 leading-relaxed max-w-xl">
              Manage customers, appointments, estimates, invoices and business operations from one intelligent platform.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                onClick={() => onNavigate('register')}
                className="px-6 py-3 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                Start Free
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => onNavigate('features')}
                className="px-6 py-3 text-sm font-semibold text-white border border-white/25 hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Explore Features
              </button>
            </div>
            <p className="text-xs text-slate-400 mt-8">
              Built first for HVAC contractors in Texas, USA · Configurable globally
            </p>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="w-full rounded-xl overflow-hidden border border-white/10 bg-[#102746] shadow-2xl">
              <ImageFrame
                src={HERO_IMG}
                alt="Texas HVAC technician servicing a residential outdoor condenser unit beside a commercial service van"
                fallbackTitle="Texas Residential & Commercial HVAC Operations"
                className="w-full h-72 sm:h-96 lg:h-full"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Core Operational Capabilities */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-semibold text-[#087FE8] mb-2">Core Platform</p>
          <h2 className="text-3xl sm:text-4xl font-bold text-[#09172D] tracking-tight">
            One workspace from first enquiry to final invoice
          </h2>
          <p className="text-base text-slate-600 mt-3 leading-relaxed">
            Replace disconnected spreadsheets, paper work orders, and inbox threads with structured contractor operations backed by organization-isolated Cloud Firestore data.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              num: '01',
              title: 'Customers & Lead Pipeline',
              desc: 'Track residential and commercial accounts alongside a six-stage lead pipeline. Convert qualified enquiries directly into customers and jobs.',
              icon: Users,
              span: 'md:col-span-2',
            },
            {
              num: '02',
              title: 'Jobs & Dispatch Calendar',
              desc: 'Assign technicians, prioritize emergency service calls, and manage day, week, and month schedules.',
              icon: Calendar,
              span: 'md:col-span-1',
            },
            {
              num: '03',
              title: 'Estimates & Configurable Tax',
              desc: 'Build itemized labor and material quotes with your own tax rates, validity dates, customer approval statuses, and print-ready PDF export.',
              icon: FileText,
              span: 'md:col-span-1',
            },
            {
              num: '04',
              title: 'Invoices & Payment Tracking',
              desc: 'Issue uniquely numbered invoices tied to jobs, track partial or full payments, and export clean client PDFs.',
              icon: Receipt,
              span: 'md:col-span-1',
            },
            {
              num: '05',
              title: 'Gemini AI Operations Assistant',
              desc: 'Draft customer replies, summarize incoming enquiries, write service scopes, and review pending leads using server-side Gemini AI.',
              icon: Sparkles,
              span: 'md:col-span-1',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.num}
                className={`${feat.span} bg-white border border-slate-200 rounded-xl p-7 flex flex-col justify-between hover:border-[#087FE8]/50 transition-colors`}
              >
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <span className="text-xs font-mono text-slate-500">{feat.num}.</span>
                    <Icon className="w-5 h-5 text-[#087FE8]" />
                  </div>
                  <h3 className="text-xl font-semibold text-[#09172D]">{feat.title}</h3>
                  <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">{feat.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Product Interface Preview */}
      <section className="bg-white border-y border-slate-200 py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#087FE8] mb-2">Workspace Preview</p>
              <h2 className="text-3xl font-bold text-[#09172D] tracking-tight">
                Clarity for dispatchers, owners, and technicians
              </h2>
            </div>
            <button
              onClick={() => onNavigate('register')}
              className="text-sm font-semibold text-[#087FE8] hover:text-[#0669C2] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              Create your workspace
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          <DashboardPreviewCard />
        </div>
      </section>

      {/* Solutions Spotlight */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 rounded-xl overflow-hidden border border-slate-200">
            <ImageFrame
              src={FIELD_IMG}
              alt="HVAC service technician reviewing job details on a tablet next to a modern residential air handler"
              fallbackTitle="Field Technician Workflows"
              className="w-full h-72 lg:h-full"
            />
          </div>
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-semibold text-[#087FE8] mb-2">Texas-First · Global Ready</p>
            <h2 className="text-3xl font-bold text-[#09172D] tracking-tight">
              Structured for field teams from Austin to anywhere you expand
            </h2>
            <p className="text-sm text-slate-600 mt-4 leading-relaxed">
              Every organization controls its own country, state or region, currency (USD, CAD, GBP, EUR, AUD, KES), time zone, date format, and configurable sales tax rate. Role-based permissions keep technicians focused on active jobs while Owners and Administrators oversee billing and team settings.
            </p>
            <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              {[
                { label: 'Owner & Administrator', desc: 'Full workspace, settings, billing, and role control' },
                { label: 'Manager', desc: 'Customers, leads, dispatch, estimates, and invoices' },
                { label: 'Technician', desc: 'Focused job progress and appointment status updates' },
                { label: 'Org Isolation', desc: 'Security rules verify membership on every request' },
              ].map((r) => (
                <div key={r.label} className="bg-white border border-slate-200 rounded-lg p-4">
                  <p className="font-semibold text-[#09172D]">{r.label}</p>
                  <p className="text-xs text-slate-600 mt-1">{r.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section className="bg-[#F4F7FB] border-t border-slate-200 py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <PricingSection onSelectPlan={() => onNavigate('register')} />
        </div>
      </section>

      {/* FAQ */}
      <section className="bg-white border-t border-slate-200 py-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold text-[#087FE8] mb-2">Questions</p>
          <h2 className="text-3xl font-bold text-[#09172D] tracking-tight mb-8">
            Frequently asked questions
          </h2>
          <FaqAccordion />
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="bg-[#102746] text-white py-16">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Ready to organize your contracting operations?
            </h2>
            <p className="text-sm text-slate-300 mt-2">
              Start free with Texas-first defaults and load clearly labelled sample HVAC records whenever you want to explore.
            </p>
          </div>
          <button
            onClick={() => onNavigate('register')}
            className="px-6 py-3 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#35B6FF] hover:text-[#09172D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Start Free
          </button>
        </div>
      </section>
    </div>
  );
}

export function FeaturesPage({ onNavigate }: { onNavigate: (r: PublicRoute) => void }) {
  const modules = [
    { icon: Users, title: 'Customer Management', phase: 'Operational', desc: 'Complete CRUD for residential and commercial customers, searchable directory, equipment summaries, and linked job, estimate, and invoice histories.' },
    { icon: GitBranch, title: 'Lead Pipeline', phase: 'Operational', desc: 'Manage enquiries across New, Contacted, Qualified, Estimate Sent, Converted, and Lost stages. Convert qualified leads directly into customers and jobs.' },
    { icon: Wrench, title: 'Job Management', phase: 'Operational', desc: 'Create work orders, assign technicians, set priorities (Low to Emergency), track status progression, and capture field completion notes.' },
    { icon: Calendar, title: 'Appointment Calendar', phase: 'Operational', desc: 'Interactive Day, Week, and Month dispatch calendar supporting appointment creation, rescheduling, technician assignment, and status updates.' },
    { icon: FileText, title: 'Estimate Generator', phase: 'Operational', desc: 'Itemized labor and material quotes with configurable tax rates (never assumed), validity dates, approval statuses, conversion to invoice, and printable PDF export.' },
    { icon: Receipt, title: 'Invoice Management', phase: 'Operational', desc: 'Unique invoice numbering, job references, configurable tax calculation, due dates, development/mock payment tracking, and print-ready PDF export.' },
    { icon: Sparkles, title: 'Gemini AI Assistant', phase: 'Operational (requires server key)', desc: 'Server-side Gemini integration for customer reply drafts, enquiry summaries, service scopes, estimate line items, follow-ups, and business report summaries.' },
    { icon: BarChart3, title: 'Operational Reports', phase: 'Operational', desc: 'Visual breakdowns of job status, lead conversion funnel, billed vs. recorded paid totals, and CSV data export.' },
    { icon: ShieldCheck, title: 'Organization RBAC & Audit Feed', phase: 'Operational', desc: 'Multi-tenant organization isolation via Cloud Firestore rules supporting Owner, Administrator, Manager, and Technician roles.' },
  ];
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <div className="max-w-3xl mb-14">
        <p className="text-xs font-semibold text-[#087FE8] mb-2">Platform Features</p>
        <h1 className="text-4xl font-bold text-[#09172D] tracking-tight">
          Built around real contractor workflows
        </h1>
        <p className="text-base text-slate-600 mt-4 leading-relaxed">
          Every module connects to the same organization-scoped Cloud Firestore database so office staff and field technicians stay aligned.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {modules.map((m) => {
          const Icon = m.icon;
          return (
            <div key={m.title} className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between mb-4">
                <Icon className="w-5 h-5 text-[#087FE8]" />
                <span className="text-xs font-medium text-emerald-700">{m.phase}</span>
              </div>
              <h3 className="text-lg font-semibold text-[#09172D]">{m.title}</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">{m.desc}</p>
            </div>
          );
        })}
      </div>
      <div className="mt-14 bg-[#09172D] text-white rounded-xl p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-xl font-bold">Planned future integrations</h3>
          <p className="text-sm text-slate-300 mt-1">
            Live payment gateways, automated SMS dispatch reminders, and customer self-service portals are planned for future releases.
          </p>
        </div>
        <button
          onClick={() => onNavigate('register')}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          Start Free
        </button>
      </div>
    </div>
  );
}

export function SolutionsPage({ onNavigate }: { onNavigate: (r: PublicRoute) => void }) {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-16">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold text-[#087FE8] mb-2">Solutions</p>
        <h1 className="text-4xl font-bold text-[#09172D] tracking-tight">
          Designed for HVAC contractors first, expandable across every trade
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="lg:col-span-6">
          <ImageFrame
            src={COMMERCIAL_IMG}
            alt="Commercial rooftop HVAC units aligned on a clean roof overlooking a Texas skyline"
            fallbackTitle="Commercial HVAC & Mechanical Contracting"
            className="w-full h-72 lg:h-full"
          />
        </div>
        <div className="lg:col-span-6 p-8 flex flex-col justify-center">
          <p className="text-xs font-semibold text-[#087FE8] mb-2">Commercial HVAC</p>
          <h2 className="text-2xl font-bold text-[#09172D]">
            Multi-unit accounts and preventive maintenance schedules
          </h2>
          <p className="text-sm text-slate-600 mt-3 leading-relaxed">
            Organize commercial property portfolios, track equipment summaries per location, schedule recurring rooftop inspections on the calendar, and issue itemized estimates and invoices with custom tax rates.
          </p>
          <button
            onClick={() => onNavigate('register')}
            className="mt-6 self-start px-5 py-2.5 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg cursor-pointer"
          >
            Create Commercial Workspace
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          {
            title: 'Residential HVAC Teams',
            desc: 'Respond rapidly to cooling and heating enquiries, assign techs to daily dispatch blocks, and convert completed calls into clean PDF invoices.',
          },
          {
            title: 'Plumbing, Electrical & General Trades',
            desc: 'Customize your trade profile, labor/material line items, estimate numbering prefix, and terms to run any field-service operation.',
          },
          {
            title: 'International Contractors',
            desc: 'Switch default country, region, currency (USD, CAD, GBP, EUR, AUD, KES), time zone, date format, and tax label in Settings.',
          },
        ].map((card) => (
          <div key={card.title} className="bg-white border border-slate-200 rounded-xl p-6">
            <Globe className="w-5 h-5 text-[#087FE8] mb-4" />
            <h3 className="text-lg font-semibold text-[#09172D]">{card.title}</h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">{card.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PricingPage({ onNavigate }: { onNavigate: (r: PublicRoute) => void }) {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-20">
      <PricingSection onSelectPlan={() => onNavigate('register')} />
      <div className="max-w-4xl">
        <h3 className="text-2xl font-bold text-[#09172D] mb-6">Billing & Preview FAQ</h3>
        <FaqAccordion />
      </div>
    </div>
  );
}

export function AboutPage({ onNavigate }: { onNavigate: (r: PublicRoute) => void }) {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center">
          <p className="text-xs font-semibold text-[#087FE8] mb-2">About ServicePilot AI</p>
          <h1 className="text-4xl font-bold text-[#09172D] tracking-tight">
            Built to give contractors operational clarity without software bloat
          </h1>
          <p className="text-base text-slate-600 mt-5 leading-relaxed">
            Our mission is to build an intelligent business management ecosystem for contractors — beginning with HVAC businesses in Texas, USA, and engineered from day one for contractors worldwide.
          </p>
          <p className="text-sm text-slate-600 mt-4 leading-relaxed">
            Contracting businesses lose hours every week switching between spreadsheets, text messages, and standalone invoicing apps. ServicePilot AI brings customer records, enquiry tracking, scheduling, estimates, invoices, and practical AI drafting into a single structured workspace.
          </p>
          <button
            onClick={() => onNavigate('contact')}
            className="mt-7 self-start px-5 py-2.5 text-sm font-semibold text-white bg-[#09172D] hover:bg-[#102746] rounded-lg cursor-pointer"
          >
            Contact Our Team
          </button>
        </div>
        <div className="lg:col-span-6 rounded-xl overflow-hidden border border-slate-200">
          <ImageFrame
            src={OFFICE_IMG}
            alt="Modern contracting dispatch and operations office with natural light"
            fallbackTitle="ServicePilot AI Operations"
            className="w-full h-72 lg:h-full"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-slate-200 pt-12">
        {[
          {
            title: 'Honest Software Architecture',
            desc: 'Real Cloud Firestore persistence, explicit organization boundaries, configurable tax rates, and transparent distinction between live features and development previews.',
          },
          {
            title: 'Texas-First Localization',
            desc: 'Workspaces start ready for Texas HVAC operators with America/Chicago time zone and USD currency, while remaining open to international teams.',
          },
          {
            title: 'Responsible AI Integration',
            desc: 'Gemini runs server-side with strict error handling. We never fabricate customer records, payments, or AI responses when a service is unavailable.',
          },
        ].map((p) => (
          <div key={p.title}>
            <h3 className="text-lg font-semibold text-[#09172D]">{p.title}</h3>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">{p.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ContactPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [trade, setTrade] = useState('HVAC');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ reference: string; note: string } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setConfirmation(null);
    if (name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (message.trim().length < 10) {
      setError('Please include a short message (at least 10 characters).');
      return;
    }
    setSubmitting(true);
    try {
      const resp = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, company, trade, message }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || 'Unable to submit enquiry.');
        return;
      }
      setConfirmation({ reference: data.reference, note: data.note });
      setName('');
      setEmail('');
      setCompany('');
      setMessage('');
    } catch {
      setError('Network error while sending enquiry. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
        <div className="lg:col-span-5">
          <p className="text-xs font-semibold text-[#087FE8] mb-2">Contact</p>
          <h1 className="text-4xl font-bold text-[#09172D] tracking-tight">
            Talk with ServicePilot AI
          </h1>
          <p className="text-sm text-slate-600 mt-4 leading-relaxed">
            Questions about setting up your HVAC contracting workspace, multi-branch requirements, or international localization? Send us a note.
          </p>
          <div className="mt-8 space-y-4 text-sm text-slate-700 border-t border-slate-200 pt-6">
            <div>
              <p className="font-semibold text-[#09172D]">Primary Region</p>
              <p className="text-slate-600">Texas, United States (America/Chicago)</p>
            </div>
            <div>
              <p className="font-semibold text-[#09172D]">Development Notice</p>
              <p className="text-slate-600">
                Contact form submissions are validated by the backend without sending external emails or SMS messages during preview.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-slate-200 rounded-xl p-7 space-y-4"
            noValidate
          >
            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                {error}
              </div>
            )}
            {confirmation && (
              <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
                <p className="font-semibold">Enquiry received · Reference {confirmation.reference}</p>
                <p className="text-xs mt-1">{confirmation.note}</p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Full Name *</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:border-[#087FE8] focus:ring-2 focus:ring-[#087FE8]/20"
                  placeholder="Alex Rivera"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Email Address *</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:border-[#087FE8] focus:ring-2 focus:ring-[#087FE8]/20"
                  placeholder="you@company.com"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Company Name</label>
                <input
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:border-[#087FE8] focus:ring-2 focus:ring-[#087FE8]/20"
                  placeholder="Lone Star Mechanical"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Primary Trade</label>
                <select
                  value={trade}
                  onChange={(e) => setTrade(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:border-[#087FE8]"
                >
                  <option value="HVAC">HVAC</option>
                  <option value="Plumbing">Plumbing</option>
                  <option value="Electrical">Electrical</option>
                  <option value="General Contracting">General Contracting</option>
                  <option value="Multi-Trade">Multi-Trade</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Message *</label>
              <textarea
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:border-[#087FE8] focus:ring-2 focus:ring-[#087FE8]/20"
                placeholder="Tell us about your team size and workflow goals."
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {submitting ? 'Sending...' : 'Send Enquiry'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
