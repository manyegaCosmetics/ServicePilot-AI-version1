import type {
  Organization,
  OrgRole,
  PublicWebsiteSnapshot,
  Subscription,
  WebsiteAiContentType,
  WebsiteAnalyticsEvent,
  WebsiteAnalyticsSummary,
  WebsiteContent,
  WebsiteHourEntry,
  WebsiteLeadSubmission,
  WebsitePermissionsConfig,
  WebsitePlanEntitlements,
  WebsiteServiceItem,
  WebsiteTemplateId,
} from '../types/domain';

// Reserved path segments that contractor site slugs may never use
const RESERVED_SLUGS = new Set([
  'api',
  'app',
  'admin',
  'about',
  'contact',
  'dashboard',
  'features',
  'health',
  'home',
  'login',
  'portal',
  'pricing',
  'register',
  'settings',
  'site',
  'sites',
  'sitemap',
  'solutions',
  'static',
  'support',
  'www',
]);

export const DEFAULT_WEBSITE_PERMISSIONS: WebsitePermissionsConfig = {
  allowManagersPublish: false,
  allowTechniciansEdit: false,
  allowTechniciansPublish: false,
};

export const PLAN_WEBSITE_ENTITLEMENTS: Record<Subscription['plan'], WebsitePlanEntitlements> = {
  Starter: {
    plan: 'Starter',
    maxPublishedWebsites: 1,
    allowedTemplates: ['hvac', 'plumbing', 'home_services'],
    monthlyAiDraftLimit: 15,
    customDomainAllowed: false,
    analyticsRetentionDays: 30,
  },
  Growth: {
    plan: 'Growth',
    maxPublishedWebsites: 3,
    allowedTemplates: ['hvac', 'plumbing', 'electrical', 'roofing', 'cleaning', 'home_services'],
    monthlyAiDraftLimit: 100,
    customDomainAllowed: true,
    analyticsRetentionDays: 180,
  },
  Enterprise: {
    plan: 'Enterprise',
    maxPublishedWebsites: 10,
    allowedTemplates: ['hvac', 'plumbing', 'electrical', 'roofing', 'cleaning', 'home_services'],
    monthlyAiDraftLimit: 500,
    customDomainAllowed: true,
    analyticsRetentionDays: 365,
  },
};

export function getWebsiteEntitlements(plan?: Subscription['plan'] | null): WebsitePlanEntitlements {
  if (plan === 'Growth') return PLAN_WEBSITE_ENTITLEMENTS.Growth;
  if (plan === 'Enterprise') return PLAN_WEBSITE_ENTITLEMENTS.Enterprise;
  return PLAN_WEBSITE_ENTITLEMENTS.Starter;
}

export interface WebsiteTemplateDefinition {
  id: WebsiteTemplateId;
  name: string;
  trade: string;
  layoutVariant: 'editorial' | 'industrial' | 'precision' | 'architectural' | 'airy' | 'craft';
  description: string;
  heroImageUrl: string;
  aboutImageUrl: string;
  colors: {
    primary: string;
    accent: string;
    surface: string;
    text: string;
  };
  defaultTagline: string;
  defaultHeroHeading: string;
  defaultHeroDescription: string;
  defaultPrimaryCta: string;
  defaultSecondaryCta: string;
  defaultAboutHeading: string;
  defaultAboutBody: string;
  defaultServices: WebsiteServiceItem[];
  defaultFaqs: Array<{ id: string; question: string; answer: string }>;
  defaultHours: WebsiteHourEntry[];
  defaultEmergencyBanner?: string;
}

const DEFAULT_OFFICE_IMG = '/src/assets/images/about_operations_office_1798301714181.jpg';
const DEFAULT_DISPATCH_IMG = '/src/assets/images/feature_field_dispatch_1798301713828.jpg';

const STANDARD_HOURS: WebsiteHourEntry[] = [
  { day: 'Monday – Friday', hours: '7:30 AM – 6:00 PM' },
  { day: 'Saturday', hours: '8:00 AM – 3:00 PM' },
  { day: 'Sunday', hours: 'Closed (Emergency requests via form)', closed: true },
];

