import type { SonalAppState } from '../types/sonal.ts';
import { resolveThemeId } from '../themes/themeCatalog.ts';

export const CURRENT_SCHEMA_VERSION = 2;

/**
 * Deduplicates an array of objects by `id`, keeping the first (most recent) entry.
 */
export function deduplicateById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

/**
 * Non-destructively migrates persisted SONAL state from older schema versions (e.g., v1)
 * to CURRENT_SCHEMA_VERSION without discarding any historical records.
 */
export function migrateSonalState(
  raw: Partial<SonalAppState>,
  fallbackSeed: SonalAppState
): { state: SonalAppState; migrated: boolean; fromVersion: number } {
  const fromVersion = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1;
  const now = new Date().toISOString();

  // Migrate legacy aiMemory items into personalMemories if personalMemories is absent
  const legacyMemories =
    Array.isArray(raw.aiMemory) && (!Array.isArray(raw.personalMemories) || raw.personalMemories.length === 0)
      ? raw.aiMemory.map((m) => ({
          id: m.id.startsWith('mem-') ? m.id : `mem-${m.id}`,
          category: (m.category === 'schedule' ? 'study_time' : m.category) as SonalAppState['personalMemories'][number]['category'],
          title: `Saved ${m.category} memory`,
          content: m.fact,
          memoryScope: 'long_term' as const,
          confidence: 0.9,
          evidenceCount: 1,
          source: 'user_entered' as const,
          pinned: true,
          createdAt: m.updatedAt || now,
          updatedAt: m.updatedAt || now,
        }))
      : [];

  const mergedMemories = deduplicateById([
    ...(Array.isArray(raw.personalMemories) ? raw.personalMemories : []),
    ...legacyMemories,
    ...(fromVersion < 2 && (!raw.personalMemories || raw.personalMemories.length === 0)
      ? fallbackSeed.personalMemories
      : []),
  ]);

  const baseAuditLogs = Array.isArray(raw.auditLogs) ? deduplicateById(raw.auditLogs) : fallbackSeed.auditLogs;
  const migrated = fromVersion < CURRENT_SCHEMA_VERSION;

  const auditLogs = migrated
    ? deduplicateById([
        {
          id: `aud-mig-v${fromVersion}-to-v${CURRENT_SCHEMA_VERSION}`,
          entityType: 'database',
          entityId: 'schema',
          field: 'schemaVersion',
          previousValue: `v${fromVersion}`,
          newValue: `v${CURRENT_SCHEMA_VERSION}`,
          changeSource: 'system_migration' as const,
          summary: `Migrated SONAL personal memory database from v${fromVersion} to v${CURRENT_SCHEMA_VERSION} preserving all history`,
          timestamp: now,
        },
        ...baseAuditLogs,
      ])
    : baseAuditLogs;

  const nextState: SonalAppState = {
    ...fallbackSeed,
    ...raw,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    tasks: deduplicateById(Array.isArray(raw.tasks) ? raw.tasks : fallbackSeed.tasks),
    taskHistory: deduplicateById(Array.isArray(raw.taskHistory) ? raw.taskHistory : fallbackSeed.taskHistory),
    scheduleHistory: deduplicateById(
      Array.isArray(raw.scheduleHistory) ? raw.scheduleHistory : fallbackSeed.scheduleHistory
    ),
    habits: deduplicateById(
      Array.isArray(raw.habits)
        ? raw.habits.map((h) => ({
            ...h,
            completedDates: Array.isArray(h.completedDates) ? Array.from(new Set(h.completedDates)).sort() : [],
          }))
        : fallbackSeed.habits
    ),
    focusHistory: deduplicateById(Array.isArray(raw.focusHistory) ? raw.focusHistory : fallbackSeed.focusHistory),
    goals: deduplicateById(Array.isArray(raw.goals) ? raw.goals : fallbackSeed.goals),
    personalMemories: mergedMemories,
    predictions: deduplicateById(Array.isArray(raw.predictions) ? raw.predictions : fallbackSeed.predictions),
    feedbackLog: deduplicateById(Array.isArray(raw.feedbackLog) ? raw.feedbackLog : fallbackSeed.feedbackLog),
    auditLogs,
    privacyConsents: {
      ...fallbackSeed.privacyConsents,
      ...(raw.privacyConsents || {}),
    },
    settings: {
      ...fallbackSeed.settings,
      ...(raw.settings || {}),
      themeId: resolveThemeId(raw.settings?.themeId, raw.settings?.themeMode),
      aiPermissions: {
        ...fallbackSeed.settings.aiPermissions,
        ...(raw.settings?.aiPermissions || {}),
      },
    },
    lastUpdated: raw.lastUpdated || now,
  };

  return { state: nextState, migrated, fromVersion };
}
