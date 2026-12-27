import type {
  ChecklistSectionKey,
  Customer,
  Job,
  JobChecklistItem,
  JobMaterial,
  JobStatus,
  OfflineSyncOperation,
  OrgRole,
  TechnicianNotificationPrefs,
  TechnicianNotificationType,
  TechnicianPermittedCustomer,
} from '../types/domain';

export const NOT_PAYMENT_DISCLAIMER =
  'This acknowledgement confirms work completion only. It is not proof of payment and does not authorize additional charges.';

export const MAX_ATTACHMENT_BYTES = 600 * 1024; // 600 KB (fits safely inside Firestore 1MB doc limit after base64)
export const DEFAULT_RETENTION_DAYS = 180;

export const ALLOWED_ATTACHMENT_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/plain',
]);

export const CHECKLIST_SECTION_LABELS: Record<ChecklistSectionKey, string> = {
  before_work: 'Before Starting Work',
  safety_inspection: 'Safety & Equipment Inspection',
  work_completed: 'Work Completed',
  materials_used: 'Materials Used',
  customer_handover: 'Customer Handover',
};

export function sanitizeFieldText(input: unknown, maxLen = 500): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

export function sanitizeFilename(input: unknown): string {
  const raw = typeof input === 'string' ? input : 'attachment';
  // Strip path separators & traversal segments
  const base = raw.replace(/\\/g, '/').split('/').pop() || 'attachment';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '.').slice(0, 120);
  return cleaned || 'attachment';
}

export function isManagerOrAboveRole(role: OrgRole | string): boolean {
  return role === 'Owner' || role === 'Administrator' || role === 'Manager';
}

/**
 * Checks whether the given user is allowed to access a job in the Technician workspace.
 * Managers/Admins/Owners can access all jobs inside their organization; Technicians ONLY assigned jobs.
 */
export function canUserAccessJob(params: {
  role: OrgRole | string;
  userId: string;
  orgId: string;
  job: Pick<Job, 'orgId' | 'assignedTechIds'>;
}): boolean {
  if (!params.orgId || params.job.orgId !== params.orgId) return false;
  if (isManagerOrAboveRole(params.role)) return true;
  if (params.role === 'Technician') {
    return Array.isArray(params.job.assignedTechIds) && params.job.assignedTechIds.includes(params.userId);
  }
  return false;
}

/**
 * Strict allowlist of permitted status transitions for field Technicians.
 * Technicians cannot cancel jobs or reopen Completed / Cancelled jobs.
 */
export function isTechnicianStatusTransitionAllowed(
  role: OrgRole | string,
  currentStatus: JobStatus | string,
  nextStatus: JobStatus | string
): { allowed: boolean; reason?: string } {
  const validStatuses = new Set<string>([
    'New',
    'Pending',
    'Scheduled',
    'Dispatched',
    'In Progress',
    'On Hold',
    'Completed',
    'Cancelled',
  ]);
  if (!validStatuses.has(nextStatus)) {
    return { allowed: false, reason: 'Invalid job status.' };
  }
  if (isManagerOrAboveRole(role)) {
    if (currentStatus === 'Cancelled' && role === 'Manager') {
      return { allowed: false, reason: 'Only Administrators can reopen a cancelled job.' };
    }
    return { allowed: true };
  }
  if (role !== 'Technician') {
    return { allowed: false, reason: 'Insufficient role permissions.' };
  }
  if (currentStatus === 'Completed' || currentStatus === 'Cancelled') {
    return { allowed: false, reason: 'Completed or cancelled jobs cannot be modified by Technicians.' };
  }
  const techAllowedTargets = new Set<string>(['In Progress', 'On Hold', 'Completed', 'Dispatched']);
  if (nextStatus === currentStatus) return { allowed: true };
  if (!techAllowedTargets.has(nextStatus)) {
    return {
      allowed: false,
      reason: `Technicians cannot change job status to "${nextStatus}".`,
    };
  }
  return { allowed: true };
}

