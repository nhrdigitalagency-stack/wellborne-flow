import { getEpisodeDuration, resolveSceneAtTime } from './episodes';
import { createExportAudioGraph, playMotionCue } from './motionAudio';
import { getCanvasDimensions, renderMotionFrame } from './motionRenderer';
import type { MotionAspectRatio, MotionEpisode } from './types';

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

export interface ExportVideoOptions {
  episode: MotionEpisode;
  aspectRatio: MotionAspectRatio;
  showSubtitles: boolean;
  darkCanvas: boolean;
  includeAudio: boolean;
  signal?: AbortSignal;
  onProgress?: (percent: number, currentSec: number, totalSec: number) => void;
}

export async function exportEpisodeToWebM(options: ExportVideoOptions): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error(
      'Votre navigateur ne prend pas en charge l’export vidéo direct. Essayez avec Chrome, Edge ou Firefox récent.'
    );
  }

  const mimeType = pickSupportedMimeType();
  const { width, height } = getCanvasDimensions(options.aspectRatio);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Impossible d’initialiser le moteur graphique pour l’export vidéo.');
  }

  const totalSec = getEpisodeDuration(options.episode);
  const fps = 30;
  const stream = canvas.captureStream(fps);

  const audioGraph = options.includeAudio ? createExportAudioGraph() : null;
  if (audioGraph?.audioTrack) {
    stream.addTrack(audioGraph.audioTrack);
  }

  // Render first frame before starting recorder
  renderMotionFrame(ctx, options.episode, 0, {
    aspectRatio: options.aspectRatio,
    showSubtitles: options.showSubtitles,
    darkCanvas: options.darkCanvas,
  });

  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream, {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: 4_500_000,
  });

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  return new Promise<Blob>((resolve, reject) => {
    let rafId = 0;
    let lastSceneIndex = -1;
    let finished = false;
    const startTs = performance.now();

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      stream.getTracks().forEach((track) => track.stop());
      audioGraph?.close();
    };

    const handleAbort = () => {
      if (finished) return;
      finished = true;
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // ignore stop error
      }
      cleanup();
      reject(new DOMException('Export annulé par l’utilisateur.', 'AbortError'));
    };

    options.signal?.addEventListener('abort', handleAbort, { once: true });

    recorder.onerror = () => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(new Error('Une erreur est survenue pendant l’enregistrement vidéo.'));
    };

    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      options.signal?.removeEventListener('abort', handleAbort);
      cleanup();
      const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
      if (blob.size === 0) {
        reject(new Error('La vidéo générée est vide. Veuillez réessayer.'));
        return;
      }
      resolve(blob);
    };

    recorder.start(250);

    const tick = (now: number) => {
      if (finished) return;
      const elapsedSec = (now - startTs) / 1000;
      const clampedSec = Math.min(elapsedSec, totalSec);

      renderMotionFrame(ctx, options.episode, clampedSec, {
        aspectRatio: options.aspectRatio,
        showSubtitles: options.showSubtitles,
        darkCanvas: options.darkCanvas,
      });

      if (audioGraph) {
        const resolved = resolveSceneAtTime(options.episode, clampedSec);
        if (resolved.sceneIndex !== lastSceneIndex) {
          lastSceneIndex = resolved.sceneIndex;
          if (resolved.scene.visualType === 'title_intro') {
            playMotionCue(audioGraph.cueCtx, 'intro');
          } else if (resolved.scene.visualType === 'outro_checklist') {
            playMotionCue(audioGraph.cueCtx, 'success');
          } else {
            playMotionCue(audioGraph.cueCtx, 'transition');
          }
        }
      }

      options.onProgress?.(
        Math.min(100, Math.round((clampedSec / Math.max(0.1, totalSec)) * 100)),
        clampedSec,
        totalSec
      );

      if (elapsedSec >= totalSec) {
        setTimeout(() => {
          if (!finished && recorder.state !== 'inactive') {
            recorder.stop();
          }
        }, 120);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
