import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Film,
  Lock,
  Maximize2,
  Pause,
  Play,
  Shuffle,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useSonal } from '../context/SonalContext';
import { generateShuffledPlaylist } from '../utils/motivationShuffle';
import { deleteVideoBlob, getVideoBlob, saveVideoBlob } from '../utils/videoDb';

export const MotivationView: React.FC = () => {
  const {
    state,
    addMotivationVideo,
    deleteMotivationVideo,
    reorderMotivationVideo,
    logMotivationWatch,
    updateSettings,
    showToast,
  } = useSonal();

  const [tab, setTab] = useState<'reels' | 'library'>('reels');
  const [playlistIds, setPlaylistIds] = useState<string[]>(() =>
    generateShuffledPlaylist(state.motivationVideos.map((v) => v.id))
  );
  const [currentIdx, setCurrentIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(true);
  const [reelProgress, setReelProgress] = useState(0);
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const limitSeconds = state.settings.motivationDailyLimitMinutes * 60;
  const remainingLimitSec = Math.max(0, limitSeconds - state.settings.motivationWatchedSecondsToday);
  const isLimitReached = remainingLimitSec <= 0;

  // Keep playlist synchronized if videos are added or removed
  useEffect(() => {
    const validIds = state.motivationVideos.map((v) => v.id);
    setPlaylistIds((prev) => {
      const stillValid = prev.filter((id) => validIds.includes(id));
      const added = validIds.filter((id) => !stillValid.includes(id));
      if (stillValid.length === 0) return generateShuffledPlaylist(validIds);
      return added.length > 0 ? [...added, ...stillValid] : stillValid;
    });
  }, [state.motivationVideos]);

  // Load any uploaded video blobs from IndexedDB
  useEffect(() => {
    let active = true;
    const urlsToRevoke: string[] = [];
    (async () => {
      for (const vid of state.motivationVideos) {
        if (vid.source === 'uploaded' && !blobUrls[vid.id]) {
          try {
            const blob = await getVideoBlob(vid.id);
            if (active && blob) {
              const url = URL.createObjectURL(blob);
              urlsToRevoke.push(url);
              setBlobUrls((prev) => ({ ...prev, [vid.id]: url }));
            }
          } catch {
            // ignore missing blob
          }
        }
      }
    })();
    return () => {
      active = false;
      urlsToRevoke.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [state.motivationVideos]);

  const currentVideoId = playlistIds[currentIdx];
  const currentVideo = state.motivationVideos.find((v) => v.id === currentVideoId) || state.motivationVideos[0];

  const advanceNextReel = () => {
    setReelProgress(0);
    if (currentIdx + 1 >= playlistIds.length) {
      // Automatically generate a fresh shuffled sequence when playlist ends
      const nextOrder = generateShuffledPlaylist(
        state.motivationVideos.map((v) => v.id),
        playlistIds
      );
      setPlaylistIds(nextOrder);
      setCurrentIdx(0);
      showToast('Playlist finished — generated a fresh randomized sequence.');
    } else {
      setCurrentIdx((i) => i + 1);
    }
  };

  const prevReel = () => {
    setReelProgress(0);
    setCurrentIdx((i) => (i > 0 ? i - 1 : Math.max(0, playlistIds.length - 1)));
  };

  const handleManualShuffle = () => {
    const nextOrder = generateShuffledPlaylist(
      state.motivationVideos.map((v) => v.id),
      playlistIds
    );
    setPlaylistIds(nextOrder);
    setCurrentIdx(0);
    setReelProgress(0);
    showToast('Shuffled Motivation Mode playlist.');
  };

  // Playback progress & viewing limit countdown
  useEffect(() => {
    if (tab !== 'reels' || !playing || isLimitReached || !currentVideo) return;
    const tick = window.setInterval(() => {
      logMotivationWatch(currentVideo.title, 1);
      if (currentVideo.source === 'builtin') {
        setReelProgress((p) => {
          const step = 100 / Math.max(5, currentVideo.durationSec);
          if (p + step >= 100) {
            advanceNextReel();
            return 0;
          }
          return p + step;
        });
      }
    }, 1000);
    return () => window.clearInterval(tick);
  }, [tab, playing, isLimitReached, currentVideo?.id, currentIdx, playlistIds]);

  useEffect(() => {
    const el = videoElRef.current;
    if (!el) return;
    if (playing && !isLimitReached) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [playing, isLimitReached, currentVideo?.id]);

  const handleUploadVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      showToast('Please upload a valid MP4 or WebM video file.');
      return;
    }
    const id = `mot-up-${Date.now()}`;
    try {
      await saveVideoBlob(id, file);
      const url = URL.createObjectURL(file);
      setBlobUrls((prev) => ({ ...prev, [id]: url }));
      addMotivationVideo({
        id,
        title: file.name.replace(/\.[^.]+$/, ''),
        creator: 'My Uploaded Reel',
        durationSec: 30,
        source: 'uploaded',
        themeColor: '#0F2D52',
        quote: '',
        subtext: 'Uploaded from device library',
        mimeType: file.type,
        addedAt: new Date().toISOString(),
      });
      showToast(`Uploaded "${file.name}" to Motivation Library.`);
    } catch {
      showToast('Unable to save uploaded video in browser storage.');
    }
    e.target.value = '';
  };

  const handleDeleteVideo = async (id: string, title: string) => {
    deleteMotivationVideo(id);
    await deleteVideoBlob(id).catch(() => {});
    setConfirmDeleteId(null);
    showToast(`Removed "${title}" from library.`);
  };

  const handleFullscreen = () => {
    if (playerContainerRef.current?.requestFullscreen) {
      void playerContainerRef.current.requestFullscreen().catch(() => {});
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Motivation Mode
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Randomized vertical study reels with daily viewing limits so inspiration never becomes distraction.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-xl">
            <button
              type="button"
              onClick={() => setTab('reels')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium ${
                tab === 'reels'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Reel Player
            </button>
            <button
              type="button"
              onClick={() => setTab('library')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium ${
                tab === 'library'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              My Library ({state.motivationVideos.length})
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            onChange={(e) => void handleUploadVideo(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white px-4 py-2 text-xs font-semibold whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Upload Video</span>
          </button>
        </div>
      </div>

      {/* Daily Limit Strip */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="text-xs text-slate-600 dark:text-slate-400">
          Daily Viewing Budget:{' '}
          <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
            {Math.floor(remainingLimitSec / 60)}m {remainingLimitSec % 60}s remaining
          </strong>{' '}
          of {state.settings.motivationDailyLimitMinutes}m cap
        </div>
        <div className="flex items-center gap-3 text-xs">
          <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span>Daily cap (min):</span>
            <input
              type="number"
              min={5}
              max={60}
              value={state.settings.motivationDailyLimitMinutes}
              onChange={(e) =>
                updateSettings({
                  motivationDailyLimitMinutes: Math.max(5, Number(e.target.value) || 15),
                })
              }
              className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 font-mono tabular-nums text-slate-900 dark:text-white"
            />
          </label>
          <button
            type="button"
            onClick={handleManualShuffle}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span>Reshuffle</span>
          </button>
        </div>
      </section>

      {tab === 'reels' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Vertical Reel Player */}
          <div className="lg:col-span-7 flex justify-center">
            <div
              ref={playerContainerRef}
              className="relative w-full max-w-[380px] aspect-[9/14] rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-xl bg-slate-950 text-white flex flex-col justify-between"
            >
              {isLimitReached ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
                  <Lock className="w-10 h-10 text-amber-400" />
                  <h3 className="font-display text-xl font-bold">Daily Motivation Limit Reached</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    You’ve used your {state.settings.motivationDailyLimitMinutes}-minute inspiration budget today. Channel that energy back into your priority study block!
                  </p>
                  <button
                    type="button"
                    onClick={() => updateSettings({ motivationWatchedSecondsToday: 0 })}
                    className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium"
                  >
                    Reset Daily Counter
                  </button>
                </div>
              ) : currentVideo ? (
                <>
                  {/* Background Media */}
                  {currentVideo.source === 'uploaded' && blobUrls[currentVideo.id] ? (
                    <video
                      ref={videoElRef}
                      src={blobUrls[currentVideo.id]}
                      muted={muted}
                      playsInline
                      onEnded={advanceNextReel}
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  ) : (
                    <div
                      className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center"
                      style={{
                        background: `radial-gradient(circle at 30% 20%, rgba(59,130,246,0.35), transparent 55%), linear-gradient(160deg, ${currentVideo.themeColor}, #020617)`,
                      }}
                    >
                      <p className="text-xs font-mono tracking-wider text-blue-300 mb-4">
                        REEL {currentIdx + 1} / {playlistIds.length} · SHUFFLED
                      </p>
                      <blockquote className="font-display text-2xl font-bold leading-snug text-white">
                        “{currentVideo.quote}”
                      </blockquote>
                      <p className="mt-4 text-sm text-slate-300 leading-relaxed max-w-xs">
                        {currentVideo.subtext}
                      </p>
                    </div>
                  )}

                  {/* Scrim + Top Progress Bar */}
                  <div className="relative z-10 p-4 bg-gradient-to-b from-black/65 to-transparent">
                    <div className="h-1 w-full bg-white/25 rounded-full overflow-hidden mb-3">
                      <div
                        className="h-full bg-white transition-all duration-500"
                        style={{ width: `${Math.min(100, reelProgress)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-white/90">
                      <span className="font-medium truncate">{currentVideo.creator}</span>
                      <button
                        type="button"
                        aria-label="Toggle fullscreen"
                        onClick={handleFullscreen}
                        className="p-1.5 rounded-lg bg-black/40 hover:bg-black/60"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Bottom Controls Overlay */}
                  <div className="relative z-10 p-5 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-end justify-between gap-4">
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-base text-white truncate">
                        {currentVideo.title}
                      </h3>
                      <p className="text-xs text-slate-300 mt-0.5">
                        {currentVideo.source === 'uploaded' ? 'Uploaded Video' : 'Built-in Focus Reel'}
                      </p>
                    </div>

                    <div className="flex flex-col items-center gap-2 shrink-0">
                      <button
                        type="button"
                        aria-label="Previous reel"
                        onClick={prevReel}
                        className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
                      >
                        <ChevronUp className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        aria-label={playing ? 'Pause reel' : 'Play reel'}
                        onClick={() => setPlaying((p) => !p)}
                        className="w-10 h-10 rounded-full bg-white text-slate-900 flex items-center justify-center"
                      >
                        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        aria-label={muted ? 'Unmute reel' : 'Mute reel'}
                        onClick={() => setMuted((m) => !m)}
                        className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
                      >
                        {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        aria-label="Next reel"
                        onClick={advanceNextReel}
                        className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
                      >
                        <ChevronDown className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                  <Film className="w-8 h-8 text-slate-400" />
                  <p className="text-sm text-slate-300">Upload motivational videos to build your study reel playlist.</p>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Shuffled Queue */}
          <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
              Current Shuffled Queue
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {playlistIds.map((id, i) => {
                const vid = state.motivationVideos.find((v) => v.id === id);
                if (!vid) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setCurrentIdx(i);
                      setReelProgress(0);
                      setPlaying(true);
                    }}
                    className={`w-full text-left py-3 px-2 rounded-lg flex items-center justify-between gap-3 transition-colors ${
                      i === currentIdx
                        ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="text-sm truncate">
                      {i + 1}. {vid.title}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                      {vid.source === 'uploaded' ? 'Local' : `${vid.durationSec}s`}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        /* Library & Playlist Management */
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {state.motivationVideos.map((vid, idx) => (
            <div key={vid.id} className="p-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{vid.title}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {vid.creator} · {vid.source === 'uploaded' ? 'Uploaded video' : 'Built-in reel'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-label={`Move '${vid.title}' up`}
                  disabled={idx === 0}
                  onClick={() => reorderMotivationVideo(vid.id, 'up')}
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Move '${vid.title}' down`}
                  disabled={idx === state.motivationVideos.length - 1}
                  onClick={() => reorderMotivationVideo(vid.id, 'down')}
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                {confirmDeleteId === vid.id ? (
                  <button
                    type="button"
                    onClick={() => void handleDeleteVideo(vid.id, vid.title)}
                    className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold"
                  >
                    Confirm
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label={`Delete '${vid.title}'`}
                    onClick={() => setConfirmDeleteId(vid.id)}
                    className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
};
