import crypto from 'node:crypto';
import type http from 'node:http';
import type { Duplex } from 'node:stream';
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import { and, desc, eq } from 'drizzle-orm';
import type { Express } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { withUserDb } from '../src/db/index.ts';
import { voiceConversations } from '../src/db/schema.ts';
import type { VoiceConversationRecord, VoiceTranscriptEntry } from '../src/types/sonal.ts';
import {
  SESSION_COOKIE_NAME,
  isSameHostOrigin,
  parseCookies,
  recordSecurityAuditEvent,
  requireUserAuth,
  resolveSessionByRawToken,
  type AuthRequest,
} from './auth.ts';
import {
  GEMINI_LIVE_MODEL,
  LIVE_IDLE_TIMEOUT_MS,
  LIVE_MAX_SESSION_DURATION_MS,
  LiveVoiceSessionManager,
  SUPPORTED_LIVE_VOICES,
  buildSonalLiveSystemInstruction,
  type LiveSessionContextSnapshot,
} from './geminiLiveSessionManager.ts';
import {
  SONAL_LIVE_FUNCTION_DECLARATIONS,
  createPgLiveToolStore,
  executeLiveVoiceTool,
  todayIsoDate,
} from './geminiLiveTools.ts';

const MAX_CLIENT_MESSAGE_BYTES = 256 * 1024; // 256 KB guard per WS frame
const MAX_STORED_TRANSCRIPTS = 160;

const sessionManager = new LiveVoiceSessionManager();
const pgToolStore = createPgLiveToolStore();

function isGeminiLiveConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim().length > 10 && key !== 'MY_GEMINI_API_KEY');
}

function createLiveGenAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('Gemini Live API is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function safeSendWs(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore send errors on closing socket
    }
  }
}