export const WEBSITE_TEMPLATES: WebsiteTemplateDefinition[] = [
  {
    id: 'hvac',
    name: 'HVAC & Air Conditioning',
    trade: 'HVAC',
    layoutVariant: 'editorial',
    description: 'Clean high-trust heating, cooling, and maintenance layout built for urgent repair and replacement quote requests.',
    heroImageUrl: '/src/assets/images/hero_hvac_texas_1798301713705.jpg',
    aboutImageUrl: '/src/assets/images/solutions_commercial_hvac_1798301715759.jpg',
    colors: {
      primary: '#09172D',
      accent: '#087FE8',
      surface: '#F4F7FB',
      text: '#09172D',
    },
    defaultTagline: 'Heating, cooling, and indoor air comfort.',
    defaultHeroHeading: 'Reliable heating and cooling service when your property needs it.',
    defaultHeroDescription:
      'From seasonal tune-ups and AC diagnostics to full system replacements, request straightforward scheduling and written estimates from our local team.',
    defaultPrimaryCta: 'Request Service',
    defaultSecondaryCta: 'Explore Services',
    defaultAboutHeading: 'Clear diagnostics, dependable arrival windows, and written quotes.',
    defaultAboutBody:
      'Tell customers about your team, how you inspect equipment before recommending repairs, and the neighborhoods you serve. Replace this copy with your verified company history before publishing.',
    defaultServices: [
      {
        id: 'svc_ac_repair',
        name: 'AC Repair & Diagnostics',
        shortDescription: 'Troubleshooting airflow, refrigerant, thermostat, and electrical cooling faults with clear written options.',
        featured: true,
      },
      {
        id: 'svc_system_install',
        name: 'System Replacement & Installation',
        shortDescription: 'Load-matched heat pump, central AC, and ductless mini-split installations quoted before work starts.',
        featured: true,
      },
      {
        id: 'svc_heating',
        name: 'Heating & Furnace Service',
        shortDescription: 'Safety inspections, ignition repairs, and winter readiness checks for residential and light commercial systems.',
        featured: false,
      },
      {
        id: 'svc_maintenance',
        name: 'Seasonal Maintenance Plans',
        shortDescription: 'Scheduled coil cleanings, filter changes, drain flushes, and performance checks to reduce surprise breakdowns.',
        featured: false,
      },
    ],
    defaultFaqs: [
      {
        id: 'faq_1',
        question: 'How quickly can I request an AC diagnostic visit?',
        answer: 'Submit your address and preferred contact window using our request form and our dispatch team will confirm availability.',
      },
      {
        id: 'faq_2',
        question: 'Do you provide written estimates before major repairs or replacements?',
        answer: 'Yes. We outline recommended labor, equipment, and applicable options in writing so you can review and approve before work begins.',
      },
      {
        id: 'faq_3',
        question: 'What details help speed up my service request?',
        answer: 'Share your system type (if known), whether it is blowing warm air or not turning on, and your best daytime phone number.',
      },
    ],
    defaultHours: STANDARD_HOURS,
    defaultEmergencyBanner: 'Need urgent cooling or heating help? Request priority dispatch.',
  },
  {
    id: 'plumbing',
    name: 'Plumbing Services',
    trade: 'Plumbing',
    layoutVariant: 'industrial',
    description: 'Structured leak-response, drain, and water heater showcase designed to capture fast residential and commercial service calls.',
    heroImageUrl: '/src/assets/images/template_plumbing_hero_1798352018308.jpg',
    aboutImageUrl: DEFAULT_OFFICE_IMG,
    colors: {
      primary: '#0B2B3C',
      accent: '#0E7490',
      surface: '#F4F8FA',
      text: '#0F2230',
    },
    defaultTagline: 'Clean workmanship for pipes, drains, and water heaters.',
    defaultHeroHeading: 'Fast, tidy plumbing repair and installation for homes and businesses.',
    defaultHeroDescription:
      'Leak detection, fixture upgrades, drain clearing, and water heater replacements backed by upfront communication and respectful job-site care.',
    defaultPrimaryCta: 'Book a Plumber',
    defaultSecondaryCta: 'View Plumbing Services',
    defaultAboutHeading: 'Practical plumbing solutions built around lasting repairs.',
    defaultAboutBody:
      'Customize this section with your founding story, service approach, and the property types you support. Avoid publishing unverified license claims or awards.',
    defaultServices: [
      {
        id: 'svc_leaks',
        name: 'Leak Detection & Pipe Repair',
        shortDescription: 'Targeted inspection and repair for supply lines, shutoff valves, slab leaks, and noisy plumbing.',
        featured: true,
      },
      {
        id: 'svc_water_heater',
        name: 'Water Heater Repair & Replacement',
        shortDescription: 'Diagnostics, flushing, and replacement options for standard tank and tankless water heaters.',
        featured: true,
      },
      {
        id: 'svc_drains',
        name: 'Drain & Sewer Clearing',
        shortDescription: 'Clearing kitchen, bathroom, and main-line blockages to restore reliable drainage quickly.',
        featured: false,
      },
      {
        id: 'svc_fixtures',
        name: 'Fixtures & Remodel Plumbing',
        shortDescription: 'Faucet, toilet, garbage disposal, and utility-room installations completed cleanly.',
        featured: false,
      },
    ],
    defaultFaqs: [
      {
        id: 'faq_1',
        question: 'What should I do if I notice an active water leak?',
        answer: 'If it is safe to do so, turn off your nearest fixture valve or main water shutoff and send a request immediately with your phone number.',
      },
      {
        id: 'faq_2',
        question: 'Do you repair both tank and tankless water heaters?',
        answer: 'Update this answer to reflect the specific heater brands and models your team services.',
      },
      {
        id: 'faq_3',
        question: 'Can I request a quote for a fixture upgrade?',
        answer: 'Yes. Use the form below and describe the fixture count, location, and any photos or model details you can share on follow-up.',
      },
    ],
    defaultHours: STANDARD_HOURS,
    defaultEmergencyBanner: 'Active leak or backed-up drain? Send an urgent callback request.',
  },
  {
    id: 'electrical',
    name: 'Electrical Services',
    trade: 'Electrical',
    layoutVariant: 'precision',
    description: 'High-contrast, safety-focused layout tailored for panel upgrades, lighting installs, EV chargers, and troubleshooting.',
    heroImageUrl: '/src/assets/images/template_electrical_hero_1798352018059.jpg',
    aboutImageUrl: DEFAULT_DISPATCH_IMG,
    colors: {
      primary: '#141923',
      accent: '#D97706',
      surface: '#F7F7F5',
      text: '#141923',
    },
    defaultTagline: 'Safe, code-conscious electrical work for modern properties.',
    defaultHeroHeading: 'Dependable electrical troubleshooting, panels, and upgrades.',
    defaultHeroDescription:
      'Keep your home or commercial space powered safely. Request estimates for circuit repairs, lighting upgrades, EV chargers, and breaker panel inspections.',
    defaultPrimaryCta: 'Request an Estimate',
    defaultSecondaryCta: 'See Electrical Services',
    defaultAboutHeading: 'Organized wiring, thorough testing, and clear communication.',
    defaultAboutBody:
      'Summarize how your electricians approach diagnostics, safety walkthroughs, and permit coordination. Add only verified credentials or license numbers if applicable.',
    defaultServices: [
      {
        id: 'svc_panel',
        name: 'Breaker Panels & Capacity Checks',
        shortDescription: 'Panel inspections, breaker replacements, surge protection, and service upgrade assessments.',
        featured: true,
      },
      {
        id: 'svc_troubleshooting',
        name: 'Electrical Troubleshooting',
        shortDescription: 'Tracking down tripped circuits, flickering fixtures, dead outlets, and grounding issues.',
        featured: true,
      },
      {
        id: 'svc_lighting',
        name: 'Indoor & Exterior Lighting',
        shortDescription: 'Recessed LED lighting, dimmer controls, ceiling fans, and security perimeter lighting.',
        featured: false,
      },
      {
        id: 'svc_ev',
        name: 'EV Charger & Dedicated Circuits',
        shortDescription: 'Load calculations and dedicated circuit installations for garage chargers and workshops.',
        featured: false,
      },
    ],
    defaultFaqs: [
      {
        id: 'faq_1',
        question: 'Why does my breaker keep tripping on the same circuit?',
        answer: 'Frequent trips can signal an overloaded circuit, faulty appliance, or wiring issue. Submit a request so a technician can inspect it safely.',
      },
      {
        id: 'faq_2',
        question: 'Do you quote EV charger installations before arriving?',
        answer: 'We review panel capacity, distance to the garage, and charger specs before providing a final written quote.',
      },
      {
        id: 'faq_3',
        question: 'Should I smell burning or see sparks from an outlet?',
        answer: 'Turn off the breaker for that circuit if safe and seek urgent qualified electrical inspection immediately.',
      },
    ],
    defaultHours: STANDARD_HOURS,
    defaultEmergencyBanner: 'Experiencing frequent breaker trips or partial power loss? Request an inspection.',
  },
  {
    id: 'roofing',
    name: 'Roofing & Construction',
    trade: 'Roofing',
    layoutVariant: 'architectural',
    description: 'Property-forward architectural showcase built for roof inspections, storm repair, full replacements, and exterior projects.',
    heroImageUrl: '/src/assets/images/template_roofing_hero_1798352017959.jpg',
    aboutImageUrl: DEFAULT_OFFICE_IMG,
    colors: {
      primary: '#1C252E',
      accent: '#B45309',
      surface: '#F6F7F8',
      text: '#1C252E',
    },
    defaultTagline: 'Durable roofing and exterior craftsmanship.',
    defaultHeroHeading: 'Roof inspections, repairs, and replacements built to weather the elements.',
    defaultHeroDescription:
      'Protect your property with detailed roof evaluations, transparent material options, and organized project scheduling from inspection through final cleanup.',
    defaultPrimaryCta: 'Schedule Roof Inspection',
    defaultSecondaryCta: 'Explore Roofing Services',
    defaultAboutHeading: 'Thoughtful planning, clean job sites, and durable materials.',
    defaultAboutBody:
      'Describe your inspection process, material options, and how you communicate timelines with property owners. Update this text with verified details about your company.',
    defaultServices: [
      {
        id: 'svc_inspection',
        name: 'Roof Inspections & Assessments',
        shortDescription: 'Visual roof, flashing, gutter, and vent evaluations with clear condition photos and next steps.',
        featured: true,
      },
      {
        id: 'svc_replacement',
        name: 'Full Roof Replacement',
        shortDescription: 'Architectural shingle, metal, and flat-roof replacement scopes prepared with line-item estimates.',
        featured: true,
      },
      {
        id: 'svc_repair',
        name: 'Leak & Storm Damage Repair',
        shortDescription: 'Targeted shingle replacement, flashing resealing, and weatherproofing after wind or hail events.',
        featured: false,
      },
      {
        id: 'svc_exterior',
        name: 'Gutters, Fascia & Exterior Repairs',
        shortDescription: 'Supporting drainage, siding touch-ups, and exterior carpentry to protect the roofline.',
        featured: false,
      },
    ],
    defaultFaqs: [
      {
        id: 'faq_1',
        question: 'How do I know whether my roof needs a repair or replacement?',
        answer: 'Roof age, shingle condition, flashing wear, and leak history all matter. Request an inspection for a clear written assessment.',
      },
      {
        id: 'faq_2',
        question: 'How long does a typical residential roof project take?',
        answer: 'Timing depends on roof size, pitch, weather, and material availability. We outline expected schedules in every project proposal.',
      },
      {
        id: 'faq_3',
        question: 'Do you help keep driveways and landscaping clean?',
        answer: 'Update this answer to describe your tarping, debris removal, and magnetic nail-sweep practices.',
      },
    ],
    defaultHours: STANDARD_HOURS,
  },
  {
    id: 'cleaning',
    name: 'Cleaning Services',
    trade: 'Cleaning',
    layoutVariant: 'airy',
    description: 'Calm, spotless residential and commercial cleaning template focused on recurring plans, deep cleans, and instant quote requests.',
    heroImageUrl: '/src/assets/images/template_cleaning_hero_1798352018350.jpg',
    aboutImageUrl: DEFAULT_OFFICE_IMG,
    colors: {
      primary: '#12352C',
      accent: '#0F766E',
      surface: '#F4F8F6',
      text: '#122A24',
    },
    defaultTagline: 'Consistent, detail-minded cleaning for calm spaces.',
    defaultHeroHeading: 'Fresh, dependable cleaning tailored to your home or workplace.',
    defaultHeroDescription:
      'Choose recurring maintenance cleaning, thorough deep cleans, move-in turnovers, or commercial office schedules with straightforward booking requests.',
    defaultPrimaryCta: 'Get a Cleaning Quote',
    defaultSecondaryCta: 'View Cleaning Options',
    defaultAboutHeading: 'Clear checklists, respectful crews, and predictable scheduling.',
    defaultAboutBody:
      'Share your cleaning checklist philosophy, supply preferences, and how clients schedule recurring visits. Replace this copy with your company story before publishing.',
    defaultServices: [
      {
        id: 'svc_recurring',
        name: 'Recurring Home Cleaning',
        shortDescription: 'Weekly, bi-weekly, or monthly upkeep covering kitchens, baths, floors, and living areas.',
        featured: true,
      },
      {
        id: 'svc_deep',
        name: 'Deep Cleaning Service',
        shortDescription: 'Detailed attention for baseboards, vents, interior fixtures, grout zones, and seasonal resets.',
        featured: true,
      },
      {
        id: 'svc_turnover',
        name: 'Move-In & Move-Out Turnovers',
        shortDescription: 'Comprehensive empty-home cleaning to prepare properties for new occupants or inspections.',
        featured: false,
      },
      {
        id: 'svc_office',
        name: 'Commercial & Office Cleaning',
        shortDescription: 'Scheduled after-hours cleaning plans for suites, studios, reception areas, and restrooms.',
        featured: false,
      },
    ],
    defaultFaqs: [
      {
        id: 'faq_1',
        question: 'Do I need to be home during my cleaning appointment?',
        answer: 'Customize this answer with your preferred entry instructions and scheduling confirmation policy.',
      },
      {
        id: 'faq_2',
        question: 'How are cleaning quotes calculated?',
        answer: 'We estimate based on home or office square footage, room count, current condition, and requested add-ons.',
      },
      {
        id: 'faq_3',
        question: 'Can I request eco-conscious or fragrance-free supplies?',
        answer: 'Include any product preferences in the request form notes so our team can confirm what we can bring.',
      },
    ],
    defaultHours: [
      { day: 'Monday – Friday', hours: '8:00 AM – 6:00 PM' },
      { day: 'Saturday', hours: '9:00 AM – 4:00 PM' },
      { day: 'Sunday', hours: 'Closed', closed: true },
    ],
  },
  {
    id: 'home_services',
    name: 'General Home Services',
    trade: 'General Contracting',
    layoutVariant: 'craft',
    description: 'Versatile multi-trade property maintenance and handyman template for repairs, installations, and ongoing upkeep.',
    heroImageUrl: '/src/assets/images/template_home_services_hero_1798352019696.jpg',
    aboutImageUrl: DEFAULT_DISPATCH_IMG,
    colors: {
      primary: '#1F2937',
      accent: '#1D4ED8',
      surface: '#F5F7FA',
      text: '#111827',
    },
    defaultTagline: 'Skilled upkeep, repairs, and improvements under one roof.',
    defaultHeroHeading: 'One dependable team for home repairs, installs, and maintenance.',
    defaultHeroDescription:
      'From punch-list repairs and drywall patching to fixture updates and seasonal property checks, submit your project list and get a clear next step.',
    defaultPrimaryCta: 'Request a Quote',
    defaultSecondaryCta: 'Browse Services',
    defaultAboutHeading: 'Clear scope, dependable follow-through, and tidy workmanship.',
    defaultAboutBody:
      'Tell homeowners and property managers what kinds of maintenance work you specialize in and how estimates are scheduled. Edit this text before going live.',
    defaultServices: [
      {
        id: 'svc_repairs',
        name: 'General Repairs & Punch Lists',
        shortDescription: 'Doors, hardware, trim, caulking, shelving, and everyday wear-and-tear repairs handled in one visit.',
        featured: true,
      },
      {
        id: 'svc_install',
        name: 'Fixtures & Home Installations',
        shortDescription: 'Mounting, smart thermostats, shelving systems, cabinet hardware, and minor carpentry updates.',
        featured: true,
      },
      {
        id: 'svc_drywall',
        name: 'Drywall, Patch & Paint Touch-Ups',
        shortDescription: 'Clean wall repairs, texture blending, and interior touch-up painting for finished rooms.',
        featured: false,
      },
      {
        id: 'svc_turnover_maint',
        name: 'Rental & Property Maintenance',
        shortDescription: 'Ongoing upkeep checklists for landlords, HOAs, and small commercial offices.',
        featured: false,
      },
    ],
    defaultFaqs: [
      {
        id: 'faq_1',
        question: 'Can I bundle several small repair tasks into one appointment?',
        answer: 'Yes. List each task in the request description so we can allocate the right tools and visit length.',
      },
      {
        id: 'faq_2',
        question: 'Do you handle both residential homes and rental properties?',
        answer: 'Yes — update this answer to describe your property management and residential service coverage.',
      },
      {
        id: 'faq_3',
        question: 'How do estimates work for larger improvement tasks?',
        answer: 'We may request a brief walkthrough or follow-up call before delivering a written quote with labor and materials outlined.',
      },
    ],
    defaultHours: STANDARD_HOURS,
  },
];

