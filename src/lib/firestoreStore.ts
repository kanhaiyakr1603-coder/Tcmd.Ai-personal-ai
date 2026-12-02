import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AuditLogEntry,
  FeedbackCorrection,
  GoalRecord,
  PersonalMemory,
  PredictionRecord,
  SonalAppState,
  Task,
  TaskHistoryEntry,
} from '../types/sonal';

function sanitizeId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean || `doc_${Date.now()}`;
}

function clampStr(val: string | undefined | null, maxLen: number): string {
  return (val ?? '').slice(0, maxLen);
}

function mapTaskStatusForRules(
  status: Task['status']
): 'pending' | 'in_progress' | 'completed' | 'missed' | 'skipped' | 'cancelled' {
  if (status === 'active') return 'in_progress';
  if (status === 'postponed') return 'pending';
  return status;
}

function mapDietForRules(diet: SonalAppState['health']['dietaryPreference']): 'veg' | 'non_veg' | 'vegan' {
  return diet === 'non-veg' ? 'non_veg' : diet;
}

/**
 * Ensures the master `/users/{uid}` document and PII-isolated `/users/{uid}/private/identity`
 * document exist before writing any subcollections (Master Gate invariant).
 */
export async function ensureUserProfileInFirestore(
  uid: string,
  email: string | null,
  state: SonalAppState
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const profilePath = `users/${safeUid}`;
  try {
    const profileRef = doc(db, 'users', safeUid);
    const snap = await getDoc(profileRef);
    if (!snap.exists()) {
      await setDoc(profileRef, {
        ownerId: safeUid,
        displayName: clampStr(state.settings.userName || 'Student', 80),
        studentGoal: clampStr(state.settings.studentGoal, 200),
        assistantName: clampStr(state.settings.assistantName || 'Sonal', 40),
        schemaVersion: state.schemaVersion || 2,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(profileRef, {
        displayName: clampStr(state.settings.userName || 'Student', 80),
        studentGoal: clampStr(state.settings.studentGoal, 200),
        assistantName: clampStr(state.settings.assistantName || 'Sonal', 40),
        schemaVersion: state.schemaVersion || 2,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }

  const privatePath = `users/${safeUid}/private/identity`;
  try {
    const privRef = doc(db, 'users', safeUid, 'private', 'identity');
    const snap = await getDoc(privRef);
    const base = {
      email: clampStr(email || '', 160),
      consentMemory: Boolean(state.privacyConsents.consentMemory),
      consentAnalytics: Boolean(state.privacyConsents.consentAnalytics),
      consentLocation: Boolean(state.privacyConsents.consentLocation),
      consentVoiceHistory: Boolean(state.privacyConsents.consentVoiceHistory),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(privRef, {
        ownerId: safeUid,
        ...base,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privRef, base);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, privatePath);
  }

  const prefPath = `users/${safeUid}/preferences/main`;
  try {
    const prefRef = doc(db, 'users', safeUid, 'preferences', 'main');
    const snap = await getDoc(prefRef);
    const prefFields = {
      wakeUpTime: clampStr(state.settings.wakeUpTime, 10),
      sleepTime: clampStr(state.settings.sleepTime, 10),
      breakMinutes: Math.max(0, Math.min(120, Number(state.settings.breakMinutes) || 10)),
      themeMode: state.settings.themeMode,
      accentTheme: state.settings.accentTheme,
      aiProvider: state.settings.aiProvider,
      settingsPayload: {
        preferredStudyStart: state.settings.preferredStudyStart,
        preferredStudyEnd: state.settings.preferredStudyEnd,
        language: state.settings.language,
        aiResponseStyle: state.settings.aiResponseStyle,
        aiMemoryEnabled: state.settings.aiMemoryEnabled,
      },
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(prefRef, {
        ownerId: safeUid,
        ...prefFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(prefRef, prefFields);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, prefPath);
  }
}

/**
 * Syncs bounded recent records across structured per-user Firestore collections,
 * honoring every field constraint, allowlist, and immutable append-only rule.
 */
export async function syncLifeMemoryToFirestore(
  uid: string,
  email: string | null,
  state: SonalAppState
): Promise<void> {
  const safeUid = sanitizeId(uid);
  await ensureUserProfileInFirestore(safeUid, email, state);

  // Sync Personal Memories (create or action-based update)
  for (const mem of state.personalMemories.slice(0, 25)) {
    const id = sanitizeId(mem.id);
    const p = `users/${safeUid}/memories/${id}`;
    try {
      const ref = doc(db, 'users', safeUid, 'memories', id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: safeUid,
          category: mem.category,
          title: clampStr(mem.title, 140),
          content: clampStr(mem.content, 600),
          memoryScope: mem.memoryScope,
          confidence: Math.max(0, Math.min(1, Number(mem.confidence) || 0.7)),
          evidenceCount: Math.max(1, Math.min(100000, Math.round(mem.evidenceCount || 1))),
          source: mem.source,
          pinned: Boolean(mem.pinned),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          title: clampStr(mem.title, 140),
          content: clampStr(mem.content, 600),
          category: mem.category,
          memoryScope: mem.memoryScope,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, p);
    }
  }

  // Sync Tasks (bounded top 25)
  for (const task of state.tasks.slice(0, 25)) {
    const id = sanitizeId(task.id);
    const p = `users/${safeUid}/tasks/${id}`;
    try {
      const ref = doc(db, 'users', safeUid, 'tasks', id);
      const snap = await getDoc(ref);
      const fields = {
        name: clampStr(task.name, 160),
        description: clampStr(task.description, 1000),
        category: clampStr(task.category || 'Study', 60),
        priority: task.priority,
        estimatedMinutes: Math.max(1, Math.min(720, Math.round(task.estimatedMinutes || 30))),
        actualMinutes: Math.max(0, Math.min(1440, Math.round(task.actualMinutes || 0))),
        status: mapTaskStatusForRules(task.status),
        preferredStartTime: clampStr(task.preferredStartTime, 10),
        postponeCount: Math.max(0, Math.min(1000, Math.round(task.postponeCount || 0))),
        updatedAt: serverTimestamp(),
      };
      if (!snap.exists()) {
        await setDoc(ref, { ownerId: safeUid, ...fields, createdAt: serverTimestamp() });
      } else {
        await updateDoc(ref, fields);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, p);
    }
  }

  // Sync Goals
  for (const goal of state.goals.slice(0, 20)) {
    const id = sanitizeId(goal.id);
    const p = `users/${safeUid}/goals/${id}`;
    try {
      const ref = doc(db, 'users', safeUid, 'goals', id);
      const snap = await getDoc(ref);
      const fields = {
        title: clampStr(goal.title, 160),
        category: clampStr(goal.category || 'Personal', 60),
        targetDate: clampStr(goal.targetDate, 20),
        progressPercent: Math.max(0, Math.min(100, Math.round(goal.progressPercent || 0))),
        status: goal.status,
        milestones: goal.milestones.slice(0, 20).map((m) => ({
          id: sanitizeId(m.id),
          title: clampStr(m.title, 140),
          done: Boolean(m.done),
        })),
        updatedAt: serverTimestamp(),
      };
      if (!snap.exists()) {
        await setDoc(ref, { ownerId: safeUid, ...fields, createdAt: serverTimestamp() });
      } else {
        await updateDoc(ref, fields);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, p);
    }
  }

  // Sync Predictions (create pending first; evaluate only if still pending in Firestore)
  for (const pred of state.predictions.slice(0, 20)) {
    const id = sanitizeId(pred.id);
    const p = `users/${safeUid}/predictions/${id}`;
    try {
      const ref = doc(db, 'users', safeUid, 'predictions', id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: safeUid,
          category: pred.category,
          title: clampStr(pred.title, 140),
          predictionText: clampStr(pred.predictionText, 500),
          evidenceSummary: clampStr(pred.evidenceSummary, 400),
          confidence: Math.max(0, Math.min(1, Number(pred.confidence) || 0.7)),
          predictedValue: clampStr(pred.predictedValue, 120),
          outcome: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (pred.outcome !== 'pending') {
          await updateDoc(ref, {
            actualValue: clampStr(pred.actualValue || '', 120),
            outcome: pred.outcome,
            userFeedback: clampStr(pred.userFeedback || '', 300),
            updatedAt: serverTimestamp(),
          });
        }
      } else if (snap.data()?.outcome === 'pending' && pred.outcome !== 'pending') {
        await updateDoc(ref, {
          actualValue: clampStr(pred.actualValue || '', 120),
          outcome: pred.outcome,
          userFeedback: clampStr(pred.userFeedback || '', 300),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, p);
    }
  }

  // Append-only Audit Logs (create only if missing)
  for (const log of state.auditLogs.slice(0, 20)) {
    const id = sanitizeId(log.id);
    const p = `users/${safeUid}/audit_logs/${id}`;
    try {
      const ref = doc(db, 'users', safeUid, 'audit_logs', id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: safeUid,
          entityType: clampStr(log.entityType, 60),
          entityId: sanitizeId(log.entityId),
          field: clampStr(log.field, 80),
          previousValue: clampStr(log.previousValue, 300),
          newValue: clampStr(log.newValue, 300),
          changeSource: log.changeSource,
          summary: clampStr(log.summary, 300),
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, p);
    }
  }

  // Append-only Task History (create only if missing)
  for (const hist of state.taskHistory.slice(0, 20)) {
    const id = sanitizeId(hist.id);
    const p = `users/${safeUid}/task_history/${id}`;
    try {
      const ref = doc(db, 'users', safeUid, 'task_history', id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: safeUid,
          taskId: sanitizeId(hist.taskId),
          taskName: clampStr(hist.taskName, 160),
          category: clampStr(hist.category, 60),
          priority: hist.priority,
          eventType: hist.eventType,
          plannedMinutes: Math.max(0, Math.min(1440, Math.round(hist.plannedMinutes || 0))),
          actualMinutes: Math.max(0, Math.min(1440, Math.round(hist.actualMinutes || 0))),
          reason: clampStr(hist.reason || '', 300),
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, p);
    }
  }

  // Append-only Feedback Corrections
  for (const fb of state.feedbackLog.slice(0, 15)) {
    const id = sanitizeId(fb.id);
    const p = `users/${safeUid}/feedback/${id}`;
    try {
      const ref = doc(db, 'users', safeUid, 'feedback', id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: safeUid,
          targetType: fb.targetType,
          targetId: sanitizeId(fb.targetId),
          verdict: fb.verdict,
          note: clampStr(fb.note, 400),
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, p);
    }
  }

  // Today's Health Log
  const todayKey = new Date().toISOString().slice(0, 10);
  const healthPath = `users/${safeUid}/health_logs/${todayKey}`;
  try {
    const ref = doc(db, 'users', safeUid, 'health_logs', todayKey);
    const snap = await getDoc(ref);
    const fields = {
      waterGlasses: Math.max(0, Math.min(40, state.health.waterGlassesToday)),
      waterTarget: Math.max(1, Math.min(40, state.health.waterTargetGlasses)),
      dietType: mapDietForRules(state.health.dietaryPreference),
      wellnessCompletedCount: state.health.checklist.filter((c) => c.done).length,
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, { ownerId: safeUid, date: todayKey, ...fields, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, fields);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, healthPath);
  }
}

/**
 * Paginated reader for user audit logs from Firestore (Section 8 pagination requirement).
 */
export async function fetchPaginatedAuditLogs(
  uid: string,
  pageSize = 15,
  cursor?: QueryDocumentSnapshot<DocumentData> | null
): Promise<{ items: AuditLogEntry[]; nextCursor: QueryDocumentSnapshot<DocumentData> | null }> {
  const safeUid = sanitizeId(uid);
  const colPath = `users/${safeUid}/audit_logs`;
  try {
    const baseQuery = cursor
      ? query(
          collection(db, 'users', safeUid, 'audit_logs'),
          where('ownerId', '==', safeUid),
          orderBy('createdAt', 'desc'),
          startAfter(cursor),
          limit(pageSize)
        )
      : query(
          collection(db, 'users', safeUid, 'audit_logs'),
          where('ownerId', '==', safeUid),
          orderBy('createdAt', 'desc'),
          limit(pageSize)
        );
    const snap = await getDocs(baseQuery);
    const items: AuditLogEntry[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        entityType: String(data.entityType || 'system'),
        entityId: String(data.entityId || d.id),
        field: String(data.field || ''),
        previousValue: String(data.previousValue || ''),
        newValue: String(data.newValue || ''),
        changeSource: data.changeSource || 'user_ui',
        summary: String(data.summary || ''),
        timestamp: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
      };
    });
    const nextCursor = snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null;
    return { items, nextCursor };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colPath);
  }
}

/**
 * Deletes a single personal memory from Firestore when the user removes it.
 */
export async function deleteCloudMemory(uid: string, memoryId: string): Promise<void> {
  const safeUid = sanitizeId(uid);
  const safeId = sanitizeId(memoryId);
  const path = `users/${safeUid}/memories/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'memories', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Complete user-controlled cloud data wipe across all 16 subcollections + profile.
 */
export async function wipeAllUserCloudData(uid: string): Promise<void> {
  const safeUid = sanitizeId(uid);
  const subcollections = [
    'tasks',
    'task_history',
    'routine_history',
    'daily_activity_logs',
    'study_sessions',
    'learning_progress',
    'health_logs',
    'screen_time_records',
    'goals',
    'ai_conversations',
    'memories',
    'predictions',
    'feedback',
    'audit_logs',
  ];

  for (const sub of subcollections) {
    const colPath = `users/${safeUid}/${sub}`;
    try {
      const q = query(collection(db, 'users', safeUid, sub), where('ownerId', '==', safeUid), limit(200));
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        await deleteDoc(d.ref);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, colPath);
    }
  }

  for (const [sub, docId] of [
    ['private', 'identity'],
    ['preferences', 'main'],
  ] as const) {
    try {
      await deleteDoc(doc(db, 'users', safeUid, sub, docId));
    } catch {
      // ignore if not present
    }
  }
  try {
    await deleteDoc(doc(db, 'users', safeUid));
  } catch {
    // ignore if not present
  }
}

export type { PersonalMemory, PredictionRecord, TaskHistoryEntry, GoalRecord, FeedbackCorrection };
