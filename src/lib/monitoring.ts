/**
 * Lightweight, secret-safe server monitoring & telemetry helper.
 *
 * Guarantees:
 * - Never logs passwords, access tokens, authorization headers, API keys, or PII.
 * - Uses bounded in-memory ring buffers so memory usage stays constant.
 * - Reports honest integration status (never claims live-verified without external verification).
 */

export type IntegrationStatusLevel =
  | 'not_configured'
  | 'sandbox'
  | 'configured_unverified'
  | 'live_verified';

export interface IntegrationStatusItem {
  id: string;
  name: string;
  status: IntegrationStatusLevel;
  mode: string;
  envVarsPresent: string[];
  envVarsMissing: string[];
  notes: string;
}

export interface MonitoringEvent {
  timestampIso: string;
  category:
    | 'server_error'
    | 'auth_failure'
    | 'webhook_failure'
    | 'background_task'
    | 'database_error'
    | 'usage_alert';
  route: string;
  statusCode?: number;
  message: string;
}

const MAX_LATENCY_SAMPLES = 300;
const MAX_RECENT_EVENTS = 60;

const SECRET_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /(sk_(?:live|test)_[A-Za-z0-9]+)/gi,
  /(re_[A-Za-z0-9_]{8,})/gi,
  /(AIza[0-9A-Za-z_-]{20,})/g,
  /(AC[0-9a-fA-F]{32})/g,
  /(token|password|passcode|secret|api[_-]?key|authorization|signature)\s*[:=]\s*[^\s,&"'}]+/gi,
  /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g,
];

/**
 * Strips sensitive tokens, secrets, emails, and authorization headers from log messages.
 */
export function redactSensitiveText(input: unknown, maxLen = 240): string {
  let text = typeof input === 'string' ? input : input instanceof Error ? input.message : String(input ?? '');
  for (const pattern of SECRET_PATTERNS) {
    text = text.replace(pattern, (match) => {
      if (/^Bearer\s+/i.test(match)) return 'Bearer [REDACTED]';
      if (/^(token|password|passcode|secret|api[_-]?key|authorization|signature)/i.test(match)) {
        const sepIdx = match.search(/[:=]/);
        return sepIdx >= 0 ? `${match.slice(0, sepIdx + 1)}[REDACTED]` : '[REDACTED]';
      }
      return '[REDACTED]';
    });
  }
  return text.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

/**
 * Redacts high-entropy capability tokens in URL paths before logging or aggregating metrics.
 */
export function sanitizeRouteForMetrics(rawPath: string): string {
  return rawPath
    .split('?')[0]
    .replace(/(\/api\/public\/(?:estimates|job-signoff|portal\/invite)\/)[^/]+/gi, '$1:token')
    .replace(/(\/api\/technician\/attachments\/)[^/]+/gi, '$1:attachmentId')
    .replace(/(\/api\/[a-z-]+\/)[a-zA-Z0-9_-]{20,}/gi, '$1:id')
    .slice(0, 120);
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 10) / 10;
}

class RuntimeMonitor {
  private startedAtIso = new Date().toISOString();
  private totalRequests = 0;
  private total5xx = 0;
  private total4xx = 0;
  private authFailures = 0;
  private webhookFailures = 0;
  private webhookDuplicates = 0;
  private databaseErrors = 0;
  private backgroundTaskFailures = 0;
  private usageLimitAlerts = 0;
  private latencySamplesMs: number[] = [];
  private recentEvents: MonitoringEvent[] = [];

  recordRequest(durationMs: number, statusCode: number): void {
    this.totalRequests += 1;
    if (statusCode >= 500) this.total5xx += 1;
    else if (statusCode >= 400) this.total4xx += 1;
    this.latencySamplesMs.push(Math.max(0, durationMs));
    if (this.latencySamplesMs.length > MAX_LATENCY_SAMPLES) {
      this.latencySamplesMs.shift();
    }
  }