export function getWebsiteTemplate(templateId: WebsiteTemplateId): WebsiteTemplateDefinition {
  return WEBSITE_TEMPLATES.find((t) => t.id === templateId) || WEBSITE_TEMPLATES[0];
}

export function slugifyBusinessName(input: string): string {
  const cleaned = String(input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
  if (cleaned.length < 3) return cleaned ? `${cleaned}-services` : 'contractor-site';
  if (RESERVED_SLUGS.has(cleaned)) return `${cleaned}-services`;
  return cleaned;
}

export function isValidSiteSlug(slug: string): boolean {
  if (typeof slug !== 'string') return false;
  const s = slug.trim().toLowerCase();
  if (s.length < 3 || s.length > 63) return false;
  if (RESERVED_SLUGS.has(s)) return false;
  return /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/.test(s);
}

export function sanitizeHexColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toUpperCase() : fallback;
}

export function sanitizeSafeUrl(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  // Allow bundled local image paths generated in /src/assets/images/
  if (/^\/src\/assets\/images\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.toString().slice(0, 500);
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeCustomDomain(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '');
  if (!trimmed) return '';
  if (trimmed === 'localhost' || /^(\d{1,3}\.){3}\d{1,3}$/.test(trimmed)) return '';
  if (trimmed.length < 4 || trimmed.length > 180) return '';
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(trimmed)) {
    return '';
  }
  return trimmed;
}

