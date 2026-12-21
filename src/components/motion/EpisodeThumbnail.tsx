import React, { useEffect, useRef } from 'react';
import { getSceneStartOffset } from '../../services/motion/episodes';
import { getCanvasDimensions, renderMotionFrame } from '../../services/motion/motionRenderer';
import type { MotionEpisode } from '../../services/motion/types';

interface EpisodeThumbnailProps {
  episode: MotionEpisode;
  darkCanvas: boolean;
}

export function EpisodeThumbnail({ episode, darkCanvas }: EpisodeThumbnailProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = getCanvasDimensions('16:9');
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;

    const targetScene = episode.scenes[episode.thumbnailSceneIndex] || episode.scenes[0];
    const startOffset = getSceneStartOffset(episode, episode.thumbnailSceneIndex);
    const previewTime = startOffset + targetScene.durationSec * episode.thumbnailProgress;

    const draw = () => {
      renderMotionFrame(ctx, episode, previewTime, {
        aspectRatio: '16:9',
        showSubtitles: false,
        darkCanvas,
      });
    };

    draw();

    // Redraw once web fonts finish loading for crisp typography
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      let cancelled = false;
      void document.fonts.ready.then(() => {
        if (!cancelled) draw();
      });
      return () => {
        cancelled = true;
      };
    }
  }, [episode, darkCanvas]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="w-full h-full object-cover block bg-[#172D4D]"
    />
  );
}