async function buildUserLiveContext(userId: string, displayName: string, language: 'en-IN' | 'en-US' | 'hi-IN'): Promise<LiveSessionContextSnapshot> {
  const date = todayIsoDate();
  const [prefs, allTasks, todaySchedule, courses, topics] = await Promise.all([
    pgToolStore.getUserPreferences(userId),
    pgToolStore.listTasks(userId),
    pgToolStore.listSchedule(userId, date),
    pgToolStore.getCourses(userId),
    pgToolStore.getTopics(userId),
  ]);

  const pendingTasks = allTasks.filter((t) => t.status === 'pending' || t.status === 'active' || t.status === 'postponed');
  const overdueTasks = allTasks.filter((t) => {
    if (t.status === 'completed') return false;
    if (t.status === 'missed' || t.postponeCount > 0) return true;
    if (t.deadline && /^\d{4}-\d{2}-\d{2}/.test(t.deadline) && t.deadline.slice(0, 10) < date) return true;
    return false;
  });

  const activeCourse = courses.find((c) => c.status === 'active') || courses[0] || null;
  const activeTopic =
    (activeCourse?.lastTopicId ? topics.find((t) => t.id === activeCourse.lastTopicId) : null) ||
    topics.find((t) => t.status === 'in_progress') ||
    topics[0] ||
    null;

  const nextScheduleItem = todaySchedule.find((s) => s.status === 'active' || s.status === 'planned') || null;

  return {
    displayName: prefs.userName || displayName,
    studentGoal: prefs.studentGoal || 'Personal Growth',
    language,
    wakeUpTime: prefs.wakeUpTime,
    sleepTime: prefs.sleepTime,
    preferredStudyStart: prefs.preferredStudyStart,
    preferredStudyEnd: prefs.preferredStudyEnd,
    pendingTasksCount: pendingTasks.length,
    overdueTasksCount: overdueTasks.length,
    topPendingTasks: pendingTasks.slice(0, 6).map((t) => ({
      name: t.name,
      priority: t.priority,
      preferredStartTime: t.preferredStartTime,
      estimatedMinutes: t.estimatedMinutes,
      status: t.status,
    })),
    todayScheduleCount: todaySchedule.length,
    nextScheduleItem: nextScheduleItem
      ? { title: nextScheduleItem.title, startTime: nextScheduleItem.startTime, endTime: nextScheduleItem.endTime }
      : null,
    activeCourseTitle: activeCourse?.title ?? null,
    activeTopicTitle: activeTopic?.title ?? null,
    memories: prefs.memories.map((m) => `[${m.category}] ${m.title}: ${m.content}`),
    currentTimeLabel: new Date().toLocaleString('en-IN', {
      weekday: 'long',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}

function summarizeTranscripts(transcripts: VoiceTranscriptEntry[], toolCount: number): string {
  const userTurns = transcripts.filter((t) => t.role === 'user');
  if (userTurns.length > 0) {
    const first = userTurns[0].text.trim().slice(0, 90);
    return `${first}${userTurns[0].text.length > 90 ? '…' : ''}${toolCount > 0 ? ` · ${toolCount} action(s)` : ''}`;
  }
  const sonalTurn = transcripts.find((t) => t.role === 'sonal');
  if (sonalTurn) {
    return sonalTurn.text.trim().slice(0, 90);
  }
  return 'Sonal live voice session';
}

function mapConversationRow(row: typeof voiceConversations.$inferSelect): VoiceConversationRecord {
  return {
    id: row.id,
    voiceName: row.voiceName,
    language: row.language,
    status: (row.status === 'active' || row.status === 'error' ? row.status : 'ended') as VoiceConversationRecord['status'],
    turnCount: row.turnCount,
    toolCallsCount: row.toolCallsCount,
    durationSeconds: row.durationSeconds,
    summary: row.summary,
    transcripts: Array.isArray(row.transcriptsJson) ? (row.transcriptsJson as VoiceTranscriptEntry[]) : [],
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt ? row.endedAt.toISOString() : null,
  };
}

// ============================================================================
// 1. Authenticated REST Endpoints for Live Voice Tickets, Status & History
// ============================================================================

export function registerLiveVoiceRoutes(app: Express): void {
  // Never expose API keys or raw env names; return safe readiness + voice catalog
  app.get('/api/live-voice/status', requireUserAuth, (req: AuthRequest, res) => {
    const userId = req.authUser!.id;
    const rl = sessionManager.checkRateLimit(userId);
    res.json({
      configured: isGeminiLiveConfigured(),
      model: GEMINI_LIVE_MODEL,
      voices: SUPPORTED_LIVE_VOICES,
      hasActiveSession: sessionManager.hasActiveSession(userId),
      rateLimitRemaining: rl.remaining,
      idleTimeoutSeconds: Math.round(LIVE_IDLE_TIMEOUT_MS / 1000),
      maxDurationSeconds: Math.round(LIVE_MAX_SESSION_DURATION_MS / 1000),
    });
  });

  // Mint short-lived (60s), single-use WebSocket ticket bound to authenticated user
  app.post('/api/live-voice/session-ticket', requireUserAuth, (req: AuthRequest, res) => {
    if (!isGeminiLiveConfigured()) {
      res.status(503).json({
        error: 'Real-time voice service is not configured on the server yet. You can continue using Sonal text chat.',
      });
      return;
    }

    const { voiceName, language, saveTranscripts } = (req.body || {}) as {
      voiceName?: string;
      language?: string;
      saveTranscripts?: boolean;
    };

    const minted = sessionManager.mintTicket({
      userId: req.authUser!.id,
      displayName: req.authUser!.displayName,
      voiceName,
      language,
      saveTranscripts: saveTranscripts !== false,
    });

    if (!minted.ok) {
      if (minted.retryAfterSec) {
        res.setHeader('Retry-After', String(minted.retryAfterSec));
      }
      res.status(429).json({ error: minted.error });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ticket: minted.ticket.ticket,
      expiresAt: new Date(minted.ticket.expiresAt).toISOString(),
      voiceName: minted.ticket.voiceName,
      language: minted.ticket.language,
      saveTranscripts: minted.ticket.saveTranscripts,
      model: GEMINI_LIVE_MODEL,
      remainingQuota: minted.remainingQuota,
    });
  });

  // List authenticated user's saved voice conversations (RLS enforced)
  app.get('/api/live-voice/conversations', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const rows = await withUserDb(userId, async (tx) =>
        tx
          .select()
          .from(voiceConversations)
          .where(eq(voiceConversations.userId, userId))
          .orderBy(desc(voiceConversations.startedAt))
          .limit(30)
      );
      res.json({ conversations: rows.map(mapConversationRow) });
    } catch (err) {
      console.error('[SonalLiveVoice] Failed to fetch conversations:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: 'Could not load voice conversation history.' });
    }
  });

  // Delete a specific voice conversation owned by the authenticated user
  app.delete('/api/live-voice/conversations/:id', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json({ error: 'Conversation ID is required.' });
        return;
      }
      const deleted = await withUserDb(userId, async (tx) => {
        const existing = await tx
          .select({ id: voiceConversations.id })
          .from(voiceConversations)
          .where(and(eq(voiceConversations.userId, userId), eq(voiceConversations.id, id)))
          .limit(1);
        if (!existing[0]) return false;
        await tx
          .delete(voiceConversations)
          .where(and(eq(voiceConversations.userId, userId), eq(voiceConversations.id, id)));
        return true;
      });
      if (!deleted) {
        res.status(404).json({ error: 'Voice conversation not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('[SonalLiveVoice] Failed to delete conversation:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: 'Could not delete voice conversation.' });
    }
  });

  // Clear all saved voice conversations for the authenticated user
  app.delete('/api/live-voice/conversations', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      await withUserDb(userId, async (tx) => {
        await tx.delete(voiceConversations).where(eq(voiceConversations.userId, userId));
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('[SonalLiveVoice] Failed to clear conversations:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: 'Could not clear voice conversation history.' });
    }
  });
}

