import type { DateFormatOption, JobPriority } from '../types/domain';

export const JOB_STATUSES = [
  'New',
  'Scheduled',
  'Dispatched',
  'In Progress',
  'On Hold',
  'Completed',
  'Cancelled',
] as const;

export const SERVICE_CATEGORIES = [
  'AC Repair',
  'Heating Repair',
  'System Installation',
  'Preventive Maintenance',
  'Ductwork & IAQ',
  'Commercial RTU',
  'Emergency Service',
  'Inspection / Diagnostic',
  'Other',
] as const;

export const PRIORITY_ORDER: Record<JobPriority, number> = {
  Emergency: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

/** Returns current date (YYYY-MM-DD) in the specified IANA time zone. */
export function todayInTimeZone(timeZone = 'America/Chicago', refDate: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(refDate);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch {
    return refDate.toISOString().slice(0, 10);
  }
}

/**
 * Extracts local YYYY-MM-DD and HH:mm in the given IANA time zone from a UTC ISO string or Date.
 */
export function utcIsoToLocalParts(
  isoOrDate: string | Date,
  timeZone = 'America/Chicago'
): { date: string; time: string } | null {
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const hour = get('hour') === '24' ? '00' : get('hour');
    return {
      date: `${get('year')}-${get('month')}-${get('day')}`,
      time: `${hour}:${get('minute')}`,
    };
  } catch {
    const iso = d.toISOString();
    return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
  }
}

/**
 * Converts a wall-clock local date (YYYY-MM-DD) + time (HH:mm) in an IANA time zone
 * into an exact UTC ISO string, correctly handling Daylight Saving Time offsets.
 */
export function localDateTimeToUtcIso(
  dateStr: string,
  timeStr: string,
  timeZone = 'America/Chicago'
): string | null {
  const dMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const tMatch = timeStr.match(/^(\d{2}):(\d{2})$/);
  if (!dMatch || !tMatch) return null;

  const year = Number(dMatch[1]);
  const month = Number(dMatch[2]);
  const day = Number(dMatch[3]);
  const hour = Number(tMatch[1]);
  const minute = Number(tMatch[2]);

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    return null;
  }

  // Start with the naive UTC instant for the wall-clock numbers
  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  // Measure the timezone offset at that instant (two passes for DST boundary accuracy)
  const getOffsetMs = (utcMs: number): number => {
    const parts = utcIsoToLocalParts(new Date(utcMs), timeZone);
    if (!parts) return 0;
    const [ly, lm, ld] = parts.date.split('-').map(Number);
    const [lh, lmin] = parts.time.split(':').map(Number);
    const representedAsUtc = Date.UTC(ly, lm - 1, ld, lh, lmin, 0, 0);
    return representedAsUtc - utcMs;
  };

  try {
    // Verify timezone is valid first
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date(naiveUtcMs));
    const firstOffset = getOffsetMs(naiveUtcMs);
    const firstGuess = naiveUtcMs - firstOffset;
    const secondOffset = getOffsetMs(firstGuess);
    return new Date(naiveUtcMs - secondOffset).toISOString();
  } catch {
    return new Date(naiveUtcMs).toISOString();
  }
}