  private pushEvent(ev: MonitoringEvent): void {
    this.recentEvents.unshift({
      ...ev,
      route: sanitizeRouteForMetrics(ev.route),
      message: redactSensitiveText(ev.message),
    });
    if (this.recentEvents.length > MAX_RECENT_EVENTS) {
      this.recentEvents.length = MAX_RECENT_EVENTS;
    }
  }

  recordAuthFailure(route: string, reason: string): void {
    this.authFailures += 1;
    this.pushEvent({
      timestampIso: new Date().toISOString(),
      category: 'auth_failure',
      route,
      statusCode: 401,
      message: reason,
    });
  }

  recordServerError(route: string, statusCode: number, err: unknown): void {
    this.pushEvent({
      timestampIso: new Date().toISOString(),
      category: 'server_error',
      route,
      statusCode,
      message: redactSensitiveText(err),
    });
  }

  recordWebhookFailure(provider: string, statusCode: number, reason: string): void {
    this.webhookFailures += 1;
    this.pushEvent({
      timestampIso: new Date().toISOString(),
      category: 'webhook_failure',
      route: `/api/webhooks/billing/${provider}`,
      statusCode,
      message: reason,
    });
  }

  recordWebhookDuplicate(): void {
    this.webhookDuplicates += 1;
  }

  recordDatabaseError(route: string, statusCode: number, reason: string): void {
    this.databaseErrors += 1;
    this.pushEvent({
      timestampIso: new Date().toISOString(),
      category: 'database_error',
      route,
      statusCode,
      message: reason,
    });
  }

  recordBackgroundTaskFailure(taskName: string, err: unknown): void {
    this.backgroundTaskFailures += 1;
    this.pushEvent({
      timestampIso: new Date().toISOString(),
      category: 'background_task',
      route: taskName,
      message: redactSensitiveText(err),
    });
  }

  recordUsageLimitAlert(orgMetric: string, message: string): void {
    this.usageLimitAlerts += 1;
    this.pushEvent({
      timestampIso: new Date().toISOString(),
      category: 'usage_alert',
      route: orgMetric,
      message,
    });
  }

  snapshot() {
    const sorted = [...this.latencySamplesMs].sort((a, b) => a - b);
    return {
      startedAtIso: this.startedAtIso,
      totalRequests: this.totalRequests,
      total4xx: this.total4xx,
      total5xx: this.total5xx,
      latencyP50Ms: percentile(sorted, 50),
      latencyP95Ms: percentile(sorted, 95),
      authFailures: this.authFailures,
      webhookFailures: this.webhookFailures,
      webhookDuplicates: this.webhookDuplicates,
      databaseErrors: this.databaseErrors,
      backgroundTaskFailures: this.backgroundTaskFailures,
      usageLimitAlerts: this.usageLimitAlerts,
      recentEvents: this.recentEvents.slice(0, 20),
    };
  }
}

export const runtimeMonitor = new RuntimeMonitor();

/**
 * Inspects server environment configuration WITHOUT ever returning secret values.
 */
