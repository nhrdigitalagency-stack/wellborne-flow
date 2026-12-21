import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Film,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Monitor,
  Moon,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Smartphone,
  Subtitles,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { EpisodeThumbnail } from '../../components/motion/EpisodeThumbnail';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import {
  buildEpisodeScriptText,
  formatTimecode,
  getEpisodeDuration,
  getSceneStartOffset,
  getVisibleEpisodesForRole,
  resolveSceneAtTime,
} from '../../services/motion/episodes';
import { createLiveAudioContext, playMotionCue } from '../../services/motion/motionAudio';
import { getCanvasDimensions, renderMotionFrame } from '../../services/motion/motionRenderer';
import type { EpisodeCategory, EpisodeScope, MotionAspectRatio } from '../../services/motion/types';
import { downloadBlob, exportEpisodeToWebM } from '../../services/motion/videoExporter';

const EMPLOYEE_CATEGORY_TABS: Array<{ id: 'all' | EpisodeCategory; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'demarrage', label: 'Démarrage' },
  { id: 'taches', label: 'Tâches' },
  { id: 'missions', label: 'Missions' },
  { id: 'routine', label: 'Rappels' },
  { id: 'communication', label: 'Échanges' },
];

const ADMIN_CATEGORY_TABS: Array<{ id: 'all' | EpisodeCategory; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'admin_users', label: 'Utilisateurs' },
  { id: 'admin_supervision', label: 'Supervision' },
  { id: 'admin_systeme', label: 'Paramètres' },
];