export function formatTimeInTimeZone(
  isoStr?: string,
  timeZone = 'America/Chicago'
): string {
  if (!isoStr) return '—';
  const parts = utcIsoToLocalParts(isoStr, timeZone);
  if (!parts) return '—';
  const [h, m] = parts.time.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function formatDateTimeInTimeZone(
  isoStr?: string,
  dateFormat: DateFormatOption = 'MM/DD/YYYY',
  timeZone = 'America/Chicago'
): string {
  if (!isoStr) return '—';
  const parts = utcIsoToLocalParts(isoStr, timeZone);
  if (!parts) return '—';
  const [yyyy, mm, dd] = parts.date.split('-');
  const dLabel =
    dateFormat === 'DD/MM/YYYY'
      ? `${dd}/${mm}/${yyyy}`
      : dateFormat === 'YYYY-MM-DD'
        ? `${yyyy}-${mm}-${dd}`
        : `${mm}/${dd}/${yyyy}`;
  return `${dLabel} · ${formatTimeInTimeZone(isoStr, timeZone)}`;
}

export function durationMinutesBetween(startIso?: string, endIso?: string): number {
  if (!startIso || !endIso) return 0;
  const s = new Date(startIso).getTime();
  const e = new Date(endIso).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 0;
  return Math.round((e - s) / 60000);
}

export function formatDuration(minutes?: number): string {
  if (!minutes || minutes <= 0) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function rangesOverlap(aStartMs: number, aEndMs: number, bStartMs: number, bEndMs: number): boolean {
  if (!Number.isFinite(aStartMs) || !Number.isFinite(aEndMs) || !Number.isFinite(bStartMs) || !Number.isFinite(bEndMs)) {
    return false;
  }
  if (aEndMs <= aStartMs || bEndMs <= bStartMs) return false;
  return aStartMs < bEndMs && bStartMs < aEndMs;
}

export interface SchedulableItem {
  id: string;
  kind: 'job' | 'appointment';
  label: string;
  status: string;
  assignedTechIds?: string[];
  assignedTechNames?: string[];
  startIso?: string;
  endIso?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
}

export interface ScheduleConflict {
  itemId: string;
  kind: 'job' | 'appointment';
  label: string;
  techKey: string;
  startIso: string;
  endIso: string;
}

export function resolveItemWindowMs(
  item: Pick<SchedulableItem, 'startIso' | 'endIso' | 'date' | 'startTime' | 'endTime'>,
  timeZone = 'America/Chicago'
): { startMs: number; endMs: number; startIso: string; endIso: string } | null {
  let startIso = item.startIso || '';
  let endIso = item.endIso || '';
  if ((!startIso || !endIso) && item.date && item.startTime && item.endTime) {
    startIso = localDateTimeToUtcIso(item.date, item.startTime, timeZone) || '';
    endIso = localDateTimeToUtcIso(item.date, item.endTime, timeZone) || '';
  }
  if (!startIso || !endIso) return null;
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return null;
  return { startMs, endMs, startIso, endIso };
}

/**
 * Finds overlapping assignments for any of the candidate technician IDs or names.
 * Ignores Completed and Cancelled items and the record being edited.
 */
export function findScheduleConflicts(params: {
  candidateStartIso: string;
  candidateEndIso: string;
  candidateTechIds: string[];
  candidateTechNames: string[];
  existingItems: SchedulableItem[];
  excludeId?: string;
  timeZone?: string;
}): ScheduleConflict[] {
  const startMs = new Date(params.candidateStartIso).getTime();
  const endMs = new Date(params.candidateEndIso).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return [];

  const normIds = new Set(params.candidateTechIds.map((id) => id.trim()).filter(Boolean));
  const normNames = new Set(params.candidateTechNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
  if (normIds.size === 0 && normNames.size === 0) return [];

  const conflicts: ScheduleConflict[] = [];
  for (const item of params.existingItems) {
    if (params.excludeId && item.id === params.excludeId) continue;
    if (item.status === 'Cancelled' || item.status === 'Completed') continue;

    const itemIds = (item.assignedTechIds || []).map((id) => id.trim()).filter(Boolean);
    const itemNames = (item.assignedTechNames || []).map((n) => n.trim().toLowerCase()).filter(Boolean);

    let matchedTech = '';
    for (const id of itemIds) {
      if (normIds.has(id)) {
        matchedTech = id;
        break;
      }
    }
    if (!matchedTech) {
      for (let i = 0; i < itemNames.length; i++) {
        if (normNames.has(itemNames[i])) {
          matchedTech = item.assignedTechNames?.[i] || itemNames[i];
          break;
        }
      }
    }
    if (!matchedTech) continue;

    const win = resolveItemWindowMs(item, params.timeZone);
    if (!win) continue;
    if (rangesOverlap(startMs, endMs, win.startMs, win.endMs)) {
      conflicts.push({
        itemId: item.id,
        kind: item.kind,
        label: item.label,
        techKey: matchedTech,
        startIso: win.startIso,
        endIso: win.endIso,
      });
    }
  }
  return conflicts;
}

export function isJobOverdue(
  job: { status: string; scheduledDate?: string; scheduledEnd?: string },
  timeZone = 'America/Chicago',
  now: Date = new Date()
): boolean {
  if (job.status === 'Completed' || job.status === 'Cancelled') return false;
  if (job.scheduledEnd) {
    const endMs = new Date(job.scheduledEnd).getTime();
    if (!Number.isNaN(endMs)) return endMs < now.getTime();
  }
  if (job.scheduledDate) {
    const todayTz = todayInTimeZone(timeZone, now);
    return job.scheduledDate < todayTz;
  }
  return false;
}