// ============================================================================
// 2. WebSocket Bridge (/api/live-voice/ws) <-> Gemini Live API (gemini-3.8-live)
// ============================================================================

function rejectHttpUpgrade(socket: Duplex, statusCode: number, message: string): void {
  try {
    socket.write(`HTTP/1.1 ${statusCode} ${message}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${message}`);
  } catch {
    // ignore socket write failures
  }
  socket.destroy();
}

export function setupLiveVoiceWebSocket(httpServer: http.Server, allowedOrigins: Set<string>): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_CLIENT_MESSAGE_BYTES });

  httpServer.on('upgrade', async (req, socket, head) => {
    let urlObj: URL;
    try {
      urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    } catch {
      return;
    }

    // Only intercept our dedicated Live Voice WebSocket path
    if (urlObj.pathname !== '/api/live-voice/ws') {
      return;
    }

    try {
      // 1. Validate same-host or explicitly allowed Origin (CSWSH protection)
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
      const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      if (origin && !isSameHostOrigin(origin, expectedHost) && !allowedOrigins.has(origin.toLowerCase())) {
        rejectHttpUpgrade(socket, 403, 'Forbidden Origin');
        return;
      }

      // 2. Authenticate HttpOnly session cookie
      const cookies = parseCookies(req.headers.cookie);
      const rawSessionToken = cookies[SESSION_COOKIE_NAME] || '';
      if (!rawSessionToken) {
        rejectHttpUpgrade(socket, 401, 'Unauthorized');
        return;
      }

      const resolved = await resolveSessionByRawToken(rawSessionToken);
      if (!resolved) {
        rejectHttpUpgrade(socket, 401, 'Unauthorized');
        return;
      }

      // 3. Validate & consume single-use ticket bound to this exact user
      const rawTicket = urlObj.searchParams.get('ticket') || '';
      const ticket = sessionManager.consumeTicket(rawTicket, resolved.user.id);
      if (!ticket) {
        rejectHttpUpgrade(socket, 401, 'Invalid or Expired Ticket');
        return;
      }

      if (!isGeminiLiveConfigured()) {
        rejectHttpUpgrade(socket, 503, 'Gemini Live Not Configured');
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        void handleLiveVoiceConnection(ws, {
          userId: resolved.user.id,
          email: resolved.user.email,
          displayName: resolved.user.displayName,
          voiceName: ticket.voiceName,
          language: ticket.language,
          saveTranscripts: ticket.saveTranscripts,
        });
      });
    } catch (err) {
      console.error('[SonalLiveVoice] Upgrade error:', err instanceof Error ? err.message : 'unknown');
      rejectHttpUpgrade(socket, 500, 'Internal Server Error');
    }
  });
}