/**
 * Strips restricted job ownership, organization identity, numbering, and financial fields
 * when validating field Technician mutations.
 */
export function detectRestrictedJobFields(payload: Record<string, unknown>): string[] {
  const restricted = [
    'orgId',
    'jobNumber',
    'createdBy',
    'customerId',
    'customerName',
    'estimateId',
    'leadId',
    'assignedTechIds',
    'assignedTechNames',
    'assignedTechName',
    'total',
    'subtotal',
    'taxAmount',
    'amountPaid',
    'lineItems',
    'unitCost',
    'unitCostSnapshot',
  ];
  return restricted.filter((key) => Object.prototype.hasOwnProperty.call(payload, key) && payload[key] !== undefined);
}

/**
 * Returns ONLY customer contact information permitted for a Technician on an assigned job.
 */
export function projectPermittedCustomer(
  customer: Customer | null | undefined,
  role: OrgRole | string,
  hasJobAccess: boolean
): TechnicianPermittedCustomer | null {
  if (!customer || !hasJobAccess) return null;
  // Never expose internal CRM notes, equipment value histories, or unrelated financial info
  return {
    id: customer.id,
    name: customer.name,
    phone: customer.phone || undefined,
    email: isManagerOrAboveRole(role) ? customer.email || undefined : undefined,
    address: [customer.address, customer.city, customer.state, customer.postalCode].filter(Boolean).join(', ') || undefined,
  };
}

/**
 * Removes supplier/cost financial fields from JobMaterial records for Technicians.
 */
export function stripJobMaterialForTechnician(
  material: JobMaterial,
  role: OrgRole | string
): Omit<JobMaterial, 'unitCostSnapshot'> & { unitCostSnapshot?: number } {
  if (isManagerOrAboveRole(role)) return material;
  const { unitCostSnapshot: _omit, ...safe } = material;
  void _omit;
  return safe;
}

/**
 * Builds default configurable checklist items covering all 5 field service stages.
 */
export function buildDefaultChecklistItems(): JobChecklistItem[] {
  return [
    { id: 'bw_1', section: 'before_work', label: 'Confirm job scope & customer arrival', required: true, completed: false },
    { id: 'bw_2', section: 'before_work', label: 'Verify work area access & pre-existing conditions', required: true, completed: false },
    { id: 'sf_1', section: 'safety_inspection', label: 'Wear required PPE & inspect safety gear', required: true, completed: false },
    { id: 'sf_2', section: 'safety_inspection', label: 'Lockout / shut off utilities where required', required: false, completed: false },
    { id: 'wc_1', section: 'work_completed', label: 'Complete primary service tasks per instructions', required: true, completed: false },
    { id: 'wc_2', section: 'work_completed', label: 'Test system operation & verify quality', required: true, completed: false },
    { id: 'mu_1', section: 'materials_used', label: 'Record consumed parts & return unused stock', required: true, completed: false },
    { id: 'ch_1', section: 'customer_handover', label: 'Clean work area & review work with customer', required: true, completed: false },
    { id: 'ch_2', section: 'customer_handover', label: 'Request optional customer completion acknowledgement', required: false, completed: false },
  ];
}

/**
 * Verifies attachment MIME type, decoded byte size, filename, and magic bytes.
 */
