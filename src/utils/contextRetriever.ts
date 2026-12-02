import type { NavSection, SonalAppState } from '../types/sonal.ts';

export interface ContextRetrievalOptions {
  query?: string;
  section?: NavSection;
  maxMemories?: number;
  maxPredictions?: number;
  maxAuditLogs?: number;
  maxChars?: number;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

function scoreOverlap(text: string, tokens: string[]): number {
  if (tokens.length === 0) return 0;
  const lower = text.toLowerCase();
  let score = 0;
  for (const tok of tokens) {
    if (lower.includes(tok)) score += 2;
  }
  return score;
}

/**
 * Retrieves ONLY relevant historical memories, recent audit changes, active predictions,
 * and user corrections within a strict character budget so AI calls stay fast and focused.
 */
export function buildRelevantMemoryContext(
  state: SonalAppState,
  options: ContextRetrievalOptions = {}
): string {
  const {
    query = '',
    section = 'dashboard',
    maxMemories = 5,
    maxPredictions = 3,
    maxAuditLogs = 4,
    maxChars = 1800,
  } = options;

  if (!state.settings.aiMemoryEnabled || !state.privacyConsents.consentMemory) {
    return 'Personal Life Memory retrieval is paused by user privacy consent.';
  }

  const queryTokens = tokenize(`${query} ${section}`);
  const blocks: string[] = [];

  // 1. Score & select top-K relevant Personal Memories (long-term & pinned boosted)
  const rankedMemories = [...state.personalMemories]
    .map((m) => {
      const overlap = scoreOverlap(`${m.title} ${m.content} ${m.category}`, queryTokens);
      const scopeBoost = m.memoryScope === 'long_term' ? 1.5 : 0.4;
      const pinBoost = m.pinned ? 3 : 0;
      const score = overlap + scopeBoost + pinBoost + m.confidence;
      return { memory: m, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, maxMemories);

  if (rankedMemories.length > 0) {
    blocks.push(
      'Relevant Personal Memories:\n' +
        rankedMemories
          .map(
            ({ memory }) =>
              `- [${memory.memoryScope}/${memory.category}, conf ${Math.round(memory.confidence * 100)}%] ${memory.title}: ${memory.content}`
          )
          .join('\n')
    );
  }

  // 2. Active Evidence-Based Predictions
  const rankedPredictions = [...state.predictions]
    .filter((p) => p.outcome === 'pending')
    .map((p) => ({
      pred: p,
      score: scoreOverlap(`${p.title} ${p.predictionText} ${p.category}`, queryTokens) + p.confidence,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, maxPredictions);

  if (rankedPredictions.length > 0) {
    blocks.push(
      'Active Evidence-Based Predictions:\n' +
        rankedPredictions
          .map(
            ({ pred }) =>
              `- (${Math.round(pred.confidence * 100)}% conf) ${pred.title}: ${pred.predictionText} [Evidence: ${pred.evidenceSummary}]`
          )
          .join('\n')
    );
  }

  // 3. Most Recent Life Changes (Audit Log)
  if (state.auditLogs.length > 0) {
    const recentAudits = state.auditLogs.slice(0, maxAuditLogs);
    blocks.push(
      'Recent User Changes (Audit Trail):\n' +
        recentAudits
          .map((a) => `- [${a.timestamp.slice(0, 10)}, ${a.changeSource}] ${a.summary}`)
          .join('\n')
    );
  }

  // 4. Recent User Corrections / Feedback
  const corrections = state.feedbackLog.slice(0, 3);
  if (corrections.length > 0) {
    blocks.push(
      'Recent User Feedback & Corrections:\n' +
        corrections.map((f) => `- [${f.verdict}] ${f.note || f.targetType}`).join('\n')
    );
  }

  const combined = blocks.join('\n\n');
  return combined.length > maxChars ? `${combined.slice(0, maxChars - 3)}...` : combined;
}
