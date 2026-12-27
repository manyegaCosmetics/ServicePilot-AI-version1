import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Calendar,
  Check,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Home,
  Image as ImageIcon,
  Layers,
  MapPin,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { extractFriendlyError } from '../../lib/firebase';
import {
  CHECKLIST_SECTION_LABELS,
  clearTechOfflineStorage,
  deduplicateOfflineQueue,
  defaultNotificationPrefs,
  isManagerOrAboveRole,
  MAX_ATTACHMENT_BYTES,
  NOT_PAYMENT_DISCLAIMER,
  offlineCacheKey,
  offlineQueueKey,
} from '../../lib/technicianEngine';
import {
  actOnJobMaterialOnServer,
  createJobAcknowledgementLinkOnServer,
  createMaterialRequestOnServer,
  createTechnicianJobUpdateOnServer,
  deleteJobAttachmentOnServer,
  fetchTechnicianDashboard,
  fetchTechnicianJobDetail,
  initJobChecklistOnServer,
  markTechNotificationReadOnServer,
  reviewMaterialRequestOnServer,
  saveTechNotificationPrefsOnServer,
  syncTechnicianOfflineQueueOnServer,
  toggleJobChecklistItemOnServer,
  updateTechnicianJobStatusOnServer,
  uploadJobAttachmentOnServer,
} from '../../services/firestoreService';
import type {
  Appointment,
  ChecklistSectionKey,
  JobAttachment,
  JobAttachmentKind,
  JobChecklist,
  JobProgressUpdateKind,
  JobStatus,
  MaterialRequestStatus,
  MaterialRequestUrgency,
  OfflineSyncItemResult,
  OfflineSyncOperation,
  Organization,
  OrgRole,
  TechnicianDashboardResponse,
  TechnicianJobDetailResponse,
  TechnicianJobSummary,
  TechnicianNotificationPrefs,
} from '../../types/domain';
import type { ToastItem } from '../BrandUI';

type MobileTab = 'home' | 'jobs' | 'calendar' | 'materials' | 'alerts' | 'profile';

const CHECKLIST_SECTIONS: ChecklistSectionKey[] = [
  'before_work',
  'safety_inspection',
  'work_completed',
  'materials_used',
  'customer_handover',
];

const STATUS_BADGE: Record<string, string> = {
  New: 'bg-slate-100 text-slate-700',
  Pending: 'bg-amber-50 text-amber-800 border border-amber-200',
  Scheduled: 'bg-blue-50 text-blue-700 border border-blue-200',
  Dispatched: 'bg-indigo-50 text-indigo-700 border border-indigo-200',
  'In Progress': 'bg-sky-100 text-[#087FE8] border border-sky-200',
  'On Hold': 'bg-orange-50 text-orange-700 border border-orange-200',
  Completed: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  Cancelled: 'bg-red-50 text-red-700 border border-red-200',
};