export function validateAttachmentUpload(input: {
  filename: unknown;
  mimeType: unknown;
  dataBase64: unknown;
  maxBytes?: number;
}): {
  ok: true;
  filename: string;
  mimeType: string;
  cleanBase64: string;
  sizeBytes: number;
} | { ok: false; error: string } {
  const filename = sanitizeFilename(input.filename);
  const mimeType = typeof input.mimeType === 'string' ? input.mimeType.trim().toLowerCase() : '';
  if (!ALLOWED_ATTACHMENT_MIMES.has(mimeType)) {
    return { ok: false, error: 'Unsupported file type. Allowed: JPEG, PNG, WebP, PDF, and plain text.' };
  }
  if (typeof input.dataBase64 !== 'string' || input.dataBase64.trim().length === 0) {
    return { ok: false, error: 'File content is required.' };
  }
  // Strip optional data URL prefix safely
  const rawBase64 = input.dataBase64.includes(',')
    ? input.dataBase64.slice(input.dataBase64.indexOf(',') + 1).trim()
    : input.dataBase64.trim();
  const cleanBase64 = rawBase64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)) {
    return { ok: false, error: 'Invalid base64 file encoding.' };
  }
  const padding = cleanBase64.endsWith('==') ? 2 : cleanBase64.endsWith('=') ? 1 : 0;
  const sizeBytes = Math.floor((cleanBase64.length * 3) / 4) - padding;
  const limit = input.maxBytes ?? MAX_ATTACHMENT_BYTES;
  if (sizeBytes <= 0) {
    return { ok: false, error: 'Attachment file is empty.' };
  }
  if (sizeBytes > limit) {
    return { ok: false, error: `File exceeds the ${Math.round(limit / 1024)} KB secure storage limit.` };
  }

  // Decode first 16 bytes for magic-byte signature validation
  const headBytes = decodeBase64Prefix(cleanBase64.slice(0, 32));
  if (mimeType === 'image/jpeg') {
    if (headBytes.length < 3 || headBytes[0] !== 0xff || headBytes[1] !== 0xd8 || headBytes[2] !== 0xff) {
      return { ok: false, error: 'File content does not match JPEG signature.' };
    }
  } else if (mimeType === 'image/png') {
    const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (headBytes.length < 8 || !pngSig.every((b, idx) => headBytes[idx] === b)) {
      return { ok: false, error: 'File content does not match PNG signature.' };
    }
  } else if (mimeType === 'image/webp') {
    const isRiff = headBytes[0] === 0x52 && headBytes[1] === 0x49 && headBytes[2] === 0x46 && headBytes[3] === 0x46;
    const isWebp = headBytes[8] === 0x57 && headBytes[9] === 0x45 && headBytes[10] === 0x42 && headBytes[11] === 0x50;
    if (headBytes.length < 12 || !isRiff || !isWebp) {
      return { ok: false, error: 'File content does not match WebP signature.' };
    }
  } else if (mimeType === 'application/pdf') {
    const isPdf = headBytes[0] === 0x25 && headBytes[1] === 0x50 && headBytes[2] === 0x44 && headBytes[3] === 0x46;
    if (headBytes.length < 4 || !isPdf) {
      return { ok: false, error: 'File content does not match PDF signature.' };
    }
  }

  return { ok: true, filename, mimeType, cleanBase64, sizeBytes };
}

function decodeBase64Prefix(b64: string): number[] {
  const padded = b64.slice(0, Math.floor(b64.length / 4) * 4);
  if (!padded) return [];
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const out: number[] = [];
  for (let i = 0; i < padded.length; i += 4) {
    const c1 = chars.indexOf(padded[i]);
    const c2 = chars.indexOf(padded[i + 1]);
    const c3 = padded[i + 2] === '=' ? -1 : chars.indexOf(padded[i + 2]);
    const c4 = padded[i + 3] === '=' ? -1 : chars.indexOf(padded[i + 3]);
    if (c1 < 0 || c2 < 0) break;
    out.push((c1 << 2) | (c2 >> 4));
    if (c3 >= 0) out.push(((c2 & 15) << 4) | (c3 >> 2));
    if (c4 >= 0) out.push(((c3 & 3) << 6) | c4);
  }
  return out;
}

/**
 * Generates privacy-safe notification title/body that never leak customer PII,
 * addresses, phone numbers, or invoice amounts onto lock screens.
 */