async function handleLiveVoiceConnection(
  clientWs: WebSocket,
  params: {
    userId: string;
    email: string;
    displayName: string;
    voiceName: 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';
    language: 'en-IN' | 'en-US' | 'hi-IN';
    saveTranscripts: boolean;
  }
): Promise<void> {
  const sessionId = `vc_${crypto.randomUUID()}`;
  const startedAtMs = Date.now();
  let saveTranscripts = params.saveTranscripts;
  let closed = false;
  let turnCount = 0;
  let toolCallsCount = 0;
  let finalStatus: 'ended' | 'error' = 'ended';

  const transcripts: VoiceTranscriptEntry[] = [];
  let pendingUserText = '';
  let pendingSonalText = '';
  let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let maxDurationTimer: ReturnType<typeof setTimeout> | null = null;

  const pushTranscript = (role: VoiceTranscriptEntry['role'], rawText: string, toolName?: string) => {
    const text = rawText.trim();
    if (!text) return;
    if (transcripts.length >= MAX_STORED_TRANSCRIPTS) {
      transcripts.shift();
    }
    transcripts.push({
      id: `tr_${crypto.randomUUID().slice(0, 8)}`,
      role,
      text: text.slice(0, 1200),
      timestamp: new Date().toISOString(),
      ...(toolName ? { toolName } : {}),
    });
  };

  const flushPendingTranscripts = () => {
    if (pendingUserText.trim()) {
      pushTranscript('user', pendingUserText);
      pendingUserText = '';
      turnCount += 1;
    }
    if (pendingSonalText.trim()) {
      pushTranscript('sonal', pendingSonalText);
      pendingSonalText = '';
    }
  };

  const persistConversation = async () => {
    flushPendingTranscripts();
    const durationSeconds = Math.max(1, Math.round((Date.now() - startedAtMs) / 1000));
    if (!saveTranscripts) return;
    if (transcripts.length === 0 && toolCallsCount === 0) return;

    try {
      await withUserDb(params.userId, async (tx) => {
        await tx
          .insert(voiceConversations)
          .values({
            id: sessionId,
            userId: params.userId,
            voiceName: params.voiceName,
            language: params.language,
            status: finalStatus,
            turnCount,
            toolCallsCount,
            durationSeconds,
            summary: summarizeTranscripts(transcripts, toolCallsCount),
            transcriptsJson: transcripts,
            startedAt: new Date(startedAtMs),
            endedAt: new Date(),
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: voiceConversations.id,
            set: {
              status: finalStatus,
              turnCount,
              toolCallsCount,
              durationSeconds,
              summary: summarizeTranscripts(transcripts, toolCallsCount),
              transcriptsJson: transcripts,
              endedAt: new Date(),
              updatedAt: new Date(),
            },
          });
      });
    } catch (err) {
      console.error('[SonalLiveVoice] Could not persist conversation:', err instanceof Error ? err.message : 'unknown');
    }
  };

  const teardown = async (reason?: string, notifyClient = false) => {
    if (closed) return;
    closed = true;

    if (idleTimer) clearTimeout(idleTimer);
    if (maxDurationTimer) clearTimeout(maxDurationTimer);
    sessionManager.unregisterActiveSession(params.userId, sessionId);

    if (notifyClient && reason) {
      safeSendWs(clientWs, { type: 'session_closed', reason });
    }

    if (liveSession) {
      try {
        liveSession.close();
      } catch {
        // ignore
      }
      liveSession = null;
    }

    if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
      try {
        clientWs.close(1000, reason || 'Session ended');
      } catch {
        // ignore
      }
    }

    await persistConversation();
  };

  const resetIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      void teardown('Disconnected after 5 minutes of inactivity to protect session usage.', true);
    }, LIVE_IDLE_TIMEOUT_MS);
  };

  // Enforce single active session per user
  sessionManager.registerActiveSession({
    sessionId,
    userId: params.userId,
    startedAt: startedAtMs,
    close: (reason) => {
      void teardown(reason, true);
    },
  });

  maxDurationTimer = setTimeout(() => {
    void teardown('Reached the 30-minute continuous voice session limit. Reconnect anytime to continue.', true);
  }, LIVE_MAX_SESSION_DURATION_MS);
  resetIdleTimer();

  safeSendWs(clientWs, {
    type: 'status',
    state: 'connecting',
    sessionId,
    voiceName: params.voiceName,
    language: params.language,
    model: GEMINI_LIVE_MODEL,
  });

  try {
    const contextSnapshot = await buildUserLiveContext(params.userId, params.displayName, params.language);
    const systemInstruction = buildSonalLiveSystemInstruction(contextSnapshot);
    const ai = createLiveGenAiClient();

    const sessionPromise = ai.live.connect({
      model: GEMINI_LIVE_MODEL,
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: params.voiceName },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        tools: [{ functionDeclarations: SONAL_LIVE_FUNCTION_DECLARATIONS }],
        systemInstruction,
      },
      callbacks: {
        onopen: () => {
          if (closed) return;
          safeSendWs(clientWs, {
            type: 'ready',
            sessionId,
            voiceName: params.voiceName,
            language: params.language,
            model: GEMINI_LIVE_MODEL,
          });
        },
        onmessage: (message: LiveServerMessage) => {
          if (closed) return;
          resetIdleTimer();

          const content = message.serverContent;

          if (content?.interrupted) {
            flushPendingTranscripts();
            safeSendWs(clientWs, { type: 'interrupted' });
          }

          if (content?.inputTranscription?.text) {
            pendingUserText += content.inputTranscription.text;
            safeSendWs(clientWs, {
              type: 'input_transcript',
              text: content.inputTranscription.text,
              fullText: pendingUserText,
            });
          }

          if (content?.outputTranscription?.text) {
            // If user just finished speaking and Sonal starts responding, commit user turn cleanly
            if (pendingUserText.trim()) {
              pushTranscript('user', pendingUserText);
              pendingUserText = '';
              turnCount += 1;
            }
            pendingSonalText += content.outputTranscription.text;
            safeSendWs(clientWs, {
              type: 'output_transcript',
              text: content.outputTranscription.text,
              fullText: pendingSonalText,
            });
          }

          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              safeSendWs(clientWs, {
                type: 'audio',
                data: part.inlineData.data,
                mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
              });
            }
          }

          if (content?.turnComplete) {
            flushPendingTranscripts();
            safeSendWs(clientWs, { type: 'turn_complete', turnCount });
          }

          // Server-side secure function / tool calling
          const calls = message.toolCall?.functionCalls ?? [];
          if (calls.length > 0) {
            void (async () => {
              const responses: Array<{ id?: string; name?: string; response: Record<string, unknown> }> = [];
              let anyWorkspaceMutation = false;

              for (const call of calls) {
                const name = call.name || '';
                toolCallsCount += 1;
                safeSendWs(clientWs, {
                  type: 'tool_call',
                  status: 'running',
                  toolName: name,
                });

                const result = await executeLiveVoiceTool({
                  authenticatedUserId: params.userId,
                  toolName: name,
                  rawArgs: (call.args || {}) as Record<string, unknown>,
                  store: pgToolStore,
                });

                if (result.mutatedWorkspace) {
                  anyWorkspaceMutation = true;
                }

                pushTranscript('tool', result.summary, name);
                safeSendWs(clientWs, {
                  type: 'tool_call',
                  status: result.ok ? 'completed' : result.requiresConfirmation ? 'confirmation_required' : 'error',
                  toolName: name,
                  summary: result.summary,
                  mutatedWorkspace: result.mutatedWorkspace,
                });

                responses.push({
                  id: call.id,
                  name,
                  response: {
                    ok: result.ok,
                    summary: result.summary,
                    ...(result.requiresConfirmation ? { requiresConfirmation: true } : {}),
                    ...(result.data !== undefined ? { data: result.data } : {}),
                    ...(result.error ? { error: result.error } : {}),
                  },
                });
              }

              if (anyWorkspaceMutation) {
                safeSendWs(clientWs, { type: 'workspace_mutated' });
              }

              try {
                const activeSession = await sessionPromise;
                if (!closed) {
                  activeSession.sendToolResponse({ functionResponses: responses });
                }
              } catch (toolRespErr) {
                console.error(
                  '[SonalLiveVoice] Failed to send tool response:',
                  toolRespErr instanceof Error ? toolRespErr.message : 'unknown'
                );
              }
            })();
          }
        },
        onerror: (errEvent) => {
          finalStatus = 'error';
          const errMsg =
            errEvent && typeof errEvent === 'object' && 'message' in errEvent && typeof errEvent.message === 'string'
              ? errEvent.message
              : 'Live voice connection encountered an upstream error.';
          safeSendWs(clientWs, { type: 'error', error: errMsg });
        },
        onclose: () => {
          if (!closed) {
            void teardown('Gemini Live session closed.', true);
          }
        },
      },
    });

    liveSession = await sessionPromise;

    if (closed) {
      liveSession.close();
      liveSession = null;
      return;
    }

    // Trigger Sonal's warm opening greeting naturally once the live session is open
    try {
      liveSession.sendRealtimeInput({
        text: `The user ${params.displayName} just started a live voice conversation with you. Greet them warmly once using your opening greeting.`,
      });
    } catch {
      // Non-fatal if greeting trigger fails; user can still speak immediately
    }

    void recordSecurityAuditEvent({
      userId: params.userId,
      actorEmail: params.email,
      eventType: 'live_voice_session_started',
      outcome: 'success',
      details: { voiceName: params.voiceName, language: params.language, model: GEMINI_LIVE_MODEL },
    });

    clientWs.on('message', (rawData) => {
      if (closed) return;
      resetIdleTimer();

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawData.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const msgType = typeof parsed.type === 'string' ? parsed.type : '';
      if (msgType === 'audio' && typeof parsed.data === 'string' && parsed.data.length > 0) {
        void sessionPromise.then((s) => {
          if (!closed) {
            s.sendRealtimeInput({
              audio: { data: parsed.data as string, mimeType: 'audio/pcm;rate=16000' },
            });
          }
        });
      } else if (msgType === 'text' && typeof parsed.text === 'string' && parsed.text.trim()) {
        const cleanPrompt = parsed.text.trim().slice(0, 1500);
        pushTranscript('user', cleanPrompt);
        turnCount += 1;
        safeSendWs(clientWs, { type: 'input_transcript', text: cleanPrompt, fullText: cleanPrompt, final: true });
        void sessionPromise.then((s) => {
          if (!closed) {
            s.sendRealtimeInput({ text: cleanPrompt });
          }
        });
      } else if (msgType === 'update_consent' && typeof parsed.saveTranscripts === 'boolean') {
        saveTranscripts = parsed.saveTranscripts;
      } else if (msgType === 'end') {
        void teardown('Conversation ended by user.', true);
      } else if (msgType === 'ping') {
        safeSendWs(clientWs, { type: 'pong', ts: Date.now() });
      }
    });

    clientWs.on('close', () => {
      void teardown('Client disconnected.', false);
    });

    clientWs.on('error', () => {
      finalStatus = 'error';
      void teardown('WebSocket transport error.', false);
    });
  } catch (err) {
    finalStatus = 'error';
    const message = err instanceof Error ? err.message : 'Unable to establish Gemini Live voice session.';
    console.error('[SonalLiveVoice] Connection failed:', message);
    safeSendWs(clientWs, {
      type: 'error',
      error: message,
    });
    await teardown(message, false);
  }
}