export function buildDefaultWebsiteContent(
  org: Pick<Organization, 'name' | 'trade' | 'phone' | 'email' | 'address' | 'city' | 'state' | 'country'>,
  templateId: WebsiteTemplateId
): WebsiteContent {
  const tpl = getWebsiteTemplate(templateId);
  const locationLabel = [org.city, org.state].filter(Boolean).join(', ') || org.state || org.country || '';
  const businessName = (org.name || 'Your Business').trim();
  const locations = locationLabel
    ? [locationLabel, `Surrounding ${org.state || 'Metro'} Area`]
    : ['Local Service Area'];

  return {
    businessName,
    tagline: tpl.defaultTagline,
    logoUrl: '',
    colors: { ...tpl.colors },
    heroHeading: tpl.defaultHeroHeading,
    heroDescription: tpl.defaultHeroDescription,
    heroImageUrl: tpl.heroImageUrl,
    primaryCtaLabel: tpl.defaultPrimaryCta,
    secondaryCtaLabel: tpl.defaultSecondaryCta,
    aboutHeading: tpl.defaultAboutHeading,
    aboutBody: tpl.defaultAboutBody,
    aboutImageUrl: tpl.aboutImageUrl,
    services: tpl.defaultServices.map((s) => ({ ...s })),
    serviceLocations: locations,
    contactPhone: org.phone || '',
    contactEmail: org.email || '',
    contactAddress: [org.address, org.city, org.state].filter(Boolean).join(', '),
    businessHours: tpl.defaultHours.map((h) => ({ ...h })),
    testimonials: [],
    faqs: tpl.defaultFaqs.map((f) => ({ ...f })),
    footerNote: `© ${new Date().getFullYear()} ${businessName}. All rights reserved.`,
    seo: {
      pageTitle: locationLabel ? `${businessName} — ${tpl.name} in ${locationLabel}` : `${businessName} — ${tpl.name}`,
      metaDescription: `${businessName} provides ${tpl.name.toLowerCase()}${locationLabel ? ` across ${locationLabel}` : ''}. Request a service call or written estimate online.`,
      ogImageUrl: tpl.heroImageUrl,
      noIndex: false,
    },
    showEmergencyBanner: Boolean(tpl.defaultEmergencyBanner),
    emergencyBannerText: tpl.defaultEmergencyBanner || '',
  };
}