export function buildPrivacySafeNotificationText(
  type: TechnicianNotificationType,
  jobNumber?: string,
  hideSensitivePreview = true
): { title: string; body: string } {
  const ref = jobNumber ? ` ${jobNumber}` : '';
  switch (type) {
    case 'job_assigned':
      return {
        title: 'New Job Assigned',
        body: hideSensitivePreview
          ? 'You have a new job assignment. Sign in to view details.'
          : `Job${ref} has been assigned to you. Open the app for details.`,
      };
    case 'schedule_changed':
      return {
        title: 'Schedule Updated',
        body: hideSensitivePreview
          ? 'A scheduled job time has changed. Open the app to review.'
          : `The schedule for job${ref} was updated.`,
      };
    case 'job_cancelled':
      return {
        title: 'Job Cancelled',
        body: hideSensitivePreview
          ? 'An assigned job was cancelled. Open the app for your updated schedule.'
          : `Job${ref} has been cancelled.`,
      };
    case 'customer_message':
      return {
        title: 'New Message',
        body: 'You received a new message inside ServicePilot AI. Sign in to read.',
      };
    case 'material_request':
      return {
        title: 'Material Request Update',
        body: hideSensitivePreview
          ? 'A material request status has been updated.'
          : `Material request for job${ref} was updated.`,
      };
    case 'job_update':
    default:
      return {
        title: 'Job Update',
        body: hideSensitivePreview
          ? 'There is a new update on one of your jobs.'
          : `New progress update posted on job${ref}.`,
      };
  }
}

export function defaultNotificationPrefs(orgId: string, userId: string): TechnicianNotificationPrefs {
  return {
    id: `${orgId}_${userId}`,
    orgId,
    userId,
    jobAssigned: true,
    scheduleChanged: true,
    jobCancelled: true,
    customerMessage: true,
    materialRequest: true,
    jobUpdate: true,
    hideSensitivePreview: true,
    updatedAtIso: new Date().toISOString(),
  };
}

export function isNotificationEnabledByPrefs(
  type: TechnicianNotificationType,
  prefs: TechnicianNotificationPrefs | null | undefined
): boolean {
  if (!prefs) return true;
  switch (type) {
    case 'job_assigned':
      return prefs.jobAssigned;
    case 'schedule_changed':
      return prefs.scheduleChanged;
    case 'job_cancelled':
      return prefs.jobCancelled;
    case 'customer_message':
      return prefs.customerMessage;
    case 'material_request':
      return prefs.materialRequest;
    case 'job_update':
      return prefs.jobUpdate;
    default:
      return true;
  }
}

/**
 * Deduplicates an offline sync queue by clientRequestId while preserving order.
 */
export function deduplicateOfflineQueue(queue: OfflineSyncOperation[]): OfflineSyncOperation[] {
  const seen = new Set<string>();
  const out: OfflineSyncOperation[] = [];
  for (const op of queue) {
    if (!op.clientRequestId || seen.has(op.clientRequestId)) continue;
    seen.add(op.clientRequestId);
    out.push(op);
  }
  return out;
}

/**
 * Detects optimistic-concurrency conflict on checklist item edits synced from offline.
 */
export function hasChecklistVersionConflict(
  serverVersion: number,
  expectedVersion: number | undefined
): boolean {
  if (typeof expectedVersion !== 'number' || !Number.isFinite(expectedVersion)) return false;
  return serverVersion !== expectedVersion;
}

export function offlineCacheKey(orgId: string, userId: string): string {
  return `servicepilot_tech_cache_v1_${orgId}_${userId}`;
}

export function offlineQueueKey(orgId: string, userId: string): string {
  return `servicepilot_tech_queue_v1_${orgId}_${userId}`;
}

export function clearTechOfflineStorage(orgId?: string, userId?: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (orgId && userId) {
      window.localStorage.removeItem(offlineCacheKey(orgId, userId));
      window.localStorage.removeItem(offlineQueueKey(orgId, userId));
      return;
    }
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith('servicepilot_tech_cache_v1_') || k.startsWith('servicepilot_tech_queue_v1_'))) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignore storage unavailability
  }
}