export function VideoTutorialsPage() {
  const { profile } = useAuth();
  const { isDark } = useTheme();
  const { showToast } = useToast();

  const isAdmin = profile?.role === 'admin';
  const availableEpisodes = useMemo(() => getVisibleEpisodesForRole(isAdmin), [isAdmin]);
  const employeeCount = useMemo(
    () => availableEpisodes.filter((ep) => ep.scope === 'employee').length,
    [availableEpisodes]
  );
  const adminCount = useMemo(
    () => availableEpisodes.filter((ep) => ep.scope === 'admin').length,
    [availableEpisodes]
  );

  const [scopeFilter, setScopeFilter] = useState<'all' | EpisodeScope>('all');
  const [category, setCategory] = useState<'all' | EpisodeCategory>('all');
  const [selectedId, setSelectedId] = useState<string>(() => availableEpisodes[0]?.id || '');
  const [aspectRatio, setAspectRatio] = useState<MotionAspectRatio>('16:9');
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [voiceOverEnabled, setVoiceOverEnabled] = useState(false);
  const [videoDarkTheme, setVideoDarkTheme] = useState(isDark);
  const [activeTab, setActiveTab] = useState<'chapters' | 'script'>('chapters');

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [copiedScript, setCopiedScript] = useState(false);

  const [exportState, setExportState] = useState<{
    active: boolean;
    progress: number;
    error: string | null;
  }>({ active: false, progress: 0, error: null });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const playStartRef = useRef<{ wallMs: number; mediaSec: number } | null>(null);
  const lastCueSceneRef = useRef<number>(-1);
  const lastSpokenSceneRef = useRef<number>(-1);
  const audioCtxRef = useRef<ReturnType<typeof createLiveAudioContext>>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const timeRef = useRef(0);

  const filteredEpisodes = useMemo(() => {
    const scoped =
      scopeFilter === 'all'
        ? availableEpisodes
        : availableEpisodes.filter((ep) => ep.scope === scopeFilter);
    if (category === 'all') return scoped;
    return scoped.filter((ep) => ep.category === category);
  }, [availableEpisodes, scopeFilter, category]);

  const episode = useMemo(
    () => availableEpisodes.find((ep) => ep.id === selectedId) || availableEpisodes[0],
    [availableEpisodes, selectedId]
  );

  const categoryTabs = useMemo(() => {
    if (!isAdmin) return EMPLOYEE_CATEGORY_TABS;
    if (scopeFilter === 'admin') return ADMIN_CATEGORY_TABS;
    if (scopeFilter === 'employee') return EMPLOYEE_CATEGORY_TABS;
    return [
      { id: 'all' as const, label: 'Tous' },
      ...EMPLOYEE_CATEGORY_TABS.slice(1),
      ...ADMIN_CATEGORY_TABS.slice(1),
    ];
  }, [isAdmin, scopeFilter]);

  const totalDuration = useMemo(() => getEpisodeDuration(episode), [episode]);
  const resolved = useMemo(() => resolveSceneAtTime(episode, currentTime), [episode, currentTime]);

  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore speech cancel errors
      }
    }
  }, []);

  const speakFrench = useCallback(
    (text: string) => {
      if (!voiceOverEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'fr-FR';
        utter.rate = 1.02;
        const voices = window.speechSynthesis.getVoices();
        const frVoice = voices.find((v) => v.lang.toLowerCase().startsWith('fr'));
        if (frVoice) utter.voice = frVoice;
        window.speechSynthesis.speak(utter);
      } catch {
        // ignore speech errors
      }
    },
    [voiceOverEnabled]
  );

  const paintFrame = useCallback(
    (timeSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { width, height } = getCanvasDimensions(aspectRatio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      renderMotionFrame(ctx, episode, timeSec, {
        aspectRatio,
        showSubtitles,
        darkCanvas: videoDarkTheme,
      });
    },
    [aspectRatio, episode, showSubtitles, videoDarkTheme]
  );

  // Sync ref with state
  useEffect(() => {
    timeRef.current = currentTime;
  }, [currentTime]);

  // Paint frame whenever static parameters change
  useEffect(() => {
    paintFrame(timeRef.current);
  }, [paintFrame]);

  // Repaint once fonts are ready
  useEffect(() => {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      let cancelled = false;
      void document.fonts.ready.then(() => {
        if (!cancelled) paintFrame(timeRef.current);
      });
      return () => {
        cancelled = true;
      };
    }
  }, [paintFrame]);

  // Playback loop (compositor-smooth rAF)
  useEffect(() => {
    if (!isPlaying) {
      playStartRef.current = null;
      return;
    }

    if (soundEnabled && !audioCtxRef.current) {
      audioCtxRef.current = createLiveAudioContext();
    }

    playStartRef.current = {
      wallMs: performance.now(),
      mediaSec: timeRef.current >= totalDuration - 0.05 ? 0 : timeRef.current,
    };
    if (playStartRef.current.mediaSec === 0) {
      lastCueSceneRef.current = -1;
      lastSpokenSceneRef.current = -1;
    }

    let rafId = 0;

    const tick = (now: number) => {
      if (!playStartRef.current) return;
      const nextTime = playStartRef.current.mediaSec + (now - playStartRef.current.wallMs) / 1000;

      if (nextTime >= totalDuration) {
        setCurrentTime(totalDuration);
        timeRef.current = totalDuration;
        paintFrame(totalDuration);
        setIsPlaying(false);
        stopSpeech();
        return;
      }

      timeRef.current = nextTime;
      setCurrentTime(nextTime);
      paintFrame(nextTime);

      const currentResolved = resolveSceneAtTime(episode, nextTime);
      if (soundEnabled && audioCtxRef.current && currentResolved.sceneIndex !== lastCueSceneRef.current) {
        lastCueSceneRef.current = currentResolved.sceneIndex;
        if (currentResolved.scene.visualType === 'title_intro') {
          playMotionCue(audioCtxRef.current, 'intro');
        } else if (currentResolved.scene.visualType === 'outro_checklist') {
          playMotionCue(audioCtxRef.current, 'success');
        } else {
          playMotionCue(audioCtxRef.current, 'transition');
        }
      }

      if (voiceOverEnabled && currentResolved.sceneIndex !== lastSpokenSceneRef.current) {
        lastSpokenSceneRef.current = currentResolved.sceneIndex;
        speakFrench(currentResolved.scene.voiceOver);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [isPlaying, totalDuration, episode, paintFrame, soundEnabled, voiceOverEnabled, speakFrench, stopSpeech]);

  // Cleanup speech & export on unmount
  useEffect(() => {
    return () => {
      stopSpeech();
      exportAbortRef.current?.abort();
    };
  }, [stopSpeech]);

  const handleSelectEpisode = (epId: string) => {
    setIsPlaying(false);
    stopSpeech();
    setSelectedId(epId);
    setCurrentTime(0);
    timeRef.current = 0;
    lastCueSceneRef.current = -1;
    lastSpokenSceneRef.current = -1;
    setExportState((s) => ({ ...s, error: null }));
  };

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (prev) {
        stopSpeech();
        return false;
      }
      if (timeRef.current >= totalDuration - 0.05) {
        timeRef.current = 0;
        setCurrentTime(0);
        lastCueSceneRef.current = -1;
        lastSpokenSceneRef.current = -1;
      }
      return true;
    });
  }, [stopSpeech, totalDuration]);

  const handleSeek = useCallback(
    (timeSec: number) => {
      const clamped = Math.max(0, Math.min(totalDuration, timeSec));
      timeRef.current = clamped;
      setCurrentTime(clamped);
      paintFrame(clamped);
      if (isPlaying) {
        playStartRef.current = { wallMs: performance.now(), mediaSec: clamped };
      }
      const nextScene = resolveSceneAtTime(episode, clamped).sceneIndex;
      lastCueSceneRef.current = nextScene;
      lastSpokenSceneRef.current = -1;
      stopSpeech();
    },
    [episode, isPlaying, paintFrame, stopSpeech, totalDuration]
  );

  const handleJumpScene = (sceneIdx: number) => {
    const safeIdx = Math.max(0, Math.min(episode.scenes.length - 1, sceneIdx));
    const offset = getSceneStartOffset(episode, safeIdx);
    handleSeek(offset + 0.02);
  };

  const handleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else if (el.requestFullscreen) {
      void el.requestFullscreen().catch(() => undefined);
    }
  };

  const handleExportVideo = async () => {
    if (exportState.active) return;
    setIsPlaying(false);
    stopSpeech();

    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExportState({ active: true, progress: 0, error: null });

    try {
      const blob = await exportEpisodeToWebM({
        episode,
        aspectRatio,
        showSubtitles,
        darkCanvas: videoDarkTheme,
        includeAudio: soundEnabled,
        signal: controller.signal,
        onProgress: (percent) => {
          setExportState((s) => ({ ...s, progress: percent }));
        },
      });
      const ratioTag = aspectRatio === '9:16' ? 'mobile' : 'paysage';
      downloadBlob(blob, `wellborne-flow-${episode.number}-${episode.id}-${ratioTag}.webm`);
      showToast('Vidéo exportée avec succès (.webm), prête à partager à vos équipes.');
      setExportState({ active: false, progress: 100, error: null });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setExportState({ active: false, progress: 0, error: null });
        showToast('Export vidéo annulé.', 'info');
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Erreur inattendue pendant la génération vidéo.';
      setExportState({ active: false, progress: 0, error: message });
      showToast(message, 'error');
    } finally {
      exportAbortRef.current = null;
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(buildEpisodeScriptText(episode));
      setCopiedScript(true);
      showToast('Script voix off copié dans le presse-papiers.');
      setTimeout(() => setCopiedScript(false), 2200);
    } catch {
      showToast('Copie impossible sur ce navigateur. Utilisez le téléchargement .txt.', 'error');
    }
  };

  const handleDownloadScript = () => {
    const content = buildEpisodeScriptText(episode);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, `wellborne-flow-${episode.number}-${episode.id}-script.txt`);
    showToast('Script voix off téléchargé (.txt).');
  };

  // Keyboard shortcuts (Space, Left/Right)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'ArrowRight') {
        handleSeek(timeRef.current + 3);
      } else if (e.code === 'ArrowLeft') {
        handleSeek(timeRef.current - 3);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSeek, handleTogglePlay]);

  const progressPct = (currentTime / Math.max(0.1, totalDuration)) * 100;

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display text-[#172D4D] dark:text-slate-100 tracking-tight">
            Vidéos tutorielles
          </h1>
          <p className="text-sm text-[#667085] dark:text-slate-400 mt-1 max-w-2xl">
            {isAdmin
              ? `${availableEpisodes.length} capsules motion design (${employeeCount} collaborateur + ${adminCount} administration), prêtes à visionner et à exporter en vidéo (.webm).`
              : `${employeeCount} capsules motion design couvrant toutes les fonctionnalités collaborateur, prêtes à visionner et à exporter en vidéo (.webm).`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Aspect ratio segmented control */}
          <div
            role="group"
            aria-label="Format vidéo"
            className="inline-flex items-center p-1 bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            <button
              type="button"
              onClick={() => setAspectRatio('16:9')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                aspectRatio === '16:9'
                  ? 'bg-[#172D4D] dark:bg-[#3578C8] text-white'
                  : 'text-[#667085] dark:text-slate-300 hover:text-[#172D4D] dark:hover:text-white'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              16:9 Paysage
            </button>
            <button
              type="button"
              onClick={() => setAspectRatio('9:16')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                aspectRatio === '9:16'
                  ? 'bg-[#172D4D] dark:bg-[#3578C8] text-white'
                  : 'text-[#667085] dark:text-slate-300 hover:text-[#172D4D] dark:hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              9:16 Mobile
            </button>
          </div>

          {exportState.active ? (
            <button
              type="button"
              onClick={handleCancelExport}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-[#DC4545] bg-white dark:bg-[#111C2E] border border-[#DC4545]/40 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-4 h-4" />
              Annuler ({exportState.progress}%)
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleExportVideo()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#3578C8] rounded-lg hover:bg-[#2a63a8] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Exporter la vidéo (.webm)
            </button>
          )}
        </div>
      </div>

      {/* Export progress / error banner */}
      {exportState.active && (
        <div
          role="status"
          aria-live="polite"
          className="bg-white dark:bg-[#111C2E] border border-[#3578C8]/40 rounded-xl px-4 py-3.5 space-y-2"
        >
          <div className="flex items-center justify-between gap-4 text-xs sm:text-sm">
            <span className="inline-flex items-center gap-2 font-medium text-[#172D4D] dark:text-slate-100">
              <Loader2 className="w-4 h-4 text-[#3578C8] animate-spin" />
              Génération de la vidéo en temps réel ({aspectRatio})… Gardez cet onglet ouvert.
            </span>
            <span className="font-mono-num font-bold text-[#3578C8]">{exportState.progress}%</span>
          </div>
          <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#3578C8] transition-[width] duration-150"
              style={{ width: `${exportState.progress}%` }}
            />
          </div>
        </div>
      )}

      {exportState.error && (
        <div
          role="alert"
          className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl px-4 py-3 text-sm text-[#DC4545] dark:text-red-300"
        >
          {exportState.error}
        </div>
      )}

      {/* Main workspace split: Player + Catalog */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Player + Script */}
        <div className="xl:col-span-8 space-y-5 min-w-0">
          <div className="bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {/* Stage */}
            <div
              ref={stageRef}
              onClick={handleTogglePlay}
              className="relative bg-[#0E1829] flex items-center justify-center p-3 sm:p-5 cursor-pointer select-none"
            >
              <div
                className={`relative w-full overflow-hidden rounded-lg bg-[#172D4D] ${
                  aspectRatio === '9:16'
                    ? 'max-w-[340px] aspect-[9/16]'
                    : 'aspect-[16/9]'
                }`}
              >
                <canvas
                  ref={canvasRef}
                  aria-label={`Lecteur motion design : ${episode.title}`}
                  className="w-full h-full block"
                />

                {!isPlaying && currentTime === 0 && (
                  <div className="absolute inset-0 bg-[#0B1320]/28 flex items-center justify-center transition-opacity">
                    <span className="w-16 h-16 rounded-full bg-[#3578C8] text-white flex items-center justify-center hover:bg-[#2a63a8] transition-colors">
                      <Play className="w-7 h-7 ml-1" />
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Interactive Timeline & Controls */}
            <div className="px-4 sm:px-5 py-4 border-t border-slate-200 dark:border-slate-800 space-y-3.5">
              {/* Scrubber with scene markers */}
              <div className="space-y-1.5">
                <div className="relative flex items-center h-5">
                  <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden relative">
                    <div
                      className="h-full bg-[#3578C8]"
                      style={{ width: `${Math.min(100, progressPct)}%` }}
                    />
                  </div>
                  {/* Scene boundary tick marks */}
                  {episode.scenes.slice(1).map((s, idx) => {
                    const offset = getSceneStartOffset(episode, idx + 1);
                    const pct = (offset / totalDuration) * 100;
                    return (
                      <span
                        key={s.id}
                        aria-hidden="true"
                        className="absolute top-1.5 w-0.5 h-2 bg-white dark:bg-[#111C2E] pointer-events-none"
                        style={{ left: `${pct}%` }}
                      />
                    );
                  })}
                  <input
                    type="range"
                    min={0}
                    max={totalDuration}
                    step={0.05}
                    value={currentTime}
                    onChange={(e) => handleSeek(parseFloat(e.target.value))}
                    aria-label="Position dans la vidéo"
                    className="absolute inset-0 w-full opacity-0 cursor-pointer"
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-[#667085] dark:text-slate-400">
                  <span className="truncate">
                    Scène {resolved.sceneIndex + 1}/{episode.scenes.length} ·{' '}
                    <strong className="font-semibold text-[#172D4D] dark:text-slate-200">
                      {resolved.scene.label}
                    </strong>
                  </span>
                  <span className="font-mono-num shrink-0">
                    {formatTimecode(currentTime)} / {formatTimecode(totalDuration)}
                  </span>
                </div>
              </div>

              {/* Control Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    aria-label={isPlaying ? 'Mettre en pause' : 'Lire la vidéo'}
                    className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#172D4D] dark:bg-[#3578C8] text-white text-xs font-semibold rounded-lg hover:bg-[#223f6b] dark:hover:bg-[#2a63a8] transition-colors cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    <span>{isPlaying ? 'Pause' : currentTime >= totalDuration - 0.1 ? 'Revoir' : 'Lire'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSeek(0)}
                    title="Revenir au début"
                    aria-label="Revenir au début"
                    className="p-2 text-[#667085] dark:text-slate-300 hover:text-[#172D4D] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJumpScene(resolved.sceneIndex - 1)}
                    disabled={resolved.sceneIndex === 0}
                    title="Scène précédente"
                    aria-label="Scène précédente"
                    className="p-2 text-[#667085] dark:text-slate-300 hover:text-[#172D4D] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJumpScene(resolved.sceneIndex + 1)}
                    disabled={resolved.sceneIndex >= episode.scenes.length - 1}
                    title="Scène suivante"
                    aria-label="Scène suivante"
                    className="p-2 text-[#667085] dark:text-slate-300 hover:text-[#172D4D] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowSubtitles((v) => !v)}
                    aria-pressed={showSubtitles}
                    title="Afficher ou masquer les sous-titres"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      showSubtitles
                        ? 'bg-[#EAF2FC] dark:bg-[#172A45] border-[#3578C8]/40 text-[#3578C8] dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700 text-[#667085] dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Subtitles className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Sous-titres</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSoundEnabled((v) => !v)}
                    aria-pressed={soundEnabled}
                    title="Effets sonores discrets (inclus dans l’export)"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      soundEnabled
                        ? 'bg-[#EAF2FC] dark:bg-[#172A45] border-[#3578C8]/40 text-[#3578C8] dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700 text-[#667085] dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">Son</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVoiceOverEnabled((v) => {
                        if (v) stopSpeech();
                        return !v;
                      });
                    }}
                    aria-pressed={voiceOverEnabled}
                    title="Lecture vocale en aperçu navigateur (non incluse dans le fichier .webm)"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      voiceOverEnabled
                        ? 'bg-[#EAF2FC] dark:bg-[#172A45] border-[#3578C8]/40 text-[#3578C8] dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700 text-[#667085] dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {voiceOverEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">Voix off</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVideoDarkTheme((v) => !v)}
                    title="Basculer le thème clair/sombre de la vidéo"
                    aria-label="Basculer le thème de la vidéo"
                    className="p-1.5 text-[#667085] dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    {videoDarkTheme ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleFullscreen}
                    title="Plein écran"
                    aria-label="Passer en plein écran"
                    className="p-1.5 text-[#667085] dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Episode details, Chapter timeline & Voice-over script */}
          <div className="bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="space-y-1">
                <p className="text-xs text-[#667085] dark:text-slate-400 font-mono-num">
                  Épisode {episode.number} · {formatTimecode(totalDuration)} · {episode.scenes.length} scènes ·{' '}
                  {episode.audience}
                </p>
                <h2 className="text-lg font-bold font-display text-[#172D4D] dark:text-slate-100">
                  {episode.title}
                </h2>
                <p className="text-sm text-[#667085] dark:text-slate-400">{episode.summary}</p>
              </div>

              <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg self-start shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('chapters')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    activeTab === 'chapters'
                      ? 'bg-white dark:bg-[#111C2E] text-[#172D4D] dark:text-slate-100'
                      : 'text-[#667085] dark:text-slate-400 hover:text-[#172D4D] dark:hover:text-white'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" />
                  Chapitres
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('script')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    activeTab === 'script'
                      ? 'bg-white dark:bg-[#111C2E] text-[#172D4D] dark:text-slate-100'
                      : 'text-[#667085] dark:text-slate-400 hover:text-[#172D4D] dark:hover:text-white'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Script voix off
                </button>
              </div>
            </div>

            {activeTab === 'chapters' ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {episode.scenes.map((scene, idx) => {
                  const startSec = getSceneStartOffset(episode, idx);
                  const isActive = idx === resolved.sceneIndex;
                  return (
                    <button
                      key={scene.id}
                      type="button"
                      onClick={() => handleJumpScene(idx)}
                      className={`w-full text-left py-3.5 px-3 -mx-3 rounded-lg flex items-start justify-between gap-4 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#EAF2FC]/70 dark:bg-[#172A45]/70'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs text-[#667085] dark:text-slate-400 font-mono-num">
                          {String(idx + 1).padStart(2, '0')}. {scene.label} · {formatTimecode(startSec)}
                        </p>
                        <p className="text-sm font-semibold text-[#172D4D] dark:text-slate-100">
                          {scene.headline}
                        </p>
                        <p className="text-xs text-[#667085] dark:text-slate-400 line-clamp-2">
                          {scene.body}
                        </p>
                      </div>
                      <span className="text-xs font-mono-num text-[#667085] dark:text-slate-400 shrink-0 pt-0.5">
                        {scene.durationSec.toFixed(1)} s
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#667085] dark:text-slate-400">
                    Utilisez ce script pour enregistrer une voix off humaine ou générer une narration
                    externe (CapCut, studio audio, etc.).
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyScript()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#172D4D] dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {copiedScript ? <Check className="w-3.5 h-3.5 text-[#16A36A]" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedScript ? 'Copié' : 'Copier'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadScript}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#172D4D] dark:bg-[#3578C8] rounded-lg hover:bg-[#223f6b] dark:hover:bg-[#2a63a8] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Télécharger (.txt)
                    </button>
                  </div>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {episode.scenes.map((scene, idx) => {
                    const startSec = getSceneStartOffset(episode, idx);
                    return (
                      <div key={scene.id} className="py-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs text-[#667085] dark:text-slate-400 font-mono-num">
                          <span>
                            Scène {idx + 1} · {scene.label}
                          </span>
                          <span>
                            {formatTimecode(startSec)} → {formatTimecode(startSec + scene.durationSec)}
                          </span>
                        </div>
                        <p className="text-sm leading-relaxed text-[#172D4D] dark:text-slate-200">
                          {scene.voiceOver}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Episode Library */}
        <aside className="xl:col-span-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold font-display text-[#172D4D] dark:text-slate-100">
              Bibliothèque des épisodes
            </h2>
            <span className="text-xs font-mono-num text-[#667085] dark:text-slate-400">
              {filteredEpisodes.length} vidéo{filteredEpisodes.length > 1 ? 's' : ''}
            </span>
          </div>

          {isAdmin && (
            <div
              role="group"
              aria-label="Espace des tutoriels"
              className="grid grid-cols-3 gap-1 p-1 bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              {(
                [
                  { id: 'all', label: `Tous (${availableEpisodes.length})` },
                  { id: 'employee', label: `Collaborateur (${employeeCount})` },
                  { id: 'admin', label: `Admin (${adminCount})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setScopeFilter(opt.id);
                    setCategory('all');
                  }}
                  className={`px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                    scopeFilter === opt.id
                      ? 'bg-[#3578C8] text-white'
                      : 'text-[#667085] dark:text-slate-400 hover:text-[#172D4D] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <div
            role="tablist"
            aria-label="Filtrer les épisodes"
            className="flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            {categoryTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={category === tab.id}
                onClick={() => setCategory(tab.id)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  category === tab.id
                    ? 'bg-[#172D4D] dark:bg-[#3578C8] text-white'
                    : 'text-[#667085] dark:text-slate-400 hover:text-[#172D4D] dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filteredEpisodes.map((ep) => {
              const isSelected = ep.id === episode.id;
              const dur = getEpisodeDuration(ep);
              return (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => handleSelectEpisode(ep.id)}
                  className={`w-full text-left bg-white dark:bg-[#111C2E] border rounded-xl p-3 flex items-start gap-3.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#3578C8] ring-1 ring-[#3578C8]/30'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="w-28 aspect-[16/9] rounded-md overflow-hidden shrink-0 bg-[#172D4D]">
                    <EpisodeThumbnail episode={ep} darkCanvas={videoDarkTheme} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[11px] font-mono-num text-[#667085] dark:text-slate-400">
                      {ep.number} · {formatTimecode(dur)} ·{' '}
                      {ep.scope === 'admin' ? 'Admin' : 'Collaborateur'}
                    </p>
                    <p
                      className={`text-sm font-semibold leading-snug line-clamp-2 ${
                        isSelected
                          ? 'text-[#3578C8] dark:text-sky-300'
                          : 'text-[#172D4D] dark:text-slate-100'
                      }`}
                    >
                      {ep.shortTitle}
                    </p>
                    <p className="text-xs text-[#667085] dark:text-slate-400 line-clamp-2">
                      {ep.summary}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}