export function canEditWebsite(role: OrgRole, permissions?: Partial<WebsitePermissionsConfig>): boolean {
  if (role === 'Owner' || role === 'Administrator' || role === 'Manager') return true;
  if (role === 'Technician') return permissions?.allowTechniciansEdit === true;
  return false;
}

export function canPublishWebsite(role: OrgRole, permissions?: Partial<WebsitePermissionsConfig>): boolean {
  if (role === 'Owner' || role === 'Administrator') return true;
  if (role === 'Manager') return permissions?.allowManagersPublish === true;
  if (role === 'Technician') return permissions?.allowTechniciansPublish === true;
  return false;
}

export function sanitizeWebsiteContent(raw: unknown, fallback: WebsiteContent): WebsiteContent {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const cleanStr = (v: unknown, max: number, fb = '') =>
    typeof v === 'string'
      ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max)
      : fb;

  const rawColors = (input.colors && typeof input.colors === 'object' ? input.colors : {}) as Record<string, unknown>;
  const rawSeo = (input.seo && typeof input.seo === 'object' ? input.seo : {}) as Record<string, unknown>;

  const services: WebsiteServiceItem[] = Array.isArray(input.services)
    ? input.services
        .slice(0, 12)
        .map((s, idx) => {
          const item = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
          const name = cleanStr(item.name, 100);
          if (!name) return null;
          return {
            id: cleanStr(item.id, 60, `svc_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_') || `svc_${idx + 1}`,
            name,
            shortDescription: cleanStr(item.shortDescription, 320),
            fullDescription: cleanStr(item.fullDescription, 1000) || undefined,
            priceNote: cleanStr(item.priceNote, 80) || undefined,
            featured: Boolean(item.featured),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
    : fallback.services;

  const serviceLocations = Array.isArray(input.serviceLocations)
    ? input.serviceLocations
        .map((l) => cleanStr(l, 80))
        .filter(Boolean)
        .slice(0, 20)
    : fallback.serviceLocations;

  const businessHours = Array.isArray(input.businessHours)
    ? input.businessHours
        .slice(0, 10)
        .map((h) => {
          const item = (h && typeof h === 'object' ? h : {}) as Record<string, unknown>;
          const day = cleanStr(item.day, 40);
          const hours = cleanStr(item.hours, 80);
          if (!day || !hours) return null;
          return { day, hours, closed: Boolean(item.closed) };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
    : fallback.businessHours;

  const testimonials = Array.isArray(input.testimonials)
    ? input.testimonials
        .slice(0, 12)
        .map((t, idx) => {
          const item = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>;
          const quote = cleanStr(item.quote, 500);
          const authorName = cleanStr(item.authorName, 100);
          if (!quote || !authorName) return null;
          return {
            id: cleanStr(item.id, 60, `test_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_') || `test_${idx + 1}`,
            authorName,
            locationOrRole: cleanStr(item.locationOrRole, 100),
            quote,
            approved: Boolean(item.approved),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
    : fallback.testimonials;

  const faqs = Array.isArray(input.faqs)
    ? input.faqs
        .slice(0, 15)
        .map((f, idx) => {
          const item = (f && typeof f === 'object' ? f : {}) as Record<string, unknown>;
          const question = cleanStr(item.question, 180);
          const answer = cleanStr(item.answer, 700);
          if (!question || !answer) return null;
          return {
            id: cleanStr(item.id, 60, `faq_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_') || `faq_${idx + 1}`,
            question,
            answer,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
    : fallback.faqs;

  const businessName = cleanStr(input.businessName, 140, fallback.businessName);
  const logoUrl = sanitizeSafeUrl(input.logoUrl ?? fallback.logoUrl);
  const heroImageUrl = sanitizeSafeUrl(input.heroImageUrl ?? fallback.heroImageUrl) || fallback.heroImageUrl;
  const aboutImageUrl = sanitizeSafeUrl(input.aboutImageUrl ?? fallback.aboutImageUrl) || fallback.aboutImageUrl;

  return {
    businessName: businessName || fallback.businessName,
    tagline: cleanStr(input.tagline, 160, fallback.tagline),
    logoUrl,
    colors: {
      primary: sanitizeHexColor(rawColors.primary, fallback.colors.primary),
      accent: sanitizeHexColor(rawColors.accent, fallback.colors.accent),
      surface: sanitizeHexColor(rawColors.surface, fallback.colors.surface),
      text: sanitizeHexColor(rawColors.text, fallback.colors.text),
    },
    heroHeading: cleanStr(input.heroHeading, 180, fallback.heroHeading),
    heroDescription: cleanStr(input.heroDescription, 600, fallback.heroDescription),
    heroImageUrl,
    primaryCtaLabel: cleanStr(input.primaryCtaLabel, 40, fallback.primaryCtaLabel),
    secondaryCtaLabel: cleanStr(input.secondaryCtaLabel, 40, fallback.secondaryCtaLabel),
    aboutHeading: cleanStr(input.aboutHeading, 160, fallback.aboutHeading),
    aboutBody: cleanStr(input.aboutBody, 2000, fallback.aboutBody),
    aboutImageUrl,
    services: services.length > 0 ? services : fallback.services,
    serviceLocations: serviceLocations.length > 0 ? serviceLocations : fallback.serviceLocations,
    contactPhone: cleanStr(input.contactPhone, 40, fallback.contactPhone),
    contactEmail: cleanStr(input.contactEmail, 200, fallback.contactEmail),
    contactAddress: cleanStr(input.contactAddress, 240, fallback.contactAddress),
    businessHours: businessHours.length > 0 ? businessHours : fallback.businessHours,
    testimonials,
    faqs,
    footerNote: cleanStr(input.footerNote, 240, fallback.footerNote),
    seo: {
      pageTitle: cleanStr(rawSeo.pageTitle, 100, fallback.seo.pageTitle),
      metaDescription: cleanStr(rawSeo.metaDescription, 220, fallback.seo.metaDescription),
      ogImageUrl: sanitizeSafeUrl(rawSeo.ogImageUrl ?? heroImageUrl) || heroImageUrl,
      noIndex: Boolean(rawSeo.noIndex),
    },
    showEmergencyBanner: input.showEmergencyBanner !== undefined ? Boolean(input.showEmergencyBanner) : fallback.showEmergencyBanner,
    emergencyBannerText: cleanStr(input.emergencyBannerText, 140, fallback.emergencyBannerText || ''),
  };
}

/**
 * Strips all private CRM/internal identifiers before serving published website content to the public.
 */
export function sanitizeWebsiteForPublic(raw: Record<string, unknown>): PublicWebsiteSnapshot | null {
  if (raw.status !== 'Published') return null;
  const content = (raw.content && typeof raw.content === 'object' ? raw.content : raw.draftContent) as WebsiteContent | undefined;
  if (!content) return null;

  // Never expose unapproved testimonials on the public site
  const safeContent: WebsiteContent = {
    ...content,
    testimonials: Array.isArray(content.testimonials)
      ? content.testimonials.filter((t) => t && t.approved === true)
      : [],
  };

  return {
    slug: String(raw.slug || ''),
    templateId: (String(raw.templateId || 'hvac') as WebsiteTemplateId),
    status: 'Published',
    content: safeContent,
    publishedVersion: Number(raw.publishedVersion || 1),
    publishedAtIso: typeof raw.publishedAtIso === 'string' ? raw.publishedAtIso : undefined,
    privacyNoticeText: typeof raw.privacyNoticeText === 'string' ? raw.privacyNoticeText : undefined,
    analyticsEnabled: raw.analyticsEnabled !== false,
  };
}

export interface ValidatedPublicLeadPayload {
  name: string;
  email: string;
  phone: string;
  serviceRequested: string;
  serviceAddress: string;
  preferredContactTime: string;
  problemDescription: string;
}

export function validatePublicLeadInput(raw: unknown):
  | { valid: true; data: ValidatedPublicLeadPayload; isSpamHoneypot: boolean }
  | { valid: false; error: string } {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  // Honeypot trap — automated bots fill hidden fields
  if (typeof input.website_url === 'string' && input.website_url.trim().length > 0) {
    return { valid: false, error: 'Submission could not be accepted.' };
  }
  if (typeof input.company_fax === 'string' && input.company_fax.trim().length > 0) {
    return { valid: false, error: 'Submission could not be accepted.' };
  }

  const clean = (v: unknown, max: number) =>
    typeof v === 'string'
      ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max)
      : '';

  const name = clean(input.name, 140);
  const email = clean(input.email, 200).toLowerCase();
  const phone = clean(input.phone, 40);
  const serviceRequested = clean(input.serviceRequested, 120);
  const serviceAddress = clean(input.serviceAddress, 240);
  const preferredContactTime = clean(input.preferredContactTime, 80);
  const problemDescription = clean(input.problemDescription, 2000);

  if (name.length < 2) {
    return { valid: false, error: 'Please enter your full name (at least 2 characters).' };
  }
  if (!email && !phone) {
    return { valid: false, error: 'Please provide either an email address or phone number so we can reach you.' };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  if (phone && phone.replace(/\D/g, '').length < 7) {
    return { valid: false, error: 'Please enter a valid phone number.' };
  }
  if (serviceRequested.length < 2) {
    return { valid: false, error: 'Please select or enter the service you need.' };
  }
  if (serviceAddress.length < 5) {
    return { valid: false, error: 'Please provide the service address or city.' };
  }
  if (problemDescription.length < 5) {
    return { valid: false, error: 'Please briefly describe the issue or project (at least 5 characters).' };
  }

  return {
    valid: true,
    isSpamHoneypot: false,
    data: {
      name,
      email,
      phone,
      serviceRequested,
      serviceAddress,
      preferredContactTime: preferredContactTime || 'Anytime during business hours',
      problemDescription,
    },
  };
}

export function normalizeLeadFingerprintInput(params: {
  slug: string;
  email: string;
  phone: string;
  serviceRequested: string;
  nowMs?: number;
  windowMinutes?: number;
}): string {
  const windowMs = (params.windowMinutes || 60) * 60 * 1000;
  const bucket = Math.floor((params.nowMs ?? Date.now()) / windowMs);
  const contactKey = (params.email || '').trim().toLowerCase() || (params.phone || '').replace(/\D/g, '');
  const svcKey = (params.serviceRequested || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return `${params.slug.toLowerCase()}|${contactKey}|${svcKey}|${bucket}`;
}

export const WEBSITE_AI_CONTENT_TYPES: Array<{
  id: WebsiteAiContentType;
  label: string;
  description: string;
}> = [
  {
    id: 'homepage_heading',
    label: 'Homepage Heading & Subheading',
    description: 'Draft a clear, conversion-focused hero headline and supporting description.',
  },
  {
    id: 'service_description',
    label: 'Service Description',
    description: 'Write a plain-language explanation of what one of your services covers.',
  },
  {
    id: 'about_us',
    label: 'About Us Section',
    description: 'Draft an approachable company overview without inventing claims or awards.',
  },
  {
    id: 'faqs',
    label: 'Frequently Asked Questions',
    description: 'Generate helpful pre-booking Q&A entries for homeowners and property managers.',
  },
  {
    id: 'seo_description',
    label: 'SEO Title & Meta Description',
    description: 'Draft concise search-result copy tailored to your trade and service area.',
  },
  {
    id: 'service_area_page',
    label: 'Service Area Draft',
    description: 'Draft localized service-area messaging for neighborhoods you already serve.',
  },
];

export function computeWebsiteAnalytics(params: {
  events: WebsiteAnalyticsEvent[];
  submissions: WebsiteLeadSubmission[];
  rangeDays: number;
  retentionDays: number;
  nowMs?: number;
}): WebsiteAnalyticsSummary {
  const now = params.nowMs ?? Date.now();
  const effectiveRange = Math.min(Math.max(1, params.rangeDays), params.retentionDays);
  const cutoffMs = now - effectiveRange * 24 * 60 * 60 * 1000;

  const toMs = (iso?: string) => {
    if (!iso) return 0;
    const t = Date.parse(iso);
    return Number.isFinite(t) ? t : 0;
  };

  const events = params.events.filter((e) => toMs(e.createdAtIso) >= cutoffMs);
  const submissions = params.submissions.filter((s) => toMs(s.submittedAtIso) >= cutoffMs);

  let measuredVisits = 0;
  let ctaClicks = 0;
  const uniqueHashes = new Set<string>();
  const serviceCounts = new Map<string, number>();

  for (const e of events) {
    if (e.eventType === 'page_view') {
      measuredVisits += 1;
      if (e.visitorHash) uniqueHashes.add(`${e.dayBucket}:${e.visitorHash}`);
    } else if (e.eventType === 'service_view') {
      const label = (e.serviceName || 'General Service').slice(0, 80);
      serviceCounts.set(label, (serviceCounts.get(label) || 0) + 1);
      if (e.visitorHash) uniqueHashes.add(`${e.dayBucket}:${e.visitorHash}`);
    } else if (e.eventType === 'cta_click') {
      ctaClicks += 1;
    }
  }

  const leadSubmissions = submissions.length;
  const conversionRatePercent =
    measuredVisits > 0 ? Number(((leadSubmissions / measuredVisits) * 100).toFixed(1)) : null;

  const topServices = Array.from(serviceCounts.entries())
    .map(([name, views]) => ({ name, views }))
    .sort((a, b) => b.views - a.views)
    .slice(0, 8);

  const sourceCounts = new Map<string, number>();
  for (const s of submissions) {
    const src = s.source || 'Website';
    sourceCounts.set(src, (sourceCounts.get(src) || 0) + 1);
  }
  const leadSources = Array.from(sourceCounts.entries()).map(([source, count]) => ({ source, count }));

  // Build daily, weekly, and monthly trend maps using measured timestamps only
  const dailyMap = new Map<string, { visits: number; leads: number }>();
  const weeklyMap = new Map<string, { visits: number; leads: number }>();
  const monthlyMap = new Map<string, { visits: number; leads: number }>();

  const weekKey = (isoDay: string) => {
    const d = new Date(`${isoDay}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return isoDay;
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() - dayNum + 1);
    return d.toISOString().slice(0, 10);
  };

  for (const e of events) {
    if (e.eventType !== 'page_view') continue;
    const day = e.dayBucket || e.createdAtIso.slice(0, 10);
    const wk = weekKey(day);
    const mo = day.slice(0, 7);
    const dv = dailyMap.get(day) || { visits: 0, leads: 0 };
    dv.visits += 1;
    dailyMap.set(day, dv);

    const wv = weeklyMap.get(wk) || { visits: 0, leads: 0 };
    wv.visits += 1;
    weeklyMap.set(wk, wv);

    const mv = monthlyMap.get(mo) || { visits: 0, leads: 0 };
    mv.visits += 1;
    monthlyMap.set(mo, mv);
  }

  for (const s of submissions) {
    const day = (s.submittedAtIso || '').slice(0, 10);
    if (!day) continue;
    const wk = weekKey(day);
    const mo = day.slice(0, 7);
    const dv = dailyMap.get(day) || { visits: 0, leads: 0 };
    dv.leads += 1;
    dailyMap.set(day, dv);

    const wv = weeklyMap.get(wk) || { visits: 0, leads: 0 };
    wv.leads += 1;
    weeklyMap.set(wk, wv);

    const mv = monthlyMap.get(mo) || { visits: 0, leads: 0 };
    mv.leads += 1;
    monthlyMap.set(mo, mv);
  }

  const sortSeries = (m: Map<string, { visits: number; leads: number }>, formatLabel: (k: string) => string) =>
    Array.from(m.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, v]) => ({ key, label: formatLabel(key), visits: v.visits, leads: v.leads }));

  return {
    rangeDays: effectiveRange,
    retentionDays: params.retentionDays,
    measuredVisits,
    estimatedUniqueVisitors: uniqueHashes.size,
    leadSubmissions,
    conversionRatePercent,
    ctaClicks,
    topServices,
    leadSources,
    dailyTrends: sortSeries(dailyMap, (k) => k.slice(5)),
    weeklyTrends: sortSeries(weeklyMap, (k) => `Wk ${k.slice(5)}`),
    monthlyTrends: sortSeries(monthlyMap, (k) => k),
    hasData: measuredVisits > 0 || leadSubmissions > 0 || ctaClicks > 0,
    privacyNote:
      'Page views and lead submissions are measured directly. Unique visitors are estimated using daily-rotating salted hashes without tracking cookies.',
  };
}

export function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateSiteSitemapXml(baseUrl: string, site: PublicWebsiteSnapshot): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const siteUrl = `${cleanBase}/sites/${encodeURIComponent(site.slug)}`;
  const lastMod = (site.publishedAtIso || new Date().toISOString()).slice(0, 10);

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${escapeXml(siteUrl)}</loc>
    <lastmod>${escapeXml(lastMod)}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`;
}

export function buildPublicWebsiteUrl(baseUrl: string, slug: string): string {
  const cleanBase = (baseUrl || '').replace(/\/+$/, '');
  return `${cleanBase}/sites/${encodeURIComponent(slug)}`;
}
