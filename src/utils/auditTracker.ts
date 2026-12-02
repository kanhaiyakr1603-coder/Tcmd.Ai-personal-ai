import type { AuditChangeSource, AuditLogEntry } from '../types/sonal.ts';

export interface CreateAuditInput {
  entityType: string;
  entityId: string;
  field: string;
  previousValue: unknown;
  newValue: unknown;
  changeSource: AuditChangeSource;
  summary: string;
  timestamp?: string;
}

function stringifyAuditValue(val: unknown): string {
  if (val === undefined || val === null) return 'none';
  if (typeof val === 'string') return val.slice(0, 280);
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  try {
    return JSON.stringify(val).slice(0, 280);
  } catch {
    return String(val).slice(0, 280);
  }
}

export function createAuditEntry(input: CreateAuditInput): AuditLogEntry | null {
  const prev = stringifyAuditValue(input.previousValue);
  const next = stringifyAuditValue(input.newValue);
  if (prev === next) return null;

  return {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    entityType: input.entityType.slice(0, 60),
    entityId: input.entityId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'global',
    field: input.field.slice(0, 80),
    previousValue: prev,
    newValue: next,
    changeSource: input.changeSource,
    summary: input.summary.slice(0, 290),
    timestamp: input.timestamp || new Date().toISOString(),
  };
}

/**
 * Computes field-level audit diffs for an object patch against an existing record.
 */
export function diffRecordChanges<T extends Record<string, unknown>>(
  entityType: string,
  entityId: string,
  previous: T,
  patch: Partial<T>,
  changeSource: AuditChangeSource,
  labelMap?: Partial<Record<keyof T, string>>
): AuditLogEntry[] {
  const entries: AuditLogEntry[] = [];
  const now = new Date().toISOString();

  for (const key of Object.keys(patch) as Array<keyof T>) {
    if (patch[key] === undefined) continue;
    const prevVal = previous[key];
    const nextVal = patch[key];
    if (stringifyAuditValue(prevVal) === stringifyAuditValue(nextVal)) continue;

    const label = labelMap?.[key] || String(key);
    const entry = createAuditEntry({
      entityType,
      entityId,
      field: String(key),
      previousValue: prevVal,
      newValue: nextVal,
      changeSource,
      summary: `${label} changed from ${stringifyAuditValue(prevVal)} to ${stringifyAuditValue(nextVal)}`,
      timestamp: now,
    });
    if (entry) entries.push(entry);
  }

  return entries;
}

/**
 * Deduplicates consecutive identical audit records within a short time window.
 */
export function appendAuditEntries(
  existingLogs: AuditLogEntry[],
  incoming: AuditLogEntry[],
  maxRecords = 500
): AuditLogEntry[] {
  if (incoming.length === 0) return existingLogs;
  const deduped = incoming.filter((entry) => {
    const latestSame = existingLogs.find(
      (old) =>
        old.entityType === entry.entityType &&
        old.entityId === entry.entityId &&
        old.field === entry.field &&
        old.newValue === entry.newValue &&
        Math.abs(Date.parse(old.timestamp) - Date.parse(entry.timestamp)) < 3000
    );
    return !latestSame;
  });

  if (deduped.length === 0) return existingLogs;
  return [...deduped, ...existingLogs].slice(0, maxRecords);
}