function makeClientRequestId(prefix = 'op'): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID()}`;
    }
  } catch {
    // Fallback
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function readJsonStorage<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota or private mode
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function PrivateAttachmentCard({
  attachment,
  canDelete,
  getIdToken,
  onDelete,
}: {
  attachment: JobAttachment;
  canDelete: boolean;
  getIdToken: () => Promise<string | null>;
  onDelete: (id: string) => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const isImage = attachment.mimeType.startsWith('image/');

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  async function loadBlob(): Promise<string | null> {
    if (blobUrlRef.current) return blobUrlRef.current;
    setLoadingPreview(true);
    setPreviewError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired.');
      const resp = await fetch(`/api/technician/attachments/${encodeURIComponent(attachment.id)}/content`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        throw new Error('Unable to load private file.');
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      blobUrlRef.current = url;
      setPreviewUrl(url);
      return url;
    } catch (err) {
      setPreviewError(extractFriendlyError(err));
      return null;
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleDownload() {
    const url = await loadBlob();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = attachment.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  return (
    <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
            {isImage ? (
              <ImageIcon className="w-4 h-4 text-[#087FE8]" />
            ) : (
              <FileText className="w-4 h-4 text-slate-600" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#09172D] truncate">{attachment.filename}</p>
            <p className="text-[11px] text-slate-500">
              {attachment.kind.replace('_', ' ')} • {formatBytes(attachment.sizeBytes)}
            </p>
            {attachment.caption && <p className="text-xs text-slate-700 mt-0.5">{attachment.caption}</p>}
            <p className="text-[10px] text-slate-400 mt-0.5">
              Retention until {new Date(attachment.retentionUntilIso).toLocaleDateString()} • By{' '}
              {attachment.uploadedByName}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {isImage && !previewUrl && (
            <button
              type="button"
              disabled={loadingPreview}
              onClick={() => void loadBlob()}
              className="px-2.5 py-1.5 text-[11px] font-medium text-[#087FE8] bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
            >
              {loadingPreview ? '...' : 'Preview'}
            </button>
          )}
          <button
            type="button"
            disabled={loadingPreview}
            onClick={() => void handleDownload()}
            className="p-2 text-slate-500 hover:text-[#09172D] hover:bg-slate-100 rounded-lg cursor-pointer"
            aria-label={`Download ${attachment.filename}`}
          >
            <Download className="w-4 h-4" />
          </button>
          {canDelete && (
            <button
              type="button"
              onClick={() => onDelete(attachment.id)}
              className="p-2 text-red-500 hover:bg-red-50 rounded-lg cursor-pointer"
              aria-label={`Delete ${attachment.filename}`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
      {previewError && <p className="text-[11px] text-red-600">{previewError}</p>}
      {previewUrl && isImage && (
        <img
          src={previewUrl}
          alt={attachment.caption || attachment.filename}
          className="w-full max-h-60 object-contain rounded-lg bg-slate-50 border border-slate-100"
        />
      )}
    </div>
  );
}

export function TechnicianMobileWorkspace({
  org,
  role,
  userId,
  actorName,
  getIdToken,
  onToast,
  onSwitchToStandardWorkspace,
}: {
  org: Organization;
  role: OrgRole;
  userId: string;
  actorName: string;
  getIdToken: () => Promise<string | null>;
  onToast: (tone: ToastItem['tone'], message: string) => void;
  onSwitchToStandardWorkspace?: () => void;
}) {
  const isManager = isManagerOrAboveRole(role);
  const cacheKey = useMemo(() => offlineCacheKey(org.id, userId), [org.id, userId]);
  const queueKey = useMemo(() => offlineQueueKey(org.id, userId), [org.id, userId]);

  const [tab, setTab] = useState<MobileTab>('home');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [dashboard, setDashboard] = useState<TechnicianDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [usingCachedSnapshot, setUsingCachedSnapshot] = useState(false);

  const [queue, setQueue] = useState<OfflineSyncOperation[]>(() => readJsonStorage<OfflineSyncOperation[]>(queueKey) || []);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [lastSyncResults, setLastSyncResults] = useState<OfflineSyncItemResult[]>([]);

  // Job list filters & detail view
  const [jobSearch, setJobSearch] = useState('');
  const [jobStatusFilter, setJobStatusFilter] = useState<'active' | 'today' | 'completed' | 'all'>('active');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [jobDetail, setJobDetail] = useState<TechnicianJobDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Job detail form states
  const [updateKind, setUpdateKind] = useState<JobProgressUpdateKind>('progress');
  const [updateBody, setUpdateBody] = useState('');
  const [submittingUpdate, setSubmittingUpdate] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [checklistBusyId, setChecklistBusyId] = useState<string | null>(null);

  // Material request form
  const [mrJobId, setMrJobId] = useState('');
  const [mrItemId, setMrItemId] = useState('');
  const [mrItemName, setMrItemName] = useState('');
  const [mrQty, setMrQty] = useState('1');
  const [mrUnit, setMrUnit] = useState('each');
  const [mrUrgency, setMrUrgency] = useState<MaterialRequestUrgency>('Normal');
  const [mrNotes, setMrNotes] = useState('');
  const [mrSubmitting, setMrSubmitting] = useState(false);
  const [materialActionBusy, setMaterialActionBusy] = useState<string | null>(null);

  // Attachment upload
  const [attachKind, setAttachKind] = useState<JobAttachmentKind>('progress_photo');
  const [attachCaption, setAttachCaption] = useState('');
  const [uploadingAttach, setUploadingAttach] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Customer completion acknowledgement link
  const [signOffPin, setSignOffPin] = useState('');
  const [signOffSummary, setSignOffSummary] = useState('');
  const [generatingSignOff, setGeneratingSignOff] = useState(false);
  const [generatedSignOffUrl, setGeneratedSignOffUrl] = useState<string | null>(null);

  // Notification prefs
  const [prefsDraft, setPrefsDraft] = useState<TechnicianNotificationPrefs>(() =>
    defaultNotificationPrefs(org.id, userId)
  );
  const [savingPrefs, setSavingPrefs] = useState(false);

  const persistQueue = useCallback(
    (next: OfflineSyncOperation[]) => {
      const deduped = deduplicateOfflineQueue(next);
      setQueue(deduped);
      writeJsonStorage(queueKey, deduped);
    },
    [queueKey]
  );

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const cached = readJsonStorage<TechnicianDashboardResponse>(cacheKey);
      if (cached) {
        setDashboard(cached);
        setPrefsDraft(cached.notificationPrefs || defaultNotificationPrefs(org.id, userId));
        setUsingCachedSnapshot(true);
      } else {
        setLoadError('You are offline and no synced field snapshot is cached on this device.');
      }
      setLoading(false);
      return;
    }
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired. Please sign in again.');
      const data = await fetchTechnicianDashboard(token, org.id);
      setDashboard(data);
      setPrefsDraft(data.notificationPrefs || defaultNotificationPrefs(org.id, userId));
      setUsingCachedSnapshot(false);
      writeJsonStorage(cacheKey, data);
    } catch (err) {
      const cached = readJsonStorage<TechnicianDashboardResponse>(cacheKey);
      if (cached) {
        setDashboard(cached);
        setPrefsDraft(cached.notificationPrefs || defaultNotificationPrefs(org.id, userId));
        setUsingCachedSnapshot(true);
        setLoadError('Showing last synced snapshot while unable to reach the server.');
      } else {
        setLoadError(extractFriendlyError(err));
      }
    } finally {
      setLoading(false);
    }
  }, [cacheKey, getIdToken, org.id, userId]);

  const loadJobDetail = useCallback(
    async (jobId: string) => {
      setLoadingDetail(true);
      setDetailError(null);
      setGeneratedSignOffUrl(null);
      try {
        const token = await getIdToken();
        if (!token) throw new Error('Authentication session expired.');
        const data = await fetchTechnicianJobDetail(token, jobId);
        setJobDetail(data);
        setSignOffSummary(data.job.completionNotes || data.job.title || '');
      } catch (err) {
        setDetailError(
          isOnline
            ? extractFriendlyError(err)
            : 'Offline: showing summary job info from your synced snapshot. Live checklists and attachments require a connection.'
        );
        const fallback = dashboard?.jobs.find((j) => j.id === jobId);
        if (fallback) {
          setJobDetail({
            job: fallback,
            checklists: [],
            updates: [],
            attachments: [],
            materials: dashboard?.materials.filter((m) => m.jobId === jobId) || [],
            catalogItems: dashboard?.catalogItems || [],
            materialRequests: dashboard?.materialRequests.filter((r) => r.jobId === jobId) || [],
            acknowledgement: null,
            syncedAtIso: dashboard?.syncedAtIso || new Date().toISOString(),
          });
        }
      } finally {
        setLoadingDetail(false);
      }
    },
    [dashboard, getIdToken, isOnline]
  );

  // Sync queued ops with the server
  const handleSyncQueue = useCallback(async () => {
    const pending = queue.filter((op) => op.status === 'queued' || op.status === 'conflict');
    if (pending.length === 0) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      onToast('error', 'Still offline. Draft updates remain safely queued on this device.');
      return;
    }
    setSyncingQueue(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired. Please sign in to sync queued updates.');
      const res = await syncTechnicianOfflineQueueOnServer(
        token,
        org.id,
        pending.slice(0, 25).map((op) => ({
          clientRequestId: op.clientRequestId,
          type: op.type,
          jobId: op.jobId,
          payload: op.payload,
        }))
      );
      setLastSyncResults(res.results);
      const resultMap = new Map(res.results.map((r) => [r.clientRequestId, r]));
      const remaining: OfflineSyncOperation[] = [];
      let syncedCount = 0;
      let issueCount = 0;
      for (const op of queue) {
        const outcome = resultMap.get(op.clientRequestId);
        if (!outcome) {
          remaining.push(op);
          continue;
        }
        if (outcome.status === 'synced' || outcome.status === 'duplicate') {
          syncedCount += 1;
        } else {
          issueCount += 1;
          remaining.push({
            ...op,
            status: outcome.status === 'conflict' ? 'conflict' : 'rejected',
            lastError: outcome.message,
          });
        }
      }
      persistQueue(remaining);
      if (syncedCount > 0) {
        onToast('success', `Synced ${syncedCount} offline update${syncedCount === 1 ? '' : 's'} with the server.`);
        await loadDashboard();
        if (selectedJobId) await loadJobDetail(selectedJobId);
      }
      if (issueCount > 0) {
        onToast('error', `${issueCount} queued update${issueCount === 1 ? '' : 's'} need review (conflict or rejected).`);
      }
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setSyncingQueue(false);
    }
  }, [getIdToken, loadDashboard, loadJobDetail, onToast, org.id, persistQueue, queue, selectedJobId]);

  useEffect(() => {
    setQueue(readJsonStorage<OfflineSyncOperation[]>(queueKey) || []);
    void loadDashboard();
  }, [loadDashboard, queueKey]);

  useEffect(() => {
    function onOnline() {
      setIsOnline(true);
      onToast('info', 'Back online. Syncing pending field updates...');
    }
    function onOffline() {
      setIsOnline(false);
      onToast('info', 'Offline mode active. Draft updates will queue locally until you reconnect.');
    }
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [onToast]);

  // Trigger sync automatically once connectivity returns
  useEffect(() => {
    if (isOnline && queue.some((op) => op.status === 'queued') && !syncingQueue) {
      void handleSyncQueue();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline]);

  function openJob(jobId: string) {
    setSelectedJobId(jobId);
    setMrJobId(jobId);
    setTab('jobs');
    void loadJobDetail(jobId);
  }

  function enqueueOfflineOp(op: Omit<OfflineSyncOperation, 'status' | 'createdAtIso'>) {
    const entry: OfflineSyncOperation = {
      ...op,
      createdAtIso: new Date().toISOString(),
      status: 'queued',
    };
    persistQueue([...queue, entry]);
    onToast('info', 'Saved locally as a pending draft. It is NOT saved remotely until synced.');
  }

  async function handleStatusChange(job: TechnicianJobSummary, nextStatus: JobStatus) {
    const clientRequestId = makeClientRequestId('status');
    if (!isOnline) {
      enqueueOfflineOp({
        clientRequestId,
        type: 'job_status',
        jobId: job.id,
        jobNumber: job.jobNumber,
        payload: { status: nextStatus },
      });
      return;
    }
    setStatusBusy(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired.');
      await updateTechnicianJobStatusOnServer(token, job.id, {
        status: nextStatus,
        clientRequestId,
      });
      onToast('success', `Job ${job.jobNumber} updated to ${nextStatus}.`);
      await Promise.all([loadJobDetail(job.id), loadDashboard()]);
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setStatusBusy(false);
    }
  }

  async function handlePostUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!jobDetail) return;
    const text = updateBody.trim();
    if (text.length < 2) {
      onToast('error', 'Please enter at least 2 characters for the update.');
      return;
    }
    const clientRequestId = makeClientRequestId('upd');
    if (!isOnline) {
      enqueueOfflineOp({
        clientRequestId,
        type: 'progress_update',
        jobId: jobDetail.job.id,
        jobNumber: jobDetail.job.jobNumber,
        payload: { kind: updateKind, body: text },
      });
      setUpdateBody('');
      return;
    }
    setSubmittingUpdate(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired.');
      await createTechnicianJobUpdateOnServer(token, jobDetail.job.id, {
        kind: updateKind,
        body: text,
        clientRequestId,
      });
      setUpdateBody('');
      onToast('success', updateKind === 'completion_summary' ? 'Completion summary saved.' : 'Progress update posted.');
      await Promise.all([loadJobDetail(jobDetail.job.id), loadDashboard()]);
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setSubmittingUpdate(false);
    }
  }

  async function handleInitChecklist() {
    if (!jobDetail) return;
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired.');
      await initJobChecklistOnServer(token, jobDetail.job.id);
      onToast('success', 'Field checklist initialized.');
      await loadJobDetail(jobDetail.job.id);
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    }
  }

  async function handleToggleChecklistItem(checklist: JobChecklist, itemId: string, nextCompleted: boolean) {
    if (!jobDetail) return;
    if (!isOnline) {
      enqueueOfflineOp({
        clientRequestId: makeClientRequestId('chk'),
        type: 'checklist_toggle',
        jobId: jobDetail.job.id,
        jobNumber: jobDetail.job.jobNumber,
        payload: {
          checklistId: checklist.id,
          itemId,
          completed: nextCompleted,
          expectedVersion: checklist.version,
        },
      });
      return;
    }
    setChecklistBusyId(itemId);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired.');
      const res = await toggleJobChecklistItemOnServer(token, jobDetail.job.id, checklist.id, itemId, {
        completed: nextCompleted,
        expectedVersion: checklist.version,
      });
      setJobDetail((prev) =>
        prev
          ? {
              ...prev,
              checklists: prev.checklists.map((c) => (c.id === res.checklist.id ? res.checklist : c)),
            }
          : prev
      );
      void loadDashboard();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
      await loadJobDetail(jobDetail.job.id);
    } finally {
      setChecklistBusyId(null);
    }
  }

  async function handleMaterialAction(
    jobMaterialId: string,
    action: 'consume' | 'return',
    maxQty: number
  ) {
    if (maxQty <= 0) {
      onToast('error', `No remaining quantity available to ${action}.`);
      return;
    }
    setMaterialActionBusy(`${jobMaterialId}_${action}`);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired.');
      await actOnJobMaterialOnServer(token, jobMaterialId, {
        action,
        quantity: maxQty,
        reason: `Field Technician ${action} via mobile workspace`,
      });
      onToast('success', action === 'consume' ? 'Material recorded as consumed.' : 'Unused material returned to stock.');
      if (selectedJobId) await loadJobDetail(selectedJobId);
      await loadDashboard();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setMaterialActionBusy(null);
    }
  }

  async function handleSubmitMaterialRequest(e: React.FormEvent, overrideJobId?: string) {
    e.preventDefault();
    const targetJobId = overrideJobId || mrJobId || selectedJobId || '';
    if (!targetJobId) {
      onToast('error', 'Select a job for this material request.');
      return;
    }
    const qty = Number(mrQty);
    const cleanedName = mrItemName.trim();
    if (!cleanedName || !Number.isFinite(qty) || qty <= 0) {
      onToast('error', 'Enter a valid material name and positive quantity.');
      return;
    }
    setMrSubmitting(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired.');
      const catalogMatch = dashboard?.catalogItems.find((c) => c.id === mrItemId);
      await createMaterialRequestOnServer(token, {
        jobId: targetJobId,
        itemId: mrItemId || undefined,
        itemName: cleanedName,
        sku: catalogMatch?.sku || undefined,
        requestedQty: qty,
        unit: mrUnit.trim() || catalogMatch?.unit || 'each',
        urgency: mrUrgency,
        notes: mrNotes.trim() || undefined,
      });
      setMrItemId('');
      setMrItemName('');
      setMrQty('1');
      setMrNotes('');
      onToast('success', 'Material request submitted to dispatch.');
      await loadDashboard();
      if (selectedJobId === targetJobId) await loadJobDetail(targetJobId);
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setMrSubmitting(false);
    }
  }

  async function handleReviewMaterialRequest(requestId: string, status: MaterialRequestStatus) {
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired.');
      await reviewMaterialRequestOnServer(token, requestId, { status });
      onToast('success', `Material request marked ${status}.`);
      await loadDashboard();
      if (selectedJobId) await loadJobDetail(selectedJobId);
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    }
  }

  async function handleAttachmentFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !jobDetail) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      onToast(
        'error',
        `File exceeds the ${Math.round(MAX_ATTACHMENT_BYTES / 1024)} KB secure limit. Please resize or compress the image first.`
      );
      return;
    }
    setUploadingAttach(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Unable to read selected file.'));
        reader.readAsDataURL(file);
      });
      const token = await getIdToken();
      if (!token) throw new Error('Session expired.');
      await uploadJobAttachmentOnServer(token, jobDetail.job.id, {
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        dataBase64: base64,
        kind: attachKind,
        caption: attachCaption.trim(),
      });
      setAttachCaption('');
      onToast('success', 'Attachment uploaded to private job storage.');
      await loadJobDetail(jobDetail.job.id);
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setUploadingAttach(false);
    }
  }

  async function handleDeleteAttachment(attachmentId: string) {
    if (!jobDetail) return;
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired.');
      await deleteJobAttachmentOnServer(token, attachmentId);
      onToast('info', 'Attachment deleted.');
      await loadJobDetail(jobDetail.job.id);
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    }
  }

  async function handleGenerateSignOff() {
    if (!jobDetail) return;
    setGeneratingSignOff(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired.');
      const res = await createJobAcknowledgementLinkOnServer(token, jobDetail.job.id, {
        serviceSummary: signOffSummary.trim() || jobDetail.job.title,
        verificationPin: signOffPin.trim() || undefined,
        expiresInDays: 7,
      });
      setGeneratedSignOffUrl(res.url);
      setSignOffPin('');
      onToast('success', 'Customer completion acknowledgement link created.');
      await loadJobDetail(jobDetail.job.id);
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setGeneratingSignOff(false);
    }
  }

  async function handleMarkNotificationRead(notifId: string) {
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired.');
      await markTechNotificationReadOnServer(token, notifId);
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              notifications: prev.notifications.map((n) => (n.id === notifId ? { ...n, read: true } : n)),
              summary: {
                ...prev.summary,
                unreadNotificationsCount: Math.max(0, prev.summary.unreadNotificationsCount - 1),
              },
            }
          : prev
      );
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    }
  }

  async function handleSavePrefs() {
    setSavingPrefs(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired.');
      const res = await saveTechNotificationPrefsOnServer(token, {
        orgId: org.id,
        jobAssigned: prefsDraft.jobAssigned,
        scheduleChanged: prefsDraft.scheduleChanged,
        jobCancelled: prefsDraft.jobCancelled,
        customerMessage: prefsDraft.customerMessage,
        materialRequest: prefsDraft.materialRequest,
        jobUpdate: prefsDraft.jobUpdate,
        hideSensitivePreview: prefsDraft.hideSensitivePreview,
      });
      setPrefsDraft(res.notificationPrefs);
      onToast('success', 'Notification privacy preferences saved.');
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setSavingPrefs(false);
    }
  }

  const todayDate = dashboard?.todayDate || '';
  const allJobs = dashboard?.jobs || [];
  const filteredJobs = useMemo(() => {
    const q = jobSearch.trim().toLowerCase();
    return allJobs.filter((j) => {
      if (jobStatusFilter === 'today' && j.scheduledDate !== todayDate) return false;
      if (jobStatusFilter === 'active' && (j.status === 'Completed' || j.status === 'Cancelled')) return false;
      if (jobStatusFilter === 'completed' && j.status !== 'Completed') return false;
      if (!q) return true;
      return (
        j.title.toLowerCase().includes(q) ||
        j.jobNumber.toLowerCase().includes(q) ||
        (j.location || '').toLowerCase().includes(q) ||
        (j.permittedCustomer?.name || j.customerName || '').toLowerCase().includes(q)
      );
    });
  }, [allJobs, jobSearch, jobStatusFilter, todayDate]);

  const appointmentsByDate = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const appt of dashboard?.appointments || []) {
      const key = appt.date || 'Unscheduled';
      map.set(key, [...(map.get(key) || []), appt]);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [dashboard?.appointments]);

  const pendingQueueCount = queue.length;
  const unreadCount = dashboard?.summary.unreadNotificationsCount || 0;

  return (
    <div className="max-w-3xl mx-auto pb-24 space-y-4">
      {/* Top Status & Sync Header */}
      <div className="bg-[#09172D] text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                isOnline ? 'bg-emerald-500/20 text-emerald-200' : 'bg-amber-500/20 text-amber-200'
              }`}
            >
              {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {isOnline ? 'Online' : 'Offline Mode'}
            </span>
            <span className="text-[11px] text-slate-300">{role}</span>
          </div>
          <h1 className="text-lg font-bold mt-1.5 truncate">{org.name} — Field App</h1>
          <p className="text-xs text-slate-300">
            {actorName}
            {usingCachedSnapshot && dashboard?.syncedAtIso
              ? ` • Cached ${new Date(dashboard.syncedAtIso).toLocaleTimeString()}`
              : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {pendingQueueCount > 0 && (
            <button
              type="button"
              disabled={syncingQueue || !isOnline}
              onClick={() => void handleSyncQueue()}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#087FE8] hover:bg-[#0669C2] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingQueue ? 'animate-spin' : ''}`} />
              Sync ({pendingQueueCount})
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadDashboard()}
            className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            aria-label="Refresh field data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>{loadError}</span>
        </div>
      )}

      {pendingQueueCount > 0 && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 space-y-1.5">
          <p className="text-xs font-semibold text-[#09172D]">
            {pendingQueueCount} local draft{pendingQueueCount === 1 ? '' : 's'} awaiting server sync
          </p>
          <p className="text-[11px] text-slate-600">
            Queued updates are NOT saved remotely until the server confirms them.
          </p>
          {queue.some((op) => op.status === 'conflict' || op.status === 'rejected') && (
            <div className="space-y-1 pt-1">
              {queue
                .filter((op) => op.status === 'conflict' || op.status === 'rejected')
                .map((op) => (
                  <div
                    key={op.clientRequestId}
                    className="flex items-center justify-between gap-2 text-[11px] bg-white p-2 rounded-lg border border-red-200 text-red-700"
                  >
                    <span className="truncate">
                      {op.jobNumber} ({op.type}): {op.lastError || op.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => persistQueue(queue.filter((q) => q.clientRequestId !== op.clientRequestId))}
                      className="text-slate-600 font-semibold hover:underline shrink-0 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {loading && !dashboard ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-20 bg-white border border-slate-200 rounded-xl animate-pulse" />
            ))}
          </div>
          <div className="h-44 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      ) : (
        <>
          {/* TAB: HOME */}
          {tab === 'home' && dashboard && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedJobId(null);
                    setJobStatusFilter('today');
                    setTab('jobs');
                  }}
                  className="bg-white p-3.5 rounded-xl border border-slate-200 text-left hover:border-[#087FE8] transition-colors cursor-pointer"
                >
                  <p className="text-[11px] font-medium text-slate-500">Today&apos;s Jobs</p>
                  <p className="text-2xl font-bold text-[#09172D] mt-1">{dashboard.summary.todayJobsCount}</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedJobId(null);
                    setJobStatusFilter('active');
                    setTab('jobs');
                  }}
                  className="bg-white p-3.5 rounded-xl border border-slate-200 text-left hover:border-[#087FE8] transition-colors cursor-pointer"
                >
                  <p className="text-[11px] font-medium text-slate-500">In Progress</p>
                  <p className="text-2xl font-bold text-[#087FE8] mt-1">{dashboard.summary.inProgressCount}</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedJobId(null);
                    setJobStatusFilter('completed');
                    setTab('jobs');
                  }}
                  className="bg-white p-3.5 rounded-xl border border-slate-200 text-left hover:border-emerald-400 transition-colors cursor-pointer"
                >
                  <p className="text-[11px] font-medium text-slate-500">Completed</p>
                  <p className="text-2xl font-bold text-emerald-700 mt-1">{dashboard.summary.completedCount}</p>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('calendar')}
                  className="bg-white p-3.5 rounded-xl border border-slate-200 text-left hover:border-[#087FE8] transition-colors cursor-pointer"
                >
                  <p className="text-[11px] font-medium text-slate-500">Upcoming Appts</p>
                  <p className="text-2xl font-bold text-[#09172D] mt-1">{dashboard.summary.upcomingAppointmentsCount}</p>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('materials')}
                  className="bg-white p-3.5 rounded-xl border border-slate-200 text-left hover:border-[#087FE8] transition-colors cursor-pointer"
                >
                  <p className="text-[11px] font-medium text-slate-500">Assigned Materials</p>
                  <p className="text-2xl font-bold text-[#09172D] mt-1">{dashboard.summary.assignedMaterialsCount}</p>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('alerts')}
                  className="bg-white p-3.5 rounded-xl border border-slate-200 text-left hover:border-[#087FE8] transition-colors cursor-pointer"
                >
                  <p className="text-[11px] font-medium text-slate-500">Pending / Alerts</p>
                  <p className="text-2xl font-bold text-amber-700 mt-1">
                    {dashboard.summary.pendingUpdatesCount + unreadCount}
                  </p>
                </button>
              </div>

              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#09172D]">Today&apos;s Assigned Jobs</h2>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedJobId(null);
                      setJobStatusFilter('all');
                      setTab('jobs');
                    }}
                    className="text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer"
                  >
                    View all
                  </button>
                </div>
                {allJobs.filter((j) => j.scheduledDate === todayDate).length === 0 ? (
                  <div className="bg-white rounded-xl border border-slate-200 p-6 text-center space-y-1">
                    <Wrench className="w-6 h-6 text-slate-300 mx-auto" />
                    <p className="text-sm font-medium text-slate-700">No jobs scheduled for today</p>
                    <p className="text-xs text-slate-500">Check My Jobs or Calendar for upcoming assignments.</p>
                  </div>
                ) : (
                  allJobs
                    .filter((j) => j.scheduledDate === todayDate)
                    .map((job) => (
                      <button
                        key={job.id}
                        type="button"
                        onClick={() => openJob(job.id)}
                        className="w-full text-left bg-white rounded-xl border border-slate-200 p-4 hover:border-[#087FE8] transition-colors space-y-2 cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold text-slate-500">{job.jobNumber}</p>
                            <p className="text-sm font-bold text-[#09172D] truncate">{job.title}</p>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                              STATUS_BADGE[job.status] || 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {job.status}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            {job.scheduledStart
                              ? new Date(job.scheduledStart).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                              : 'TBD'}
                          </span>
                          <span className="inline-flex items-center gap-1 truncate">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            {job.location || job.permittedCustomer?.address || 'Address pending'}
                          </span>
                        </div>
                      </button>
                    ))
                )}
              </section>

              {lastSyncResults.length > 0 && (
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                  <h3 className="text-xs font-bold text-[#09172D]">Last Sync Summary</h3>
                  <div className="space-y-1.5">
                    {lastSyncResults.slice(0, 6).map((r) => (
                      <div key={r.clientRequestId} className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 truncate pr-2">{r.message}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                            r.status === 'synced' || r.status === 'duplicate'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {r.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* TAB: MY JOBS (List or Detail) */}
          {tab === 'jobs' && !selectedJobId && (
            <div className="space-y-3">
              <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2.5">
                <input
                  value={jobSearch}
                  onChange={(e) => setJobSearch(e.target.value)}
                  placeholder="Search job #, title, customer, or address..."
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#087FE8]/30"
                />
                <div className="grid grid-cols-4 gap-1.5">
                  {(['active', 'today', 'completed', 'all'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setJobStatusFilter(f)}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                        jobStatusFilter === f
                          ? 'bg-[#09172D] text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {filteredJobs.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-1">
                  <Wrench className="w-6 h-6 text-slate-300 mx-auto" />
                  <p className="text-sm font-medium text-slate-700">No matching jobs</p>
                  <p className="text-xs text-slate-500">Adjust your search or status filter.</p>
                </div>
              ) : (
                filteredJobs.map((job) => (
                  <button
                    key={job.id}
                    type="button"
                    onClick={() => openJob(job.id)}
                    className="w-full text-left bg-white rounded-xl border border-slate-200 p-4 hover:border-[#087FE8] transition-colors space-y-2 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-slate-500">{job.jobNumber}</p>
                        <p className="text-sm font-bold text-[#09172D]">{job.title}</p>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {job.permittedCustomer?.name || job.customerName}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                          STATUS_BADGE[job.status] || 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {job.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>
                        {job.scheduledDate || 'Unscheduled'}{' '}
                        {job.scheduledStart
                          ? new Date(job.scheduledStart).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                          : ''}
                      </span>
                      <span>
                        Checklist: {job.checklistDoneCount}/{job.checklistTotalCount}
                      </span>
                      <span>Files: {job.attachmentsCount}</span>
                      {job.acknowledgementStatus && (
                        <span className="text-[#087FE8] font-medium">Sign-off: {job.acknowledgementStatus}</span>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          )}

          {/* TAB: JOB DETAIL */}
          {tab === 'jobs' && selectedJobId && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setSelectedJobId(null);
                  setJobDetail(null);
                }}
                className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-semibold text-[#087FE8] hover:underline cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to My Jobs
              </button>

              {detailError && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  {detailError}
                </div>
              )}

              {loadingDetail && !jobDetail ? (
                <div className="h-60 bg-white rounded-xl border border-slate-200 animate-pulse" />
              ) : jobDetail ? (
                <>
                  {/* Job Header & Permitted Customer Info */}
                  <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-500">{jobDetail.job.jobNumber}</p>
                        <h2 className="text-lg font-bold text-[#09172D]">{jobDetail.job.title}</h2>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 ${
                          STATUS_BADGE[jobDetail.job.status] || 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {jobDetail.job.status}
                      </span>
                    </div>

                    <div className="bg-[#F4F7FB] rounded-xl p-3 space-y-1.5 text-xs text-slate-700">
                      <p className="font-semibold text-[#09172D]">
                        {jobDetail.job.permittedCustomer?.name || jobDetail.job.customerName}
                      </p>
                      {(jobDetail.job.location || jobDetail.job.permittedCustomer?.address) && (
                        <p className="flex items-start gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#087FE8] shrink-0 mt-0.5" />
                          <span>{jobDetail.job.location || jobDetail.job.permittedCustomer?.address}</span>
                        </p>
                      )}
                      {jobDetail.job.permittedCustomer?.phone && (
                        <a
                          href={`tel:${jobDetail.job.permittedCustomer.phone}`}
                          className="inline-flex items-center gap-1.5 text-[#087FE8] font-semibold hover:underline"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          {jobDetail.job.permittedCustomer.phone}
                        </a>
                      )}
                      <p className="flex items-center gap-1.5 text-slate-500">
                        <Clock className="w-3.5 h-3.5" />
                        Scheduled: {jobDetail.job.scheduledDate || 'TBD'}{' '}
                        {jobDetail.job.scheduledStart
                          ? new Date(jobDetail.job.scheduledStart).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                          : ''}
                      </p>
                    </div>

                    {jobDetail.job.description && (
                      <div className="space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Instructions</p>
                        <p className="text-sm text-slate-700 whitespace-pre-wrap">{jobDetail.job.description}</p>
                      </div>
                    )}

                    {/* Permitted Status Controls */}
                    {jobDetail.job.status !== 'Completed' && jobDetail.job.status !== 'Cancelled' ? (
                      <div className="space-y-1.5 pt-2 border-t border-slate-100">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Update Status</p>
                        <div className="grid grid-cols-3 gap-2">
                          {(['In Progress', 'On Hold', 'Completed'] as JobStatus[]).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={statusBusy || jobDetail.job.status === st}
                              onClick={() => void handleStatusChange(jobDetail.job, st)}
                              className={`min-h-[44px] rounded-xl text-xs font-semibold border transition-colors disabled:opacity-50 cursor-pointer ${
                                jobDetail.job.status === st
                                  ? 'bg-[#09172D] text-white border-[#09172D]'
                                  : st === 'Completed'
                                    ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                                    : 'bg-white text-[#09172D] border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                        This job is {jobDetail.job.status.toLowerCase()}. Status edits are locked for field technicians.
                      </p>
                    )}
                  </section>

                  {/* Configurable Checklist */}
                  <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#09172D] flex items-center gap-1.5">
                        <ClipboardCheck className="w-4 h-4 text-[#087FE8]" />
                        Job Checklist
                      </h3>
                      {jobDetail.checklists.length === 0 && isOnline && (
                        <button
                          type="button"
                          onClick={() => void handleInitChecklist()}
                          className="min-h-[38px] px-3 rounded-lg bg-[#087FE8] text-white text-xs font-semibold cursor-pointer"
                        >
                          Start Checklist
                        </button>
                      )}
                    </div>
                    {jobDetail.checklists.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No checklist started yet. Tap &quot;Start Checklist&quot; to load standard field steps.
                      </p>
                    ) : (
                      jobDetail.checklists.map((cl) => (
                        <div key={cl.id} className="space-y-3">
                          <p className="text-[11px] text-slate-500">
                            {cl.title} • Version {cl.version} • Last updated by {cl.updatedByName}
                          </p>
                          {CHECKLIST_SECTIONS.map((sec) => {
                            const items = cl.items.filter((i) => i.section === sec);
                            if (items.length === 0) return null;
                            return (
                              <div key={sec} className="space-y-1.5">
                                <p className="text-xs font-bold text-slate-700">
                                  {CHECKLIST_SECTION_LABELS[sec]}
                                </p>
                                {items.map((item) => (
                                  <button
                                    key={item.id}
                                    type="button"
                                    disabled={checklistBusyId === item.id}
                                    onClick={() => void handleToggleChecklistItem(cl, item.id, !item.completed)}
                                    className="w-full min-h-[44px] flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-left cursor-pointer"
                                  >
                                    <span
                                      className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                        item.completed
                                          ? 'bg-emerald-600 border-emerald-600 text-white'
                                          : 'border-slate-300 bg-white'
                                      }`}
                                    >
                                      {item.completed && <Check className="w-3.5 h-3.5" />}
                                    </span>
                                    <span className="min-w-0">
                                      <span
                                        className={`block text-xs font-medium ${
                                          item.completed ? 'line-through text-slate-400' : 'text-[#09172D]'
                                        }`}
                                      >
                                        {item.label}
                                        {item.required && !item.completed && (
                                          <span className="text-red-500 ml-1">*</span>
                                        )}
                                      </span>
                                      {item.completed && item.completedAtIso && (
                                        <span className="block text-[10px] text-slate-400 mt-0.5">
                                          {item.completedByName || 'Technician'} •{' '}
                                          {new Date(item.completedAtIso).toLocaleString()}
                                        </span>
                                      )}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            );
                          })}
                        </div>
                      ))
                    )}
                  </section>

                  {/* Progress Updates & Completion Summary */}
                  <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                    <h3 className="text-sm font-bold text-[#09172D]">Progress Updates & Summary</h3>
                    <form onSubmit={(e) => void handlePostUpdate(e)} className="space-y-2.5">
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            ['progress', 'Progress'],
                            ['completion_summary', 'Completion'],
                            ['note', 'Field Note'],
                          ] as const
                        ).map(([val, label]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setUpdateKind(val)}
                            className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer ${
                              updateKind === val
                                ? 'bg-[#09172D] text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <textarea
                        value={updateBody}
                        onChange={(e) => setUpdateBody(e.target.value)}
                        rows={3}
                        placeholder={
                          updateKind === 'completion_summary'
                            ? 'Summarize work completed, testing results, and follow-up recommendations...'
                            : 'Add a timestamped job progress update...'
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#087FE8]/30"
                      />
                      <button
                        type="submit"
                        disabled={submittingUpdate}
                        className="min-h-[44px] w-full rounded-xl bg-[#087FE8] hover:bg-[#0669C2] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                        {isOnline ? 'Post Update' : 'Save Offline Draft'}
                      </button>
                    </form>

                    {jobDetail.updates.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        {jobDetail.updates.map((upd) => (
                          <div key={upd.id} className="p-3 rounded-lg bg-[#F4F7FB] text-xs space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#09172D]">
                                {upd.authorName} ({upd.kind.replace('_', ' ')})
                              </span>
                              <span className="text-[10px] text-slate-500">
                                {new Date(upd.createdAtIso).toLocaleString()}
                              </span>
                            </div>
                            <p className="text-slate-700 whitespace-pre-wrap">{upd.body}</p>
                            {upd.syncedFromOffline && (
                              <span className="inline-block text-[10px] text-[#087FE8]">Synced from offline draft</span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Materials (Phase 9 integrated — zero direct stock edits) */}
                  <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                    <h3 className="text-sm font-bold text-[#09172D] flex items-center gap-1.5">
                      <Package className="w-4 h-4 text-[#087FE8]" />
                      Materials Used & Requests
                    </h3>
                    {jobDetail.materials.length === 0 ? (
                      <p className="text-xs text-slate-500">No inventory items assigned to this job yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {jobDetail.materials.map((m) => {
                          const remaining = Math.max(0, (m.issuedQty || m.reservedQty || m.plannedQty) - m.consumedQty - m.returnedQty);
                          return (
                            <div key={m.id} className="p-3 rounded-xl border border-slate-200 space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="text-xs font-bold text-[#09172D]">{m.itemName}</p>
                                  <p className="text-[11px] text-slate-500">
                                    SKU: {m.sku} • Planned {m.plannedQty} • Consumed {m.consumedQty} • Returned {m.returnedQty} {m.unit}
                                  </p>
                                </div>
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                                  {m.status}
                                </span>
                              </div>
                              {isOnline && remaining > 0 && (
                                <div className="grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    disabled={materialActionBusy !== null}
                                    onClick={() => void handleMaterialAction(m.id, 'consume', remaining)}
                                    className="min-h-[40px] rounded-lg bg-[#087FE8] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                                  >
                                    Consume ({remaining})
                                  </button>
                                  <button
                                    type="button"
                                    disabled={materialActionBusy !== null}
                                    onClick={() => void handleMaterialAction(m.id, 'return', remaining)}
                                    className="min-h-[40px] rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
                                  >
                                    Return Unused
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {isOnline && (
                      <form
                        onSubmit={(e) => void handleSubmitMaterialRequest(e, jobDetail.job.id)}
                        className="pt-3 border-t border-slate-100 space-y-2"
                      >
                        <p className="text-xs font-semibold text-[#09172D]">Request Additional Material</p>
                        {jobDetail.catalogItems.length > 0 && (
                          <select
                            value={mrItemId}
                            onChange={(e) => {
                              setMrItemId(e.target.value);
                              const item = jobDetail.catalogItems.find((c) => c.id === e.target.value);
                              if (item) {
                                setMrItemName(item.name);
                                setMrUnit(item.unit);
                              }
                            }}
                            className="w-full min-h-[44px] px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            <option value="">Select from permitted stock (optional)</option>
                            {jobDetail.catalogItems.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} ({c.sku}) — {c.availableQty} {c.unit} avail
                              </option>
                            ))}
                          </select>
                        )}
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            value={mrItemName}
                            onChange={(e) => setMrItemName(e.target.value)}
                            placeholder="Part / item name"
                            className="col-span-2 min-h-[44px] px-3 text-xs border border-slate-300 rounded-lg"
                          />
                          <input
                            value={mrQty}
                            onChange={(e) => setMrQty(e.target.value)}
                            type="number"
                            min="0.1"
                            step="0.1"
                            placeholder="Qty"
                            className="min-h-[44px] px-3 text-xs border border-slate-300 rounded-lg"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={mrSubmitting}
                          className="min-h-[44px] w-full rounded-xl bg-[#09172D] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Submit Material Request
                        </button>
                      </form>
                    )}
                  </section>

                  {/* Photos & Private Attachments */}
                  <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                    <h3 className="text-sm font-bold text-[#09172D] flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-[#087FE8]" />
                      Private Photos & Attachments
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Files are stored privately for authorized staff only (JPEG, PNG, WebP, PDF, TXT; max 600 KB).
                    </p>
                    {isOnline && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={attachKind}
                            onChange={(e) => setAttachKind(e.target.value as JobAttachmentKind)}
                            className="min-h-[44px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            <option value="progress_photo">Progress Photo</option>
                            <option value="completion_photo">Completion Photo</option>
                            <option value="document">Document</option>
                          </select>
                          <input
                            value={attachCaption}
                            onChange={(e) => setAttachCaption(e.target.value)}
                            placeholder="Short caption"
                            className="min-h-[44px] px-3 text-xs border border-slate-300 rounded-lg"
                          />
                        </div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf,text/plain"
                          onChange={(e) => void handleAttachmentFileChange(e)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={uploadingAttach}
                          onClick={() => fileInputRef.current?.click()}
                          className="min-h-[44px] w-full rounded-xl border border-dashed border-[#087FE8] bg-blue-50/50 text-[#087FE8] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                        >
                          <Upload className="w-4 h-4" />
                          {uploadingAttach ? 'Uploading...' : 'Attach Photo or Document'}
                        </button>
                      </div>
                    )}
                    <div className="space-y-2">
                      {jobDetail.attachments.map((att) => (
                        <PrivateAttachmentCard
                          key={att.id}
                          attachment={att}
                          canDelete={isManager || (att.uploadedBy === userId && jobDetail.job.status !== 'Completed')}
                          getIdToken={getIdToken}
                          onDelete={(id) => void handleDeleteAttachment(id)}
                        />
                      ))}
                    </div>
                  </section>

                  {/* Customer Completion Acknowledgement */}
                  <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                    <h3 className="text-sm font-bold text-[#09172D] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#087FE8]" />
                      Customer Completion Acknowledgement
                    </h3>
                    <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-[11px] text-[#09172D]">
                      {NOT_PAYMENT_DISCLAIMER}
                    </div>
                    {jobDetail.acknowledgement && (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                        <p className="font-semibold text-[#09172D]">
                          Status: {jobDetail.acknowledgement.status}
                        </p>
                        {jobDetail.acknowledgement.verifiedName && (
                          <p className="text-slate-600">Signed by: {jobDetail.acknowledgement.verifiedName}</p>
                        )}
                        <p className="text-[11px] text-slate-500">
                          Expires {new Date(jobDetail.acknowledgement.expiresAtIso).toLocaleDateString()}
                        </p>
                      </div>
                    )}
                    {isOnline && (
                      <div className="space-y-2">
                        <textarea
                          value={signOffSummary}
                          onChange={(e) => setSignOffSummary(e.target.value)}
                          rows={2}
                          placeholder="Service summary shown to customer"
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                        <input
                          value={signOffPin}
                          onChange={(e) => setSignOffPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                          inputMode="numeric"
                          placeholder="Optional 4–8 digit verification PIN"
                          className="w-full min-h-[44px] px-3 text-xs border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={generatingSignOff}
                          onClick={() => void handleGenerateSignOff()}
                          className="min-h-[44px] w-full rounded-xl bg-[#09172D] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {generatingSignOff ? 'Generating...' : 'Generate Customer Sign-Off Link'}
                        </button>
                      </div>
                    )}
                    {generatedSignOffUrl && (
                      <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 space-y-2">
                        <p className="text-[11px] font-semibold text-emerald-900">Share this link with the customer:</p>
                        <p className="text-[11px] break-all text-slate-700 bg-white p-2 rounded border border-emerald-200">
                          {generatedSignOffUrl}
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(generatedSignOffUrl);
                              onToast('success', 'Sign-off link copied.');
                            }}
                            className="min-h-[40px] rounded-lg bg-white border border-emerald-300 text-emerald-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            Copy Link
                          </button>
                          <a
                            href={generatedSignOffUrl}
                            className="min-h-[40px] rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Open Portal
                          </a>
                        </div>
                      </div>
                    )}
                  </section>
                </>
              ) : null}
            </div>
          )}

          {/* TAB: CALENDAR */}
          {tab === 'calendar' && dashboard && (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-[#09172D]">Upcoming Appointments</h2>
              {appointmentsByDate.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-1">
                  <Calendar className="w-6 h-6 text-slate-300 mx-auto" />
                  <p className="text-sm font-medium text-slate-700">No upcoming appointments</p>
                </div>
              ) : (
                appointmentsByDate.map(([date, appts]) => (
                  <div key={date} className="space-y-2">
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">{date}</p>
                    {appts.map((a) => (
                      <div key={a.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-bold text-[#09172D]">{a.title}</p>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-[#087FE8]">
                            {a.startTime}–{a.endTime}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">{a.customerName}</p>
                        {a.location && <p className="text-xs text-slate-500">{a.location}</p>}
                        {a.jobId && (
                          <button
                            type="button"
                            onClick={() => openJob(a.jobId!)}
                            className="text-xs font-semibold text-[#087FE8] hover:underline pt-1 cursor-pointer"
                          >
                            Open linked job
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB: MATERIALS */}
          {tab === 'materials' && dashboard && (
            <div className="space-y-4">
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                <h2 className="text-sm font-bold text-[#09172D]">Assigned Job Materials</h2>
                {dashboard.materials.length === 0 ? (
                  <p className="text-xs text-slate-500">No materials currently assigned to your jobs.</p>
                ) : (
                  dashboard.materials.map((m) => (
                    <div key={m.id} className="p-3 rounded-lg bg-[#F4F7FB] text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-[#09172D]">{m.itemName}</p>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-slate-200">
                          {m.status}
                        </span>
                      </div>
                      <p className="text-slate-600">
                        Job {m.jobNumber} • SKU {m.sku} • Planned {m.plannedQty} • Consumed {m.consumedQty} {m.unit}
                      </p>
                    </div>
                  ))
                )}
              </section>

              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <h3 className="text-sm font-bold text-[#09172D]">Material Requests</h3>
                {dashboard.materialRequests.length === 0 ? (
                  <p className="text-xs text-slate-500">No material requests submitted yet.</p>
                ) : (
                  dashboard.materialRequests.map((req) => (
                    <div key={req.id} className="p-3 rounded-xl border border-slate-200 text-xs space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-[#09172D]">
                            {req.itemName} ({req.requestedQty} {req.unit})
                          </p>
                          <p className="text-slate-500">
                            Job {req.jobNumber} • {req.urgency} • By {req.requestedByName}
                          </p>
                        </div>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                          {req.status}
                        </span>
                      </div>
                      {isManager && req.status === 'Pending' && (
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleReviewMaterialRequest(req.id, 'Approved')}
                            className="min-h-[38px] rounded-lg bg-[#087FE8] text-white font-semibold cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReviewMaterialRequest(req.id, 'Fulfilled')}
                            className="min-h-[38px] rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                          >
                            Fulfill
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReviewMaterialRequest(req.id, 'Rejected')}
                            className="min-h-[38px] rounded-lg border border-red-300 text-red-700 font-semibold cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}

                {isOnline && allJobs.length > 0 && (
                  <form
                    onSubmit={(e) => void handleSubmitMaterialRequest(e)}
                    className="pt-3 border-t border-slate-100 space-y-2"
                  >
                    <p className="text-xs font-semibold text-[#09172D]">New Material Request</p>
                    <select
                      value={mrJobId}
                      onChange={(e) => setMrJobId(e.target.value)}
                      className="w-full min-h-[44px] px-3 text-xs border border-slate-300 rounded-lg bg-white"
                      required
                    >
                      <option value="">Choose job...</option>
                      {allJobs.map((j) => (
                        <option key={j.id} value={j.id}>
                          {j.jobNumber} — {j.title}
                        </option>
                      ))}
                    </select>
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        value={mrItemName}
                        onChange={(e) => setMrItemName(e.target.value)}
                        placeholder="Part name"
                        className="col-span-2 min-h-[44px] px-3 text-xs border border-slate-300 rounded-lg"
                        required
                      />
                      <input
                        value={mrQty}
                        onChange={(e) => setMrQty(e.target.value)}
                        type="number"
                        min="0.1"
                        step="0.1"
                        className="min-h-[44px] px-3 text-xs border border-slate-300 rounded-lg"
                        required
                      />
                    </div>
                    <select
                      value={mrUrgency}
                      onChange={(e) => setMrUrgency(e.target.value as MaterialRequestUrgency)}
                      className="w-full min-h-[44px] px-3 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Normal">Normal urgency</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                    <button
                      type="submit"
                      disabled={mrSubmitting}
                      className="min-h-[44px] w-full rounded-xl bg-[#09172D] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Submit Request
                    </button>
                  </form>
                )}
              </section>
            </div>
          )}

          {/* TAB: ALERTS / NOTIFICATIONS */}
          {tab === 'alerts' && dashboard && (
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-[#09172D]">Notifications</h2>
              {dashboard.notifications.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-1">
                  <Bell className="w-6 h-6 text-slate-300 mx-auto" />
                  <p className="text-sm font-medium text-slate-700">No notifications yet</p>
                  <p className="text-xs text-slate-500">New job assignments and schedule updates appear here.</p>
                </div>
              ) : (
                dashboard.notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-xl border p-4 space-y-1.5 ${
                      n.read ? 'bg-white border-slate-200' : 'bg-blue-50/70 border-blue-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-[#09172D]">{n.title}</p>
                      <span className="text-[10px] text-slate-500">
                        {new Date(n.createdAtIso).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">{n.body}</p>
                    <div className="flex items-center gap-3 pt-1">
                      {n.jobId && (
                        <button
                          type="button"
                          onClick={() => openJob(n.jobId!)}
                          className="text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer"
                        >
                          View job
                        </button>
                      )}
                      {!n.read && isOnline && (
                        <button
                          type="button"
                          onClick={() => void handleMarkNotificationRead(n.id)}
                          className="text-xs font-medium text-slate-600 hover:underline cursor-pointer"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB: PROFILE & PREFERENCES */}
          {tab === 'profile' && (
            <div className="space-y-4">
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                <h2 className="text-sm font-bold text-[#09172D]">Technician Profile</h2>
                <p className="text-sm font-semibold text-slate-800">{actorName}</p>
                <p className="text-xs text-slate-500">
                  {role} • {org.name}
                </p>
                {onSwitchToStandardWorkspace && (
                  <button
                    type="button"
                    onClick={onSwitchToStandardWorkspace}
                    className="min-h-[44px] w-full mt-2 rounded-xl border border-slate-300 text-xs font-semibold text-[#09172D] hover:bg-slate-50 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Layers className="w-4 h-4" />
                    Open Standard Dashboard View
                  </button>
                )}
              </section>

              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <h3 className="text-sm font-bold text-[#09172D]">Notification Privacy Preferences</h3>
                <p className="text-[11px] text-slate-500">
                  Lock-screen alerts never expose customer addresses, phone numbers, or financial amounts.
                </p>
                {(
                  [
                    ['hideSensitivePreview', 'Hide job numbers in previews (recommended)'],
                    ['jobAssigned', 'New job assignments'],
                    ['scheduleChanged', 'Schedule updates'],
                    ['jobCancelled', 'Job cancellations'],
                    ['customerMessage', 'Customer messages'],
                    ['materialRequest', 'Material request updates'],
                    ['jobUpdate', 'Job progress updates'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between gap-3 py-1.5 text-xs text-slate-700 cursor-pointer"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(prefsDraft[key])}
                      onChange={(e) => setPrefsDraft((prev) => ({ ...prev, [key]: e.target.checked }))}
                      className="w-4 h-4 accent-[#087FE8]"
                    />
                  </label>
                ))}
                <button
                  type="button"
                  disabled={savingPrefs || !isOnline}
                  onClick={() => void handleSavePrefs()}
                  className="min-h-[44px] w-full rounded-xl bg-[#087FE8] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingPrefs ? 'Saving...' : 'Save Preferences'}
                </button>
              </section>

              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                <h3 className="text-sm font-bold text-[#09172D]">Device Offline Cache</h3>
                <p className="text-xs text-slate-500">
                  Cached data is isolated strictly to {org.name} and your user account.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    clearTechOfflineStorage(org.id, userId);
                    setQueue([]);
                    onToast('info', 'Local offline cache and draft queue cleared for this device.');
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold cursor-pointer"
                >
                  Clear Local Cache & Draft Queue
                </button>
              </section>
            </div>
          )}
        </>
      )}

      {/* Persistent Mobile-First 6-Tab Bottom Navigation */}
      <nav
        aria-label="Field technician navigation"
        className="fixed bottom-0 left-0 right-0 z-30 bg-[#09172D] border-t border-[#102746] px-1 py-1.5 lg:sticky lg:bottom-0 lg:rounded-2xl"
      >
        <div className="max-w-3xl mx-auto grid grid-cols-6 gap-0.5">
          {(
            [
              ['home', 'Home', Home],
              ['jobs', 'My Jobs', Wrench],
              ['calendar', 'Calendar', Calendar],
              ['materials', 'Materials', Package],
              ['alerts', 'Alerts', Bell],
              ['profile', 'Profile', User],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setTab(id);
                  if (id === 'jobs' && !selectedJobId) setSelectedJobId(null);
                }}
                className={`relative min-h-[46px] flex flex-col items-center justify-center rounded-xl text-[10px] font-semibold transition-colors cursor-pointer ${
                  active ? 'bg-[#087FE8] text-white' : 'text-slate-300 hover:text-white hover:bg-[#102746]'
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5" />
                <span>{label}</span>
                {id === 'alerts' && unreadCount > 0 && (
                  <span className="absolute top-1 right-2 w-2 h-2 rounded-full bg-amber-400" />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
