import { sanitizeFilename } from './technicianEngine.ts';

/**
 * Private attachment storage adapter contract preparing seamless migration
 * from server-only Firestore documents (600 KB limit) to private Cloud Storage.
 *
 * Security invariants:
 * - Zero public bucket URLs; every object is strictly scoped to orgId/jobId/attachmentId.
 * - Signed URLs (when GCS is enabled) are short-lived and issued only after server authz.
 * - Safe filename normalization blocks path traversal and control characters.
 */

export type AttachmentStorageBackend = 'firestore_private' | 'gcs_private';

export const SIGNED_URL_MAX_TTL_SECONDS = 300; // 5 minutes max
export const GCS_MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15 MB future Cloud Storage limit
export const FIRESTORE_MAX_ATTACHMENT_BYTES = 600 * 1024; // 600 KB active Firestore limit

export interface AttachmentStorageConfig {
  activeBackend: AttachmentStorageBackend;
  configuredBucket: string | null;
  maxUploadBytes: number;
  signedUrlTtlSeconds: number;
  publicAccessAllowed: false;
  migrationReady: boolean;
}

export interface AttachmentMigrationAuditEntry {
  action: 'upload' | 'download' | 'delete' | 'retention_purge' | 'migrate';
  orgId: string;
  jobId: string;
  attachmentId: string;
  actorUid: string;
  backend: AttachmentStorageBackend;
  objectPath: string;
  timestampIso: string;
}

const SAFE_SEGMENT = /^[a-zA-Z0-9_-]{1,128}$/;

export function detectAttachmentStorageConfig(
  env: NodeJS.ProcessEnv = process.env,
  defaultBucket?: string
): AttachmentStorageConfig {
  const requested = String(env.ATTACHMENT_STORAGE_PROVIDER || 'firestore').trim().toLowerCase();
  const bucket = String(env.GCS_ATTACHMENTS_BUCKET || '').trim() || null;
  const useGcs = requested === 'gcs' && Boolean(bucket);
  return {
    activeBackend: useGcs ? 'gcs_private' : 'firestore_private',
    configuredBucket: bucket || defaultBucket || null,
    maxUploadBytes: useGcs ? GCS_MAX_ATTACHMENT_BYTES : FIRESTORE_MAX_ATTACHMENT_BYTES,
    signedUrlTtlSeconds: SIGNED_URL_MAX_TTL_SECONDS,
    publicAccessAllowed: false,
    migrationReady: Boolean(bucket || defaultBucket),
  };
}

/**
 * Builds a strictly tenant- and job-isolated private Cloud Storage object path.
 * Throws if orgId, jobId, or attachmentId contains traversal or invalid characters.
 */
export function buildPrivateStorageObjectPath(params: {
  orgId: string;
  jobId: string;
  attachmentId: string;
  filename: string;
}): string {
  if (
    !SAFE_SEGMENT.test(params.orgId) ||
    !SAFE_SEGMENT.test(params.jobId) ||
    !SAFE_SEGMENT.test(params.attachmentId)
  ) {
    throw new Error('Invalid org, job, or attachment identifier for storage path.');
  }
  const safeName = sanitizeFilename(params.filename);
  return `private/orgs/${params.orgId}/jobs/${params.jobId}/attachments/${params.attachmentId}/${safeName}`;
}

export function buildAttachmentAuditEntry(params: {
  action: AttachmentMigrationAuditEntry['action'];
  orgId: string;
  jobId: string;
  attachmentId: string;
  actorUid: string;
  filename: string;
  backend: AttachmentStorageBackend;
}): AttachmentMigrationAuditEntry {
  return {
    action: params.action,
    orgId: params.orgId,
    jobId: params.jobId,
    attachmentId: params.attachmentId,
    actorUid: params.actorUid,
    backend: params.backend,
    objectPath: buildPrivateStorageObjectPath({
      orgId: params.orgId,
      jobId: params.jobId,
      attachmentId: params.attachmentId,
      filename: params.filename,
    }),
    timestampIso: new Date().toISOString(),
  };
}

/**
 * Clamps retention days to an approved compliance range (30–2555 days / 7 years).
 */
export function clampRetentionDays(days: unknown, fallback = 180): number {
  const n = Number(days);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(2555, Math.max(30, Math.round(n)));
}
