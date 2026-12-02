import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  History,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Send,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { useSonal } from '../context/SonalContext';
import { apiFetch } from '../lib/apiClient';
import type { LiveVoiceName, VoiceConversationRecord, VoiceTranscriptEntry } from '../types/sonal';
import { LiveAudioController } from '../utils/liveAudioEngine';
import { TcmdStarIcon } from './BrandMark';

export type LiveVoiceState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'interrupted'
  | 'reconnecting'
  | 'error'
  | 'disconnected';

interface LiveVoiceStatusPayload {
  configured: boolean;
  model: string;
  voices: Array<{ name: LiveVoiceName; label: string; tone: string }>;
  hasActiveSession: boolean;
  rateLimitRemaining: number;
  idleTimeoutSeconds: number;
  maxDurationSeconds: number;
}

interface SonalLiveVoiceProps {
  compact?: boolean;
  onSwitchToTextChat: () => void;
}

const DEFAULT_VOICES: Array<{ name: LiveVoiceName; label: string; tone: string }> = [
  { name: 'Zephyr', label: 'Zephyr', tone: 'Warm, bright & natural' },
  { name: 'Kore', label: 'Kore', tone: 'Calm, clear & reassuring' },
  { name: 'Puck', label: 'Puck', tone: 'Upbeat, friendly & energetic' },
  { name: 'Charon', label: 'Charon', tone: 'Deep, steady & mentor-like' },
  { name: 'Fenrir', label: 'Fenrir', tone: 'Confident, crisp & focused' },
];

const STATE_META: Record<
  LiveVoiceState,
  { label: string; sublabel: string; ringClass: string; badgeClass: string }