export function inspectIntegrationStatuses(env: NodeJS.ProcessEnv = process.env): IntegrationStatusItem[] {
  const has = (k: string) => Boolean(env[k] && String(env[k]).trim().length > 0);
  const split = (keys: string[]) => ({
    present: keys.filter(has),
    missing: keys.filter((k) => !has(k)),
  });

  const gemini = split(['GEMINI_API_KEY']);
  const resend = split(['RESEND_API_KEY', 'EMAIL_FROM']);
  const twilio = split(['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER']);
  const whatsapp = split(['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID']);
  const stripe = split(['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET']);
  const webhook = split(['BILLING_WEBHOOK_SECRET', 'FIREBASE_WEBHOOK_SERVICE_TOKEN']);
  const billingMode = (env.BILLING_PROVIDER_MODE || 'sandbox').toLowerCase() === 'live' ? 'live' : 'sandbox';
  const gcsBucket = has('GCS_ATTACHMENTS_BUCKET');
  const storageMode = (env.ATTACHMENT_STORAGE_PROVIDER || 'firestore').toLowerCase() === 'gcs' && gcsBucket
    ? 'gcs'
    : 'firestore';

  return [
    {
      id: 'gemini',
      name: 'Gemini AI Assistant',
      status: gemini.missing.length === 0 ? 'configured_unverified' : 'not_configured',
      mode: 'server-side',
      envVarsPresent: gemini.present,
      envVarsMissing: gemini.missing,
      notes:
        gemini.missing.length === 0
          ? 'API key present on server. Verify live quota and end-to-end prompt response in staging.'
          : 'GEMINI_API_KEY is not set. AI endpoints fail closed with a clear message.',
    },
    {
      id: 'stripe',
      name: 'Stripe Billing',
      status:
        stripe.missing.length === 0
          ? billingMode === 'sandbox'
            ? 'sandbox'
            : 'configured_unverified'
          : 'sandbox',
      mode: billingMode,
      envVarsPresent: stripe.present,
      envVarsMissing: stripe.missing,
      notes:
        stripe.missing.length === 0
          ? `Running in ${billingMode} mode with server-side secret keys. Live charges remain disabled until verified.`
          : 'Stripe keys not configured. Sandbox billing preview is active; zero live charges are executed.',
    },
    {
      id: 'billing_webhook',
      name: 'Billing Webhook Persistence',
      status: webhook.missing.length === 0 ? 'configured_unverified' : 'not_configured',
      mode: 'hmac-sha256',
      envVarsPresent: webhook.present,
      envVarsMissing: webhook.missing,
      notes:
        webhook.missing.length === 0
          ? 'Webhook signature verification and service credential are configured; run replay test in staging.'
          : 'Configure BILLING_WEBHOOK_SECRET and FIREBASE_WEBHOOK_SERVICE_TOKEN (or Firebase Admin SDK) for automated persistence.',
    },
    {
      id: 'resend',
      name: 'Resend Transactional Email',
      status: resend.missing.length === 0 ? 'configured_unverified' : 'not_configured',
      mode: 'optional',
      envVarsPresent: resend.present,
      envVarsMissing: resend.missing,
      notes:
        resend.missing.length === 0
          ? 'Credentials present on server. Verify domain SPF/DKIM and send a live test email.'
          : 'Not configured. App falls back honestly to PDF downloads, share links, and mailto drafts.',
    },
    {
      id: 'twilio',
      name: 'Twilio SMS',
      status: twilio.missing.length === 0 ? 'configured_unverified' : 'not_configured',
      mode: 'optional',
      envVarsPresent: twilio.present,
      envVarsMissing: twilio.missing,
      notes:
        twilio.missing.length === 0
          ? 'Credentials present on server. Confirm A2P 10DLC sender registration before pilot sends.'
          : 'Not configured. SMS messages are never simulated as delivered.',
    },
    {
      id: 'whatsapp',
      name: 'WhatsApp Business Cloud API',
      status: whatsapp.missing.length === 0 ? 'configured_unverified' : 'not_configured',
      mode: 'optional',
      envVarsPresent: whatsapp.present,
      envVarsMissing: whatsapp.missing,
      notes:
        whatsapp.missing.length === 0
          ? 'Credentials present on server. Confirm approved templates before pilot sends.'
          : 'Not configured. WhatsApp sends remain blocked and clearly labeled.',
    },
    {
      id: 'attachment_storage',
      name: 'Private Attachment Storage',
      status: storageMode === 'gcs' ? 'configured_unverified' : 'sandbox',
      mode: storageMode === 'gcs' ? 'cloud-storage-private' : 'firestore-private-600kb',
      envVarsPresent: storageMode === 'gcs' ? ['ATTACHMENT_STORAGE_PROVIDER', 'GCS_ATTACHMENTS_BUCKET'] : [],
      envVarsMissing: storageMode === 'gcs' ? [] : ['ATTACHMENT_STORAGE_PROVIDER', 'GCS_ATTACHMENTS_BUCKET'],
      notes:
        storageMode === 'gcs'
          ? 'Private Cloud Storage migration target configured. Verify IAM uniform bucket access and signed-URL TTL.'
          : 'Active private Firestore document storage (600 KB max). Plan migration to private Cloud Storage for larger field photos.',
    },
  ];
}
