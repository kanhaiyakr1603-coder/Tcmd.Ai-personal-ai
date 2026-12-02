import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState } from '../data/seedData.ts';
import { appendAuditEntries, createAuditEntry, diffRecordChanges } from './auditTracker.ts';
import { extractPersonalMemories } from './memoryEngine.ts';
import { computePredictionAccuracy, generateEvidenceBasedPredictions } from './predictionEngine.ts';
import { buildRelevantMemoryContext } from './contextRetriever.ts';
import { CURRENT_SCHEMA_VERSION, deduplicateById, migrateSonalState } from './schemaMigrations.ts';
import { generatePersonalizedRecommendations } from './recommendationsEngine.ts';

test('auditTracker records exact previous/new values and skips no-op diffs', () => {
  const diffs = diffRecordChanges(
    'settings',
    'main',
    { wakeUpTime: '06:00', sleepTime: '23:00', breakMinutes: 10 },
    { wakeUpTime: '08:00', sleepTime: '23:00' },
    'user_ui',
    { wakeUpTime: 'Wake-up time' }
  );
  assert.equal(diffs.length, 1);
  assert.equal(diffs[0].field, 'wakeUpTime');
  assert.equal(diffs[0].previousValue, '06:00');
  assert.equal(diffs[0].newValue, '08:00');
  assert.match(diffs[0].summary, /Wake-up time changed from 06:00 to 08:00/);

  const dup = createAuditEntry({
    entityType: 'settings',
    entityId: 'main',
    field: 'wakeUpTime',
    previousValue: '06:00',
    newValue: '08:00',
    changeSource: 'user_ui',
    summary: 'Wake-up time changed from 06:00 to 08:00',
    timestamp: diffs[0].timestamp,
  });
  assert.ok(dup);
  const merged = appendAuditEntries(diffs, [dup!]);
  assert.equal(merged.length, 1, 'Duplicate consecutive audit entries should be deduplicated');
});

test('memoryEngine extracts evidence-backed patterns while preserving user-entered and pinned memories', () => {
  const seed = createInitialState();
  const extracted = extractPersonalMemories(seed);
  assert.ok(extracted.length >= 4);
  assert.ok(
    extracted.some((m) => m.category === 'duration' && m.content.includes('Coding')),
    'Should extract realistic Coding duration pattern from taskHistory'
  );
  assert.ok(
    extracted.some((m) => m.source === 'user_entered'),
    'Must preserve user-entered long-term memories'
  );
  assert.ok(
    extracted.every((m) => m.evidenceCount >= 1 && m.confidence > 0 && m.confidence <= 1),
    'Every extracted memory must have positive evidenceCount and bounded confidence'
  );
});

test('predictionEngine generates evidence-backed predictions and measures accuracy cleanly', () => {
  const seed = createInitialState();
  const predictions = generateEvidenceBasedPredictions(seed);
  assert.ok(predictions.some((p) => p.category === 'task_duration' && p.evidenceSummary.length > 10));
  assert.ok(predictions.some((p) => p.outcome !== 'pending'), 'Must preserve evaluated historical predictions');

  const metrics = computePredictionAccuracy(predictions);
  assert.equal(metrics.evaluatedCount, 2);
  assert.equal(metrics.accurateCount, 1);
  assert.equal(metrics.partialCount, 1);
  assert.equal(metrics.accuracyPercent, 75);
});

test('contextRetriever respects privacy consent and token/character budget', () => {
  const seed = createInitialState();
  const ctx = buildRelevantMemoryContext(seed, {
    query: 'how long will my DSA coding task take?',
    section: 'tasks',
    maxChars: 900,
  });
  assert.ok(ctx.length <= 900, 'Retrieved context must stay within maxChars budget');
  assert.match(ctx, /Coding|DSA/i);

  const paused = buildRelevantMemoryContext(
    { ...seed, privacyConsents: { ...seed.privacyConsents, consentMemory: false } },
    { query: 'DSA' }
  );
  assert.match(paused, /paused by user privacy consent/i);
});

test('schemaMigrations upgrades legacy v1 state non-destructively and deduplicates records', () => {
  const seed = createInitialState();
  const legacyV1: Partial<typeof seed> = {
    tasks: [seed.tasks[0], seed.tasks[0]],
    aiMemory: [{ id: 'old-1', category: 'habit', fact: 'Prefer quiet mornings', updatedAt: '2026-10-01T00:00:00.000Z' }],
    settings: seed.settings,
  };
  const { state: upgraded, migrated, fromVersion } = migrateSonalState(legacyV1, seed);
  assert.equal(migrated, true);
  assert.equal(fromVersion, 1);
  assert.equal(upgraded.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(upgraded.tasks.length, 1, 'Duplicate task IDs should be deduplicated');
  assert.ok(
    upgraded.personalMemories.some((m) => m.content.includes('Prefer quiet mornings')),
    'Legacy aiMemory should migrate into personalMemories'
  );
  assert.ok(
    upgraded.auditLogs.some((a) => a.changeSource === 'system_migration'),
    'Migration should append a system_migration audit entry'
  );
  assert.equal(deduplicateById([{ id: 'a' }, { id: 'a' }, { id: 'b' }]).length, 2);
});

test('recommendationsEngine produces evidence-backed pillars and honors analytics consent', () => {
  const seed = createInitialState();
  const memories = extractPersonalMemories(seed);
  const predictions = generateEvidenceBasedPredictions(seed);
  const recs = generatePersonalizedRecommendations(seed, memories, predictions);
  assert.ok(recs.length >= 2, 'Should generate personalized recommendations from seed history');
  assert.ok(
    recs.every((r) => r.evidence.length > 5 && r.confidence > 0 && r.confidence <= 1),
    'Every recommendation must cite evidence and bounded confidence'
  );
  const disabled = generatePersonalizedRecommendations(
    { ...seed, privacyConsents: { ...seed.privacyConsents, consentAnalytics: false } },
    memories,
    predictions
  );
  assert.equal(disabled.length, 0, 'Must return zero recommendations when analytics consent is disabled');
});