> = {
  idle: {
    label: 'Ready',
    sublabel: 'Tap Start Voice Conversation to speak naturally with Sonal',
    ringClass: 'border-[var(--theme-border-strong)]',
    badgeClass: 'bg-[var(--theme-surface-secondary)] text-[var(--theme-text-primary)] border-[var(--theme-border)]',
  },
  connecting: {
    label: 'Connecting',
    sublabel: 'Opening secure real-time channel to Sonal…',
    ringClass: 'border-[var(--theme-accent)] animate-pulse',
    badgeClass: 'bg-[var(--theme-accent-soft)] text-[var(--theme-accent-text)] border-[var(--theme-accent-border)]',
  },
  listening: {
    label: 'Listening',
    sublabel: 'Speak naturally — Sonal is listening continuously',
    ringClass: 'border-[var(--theme-accent)]',
    badgeClass: 'bg-[var(--theme-accent-soft)] text-[var(--theme-accent-text)] border-[var(--theme-accent-border)]',
  },
  processing: {
    label: 'Processing',
    sublabel: 'Sonal is checking your Tcmd.A workspace…',
    ringClass: 'border-[var(--theme-accent)] animate-pulse',
    badgeClass: 'bg-[var(--theme-accent-soft)] text-[var(--theme-accent-text)] border-[var(--theme-accent-border)]',
  },
  speaking: {
    label: 'Speaking',
    sublabel: 'Sonal is replying — speak anytime to interrupt naturally',
    ringClass: 'border-[var(--theme-accent)]',
    badgeClass: 'bg-[var(--theme-accent-soft)] text-[var(--theme-accent-text)] border-[var(--theme-accent-border)]',
  },
  interrupted: {
    label: 'Interrupted',
    sublabel: 'Paused response — listening to you',
    ringClass: 'border-amber-500/70',
    badgeClass: 'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-400/45',
  },
  reconnecting: {
    label: 'Reconnecting',
    sublabel: 'Restoring real-time audio stream…',
    ringClass: 'border-amber-500/60 animate-pulse',
    badgeClass: 'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-400/45',
  },
  error: {
    label: 'Error',
    sublabel: 'Could not keep voice stream active',
    ringClass: 'border-rose-500/70',
    badgeClass: 'bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-200 border-rose-300 dark:border-rose-400/50',
  },
  disconnected: {
    label: 'Disconnected',
    sublabel: 'Voice session ended cleanly. Reconnect anytime.',
    ringClass: 'border-[var(--theme-border-strong)]',
    badgeClass: 'bg-[var(--theme-surface-secondary)] text-[var(--theme-text-secondary)] border-[var(--theme-border)]',
  },
};

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const SonalLiveVoice: React.FC<SonalLiveVoiceProps> = ({ compact = false, onSwitchToTextChat }) => {
  const {
    state,
    updateSettings,
    updatePrivacyConsents,
    refreshWorkspaceFromServer,
    showToast,
  } = useSonal();

  const assistantName = state.settings.assistantName || 'Sonal';
  const voiceName: LiveVoiceName = state.settings.liveVoiceName || 'Zephyr';
  const language = state.settings.language || 'en-IN';
  const autoListen = state.settings.liveAutoListen !== false;
  const saveTranscripts = state.settings.liveSaveTranscripts !== false && state.privacyConsents.consentVoiceHistory;
  const outputVolume = typeof state.settings.liveOutputVolume === 'number' ? state.settings.liveOutputVolume : 0.9;
  const playbackRate = typeof state.settings.voiceRate === 'number' ? state.settings.voiceRate : 1.0;
  const inputDeviceId = state.settings.liveInputDeviceId || '';
  const voiceOutputEnabled = state.settings.voiceEnabled;

  const [voiceState, setVoiceState] = useState<LiveVoiceState>('idle');
  const [muted, setMuted] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [activeToolLabel, setActiveToolLabel] = useState<string | null>(null);
  const [liveUserCaption, setLiveUserCaption] = useState('');
  const [liveSonalCaption, setLiveSonalCaption] = useState('');
  const [sessionTranscripts, setSessionTranscripts] = useState<VoiceTranscriptEntry[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [quickText, setQuickText] = useState('');

  const [sidePanel, setSidePanel] = useState<'none' | 'settings' | 'history'>('none');
  const [serverStatus, setServerStatus] = useState<LiveVoiceStatusPayload | null>(null);
  const [micDevices, setMicDevices] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [historyList, setHistoryList] = useState<VoiceConversationRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);

  // Refs to prevent stale closures inside WebSocket and Audio callbacks
  const wsRef = useRef<WebSocket | null>(null);
  const audioRef = useRef<LiveAudioController | null>(null);
  const voiceStateRef = useRef<LiveVoiceState>('idle');
  const manualDisconnectRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const timerIntervalRef = useRef<number | null>(null);
  const captionEndRef = useRef<HTMLDivElement | null>(null);
  const voiceOutputEnabledRef = useRef(voiceOutputEnabled);
  const outputVolumeRef = useRef(outputVolume);
  const playbackRateRef = useRef(playbackRate);
  const mutedRef = useRef(muted);

  useEffect(() => {
    voiceStateRef.current = voiceState;
  }, [voiceState]);

  useEffect(() => {
    voiceOutputEnabledRef.current = voiceOutputEnabled;
    audioRef.current?.setVolume(voiceOutputEnabled ? outputVolume : 0);
  }, [voiceOutputEnabled, outputVolume]);

  useEffect(() => {
    outputVolumeRef.current = outputVolume;
    if (voiceOutputEnabledRef.current) {
      audioRef.current?.setVolume(outputVolume);
    }
  }, [outputVolume]);

  useEffect(() => {
    playbackRateRef.current = playbackRate;
    audioRef.current?.setPlaybackRate(playbackRate);
  }, [playbackRate]);

  useEffect(() => {
    mutedRef.current = muted;
    audioRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    captionEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [sessionTranscripts.length, liveUserCaption, liveSonalCaption]);

  const fetchServerStatus = useCallback(async () => {
    try {
      const res = await apiFetch('/api/live-voice/status');
      if (res.ok) {
        const data = (await res.json()) as LiveVoiceStatusPayload;
        setServerStatus(data);
      }
    } catch {
      // ignore offline status fetch
    }
  }, []);

  const fetchConversationHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await apiFetch('/api/live-voice/conversations');
      if (res.ok) {
        const data = (await res.json()) as { conversations?: VoiceConversationRecord[] };
        setHistoryList(Array.isArray(data.conversations) ? data.conversations : []);
      }
    } catch {
      // ignore offline error
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const refreshMicDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${idx + 1}`,
        }));
      setMicDevices(inputs);
    } catch {
      // ignore permission-restricted enumerateDevices
    }
  }, []);

  useEffect(() => {
    void fetchServerStatus();
    void fetchConversationHistory();
    void refreshMicDevices();
  }, [fetchConversationHistory, fetchServerStatus, refreshMicDevices]);

  const cleanupResources = useCallback(async () => {
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (timerIntervalRef.current) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }

    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'end' }));
        } catch {
          // ignore
        }
      }
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        try {
          ws.close(1000, 'Client cleanup');
        } catch {
          // ignore
        }
      }
    }

    const controller = audioRef.current;
    audioRef.current = null;
    if (controller) {
      await controller.stop();
    }
    setAudioLevel(0);
    setActiveToolLabel(null);
  }, []);

  // Guaranteed cleanup on unmount
  useEffect(() => {
    return () => {
      manualDisconnectRef.current = true;
      void cleanupResources();
    };
  }, [cleanupResources]);

  const startVoiceSession = useCallback(
    async (isReconnect = false) => {
      if (voiceStateRef.current === 'connecting' || voiceStateRef.current === 'listening' || voiceStateRef.current === 'speaking') {
        return;
      }

      manualDisconnectRef.current = false;
      setErrorDetail(null);
      setStatusMessage(null);
      setActiveToolLabel(null);
      setVoiceState(isReconnect ? 'reconnecting' : 'connecting');

      if (!isReconnect) {
        reconnectAttemptsRef.current = 0;
        setSessionTranscripts([]);
        setLiveUserCaption('');
        setLiveSonalCaption('');
        setElapsedSeconds(0);
      }

      try {
        // 1. Mint authenticated single-use WebSocket ticket from server
        const ticketRes = await apiFetch('/api/live-voice/session-ticket', {
          method: 'POST',
          body: JSON.stringify({
            voiceName,
            language,
            saveTranscripts,
          }),
        });
        const ticketData = (await ticketRes.json()) as {
          ticket?: string;
          error?: string;
        };

        if (!ticketRes.ok || !ticketData.ticket) {
          throw new Error(ticketData.error || `Could not authorize voice session (HTTP ${ticketRes.status}).`);
        }

        // 2. Request microphone permission & initialize 16kHz/24kHz Web Audio engine
        const startMuted = !autoListen;
        setMuted(startMuted);
        mutedRef.current = startMuted;

        const audioController = new LiveAudioController({
          onMicPcmBase64: (base64Pcm16k, level) => {
            if (voiceStateRef.current === 'listening' || voiceStateRef.current === 'interrupted') {
              setAudioLevel(level);
            }
            const socket = wsRef.current;
            if (base64Pcm16k && socket && socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify({ type: 'audio', data: base64Pcm16k }));
            }
          },
          onPlaybackStart: () => {
            setVoiceState('speaking');
          },
          onPlaybackIdle: () => {
            if (voiceStateRef.current === 'speaking') {
              setVoiceState('listening');
            }
          },
          onPlaybackLevel: (level) => {
            if (voiceStateRef.current === 'speaking') {
              setAudioLevel(level);
            }
          },
        });

        try {
          await audioController.start({
            deviceId: inputDeviceId || undefined,
            volume: voiceOutputEnabledRef.current ? outputVolumeRef.current : 0,
            playbackRate: playbackRateRef.current,
            muted: startMuted,
          });
          audioRef.current = audioController;
          void refreshMicDevices();
        } catch (micErr) {
          const micMsg =
            micErr instanceof Error && micErr.name === 'NotAllowedError'
              ? 'Microphone access was denied. Allow microphone permissions in your browser settings, or switch to Sonal text chat.'
              : micErr instanceof Error && micErr.name === 'NotFoundError'
                ? 'No microphone device was detected. Connect a microphone or switch to Sonal text chat.'
                : micErr instanceof Error
                  ? micErr.message
                  : 'Unable to access microphone.';
          throw new Error(micMsg);
        }

        // 3. Open authenticated WebSocket bridge to server (/api/live-voice/ws)
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/api/live-voice/ws?ticket=${encodeURIComponent(ticketData.ticket)}`;
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        let localUserBuffer = '';
        let localSonalBuffer = '';

        ws.onopen = () => {
          reconnectAttemptsRef.current = 0;
          if (timerIntervalRef.current) window.clearInterval(timerIntervalRef.current);
          timerIntervalRef.current = window.setInterval(() => {
            setElapsedSeconds((prev) => prev + 1);
          }, 1000);
        };

        ws.onmessage = (event) => {
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(String(event.data)) as Record<string, unknown>;
          } catch {
            return;
          }

          const type = String(msg.type || '');

          if (type === 'ready') {
            setVoiceState('listening');
            setStatusMessage(`Connected to ${assistantName} (${voiceName} · Gemini Live)`);
            return;
          }

          if (type === 'audio' && typeof msg.data === 'string') {
            if (voiceOutputEnabledRef.current) {
              audioRef.current?.enqueueOutputPcm24k(msg.data);
            }
            return;
          }

          if (type === 'interrupted') {
            audioRef.current?.interruptPlayback();
            if (localSonalBuffer.trim()) {
              const committed = localSonalBuffer.trim();
              localSonalBuffer = '';
              setLiveSonalCaption('');
              setSessionTranscripts((prev) => [
                ...prev,
                { id: `s-${Date.now()}`, role: 'sonal', text: committed, timestamp: new Date().toISOString() },
              ]);
            }
            setVoiceState('interrupted');
            window.setTimeout(() => {
              if (voiceStateRef.current === 'interrupted') {
                setVoiceState('listening');
              }
            }, 900);
            return;
          }

          if (type === 'input_transcript') {
            const full = typeof msg.fullText === 'string' ? msg.fullText : String(msg.text || '');
            localUserBuffer = full;
            setLiveUserCaption(full);
            if (msg.final === true && full.trim()) {
              localUserBuffer = '';
              setLiveUserCaption('');
              setSessionTranscripts((prev) => [
                ...prev,
                { id: `u-${Date.now()}`, role: 'user', text: full.trim(), timestamp: new Date().toISOString() },
              ]);
            }
            return;
          }

          if (type === 'output_transcript') {
            if (localUserBuffer.trim()) {
              const committedUser = localUserBuffer.trim();
              localUserBuffer = '';
              setLiveUserCaption('');
              setSessionTranscripts((prev) => [
                ...prev,
                { id: `u-${Date.now()}`, role: 'user', text: committedUser, timestamp: new Date().toISOString() },
              ]);
            }
            const full = typeof msg.fullText === 'string' ? msg.fullText : String(msg.text || '');
            localSonalBuffer = full;
            setLiveSonalCaption(full);
            return;
          }

          if (type === 'turn_complete') {
            if (localUserBuffer.trim()) {
              const committedUser = localUserBuffer.trim();
              localUserBuffer = '';
              setLiveUserCaption('');
              setSessionTranscripts((prev) => [
                ...prev,
                { id: `u-${Date.now()}`, role: 'user', text: committedUser, timestamp: new Date().toISOString() },
              ]);
            }
            if (localSonalBuffer.trim()) {
              const committedSonal = localSonalBuffer.trim();
              localSonalBuffer = '';
              setLiveSonalCaption('');
              setSessionTranscripts((prev) => [
                ...prev,
                { id: `s-${Date.now()}`, role: 'sonal', text: committedSonal, timestamp: new Date().toISOString() },
              ]);
            }
            setActiveToolLabel(null);
            if (voiceStateRef.current === 'processing') {
              setVoiceState('listening');
            }
            return;
          }

          if (type === 'tool_call') {
            const toolName = String(msg.toolName || 'workspace_action');
            const toolStatus = String(msg.status || '');
            if (toolStatus === 'running') {
              setVoiceState('processing');
              setActiveToolLabel(toolName.replace(/_/g, ' '));
            } else {
              const summary = String(msg.summary || toolName);
              setActiveToolLabel(null);
              setSessionTranscripts((prev) => [
                ...prev,
                {
                  id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  role: 'tool',
                  text: summary,
                  toolName,
                  timestamp: new Date().toISOString(),
                },
              ]);
              if (voiceStateRef.current === 'processing') {
                setVoiceState('listening');
              }
            }
            return;
          }

          if (type === 'workspace_mutated') {
            void refreshWorkspaceFromServer();
            showToast(`${assistantName} updated your Tcmd.A workspace.`);
            return;
          }

          if (type === 'error') {
            const errText = String(msg.error || 'Real-time voice stream encountered an error.');
            setErrorDetail(errText);
            setVoiceState('error');
            return;
          }

          if (type === 'session_closed') {
            const reason = String(msg.reason || 'Voice session ended.');
            setStatusMessage(reason);
            manualDisconnectRef.current = true;
            void cleanupResources().then(() => {
              setVoiceState('disconnected');
              void fetchConversationHistory();
            });
          }
        };

        ws.onerror = () => {
          if (!manualDisconnectRef.current) {
            setErrorDetail('Network error communicating with the Sonal Live Voice bridge.');
          }
        };

        ws.onclose = (closeEvent) => {
          if (wsRef.current === ws) {
            wsRef.current = null;
          }
          void audioRef.current?.stop();
          audioRef.current = null;
          if (timerIntervalRef.current) {
            window.clearInterval(timerIntervalRef.current);
            timerIntervalRef.current = null;
          }

          if (manualDisconnectRef.current) {
            setVoiceState('disconnected');
            void fetchConversationHistory();
            return;
          }

          // Bounded automatic reconnect (max 3 retries with exponential backoff) for unexpected drops
          if (closeEvent.code !== 1000 && reconnectAttemptsRef.current < 3) {
            const attempt = reconnectAttemptsRef.current + 1;
            reconnectAttemptsRef.current = attempt;
            const delayMs = attempt * 1500;
            setVoiceState('reconnecting');
            setStatusMessage(`Connection interrupted. Reconnecting (attempt ${attempt}/3)…`);
            reconnectTimerRef.current = window.setTimeout(() => {
              void startVoiceSession(true);
            }, delayMs);
            return;
          }

          setVoiceState((prev) => (prev === 'error' ? 'error' : 'disconnected'));
          void fetchConversationHistory();
        };
      } catch (err) {
        await cleanupResources();
        const message = err instanceof Error ? err.message : 'Unable to start live voice conversation.';
        setErrorDetail(message);
        setVoiceState('error');
      }
    },
    [
      assistantName,
      autoListen,
      cleanupResources,
      fetchConversationHistory,
      inputDeviceId,
      language,
      refreshMicDevices,
      refreshWorkspaceFromServer,
      saveTranscripts,
      showToast,
      voiceName,
    ]
  );

  const handleEndSession = useCallback(async () => {
    manualDisconnectRef.current = true;
    setStatusMessage('Conversation ended cleanly.');
    await cleanupResources();
    setVoiceState('disconnected');
    void fetchConversationHistory();
  }, [cleanupResources, fetchConversationHistory]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      mutedRef.current = next;
      audioRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleInterruptNow = useCallback(() => {
    audioRef.current?.interruptPlayback();
    if (voiceStateRef.current === 'speaking') {
      setVoiceState('interrupted');
      window.setTimeout(() => {
        if (voiceStateRef.current === 'interrupted') {
          setVoiceState('listening');
        }
      }, 700);
    }
  }, []);

  const handleSendLiveText = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = quickText.trim();
      const socket = wsRef.current;
      if (!trimmed || !socket || socket.readyState !== WebSocket.OPEN) return;
      socket.send(JSON.stringify({ type: 'text', text: trimmed }));
      setQuickText('');
      setVoiceState('processing');
    },
    [quickText]
  );

  const handleDeleteConversation = useCallback(
    async (id: string) => {
      try {
        const res = await apiFetch(`/api/live-voice/conversations/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        if (res.ok) {
          setHistoryList((prev) => prev.filter((item) => item.id !== id));
          if (expandedHistoryId === id) setExpandedHistoryId(null);
          showToast('Deleted voice conversation record.');
        }
      } catch {
        showToast('Could not delete conversation right now.');
      }
    },
    [expandedHistoryId, showToast]
  );

  const handleClearAllHistory = useCallback(async () => {
    try {
      const res = await apiFetch('/api/live-voice/conversations', { method: 'DELETE' });
      if (res.ok) {
        setHistoryList([]);
        setExpandedHistoryId(null);
        showToast('Cleared all saved voice conversations.');
      }
    } catch {
      showToast('Could not clear voice history.');
    }
  }, [showToast]);

  const isConnected =
    voiceState === 'listening' ||
    voiceState === 'processing' ||
    voiceState === 'speaking' ||
    voiceState === 'interrupted';

  const isBusyConnecting = voiceState === 'connecting' || voiceState === 'reconnecting';
  const meta = STATE_META[voiceState];
  const voicesCatalog = serverStatus?.voices?.length ? serverStatus.voices : DEFAULT_VOICES;

  const orbScale = useMemo(() => {
    if (voiceState === 'speaking' || voiceState === 'listening') {
      return 1 + Math.min(0.24, audioLevel * 0.28);
    }
    return 1;
  }, [audioLevel, voiceState]);

  return (
    <div
      data-testid="sonal-live-voice"
      data-voice-state={voiceState}
      className="flex flex-col h-full bg-[var(--theme-surface)] text-[var(--theme-text-primary)] overflow-hidden"
    >
      {/* Top Status & Quick Action Bar */}
      <div className="px-4 sm:px-5 py-3 border-b border-[var(--theme-border)] bg-[var(--theme-surface-secondary)] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${meta.badgeClass}`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                voiceState === 'speaking'
                  ? 'bg-[var(--theme-accent)] animate-pulse'
                  : voiceState === 'listening'
                    ? 'bg-emerald-500 animate-pulse'
                    : voiceState === 'error'
                      ? 'bg-rose-500'
                      : voiceState === 'connecting' || voiceState === 'reconnecting'
                        ? 'bg-amber-500 animate-pulse'
                        : 'bg-[var(--theme-text-muted)]'
              }`}
            />
            <span>{meta.label}</span>
          </span>

          <span className="text-xs text-[var(--theme-text-muted)] font-mono tabular-nums">
            {isConnected || elapsedSeconds > 0 ? formatDuration(elapsedSeconds) : voiceName}
          </span>

          {activeToolLabel && (
            <span className="hidden sm:inline-flex items-center gap-1 text-xs text-[var(--theme-accent-text)] bg-[var(--theme-accent-soft)] border border-[var(--theme-accent-border)] px-2 py-0.5 rounded-md capitalize">
              <Wrench className="w-3 h-3" />
              <span>{activeToolLabel}…</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            aria-label="Open voice settings"
            aria-pressed={sidePanel === 'settings'}
            onClick={() => setSidePanel((p) => (p === 'settings' ? 'none' : 'settings'))}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              sidePanel === 'settings'
                ? 'bg-[var(--theme-accent-soft)] border-[var(--theme-accent)] text-[var(--theme-accent-text)]'
                : 'border-[var(--theme-border)] bg-[var(--theme-surface)] text-[var(--theme-text-secondary)] hover:bg-[var(--theme-surface-hover)] hover:text-[var(--theme-text-primary)]'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Voice Settings</span>
          </button>

          <button
            type="button"
            aria-label="Open voice conversation history"
            aria-pressed={sidePanel === 'history'}
            onClick={() => {
              const next = sidePanel === 'history' ? 'none' : 'history';
              setSidePanel(next);
              if (next === 'history') void fetchConversationHistory();
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              sidePanel === 'history'
                ? 'bg-[var(--theme-accent-soft)] border-[var(--theme-accent)] text-[var(--theme-accent-text)]'
                : 'border-[var(--theme-border)] bg-[var(--theme-surface)] text-[var(--theme-text-secondary)] hover:bg-[var(--theme-surface-hover)] hover:text-[var(--theme-text-primary)]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">History ({historyList.length})</span>
          </button>

          <button
            type="button"
            onClick={onSwitchToTextChat}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--theme-border)] bg-[var(--theme-surface)] text-[var(--theme-text-secondary)] hover:bg-[var(--theme-surface-hover)] hover:text-[var(--theme-text-primary)] transition-colors cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Text Chat</span>
          </button>
        </div>
      </div>

      {/* Main Responsive Workspace (Stage + Optional Settings/History Drawer) */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden">
        {/* Primary Voice Stage */}
        <div
          className="flex-1 flex flex-col min-h-0 lg:overflow-hidden"
          style={{ background: 'var(--theme-hero-bg)' }}
        >
          {/* Animated Sonal Round Emblem Visualizer */}
          <div className={`flex flex-col items-center justify-center text-center px-4 ${compact ? 'py-5' : 'py-5 sm:py-8'} shrink-0`}>
            <div className="relative flex items-center justify-center">
              {/* Outer reactive wave ring */}
              <div
                aria-hidden="true"
                style={{ transform: `scale(${orbScale})` }}
                className={`w-32 h-32 sm:w-44 sm:h-44 rounded-full border-2 transition-transform duration-150 flex items-center justify-center ${meta.ringClass} bg-[var(--theme-accent-soft)]`}
              >
                <div className="w-24 h-24 sm:w-32 sm:h-32 rounded-full flex items-center justify-center">
                  <TcmdStarIcon
                    variant="adaptive"
                    round
                    glow
                    className={`w-22 h-22 sm:w-28 sm:h-28 transition-transform duration-200 ${
                      voiceState === 'speaking' ? 'scale-105' : voiceState === 'connecting' ? 'animate-spin' : ''
                    }`}
                  />
                </div>
              </div>
            </div>

            <h3 className="mt-4 font-display font-bold text-lg sm:text-xl text-[var(--theme-text-primary)] tracking-tight">
              {assistantName} Live Voice
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-[var(--theme-text-secondary)] max-w-md">
              {statusMessage || meta.sublabel}
            </p>

            {/* Primary Call Controls */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {!isConnected && !isBusyConnecting ? (
                <button
                  type="button"
                  onClick={() => void startVoiceSession(false)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] text-[var(--theme-button-text)] font-semibold text-sm shadow-sm transition-colors cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
                  <span>{voiceState === 'disconnected' || voiceState === 'error' ? 'Reconnect Voice' : 'Start Voice Conversation'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
                    onClick={handleToggleMute}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition-colors cursor-pointer ${
                      muted
                        ? 'bg-amber-50 dark:bg-amber-500/20 border-amber-300 dark:border-amber-400/50 text-amber-800 dark:text-amber-100 hover:bg-amber-100 dark:hover:bg-amber-500/30'
                        : 'bg-[var(--theme-surface)] border-[var(--theme-border)] text-[var(--theme-text-primary)] hover:bg-[var(--theme-surface-hover)]'
                    }`}
                  >
                    {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-[var(--theme-accent-text)]" />}
                    <span>{muted ? 'Unmute Mic' : 'Mute Mic'}</span>
                  </button>

                  {voiceState === 'speaking' && (
                    <button
                      type="button"
                      aria-label="Interrupt Sonal"
                      onClick={handleInterruptNow}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-[var(--theme-accent-border)] bg-[var(--theme-accent-soft)] hover:bg-[var(--theme-surface-hover)] text-[var(--theme-accent-text)] transition-colors cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>Interrupt</span>
                    </button>
                  )}

                  <button
                    type="button"
                    aria-label="End voice conversation"
                    onClick={() => void handleEndSession()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <PhoneOff className="w-4 h-4" />
                    <span>End</span>
                  </button>
                </>
              )}

              {(voiceState === 'error' || voiceState === 'disconnected') && (
                <button
                  type="button"
                  onClick={() => void startVoiceSession(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-surface)] hover:bg-[var(--theme-surface-hover)] text-[var(--theme-text-primary)] text-sm font-medium transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Retry</span>
                </button>
              )}
            </div>

            {/* Live Audio Level Bars */}
            {isConnected && (
              <div className="mt-4 flex items-center justify-center gap-1 h-5" aria-hidden="true">
                {[0.35, 0.7, 1, 0.8, 0.55, 0.9, 0.4].map((weight, idx) => {
                  const pct = Math.max(18, Math.min(100, Math.round((muted && voiceState !== 'speaking' ? 0.08 : Math.max(0.12, audioLevel)) * 100 * weight)));
                  return (
                    <span
                      key={idx}
                      style={{ height: `${pct}%` }}
                      className={`w-1 rounded-full transition-all duration-100 ${
                        voiceState === 'speaking'
                          ? 'bg-[var(--theme-accent)]'
                          : muted
                            ? 'bg-[var(--theme-border-strong)]'
                            : 'bg-[var(--theme-accent-secondary)]'
                      }`}
                    />
                  );
                })}
              </div>
            )}

            {/* Honest Error / Configuration Banner */}
            {(errorDetail || (serverStatus && !serverStatus.configured)) && (
              <div
                role="alert"
                className="mt-4 max-w-lg w-full rounded-xl border border-rose-200 dark:border-rose-400/40 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-left text-xs text-rose-800 dark:text-rose-100 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-300 shrink-0 mt-0.5" />
                <div className="flex-1 space-y-1.5">
                  <p>
                    {errorDetail ||
                      'Real-time voice service is not yet configured on the server. You can continue using Sonal text chat right away.'}
                  </p>
                  <button
                    type="button"
                    onClick={onSwitchToTextChat}
                    className="inline-flex items-center gap-1 text-[var(--theme-accent-text)] hover:underline font-medium cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Continue with Sonal text chat instead</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Live Captions & Turn Transcript Feed */}
          <div className="flex-1 min-h-0 border-t border-[var(--theme-border)] bg-[var(--theme-surface)] flex flex-col">
            <div className="px-4 py-2 border-b border-[var(--theme-border)] flex items-center justify-between text-[11px] text-[var(--theme-text-muted)]">
              <span className="font-semibold uppercase tracking-wider text-[var(--theme-accent-text)]">
                Live Captions &amp; Actions
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--theme-success)]" />
                <span>{saveTranscripts ? 'Saving transcripts (no raw audio)' : 'Private ephemeral mode'}</span>
              </span>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
              {sessionTranscripts.length === 0 && !liveUserCaption && !liveSonalCaption ? (
                <div className="py-5 text-center space-y-2">
                  <p className="text-xs text-[var(--theme-text-secondary)]">
                    Ask {assistantName} naturally in English, Hindi, or Hinglish:
                  </p>
                  <div className="flex flex-wrap justify-center gap-1.5 max-w-lg mx-auto">
                    {[
                      '"What are my pending tasks?"',
                      '"Create a task for DSA revision at 5 PM"',
                      '"What is on my schedule today?"',
                      '"Remind me to drink water at 4 PM"',
                    ].map((sample) => (
                      <span
                        key={sample}
                        className="px-2.5 py-1 rounded-lg bg-[var(--theme-surface-secondary)] border border-[var(--theme-border)] text-[11px] text-[var(--theme-text-secondary)]"
                      >
                        {sample}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {sessionTranscripts.map((entry) => (
                    <div
                      key={entry.id}
                      className={`flex flex-col ${
                        entry.role === 'user' ? 'items-end' : entry.role === 'tool' ? 'items-center' : 'items-start'
                      }`}
                    >
                      {entry.role === 'tool' ? (
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-400/30 text-xs text-emerald-800 dark:text-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{entry.text}</span>
                        </div>
                      ) : (
                        <div
                          className={`max-w-[86%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed ${
                            entry.role === 'user'
                              ? 'bg-[var(--theme-accent-soft)] border border-[var(--theme-accent-border)] text-[var(--theme-text-primary)]'
                              : 'bg-[var(--theme-surface-secondary)] border border-[var(--theme-border)] text-[var(--theme-text-primary)]'
                          }`}
                        >
                          <span className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--theme-accent-text)] mb-0.5">
                            {entry.role === 'user' ? 'You' : assistantName}
                          </span>
                          {entry.text}
                        </div>
                      )}
                    </div>
                  ))}

                  {liveUserCaption && (
                    <div className="flex justify-end">
                      <div className="max-w-[86%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm bg-[var(--theme-accent-soft)] border border-[var(--theme-accent-border)] text-[var(--theme-text-primary)] italic">
                        <span className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--theme-accent-text)] not-italic mb-0.5">
                          You (speaking…)
                        </span>
                        {liveUserCaption}
                      </div>
                    </div>
                  )}

                  {liveSonalCaption && (
                    <div className="flex justify-start">
                      <div className="max-w-[86%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm bg-[var(--theme-surface-secondary)] border border-[var(--theme-accent-border)] text-[var(--theme-text-primary)]">
                        <span className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--theme-accent-text)] mb-0.5">
                          {assistantName} (live…)
                        </span>
                        {liveSonalCaption}
                      </div>
                    </div>
                  )}
                </>
              )}
              <div ref={captionEndRef} />
            </div>

            {/* Optional inline typed input while live session is open */}
            {isConnected && (
              <form
                onSubmit={handleSendLiveText}
                className="px-4 py-2.5 border-t border-[var(--theme-border)] flex items-center gap-2 bg-[var(--theme-surface-secondary)]"
              >
                <input
                  type="text"
                  aria-label="Send a typed message to Sonal Live Voice"
                  value={quickText}
                  onChange={(e) => setQuickText(e.target.value)}
                  placeholder={`Or type a quick message to ${assistantName} during this call…`}
                  className="flex-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-input-bg)] px-3 py-1.5 text-xs text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--theme-focus-ring)]"
                />
                <button
                  type="submit"
                  disabled={!quickText.trim()}
                  aria-label="Send live text message"
                  className="p-2 rounded-lg bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] disabled:opacity-40 text-[var(--theme-button-text)] transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Collapsible Voice Settings OR Conversation History Panel */}
        {sidePanel !== 'none' && (
          <aside
            aria-label={sidePanel === 'settings' ? 'Voice settings panel' : 'Voice conversation history panel'}
            className="w-full lg:w-80 xl:w-96 border-t lg:border-t-0 lg:border-l border-[var(--theme-border)] bg-[var(--theme-surface-secondary)] flex flex-col max-h-[45%] lg:max-h-full overflow-hidden shrink-0"
          >
            <div className="px-4 py-3 border-b border-[var(--theme-border)] flex items-center justify-between">
              <h4 className="font-display font-semibold text-sm text-[var(--theme-text-primary)] flex items-center gap-2">
                {sidePanel === 'settings' ? (
                  <>
                    <SlidersHorizontal className="w-4 h-4 text-[var(--theme-accent-text)]" />
                    <span>Voice Settings</span>
                  </>
                ) : (
                  <>
                    <History className="w-4 h-4 text-[var(--theme-accent-text)]" />
                    <span>Saved Voice Sessions</span>
                  </>
                )}
              </h4>
              <button
                type="button"
                aria-label="Close panel"
                onClick={() => setSidePanel('none')}
                className="p-1 rounded-lg text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-surface-hover)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sidePanel === 'settings' ? (
              <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
                {/* Preferred Voice */}
                <div className="space-y-1.5">
                  <label htmlFor="live-voice-select" className="block font-medium text-[var(--theme-text-primary)]">
                    Sonal Voice
                  </label>
                  <select
                    id="live-voice-select"
                    value={voiceName}
                    onChange={(e) => updateSettings({ liveVoiceName: e.target.value as LiveVoiceName })}
                    className="w-full rounded-lg border border-[var(--theme-border)] bg-[var(--theme-input-bg)] px-3 py-2 text-xs text-[var(--theme-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--theme-focus-ring)]"
                  >
                    {voicesCatalog.map((v) => (
                      <option key={v.name} value={v.name}>
                        {v.label} — {v.tone}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-[var(--theme-text-muted)]">
                    Applies immediately on your next voice session connection.
                  </p>
                </div>

                {/* Language Preference */}
                <div className="space-y-1.5">
                  <label htmlFor="live-lang-select" className="block font-medium text-[var(--theme-text-primary)]">
                    Language Preference
                  </label>
                  <select
                    id="live-lang-select"
                    value={language}
                    onChange={(e) => updateSettings({ language: e.target.value as 'en-IN' | 'en-US' | 'hi-IN' })}
                    className="w-full rounded-lg border border-[var(--theme-border)] bg-[var(--theme-input-bg)] px-3 py-2 text-xs text-[var(--theme-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--theme-focus-ring)]"
                  >
                    <option value="en-IN">English (India) + Natural Hinglish</option>
                    <option value="hi-IN">Hindi + Hinglish</option>
                    <option value="en-US">English (US)</option>
                  </select>
                </div>

                {/* Microphone Device Selection */}
                <div className="space-y-1.5">
                  <label htmlFor="live-mic-select" className="block font-medium text-[var(--theme-text-primary)]">
                    Microphone Input
                  </label>
                  <select
                    id="live-mic-select"
                    value={inputDeviceId}
                    onChange={(e) => updateSettings({ liveInputDeviceId: e.target.value })}
                    className="w-full rounded-lg border border-[var(--theme-border)] bg-[var(--theme-input-bg)] px-3 py-2 text-xs text-[var(--theme-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--theme-focus-ring)]"
                  >
                    <option value="">System Default Microphone</option>
                    {micDevices.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Output Volume */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="live-volume-slider" className="font-medium text-[var(--theme-text-primary)] flex items-center gap-1.5">
                      {outputVolume === 0 || !voiceOutputEnabled ? (
                        <VolumeX className="w-3.5 h-3.5 text-[var(--theme-text-muted)]" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-[var(--theme-accent-text)]" />
                      )}
                      <span>Output Volume</span>
                    </label>
                    <span className="font-mono tabular-nums text-[var(--theme-accent-text)]">{Math.round(outputVolume * 100)}%</span>
                  </div>
                  <input
                    id="live-volume-slider"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={outputVolume}
                    onChange={(e) => updateSettings({ liveOutputVolume: Number(e.target.value) })}
                    className="w-full accent-[var(--theme-accent)]"
                  />
                </div>

                {/* Speaking Speed */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="live-speed-slider" className="font-medium text-[var(--theme-text-primary)]">
                      Playback Speed
                    </label>
                    <span className="font-mono tabular-nums text-[var(--theme-accent-text)]">{playbackRate.toFixed(2)}x</span>
                  </div>
                  <input
                    id="live-speed-slider"
                    type="range"
                    min={0.85}
                    max={1.3}
                    step={0.05}
                    value={playbackRate}
                    onChange={(e) => updateSettings({ voiceRate: Number(e.target.value) })}
                    className="w-full accent-[var(--theme-accent)]"
                  />
                </div>

                {/* Toggle Controls */}
                <div className="space-y-2.5 pt-2 border-t border-[var(--theme-border)]">
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span className="text-[var(--theme-text-primary)]">Spoken Voice Output</span>
                    <input
                      type="checkbox"
                      checked={voiceOutputEnabled}
                      onChange={(e) => updateSettings({ voiceEnabled: e.target.checked })}
                      className="rounded accent-[var(--theme-accent)]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span className="text-[var(--theme-text-primary)]">Auto-listen when connected</span>
                    <input
                      type="checkbox"
                      checked={autoListen}
                      onChange={(e) => updateSettings({ liveAutoListen: e.target.checked })}
                      className="rounded accent-[var(--theme-accent)]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <div>
                      <span className="block text-[var(--theme-text-primary)]">Save conversation transcripts</span>
                      <span className="block text-[11px] text-[var(--theme-text-muted)]">
                        Text summaries only — raw audio is never stored
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={saveTranscripts}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        updateSettings({ liveSaveTranscripts: checked });
                        updatePrivacyConsents({ consentVoiceHistory: checked });
                        if (wsRef.current?.readyState === WebSocket.OPEN) {
                          wsRef.current.send(JSON.stringify({ type: 'update_consent', saveTranscripts: checked }));
                        }
                      }}
                      className="rounded accent-[var(--theme-accent)]"
                    />
                  </label>
                </div>

                {serverStatus && (
                  <div className="rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-3 space-y-1 text-[11px] text-[var(--theme-text-secondary)]">
                    <p className="text-[var(--theme-text-primary)] font-semibold">Session Safeguards</p>
                    <p>Model: {serverStatus.model}</p>
                    <p>Idle disconnect: {Math.round(serverStatus.idleTimeoutSeconds / 60)} min</p>
                    <p>Session quota remaining: {serverStatus.rateLimitRemaining}</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
                {historyList.length > 0 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => void handleClearAllHistory()}
                      className="text-[11px] text-[var(--theme-danger)] hover:underline cursor-pointer"
                    >
                      Clear all history
                    </button>
                  </div>
                )}

                {historyLoading ? (
                  <p className="text-[var(--theme-text-muted)] py-6 text-center">Loading saved voice sessions…</p>
                ) : historyList.length === 0 ? (
                  <p className="text-[var(--theme-text-muted)] py-6 text-center">
                    No saved voice sessions yet. Completed conversations with transcript saving enabled appear here.
                  </p>
                ) : (
                  historyList.map((conv) => {
                    const expanded = expandedHistoryId === conv.id;
                    return (
                      <div
                        key={conv.id}
                        className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-surface)] p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setExpandedHistoryId(expanded ? null : conv.id)}
                            className="text-left flex-1 min-w-0 cursor-pointer"
                          >
                            <p className="font-medium text-[var(--theme-text-primary)] truncate">{conv.summary || 'Voice session'}</p>
                            <p className="text-[11px] text-[var(--theme-text-muted)] flex items-center gap-1.5 mt-0.5 font-mono tabular-nums">
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>{new Date(conv.startedAt).toLocaleString()}</span>
                            </p>
                            <p className="text-[11px] text-[var(--theme-accent-text)] mt-0.5">
                              {conv.voiceName} · {formatDuration(conv.durationSeconds)} · {conv.turnCount} turn(s)
                            </p>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete voice session from ${new Date(conv.startedAt).toLocaleString()}`}
                            onClick={() => void handleDeleteConversation(conv.id)}
                            className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-[var(--theme-danger)] hover:bg-[var(--theme-surface-hover)] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {expanded && conv.transcripts.length > 0 && (
                          <div className="pt-2 border-t border-[var(--theme-border)] space-y-1.5 max-h-48 overflow-y-auto">
                            {conv.transcripts.map((t) => (
                              <div key={t.id} className="text-[11px] leading-relaxed">
                                <span
                                  className={`font-semibold mr-1.5 ${
                                    t.role === 'user'
                                      ? 'text-[var(--theme-accent-text)]'
                                      : t.role === 'tool'
                                        ? 'text-[var(--theme-success)]'
                                        : 'text-[var(--theme-text-primary)]'
                                  }`}
                                >
                                  {t.role === 'user' ? 'You:' : t.role === 'tool' ? '[Action]' : `${assistantName}:`}
                                </span>
                                <span className="text-[var(--theme-text-secondary)]">{t.text}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};
