import { formatTimecode, resolveSceneAtTime } from './episodes';
import type { MotionAspectRatio, MotionEpisode, MotionScene } from './types';

export interface RenderOptions {
  aspectRatio: MotionAspectRatio;
  showSubtitles: boolean;
  darkCanvas?: boolean;
}

export function getCanvasDimensions(aspectRatio: MotionAspectRatio): {
  width: number;
  height: number;
} {
  return aspectRatio === '9:16' ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
}

// Smooth easing helpers
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOutExpo = (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * clamp01(t)));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOutCubic = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = clamp01(t);
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const seg = (progress: number, start: number, end: number) =>
  clamp01((progress - start) / Math.max(0.0001, end - start));

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string,
  stroke?: string,
  lineWidth = 1.5
) {
  roundRectPath(ctx, x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 4
): number {
  const lines = wrapText(ctx, text, maxWidth).slice(0, maxLines);
  lines.forEach((line, idx) => {
    ctx.fillText(line, x, y + idx * lineHeight);
  });
  return y + lines.length * lineHeight;
}

function drawCheckIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
  drawAmount = 1
) {
  const p = clamp01(drawAmount);
  if (p <= 0) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.2);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const x1 = cx - size * 0.38;
  const y1 = cy + size * 0.02;
  const x2 = cx - size * 0.1;
  const y2 = cy + size * 0.32;
  const x3 = cx + size * 0.4;
  const y3 = cy - size * 0.28;

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  if (p < 0.45) {
    const t = p / 0.45;
    ctx.lineTo(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
  } else {
    ctx.lineTo(x2, y2);
    const t = (p - 0.45) / 0.55;
    ctx.lineTo(x2 + (x3 - x2) * t, y2 + (y3 - y2) * t);
  }
  ctx.stroke();
  ctx.restore();
}

function drawCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  clickProgress = 0
) {
  ctx.save();
  if (clickProgress > 0 && clickProgress < 1) {
    const r = 8 + clickProgress * 28;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(53, 120, 200, ${0.7 * (1 - clickProgress)})`;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.translate(x, y);
  const scale = clickProgress > 0 && clickProgress < 0.3 ? 0.88 : 1;
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 22);
  ctx.lineTo(6, 16);
  ctx.lineTo(11, 25);
  ctx.lineTo(15, 23);
  ctx.lineTo(10, 14);
  ctx.lineTo(18, 14);
  ctx.closePath();
  ctx.fillStyle = '#172D4D';
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  accentHex: string,
  dark: boolean,
  sceneProgress: number
) {
  ctx.fillStyle = dark ? '#0B1320' : '#F4F6FA';
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural grid
  const step = 48;
  ctx.save();
  ctx.strokeStyle = dark ? 'rgba(148, 163, 184, 0.055)' : 'rgba(23, 45, 77, 0.042)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= w; x += step) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
  }
  for (let y = 0; y <= h; y += step) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
  }
  ctx.stroke();

  // Subtle moving geometric corner block (no neon glow)
  const drift = (sceneProgress - 0.5) * 18;
  ctx.fillStyle = dark ? 'rgba(53, 120, 200, 0.06)' : 'rgba(53, 120, 200, 0.045)';
  ctx.fillRect(w - 220 + drift, -40, 260, 220);

  // Top hairline brand accent bar
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, w, 4);
  ctx.restore();
}

function drawTopFrameHeader(
  ctx: CanvasRenderingContext2D,
  w: number,
  episode: MotionEpisode,
  sceneIndex: number,
  totalTime: number,
  currentTime: number,
  dark: boolean
) {
  const padX = w < 900 ? 44 : 64;
  const topY = w < 900 ? 44 : 38;

  // Brand mark (WF square + clean wordmark)
  drawRoundedRect(ctx, padX, topY, 34, 34, 8, '#172D4D');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('WF', padX + 17, topY + 17.5);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = dark ? '#F1F5F9' : '#172D4D';
  ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('WELLBORNE FLOW', padX + 46, topY + 17);

  // Clean unboxed episode metadata on right
  const rightText = `Épisode ${episode.number} · Scène ${sceneIndex + 1}/${episode.scenes.length} · ${formatTimecode(currentTime)} / ${formatTimecode(totalTime)}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = dark ? '#94A3B8' : '#667085';
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.fillText(rightText, w - padX, topY + 17);

  // Hairline divider
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.16)' : 'rgba(23,45,77,0.09)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, topY + 50);
  ctx.lineTo(w - padX, topY + 50);
  ctx.stroke();
}

function drawProgressRail(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  globalProgress: number,
  accentHex: string,
  dark: boolean
) {
  ctx.fillStyle = dark ? 'rgba(148,163,184,0.15)' : 'rgba(23,45,77,0.08)';
  ctx.fillRect(0, h - 6, w, 6);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, h - 6, w * clamp01(globalProgress), 6);
}

function drawSubtitleBar(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  text: string,
  alpha: number,
  dark: boolean
) {
  if (!text || alpha <= 0.01) return;
  const isPortrait = h > w;
  const padX = isPortrait ? 44 : 84;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = isPortrait
    ? '500 22px "DM Sans", sans-serif'
    : '500 19px "DM Sans", sans-serif';
  const maxTextW = w - padX * 2 - 48;
  const lines = wrapText(ctx, text, maxTextW).slice(0, 2);
  const lineH = isPortrait ? 30 : 27;
  const boxH = lines.length * lineH + 24;
  const boxW = Math.min(
    w - padX * 2,
    Math.max(...lines.map((l) => ctx.measureText(l).width), 200) + 48
  );
  const boxX = (w - boxW) / 2;
  const boxY = h - boxH - (isPortrait ? 54 : 34);

  drawRoundedRect(
    ctx,
    boxX,
    boxY,
    boxW,
    boxH,
    10,
    dark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(23, 45, 77, 0.94)'
  );

  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, boxY + 12 + lineH * idx + lineH / 2);
  });
  ctx.restore();
}

function drawSceneCopy(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  maxW: number,
  scene: MotionScene,
  p: number,
  dark: boolean,
  isPortrait: boolean
) {
  const kickerA = easeOutCubic(seg(p, 0.02, 0.22));
  const titleA = easeOutExpo(seg(p, 0.08, 0.34));
  const bodyA = easeOutCubic(seg(p, 0.18, 0.44));

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  // Quiet unboxed kicker
  ctx.globalAlpha = kickerA;
  ctx.fillStyle = scene.accentHex;
  ctx.font = `700 ${isPortrait ? 18 : 15}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(scene.kicker, x, y + (1 - kickerA) * 14);

  // Headline
  ctx.globalAlpha = titleA;
  ctx.fillStyle = dark ? '#F8FAFC' : '#172D4D';
  ctx.font = `800 ${isPortrait ? 38 : 36}px "Plus Jakarta Sans", sans-serif`;
  const afterTitle = drawWrappedText(
    ctx,
    scene.headline,
    x,
    y + (isPortrait ? 34 : 30) + (1 - titleA) * 20,
    maxW,
    isPortrait ? 46 : 44,
    3
  );

  // Body prose
  ctx.globalAlpha = bodyA;
  ctx.fillStyle = dark ? '#CBD5E1' : '#475467';
  ctx.font = `400 ${isPortrait ? 22 : 19}px "DM Sans", sans-serif`;
  const afterBody = drawWrappedText(
    ctx,
    scene.body,
    x,
    afterTitle + 16 + (1 - bodyA) * 16,
    maxW,
    isPortrait ? 32 : 28,
    4
  );

  ctx.restore();
  return afterBody;
}

// ============================================================================
// SCENE VISUAL MODULES (CLEAN ARCHITECTURAL MOCKUPS, NO SLOP)
// ============================================================================

function drawTitleIntro(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  episode: MotionEpisode,
  scene: MotionScene,
  p: number
) {
  // Deep navy editorial cover slide
  ctx.fillStyle = '#172D4D';
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural grid lines
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= w; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
    ctx.stroke();
  }
  ctx.restore();

  // Accent bar sweep on left/top
  const barP = easeOutExpo(seg(p, 0, 0.45));
  ctx.fillStyle = scene.accentHex;
  ctx.fillRect(0, 0, w * barP, 8);

  const isPortrait = h > w;
  const padX = isPortrait ? 58 : 108;
  const centerY = isPortrait ? h * 0.42 : h * 0.48;

  // WF Emblem
  const badgeP = easeOutBack(seg(p, 0.04, 0.36));
  ctx.save();
  ctx.translate(padX + 28, centerY - (isPortrait ? 185 : 155));
  ctx.scale(badgeP, badgeP);
  drawRoundedRect(ctx, -28, -28, 56, 56, 14, scene.accentHex);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 22px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('WF', 0, 1);
  ctx.restore();

  // Quiet wordmark beside emblem
  ctx.save();
  ctx.globalAlpha = easeOutCubic(seg(p, 0.1, 0.38));
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('WELLBORNE FLOW', padX + 74, centerY - (isPortrait ? 185 : 155));

  // Kicker
  const kA = easeOutCubic(seg(p, 0.16, 0.42));
  ctx.globalAlpha = kA;
  ctx.fillStyle = '#93C5FD';
  ctx.font = `600 ${isPortrait ? 20 : 18}px "JetBrains Mono", monospace`;
  ctx.fillText(scene.kicker, padX, centerY - (isPortrait ? 110 : 84) + (1 - kA) * 12);

  // Giant clean headline
  const tA = easeOutExpo(seg(p, 0.22, 0.56));
  ctx.globalAlpha = tA;
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'top';
  ctx.font = `800 ${isPortrait ? 52 : 58}px "Plus Jakarta Sans", sans-serif`;
  const afterH = drawWrappedText(
    ctx,
    scene.headline,
    padX,
    centerY - (isPortrait ? 78 : 54) + (1 - tA) * 26,
    w - padX * 2,
    isPortrait ? 62 : 68,
    3
  );

  // Accent divider rule
  const ruleW = 92 * easeOutExpo(seg(p, 0.32, 0.65));
  ctx.fillStyle = scene.accentHex;
  ctx.fillRect(padX, afterH + 22, ruleW, 5);

  // Subtitle
  const bA = easeOutCubic(seg(p, 0.38, 0.68));
  ctx.globalAlpha = bA;
  ctx.fillStyle = '#CBD5E1';
  ctx.font = `400 ${isPortrait ? 25 : 23}px "DM Sans", sans-serif`;
  drawWrappedText(ctx, scene.body, padX, afterH + 46 + (1 - bA) * 14, w - padX * 2 - 40, 34, 3);

  // Episode number anchor bottom right
  ctx.globalAlpha = easeOutCubic(seg(p, 0.28, 0.58)) * 0.16;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 ${isPortrait ? 150 : 190}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(episode.number, w - padX + 10, h - (isPortrait ? 110 : 76));

  ctx.restore();
}

function drawSidebarMockup(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  p: number,
  dark: boolean
) {
  const cardBg = dark ? '#111C2E' : '#FFFFFF';
  const borderCol = dark ? '#24334B' : '#E2E8F0';
  const enter = easeOutExpo(seg(p, 0.08, 0.42));

  ctx.save();
  ctx.globalAlpha = enter;
  ctx.translate(0, (1 - enter) * 28);
  drawRoundedRect(ctx, bx, by, bw, bh, 14, cardBg, borderCol, 1.5);

  // Sidebar navy panel
  const sideW = Math.round(bw * 0.36);
  ctx.save();
  roundRectPath(ctx, bx, by, sideW, bh, 14);
  ctx.clip();
  ctx.fillStyle = '#172D4D';
  ctx.fillRect(bx, by, sideW, bh);
  ctx.restore();
  ctx.fillStyle = '#172D4D';
  ctx.fillRect(bx + sideW - 14, by, 14, bh);

  // Brand inside mock sidebar
  drawRoundedRect(ctx, bx + 18, by + 20, 24, 24, 6, '#3578C8');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('WF', bx + 30, by + 32.5);
  ctx.textAlign = 'left';
  ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('WELLBORNE', bx + 50, by + 32.5);

  const items = [
    'Tableau de bord',
    'Mes tâches',
    'Espace commun',
    'Mes missions',
    'Planning',
    'Bilan 15h30',
    'Messagerie',
    'Notifications',
  ];

  const activeIdx = Math.min(items.length - 1, Math.floor(seg(p, 0.25, 0.92) * 5));
  const rowH = Math.min(40, (bh - 84) / items.length);

  items.forEach((label, idx) => {
    const ry = by + 64 + idx * rowH;
    const isAct = idx === activeIdx;
    if (isAct) {
      drawRoundedRect(ctx, bx + 12, ry, sideW - 24, rowH - 6, 7, '#3578C8');
    }
    ctx.fillStyle = isAct ? '#FFFFFF' : '#CBD5E1';
    ctx.font = `${isAct ? 600 : 400} ${bw < 520 ? 12 : 13}px "DM Sans", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + 24, ry + (rowH - 6) / 2);
  });

  // Main preview area on right of mockup
  const mx = bx + sideW + 24;
  const mw = bw - sideW - 48;
  ctx.fillStyle = dark ? '#F1F5F9' : '#172D4D';
  ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(items[activeIdx], mx, by + 26);

  ctx.fillStyle = dark ? '#94A3B8' : '#667085';
  ctx.font = '400 12px "DM Sans", sans-serif';
  ctx.fillText('Vue active synchronisée en temps réel', mx, by + 50);

  // Content rows inside mock
  const barColors = ['#3578C8', '#16A36A', '#D97706', '#0284C7'];
  for (let i = 0; i < 4; i += 1) {
    const cy = by + 88 + i * Math.min(72, (bh - 116) / 4);
    const cardH = Math.min(58, (bh - 140) / 4);
    const itemP = easeOutCubic(seg(p, 0.16 + i * 0.08, 0.45 + i * 0.08));
    ctx.save();
    ctx.globalAlpha = enter * itemP;
    drawRoundedRect(ctx, mx, cy, mw, cardH, 8, dark ? '#172338' : '#F8FAFC', borderCol, 1);
    drawRoundedRect(ctx, mx + 14, cy + cardH / 2 - 4, 8, 8, 4, barColors[i % barColors.length]);
    drawRoundedRect(
      ctx,
      mx + 34,
      cy + 14,
      mw * (0.42 + (i % 2) * 0.18),
      10,
      4,
      dark ? '#334155' : '#CBD5E1'
    );
    drawRoundedRect(
      ctx,
      mx + 34,
      cy + 32,
      mw * (0.28 + ((i + 1) % 2) * 0.15),
      8,
      4,
      dark ? '#1E293B' : '#E2E8F0'
    );
    ctx.restore();
  }

  // Animated cursor pointing to active sidebar item
  const cursorT = easeInOutCubic(seg(p, 0.2, 0.88));
  const targetY = by + 64 + activeIdx * rowH + (rowH - 6) / 2;
  drawCursor(ctx, bx + sideW * 0.72, targetY + (1 - cursorT) * 16, (p * 3) % 1);

  ctx.restore();
}

function drawTaskCreationMockup(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  p: number,
  dark: boolean
) {
  const cardBg = dark ? '#111C2E' : '#FFFFFF';
  const borderCol = dark ? '#24334B' : '#E2E8F0';
  const enter = easeOutExpo(seg(p, 0.06, 0.35));

  ctx.save();
  ctx.globalAlpha = enter;
  ctx.translate(0, (1 - enter) * 24);
  drawRoundedRect(ctx, bx, by, bw, bh, 14, cardBg, borderCol, 1.5);

  ctx.fillStyle = dark ? '#F1F5F9' : '#172D4D';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText('Nouvelle tâche', bx + 28, by + 24);

  // Field 1: Title typing animation
  const fx = bx + 28;
  const fw = bw - 56;
  ctx.fillStyle = dark ? '#94A3B8' : '#475467';
  ctx.font = '600 12px "DM Sans", sans-serif';
  ctx.fillText('Titre de la tâche', fx, by + 66);
  drawRoundedRect(ctx, fx, by + 88, fw, 42, 8, dark ? '#0B1320' : '#F8FAFC', '#3578C8', 1.5);
  const fullTitle = 'Préparer le rapport client mensuel';
  const typedLen = Math.floor(fullTitle.length * seg(p, 0.16, 0.5));
  ctx.fillStyle = dark ? '#F1F5F9' : '#172D4D';
  ctx.font = '500 14px "DM Sans", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(fullTitle.slice(0, typedLen) + (typedLen < fullTitle.length ? '|' : ''), fx + 14, by + 109);

  // Field 2 & 3: Priority + Due Date
  const halfW = (fw - 16) / 2;
  ctx.textBaseline = 'top';
  ctx.fillStyle = dark ? '#94A3B8' : '#475467';
  ctx.font = '600 12px "DM Sans", sans-serif';
  ctx.fillText('Priorité', fx, by + 150);
  drawRoundedRect(ctx, fx, by + 172, halfW, 40, 8, dark ? '#0B1320' : '#F8FAFC', borderCol, 1);
  ctx.fillStyle = '#D97706';
  ctx.font = '600 13px "DM Sans", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('Élevée', fx + 14, by + 192);

  ctx.textBaseline = 'top';
  ctx.fillStyle = dark ? '#94A3B8' : '#475467';
  ctx.font = '600 12px "DM Sans", sans-serif';
  ctx.fillText('Échéance', fx + halfW + 16, by + 150);
  drawRoundedRect(ctx, fx + halfW + 16, by + 172, halfW, 40, 8, dark ? '#0B1320' : '#F8FAFC', borderCol, 1);
  ctx.fillStyle = dark ? '#E2E8F0' : '#172D4D';
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText('Demain · 17h00', fx + halfW + 30, by + 192);

  // Subtasks animated check-in
  const subtasks = ['Rassembler les données', 'Vérifier les indicateurs', 'Joindre le PDF final'];
  ctx.textBaseline = 'top';
  ctx.fillStyle = dark ? '#94A3B8' : '#475467';
  ctx.font = '600 12px "DM Sans", sans-serif';
  ctx.fillText('Sous-tâches', fx, by + 232);

  subtasks.forEach((st, idx) => {
    const sy = by + 256 + idx * 36;
    const itemA = easeOutCubic(seg(p, 0.36 + idx * 0.1, 0.54 + idx * 0.1));
    ctx.save();
    ctx.globalAlpha = enter * itemA;
    drawRoundedRect(ctx, fx, sy + 2, 18, 18, 4, '#EAF2FC', '#3578C8', 1.2);
    ctx.fillStyle = dark ? '#E2E8F0' : '#172D4D';
    ctx.font = '500 13px "DM Sans", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(st, fx + 28, sy + 11);
    ctx.restore();
  });

  // Submit button
  const btnY = by + bh - 64;
  const clicked = seg(p, 0.72, 0.88);
  const btnColor = clicked > 0.45 ? '#16A36A' : '#3578C8';
  drawRoundedRect(ctx, fx, btnY, fw, 42, 8, btnColor);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(clicked > 0.45 ? 'Tâche enregistrée' : 'Créer la tâche', fx + fw / 2, btnY + 21);

  if (p > 0.55) {
    drawCursor(ctx, fx + fw * 0.62, btnY + 26, seg(p, 0.68, 0.92));
  }

  ctx.restore();
}

function drawTaskProgressBoard(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  p: number,
  dark: boolean
) {
  const cardBg = dark ? '#111C2E' : '#FFFFFF';
  const borderCol = dark ? '#24334B' : '#E2E8F0';
  const enter = easeOutExpo(seg(p, 0.06, 0.35));

  ctx.save();
  ctx.globalAlpha = enter;
  drawRoundedRect(ctx, bx, by, bw, bh, 14, cardBg, borderCol, 1.5);

  // Search bar header
  drawRoundedRect(ctx, bx + 24, by + 22, bw - 180, 38, 8, dark ? '#0B1320' : '#F4F6FA', borderCol, 1);
  ctx.fillStyle = dark ? '#94A3B8' : '#667085';
  ctx.font = '400 13px "DM Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Rechercher une tâche ou une mission…', bx + 40, by + 41);

  drawRoundedRect(ctx, bx + bw - 144, by + 22, 120, 38, 8, '#3578C8');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('+ Nouvelle', bx + bw - 84, by + 41);

  // Animated progress card
  const cx = bx + 24;
  const cw = bw - 48;
  const cy = by + 84;
  drawRoundedRect(ctx, cx, cy, cw, bh - 110, 10, dark ? '#162338' : '#F8FAFC', borderCol, 1);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = dark ? '#F1F5F9' : '#172D4D';
  ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Suivi des sous-tâches en direct', cx + 22, cy + 20);

  const tasks = [
    { label: 'Collecter les justificatifs', checkAt: 0.25 },
    { label: 'Mettre à jour la synthèse', checkAt: 0.48 },
    { label: 'Relire et publier le livrable', checkAt: 0.72 },
  ];

  let doneCount = 0;
  tasks.forEach((item, idx) => {
    const ry = cy + 62 + idx * 48;
    const isDone = p >= item.checkAt;
    if (isDone) doneCount += 1;
    const checkAnim = seg(p, item.checkAt, item.checkAt + 0.14);

    drawRoundedRect(
      ctx,
      cx + 22,
      ry + 4,
      22,
      22,
      6,
      isDone ? '#16A36A' : dark ? '#0B1320' : '#FFFFFF',
      isDone ? '#16A36A' : '#94A3B8',
      1.5
    );
    if (isDone) drawCheckIcon(ctx, cx + 33, ry + 15, 13, '#FFFFFF', checkAnim);

    ctx.fillStyle = isDone
      ? dark
        ? '#94A3B8'
        : '#667085'
      : dark
      ? '#F1F5F9'
      : '#172D4D';
    ctx.font = `${isDone ? 500 : 600} 14px "DM Sans", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(item.label, cx + 56, ry + 15);
  });

  // Animated progress bar positioned safely below the 3 subtask rows
  const pct = Math.round(
    (seg(p, 0.25, 0.4) * 33.3 + seg(p, 0.48, 0.63) * 33.3 + seg(p, 0.72, 0.87) * 33.4)
  );
  const py = Math.min(cy + bh - 140, Math.max(cy + 236, cy + bh - 166));
  ctx.fillStyle = dark ? '#94A3B8' : '#475467';
  ctx.font = '600 12px "DM Sans", sans-serif';
  ctx.textBaseline = 'bottom';
  ctx.fillText('Progression automatique', cx + 22, py - 8);
  ctx.textAlign = 'right';
  ctx.fillStyle = pct === 100 ? '#16A36A' : '#3578C8';
  ctx.font = '700 14px "JetBrains Mono", monospace';
  ctx.fillText(`${pct}%`, cx + cw - 22, py - 8);

  drawRoundedRect(ctx, cx + 22, py, cw - 44, 12, 6, dark ? '#24334B' : '#E2E8F0');
  if (pct > 0) {
    drawRoundedRect(
      ctx,
      cx + 22,
      py,
      Math.max(12, ((cw - 44) * pct) / 100),
      12,
      6,
      doneCount === 3 ? '#16A36A' : '#3578C8'
    );
  }

  ctx.restore();
}

function drawMissionColorStates(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  p: number,
  dark: boolean
) {
  const states = [
    {
      label: 'Mission affectée',
      sub: 'Nouvelle mission reçue dans votre espace',
      bg: '#122645',
      accent: '#3B82F6',
      tag: 'Bleu · Réception',
    },
    {
      label: 'Mission acceptée',
      sub: 'Tâche individuelle créée automatiquement',
      bg: '#0D2A20',
      accent: '#16A36A',
      tag: 'Vert · En cours',
    },
    {
      label: 'Refus ou corrections',
      sub: 'Motif transmis au responsable pour ajustement',
      bg: '#2B1218',
      accent: '#DC4545',
      tag: 'Rouge · Action requise',
    },
    {
      label: 'Travail soumis',
      sub: 'Transmis pour contrôle et validation',
      bg: '#0D272A',
      accent: '#14B8A6',
      tag: 'Sarcelle · Validation',
    },
  ];

  const gap = 16;
  const cardH = Math.floor((bh - gap * 3) / 4);

  states.forEach((st, idx) => {
    const start = 0.08 + idx * 0.16;
    const itemP = easeOutBack(seg(p, start, start + 0.24));
    const isHighlighted =
      p >= start + 0.06 && (idx === states.length - 1 || p < start + 0.22);

    const cy = by + idx * (cardH + gap);
    const slideX = (1 - clamp01(itemP)) * 42;

    ctx.save();
    ctx.globalAlpha = clamp01(itemP) * (isHighlighted || p > 0.78 ? 1 : dark ? 0.65 : 0.78);
    ctx.translate(slideX, 0);

    drawRoundedRect(ctx, bx, cy, bw, cardH, 12, st.bg, st.accent, isHighlighted ? 2.5 : 1.2);
    // Clean color indicator chip (proportional square bar inside card, not outer left border)
    drawRoundedRect(ctx, bx + 18, cy + cardH / 2 - 14, 10, 28, 5, st.accent);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${cardH < 82 ? 17 : 19}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(st.label, bx + 44, cy + Math.max(14, cardH * 0.2));

    ctx.fillStyle = '#CBD5E1';
    ctx.font = `400 ${cardH < 82 ? 13 : 14}px "DM Sans", sans-serif`;
    ctx.fillText(st.sub, bx + 44, cy + Math.max(40, cardH * 0.56));

    // Right color tag text
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = st.accent;
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillText(st.tag, bx + bw - 20, cy + cardH / 2);
    ctx.restore();
  });
}

function drawMissionAcceptSplit(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  p: number,
  dark: boolean
) {
  const cardBg = dark ? '#111C2E' : '#FFFFFF';
  const borderCol = dark ? '#24334B' : '#E2E8F0';
  const enter = easeOutExpo(seg(p, 0.05, 0.34));
  const accepted = p > 0.54;

  ctx.save();
  ctx.globalAlpha = enter;
  drawRoundedRect(
    ctx,
    bx,
    by,
    bw,
    bh * 0.54,
    14,
    accepted ? (dark ? '#0D2A20' : '#ECFDF5') : cardBg,
    accepted ? '#16A36A' : '#3578C8',
    2
  );

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = accepted ? '#16A36A' : '#3578C8';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.fillText(accepted ? 'STATUT : ACCEPTÉE' : 'STATUT : EN ATTENTE', bx + 24, by + 22);

  ctx.fillStyle = dark ? '#F8FAFC' : '#172D4D';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Mise à jour du dossier client', bx + 24, by + 48);

  ctx.fillStyle = dark ? '#CBD5E1' : '#475467';
  ctx.font = '400 13px "DM Sans", sans-serif';
  ctx.fillText('Affectée par le responsable · Échéance : Vendredi', bx + 24, by + 80);

  // Buttons
  const btnY = by + bh * 0.54 - 58;
  drawRoundedRect(ctx, bx + 24, btnY, 152, 38, 8, '#16A36A');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(accepted ? 'Acceptée' : 'Accepter', bx + 100, btnY + 19);

  drawRoundedRect(ctx, bx + 190, btnY, 120, 38, 8, dark ? '#1E293B' : '#F8FAFC', '#DC4545', 1.2);
  ctx.fillStyle = '#DC4545';
  ctx.fillText('Refuser', bx + 250, btnY + 19);

  // Automatically spawned individual task card
  const spawnP = easeOutBack(seg(p, 0.54, 0.82));
  if (spawnP > 0.02) {
    const ty = by + bh * 0.62;
    const th = bh * 0.36;
    ctx.save();
    ctx.globalAlpha = clamp01(spawnP);
    ctx.translate(0, (1 - clamp01(spawnP)) * 22);
    drawRoundedRect(ctx, bx, ty, bw, th, 14, cardBg, '#16A36A', 1.5);
    drawRoundedRect(ctx, bx + 24, ty + th / 2 - 18, 36, 36, 18, '#16A36A');
    drawCheckIcon(ctx, bx + 42, ty + th / 2, 16, '#FFFFFF', seg(p, 0.62, 0.84));
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = dark ? '#F8FAFC' : '#172D4D';
    ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Tâche individuelle créée automatiquement', bx + 76, ty + th * 0.27);
    ctx.fillStyle = dark ? '#94A3B8' : '#667085';
    ctx.font = '400 13px "DM Sans", sans-serif';
    ctx.fillText('Progression indépendante · Visible dans Mes tâches', bx + 76, ty + th * 0.56);
    ctx.restore();
  }

  // Cursor click
  if (p > 0.24 && p < 0.72) {
    drawCursor(ctx, bx + 112, btnY + 24, seg(p, 0.44, 0.68));
  }

  ctx.restore();
}

function drawDailyRhythmTimeline(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  p: number,
  dark: boolean
) {
  const slots = [
    {
      time: '15h30',
      title: 'Bilan journalier',
      desc: 'Notez concrètement ce que vous avez réalisé dans la journée.',
      accent: '#0284C7',
      bg: dark ? '#0E2538' : '#F0F9FF',
    },
    {
      time: '20h00',
      title: 'Planification de demain',
      desc: 'Renseignez les tâches prioritaires prévues pour le lendemain.',
      accent: '#4F46E5',
      bg: dark ? '#1A1D42' : '#EEF2FF',
    },
    {
      time: '21h00',
      title: 'Contrôle des non soldées',
      desc: 'Vérifiez les tâches du jour encore ouvertes avant clôture.',
      accent: '#D97706',
      bg: dark ? '#2B1F0D' : '#FFFBEB',
    },
  ];

  // Horizontal or vertical connector line
  const gap = 20;
  const cardH = Math.floor((bh - gap * 2) / 3);
  const lineX = bx + 54;

  ctx.save();
  ctx.strokeStyle = dark ? '#334155' : '#CBD5E1';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(lineX, by + 36);
  ctx.lineTo(lineX, by + 36 + (bh - 72) * easeInOutCubic(seg(p, 0.08, 0.85)));
  ctx.stroke();

  slots.forEach((slot, idx) => {
    const start = 0.1 + idx * 0.22;
    const sp = easeOutBack(seg(p, start, start + 0.25));
    const cy = by + idx * (cardH + gap);

    ctx.save();
    ctx.globalAlpha = clamp01(sp);
    ctx.translate((1 - clamp01(sp)) * 28, 0);

    // Time node circle
    drawRoundedRect(ctx, lineX - 48, cy + cardH / 2 - 22, 96, 44, 10, slot.accent);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(slot.time, lineX, cy + cardH / 2 + 1);

    // Right card
    const rx = bx + 124;
    const rw = bw - 124;
    drawRoundedRect(ctx, rx, cy, rw, cardH, 12, slot.bg, slot.accent, 1.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = dark ? '#F8FAFC' : '#172D4D';
    ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(slot.title, rx + 22, cy + Math.max(18, cardH * 0.22));
    ctx.fillStyle = dark ? '#CBD5E1' : '#475467';
    ctx.font = '400 14px "DM Sans", sans-serif';
    drawWrappedText(ctx, slot.desc, rx + 22, cy + Math.max(46, cardH * 0.52), rw - 44, 21, 2);

    ctx.restore();
  });

  ctx.restore();
}

function drawNotificationStack(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  p: number
) {
  const cards = [
    {
      badge: 'Bilan 15h30',
      cta: 'Faire mon bilan',
      title: 'Consignez vos réalisations du jour',
      bg: '#0E2538',
      accent: '#0EA5E9',
    },
    {
      badge: 'Planification 20h00',
      cta: 'Planifier demain',
      title: 'Notez vos tâches prévues pour demain',
      bg: '#1A1D42',
      accent: '#6366F1',
    },
    {
      badge: 'Contrôle 21h00',
      cta: 'Consulter',
      title: 'Vérifiez vos tâches non soldées du jour',
      bg: '#2B1F0D',
      accent: '#F59E0B',
    },
  ];

  const gap = 18;
  const ch = Math.min(116, Math.floor((bh - gap * 2) / 3));
  cards.forEach((c, i) => {
    const itemP = easeOutExpo(seg(p, 0.1 + i * 0.16, 0.4 + i * 0.16));
    const cy = by + i * (ch + gap) + (1 - itemP) * 26;
    ctx.save();
    ctx.globalAlpha = itemP;
    drawRoundedRect(ctx, bx, cy, bw, ch, 12, c.bg, c.accent, 1.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = c.accent;
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.fillText(c.badge, bx + 22, cy + 20);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(c.title, bx + 22, cy + 44);

    drawRoundedRect(ctx, bx + bw - 156, cy + ch / 2 - 18, 136, 36, 8, c.accent);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(c.cta, bx + bw - 88, cy + ch / 2);
    ctx.restore();
  });
}

function drawMessengerMockup(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  p: number,
  dark: boolean,
  withAttachment: boolean
) {
  const cardBg = dark ? '#111C2E' : '#FFFFFF';
  const borderCol = dark ? '#24334B' : '#E2E8F0';
  const enter = easeOutExpo(seg(p, 0.05, 0.34));

  ctx.save();
  ctx.globalAlpha = enter;
  drawRoundedRect(ctx, bx, by, bw, bh, 14, cardBg, borderCol, 1.5);

  // Header
  drawRoundedRect(ctx, bx, by, bw, 56, 14, '#0E2623');
  ctx.fillStyle = '#0E2623';
  ctx.fillRect(bx, by + 40, bw, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(withAttachment ? 'Message direct · Équipe' : 'Canal général', bx + 22, by + 28);

  const bubbles = withAttachment
    ? [
        { side: 'left', text: 'Peux-tu me partager la version validée ?' },
        { side: 'right', text: 'C’est envoyé en pièce jointe ci-dessous.' },
      ]
    : [
        { side: 'left', text: 'Bonjour à tous, la réunion commence à 10h00.' },
        { side: 'right', text: 'Bien reçu, mes tâches sont prêtes.' },
      ];

  bubbles.forEach((b, idx) => {
    const bp = easeOutBack(seg(p, 0.18 + idx * 0.22, 0.44 + idx * 0.22));
    const my = by + 84 + idx * 78;
    const msgW = Math.min(bw * 0.72, 360);
    const mx = b.side === 'right' ? bx + bw - msgW - 22 : bx + 22;
    ctx.save();
    ctx.globalAlpha = clamp01(bp);
    ctx.translate(0, (1 - clamp01(bp)) * 16);
    drawRoundedRect(
      ctx,
      mx,
      my,
      msgW,
      56,
      10,
      b.side === 'right' ? '#16A36A' : dark ? '#1E293B' : '#F1F5F9'
    );
    ctx.fillStyle = b.side === 'right' ? '#FFFFFF' : dark ? '#F1F5F9' : '#172D4D';
    ctx.font = '500 13px "DM Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    drawWrappedText(ctx, b.text, mx + 16, my + 20, msgW - 32, 18, 2);
    ctx.restore();
  });

  if (withAttachment) {
    const ap = easeOutBack(seg(p, 0.56, 0.8));
    ctx.save();
    ctx.globalAlpha = clamp01(ap);
    const aw = Math.min(bw * 0.72, 340);
    const ax = bx + bw - aw - 22;
    const ay = by + 240;
    drawRoundedRect(ctx, ax, ay, aw, 58, 10, dark ? '#0D2A20' : '#ECFDF5', '#16A36A', 1.5);
    drawRoundedRect(ctx, ax + 14, ay + 13, 32, 32, 6, '#16A36A');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PDF', ax + 30, ay + 29.5);
    ctx.textAlign = 'left';
    ctx.fillStyle = dark ? '#F1F5F9' : '#172D4D';
    ctx.font = '600 13px "DM Sans", sans-serif';
    ctx.fillText('Compte-rendu-validé.pdf', ax + 58, ay + 22);
    ctx.fillStyle = '#16A36A';
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText('Prêt à télécharger', ax + 58, ay + 40);
    ctx.restore();
  }

  // Input bar
  drawRoundedRect(ctx, bx + 20, by + bh - 56, bw - 96, 38, 8, dark ? '#0B1320' : '#F4F6FA', borderCol, 1);
  ctx.fillStyle = dark ? '#64748B' : '#94A3B8';
  ctx.font = '400 12px "DM Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Écrire un message…', bx + 34, by + bh - 37);
  drawRoundedRect(ctx, bx + bw - 66, by + bh - 56, 46, 38, 8, '#16A36A');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('OK', bx + bw - 43, by + bh - 37);

  ctx.restore();
}

function drawPwaInstallMockup(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  p: number,
  dark: boolean
) {
  const cardBg = dark ? '#111C2E' : '#FFFFFF';
  const borderCol = dark ? '#24334B' : '#E2E8F0';
  const enter = easeOutExpo(seg(p, 0.05, 0.34));
  const installed = p > 0.62;

  ctx.save();
  ctx.globalAlpha = enter;
  drawRoundedRect(ctx, bx, by, bw, bh, 14, cardBg, borderCol, 1.5);

  // Mock browser top bar
  drawRoundedRect(ctx, bx, by, bw, 58, 14, dark ? '#162338' : '#F1F5F9');
  ctx.fillStyle = dark ? '#162338' : '#F1F5F9';
  ctx.fillRect(bx, by + 40, bw, 18);

  // Brand + Install button in mock header
  drawRoundedRect(ctx, bx + 20, by + 15, 28, 28, 6, '#172D4D');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('WF', bx + 34, by + 29.5);

  const btnColor = installed ? '#16A36A' : '#3578C8';
  drawRoundedRect(ctx, bx + bw - 148, by + 13, 128, 32, 8, btnColor);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(installed ? 'Installée' : 'Installer', bx + bw - 84, by + 29.5);

  // Center desktop icon reveal
  const iconScale = easeOutBack(seg(p, 0.56, 0.85));
  const cx = bx + bw / 2;
  const cy = by + bh * 0.56;

  if (!installed) {
    ctx.fillStyle = dark ? '#CBD5E1' : '#475467';
    ctx.font = '500 15px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Cliquez sur « Installer » dans la barre supérieure', cx, cy);
  } else {
    ctx.save();
    ctx.translate(cx, cy - 18);
    ctx.scale(iconScale, iconScale);
    drawRoundedRect(ctx, -46, -46, 92, 92, 22, '#172D4D', '#3578C8', 3);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 34px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('WF', 0, 2);
    ctx.restore();
    ctx.fillStyle = dark ? '#F8FAFC' : '#172D4D';
    ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('WELLBORNE FLOW', cx, cy + 52);
    ctx.fillStyle = '#16A36A';
    ctx.font = '600 13px "DM Sans", sans-serif';
    ctx.fillText('Disponible sur votre bureau', cx, cy + 78);
  }

  if (p > 0.2 && p < 0.7) {
    drawCursor(ctx, bx + bw - 80, by + 32, seg(p, 0.44, 0.68));
  }

  ctx.restore();
}

function drawOutroChecklist(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  scene: MotionScene,
  p: number,
  dark: boolean
) {
  const bullets = scene.bullets || [];
  const gap = 16;
  const rowH = Math.min(76, Math.floor((bh - gap * Math.max(0, bullets.length - 1)) / Math.max(1, bullets.length)));

  bullets.forEach((text, idx) => {
    const start = 0.14 + idx * 0.14;
    const itemP = easeOutExpo(seg(p, start, start + 0.28));
    const checkP = seg(p, start + 0.12, start + 0.28);
    const ry = by + idx * (rowH + gap);

    ctx.save();
    ctx.globalAlpha = itemP;
    ctx.translate((1 - itemP) * 24, 0);
    drawRoundedRect(
      ctx,
      bx,
      ry,
      bw,
      rowH,
      12,
      dark ? '#111C2E' : '#FFFFFF',
      dark ? '#24334B' : '#E2E8F0',
      1.5
    );
    drawRoundedRect(ctx, bx + 20, ry + rowH / 2 - 16, 32, 32, 16, scene.accentHex);
    drawCheckIcon(ctx, bx + 36, ry + rowH / 2, 15, '#FFFFFF', checkP);

    ctx.fillStyle = dark ? '#F8FAFC' : '#172D4D';
    ctx.font = `600 ${rowH < 64 ? 15 : 17}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    drawWrappedText(ctx, text, bx + 68, ry + rowH / 2 - 8, bw - 92, 22, 2);
    ctx.restore();
  });
}

function drawAdminUsersPanel(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  p: number,
  dark: boolean
) {
  const cardBg = dark ? '#111C2E' : '#FFFFFF';
  const borderCol = dark ? '#24334B' : '#E2E8F0';
  const enter = easeOutExpo(seg(p, 0.05, 0.32));

  ctx.save();
  ctx.globalAlpha = enter;
  drawRoundedRect(ctx, bx, by, bw, bh, 14, cardBg, borderCol, 1.5);

  ctx.fillStyle = dark ? '#F8FAFC' : '#172D4D';
  ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Utilisateurs & rôles', bx + 24, by + 22);

  ctx.fillStyle = dark ? '#94A3B8' : '#667085';
  ctx.font = '400 12px "DM Sans", sans-serif';
  ctx.fillText('Activation des comptes vérifiés et attribution des permissions', bx + 24, by + 48);

  const users = [
    { name: 'Collaborateur A', role: 'Employé', status: p > 0.56 ? 'Actif' : 'En attente', active: p > 0.56 },
    { name: 'Collaborateur B', role: 'Responsable', status: 'Actif', active: true },
    { name: 'Collaborateur C', role: 'Employé', status: 'Actif', active: true },
  ];

  const rowH = Math.min(82, Math.floor((bh - 110) / 3));
  users.forEach((u, idx) => {
    const ry = by + 84 + idx * (rowH + 12);
    const itemP = easeOutCubic(seg(p, 0.14 + idx * 0.12, 0.4 + idx * 0.12));
    ctx.save();
    ctx.globalAlpha = enter * itemP;
    drawRoundedRect(ctx, bx + 24, ry, bw - 48, rowH, 10, dark ? '#162338' : '#F8FAFC', borderCol, 1);

    drawRoundedRect(ctx, bx + 40, ry + rowH / 2 - 18, 36, 36, 18, idx === 0 && !u.active ? '#D97706' : '#3578C8');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(u.name.slice(-1), bx + 58, ry + rowH / 2);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = dark ? '#F8FAFC' : '#172D4D';
    ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(u.name, bx + 92, ry + rowH * 0.24);
    ctx.fillStyle = dark ? '#94A3B8' : '#667085';
    ctx.font = '500 12px "DM Sans", sans-serif';
    ctx.fillText(`Rôle : ${u.role} · ${u.status}`, bx + 92, ry + rowH * 0.56);

    const btnW = 104;
    const btnX = bx + bw - 48 - btnW - 10;
    const btnY = ry + rowH / 2 - 17;
    drawRoundedRect(ctx, btnX, btnY, btnW, 34, 8, u.active ? '#16A36A' : '#3578C8');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(u.active ? 'Actif' : 'Activer', btnX + btnW / 2, btnY + 17);
    ctx.restore();
  });

  if (p > 0.28 && p < 0.72) {
    drawCursor(ctx, bx + bw - 104, by + 84 + rowH / 2 + 4, seg(p, 0.46, 0.68));
  }
  ctx.restore();
}

function drawValidation2StepFlow(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  p: number,
  dark: boolean
) {
  const cardBg = dark ? '#111C2E' : '#FFFFFF';
  const borderCol = dark ? '#24334B' : '#E2E8F0';
  const gap = 22;
  const topH = Math.floor((bh - gap) * 0.48);
  const botH = bh - gap - topH;

  // Step 1/2 Collaborateur
  const s1 = easeOutExpo(seg(p, 0.08, 0.36));
  ctx.save();
  ctx.globalAlpha = s1;
  drawRoundedRect(ctx, bx, by, bw, topH, 14, dark ? '#0D272A' : '#F0FDFA', '#0D9488', 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#0D9488';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.fillText('ÉTAPE 1 / 2 · COLLABORATEUR', bx + 24, by + 22);
  ctx.fillStyle = dark ? '#F8FAFC' : '#172D4D';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Travail soumis avec note de livrable', bx + 24, by + 48);
  ctx.fillStyle = dark ? '#CBD5E1' : '#475467';
  ctx.font = '400 13px "DM Sans", sans-serif';
  ctx.fillText('L’administrateur est alerté instantanément (notification sarcelle).', bx + 24, by + 80);
  ctx.restore();

  // Step 2/2 Admin
  const s2 = easeOutBack(seg(p, 0.42, 0.72));
  const ty = by + topH + gap;
  const settled = p > 0.72;
  ctx.save();
  ctx.globalAlpha = clamp01(s2);
  ctx.translate(0, (1 - clamp01(s2)) * 22);
  drawRoundedRect(ctx, bx, ty, bw, botH, 14, settled ? (dark ? '#0D2A20' : '#ECFDF5') : cardBg, '#16A36A', 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#16A36A';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.fillText('ÉTAPE 2 / 2 · ADMINISTRATEUR', bx + 24, ty + 22);
  ctx.fillStyle = dark ? '#F8FAFC' : '#172D4D';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(settled ? 'Validée & archivée définitivement' : 'Choix du statut financier obligatoire', bx + 24, ty + 48);

  const chipW = (bw - 64) / 2;
  const cy = ty + botH - 60;
  drawRoundedRect(ctx, bx + 24, cy, chipW, 38, 8, '#16A36A');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Déjà payé / soldé', bx + 24 + chipW / 2, cy + 19);

  drawRoundedRect(ctx, bx + 40 + chipW, cy, chipW, 38, 8, dark ? '#2B1F0D' : '#FFFBEB', '#D97706', 1.5);
  ctx.fillStyle = '#D97706';
  ctx.fillText('Non soldé', bx + 40 + chipW + chipW / 2, cy + 19);

  ctx.restore();
}

function drawCalendarGridView(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  p: number,
  dark: boolean
) {
  const cardBg = dark ? '#111C2E' : '#FFFFFF';
  const borderCol = dark ? '#24334B' : '#E2E8F0';
  const enter = easeOutExpo(seg(p, 0.06, 0.34));

  ctx.save();
  ctx.globalAlpha = enter;
  drawRoundedRect(ctx, bx, by, bw, bh, 14, cardBg, borderCol, 1.5);

  ctx.fillStyle = dark ? '#F8FAFC' : '#172D4D';
  ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Semaine · Planning', bx + 24, by + 20);

  const days = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven'];
  const gx = bx + 20;
  const gw = bw - 40;
  const colW = gw / 5;
  const headerY = by + 56;
  const gridY = by + 84;
  const gridH = bh - 104;

  days.forEach((d, idx) => {
    const cx = gx + idx * colW;
    ctx.fillStyle = dark ? '#94A3B8' : '#667085';
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(d, cx + colW / 2, headerY);

    drawRoundedRect(ctx, cx + 4, gridY, colW - 8, gridH, 8, dark ? '#0B1320' : '#F8FAFC', borderCol, 1);
  });

  const events = [
    { col: 0, row: 0, label: 'Brief', color: '#3578C8' },
    { col: 1, row: 1, label: 'Mission', color: '#16A36A' },
    { col: 2, row: 0, label: 'Revue', color: '#0284C7' },
    { col: 3, row: 2, label: 'Échéance', color: '#D97706' },
    { col: 4, row: 1, label: 'Bilan', color: '#4F46E5' },
  ];

  events.forEach((ev, idx) => {
    const ep = easeOutBack(seg(p, 0.2 + idx * 0.12, 0.44 + idx * 0.12));
    if (ep <= 0.02) return;
    const ex = gx + ev.col * colW + 10;
    const ey = gridY + 14 + ev.row * Math.min(72, (gridH - 60) / 3);
    ctx.save();
    ctx.globalAlpha = enter * clamp01(ep);
    drawRoundedRect(ctx, ex, ey, colW - 20, 44, 7, ev.color);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ev.label, ex + (colW - 20) / 2, ey + 22);
    ctx.restore();
  });

  ctx.restore();
}

function drawReportsExportPanel(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  p: number,
  dark: boolean
) {
  const cardBg = dark ? '#111C2E' : '#FFFFFF';
  const borderCol = dark ? '#24334B' : '#E2E8F0';
  const enter = easeOutExpo(seg(p, 0.05, 0.34));

  ctx.save();
  ctx.globalAlpha = enter;
  drawRoundedRect(ctx, bx, by, bw, bh, 14, cardBg, borderCol, 1.5);

  ctx.fillStyle = dark ? '#F8FAFC' : '#172D4D';
  ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Rapports de performance', bx + 24, by + 22);

  // Simple clean bar chart (illustrative visual bars without fake labels)
  const bars = [0.55, 0.78, 0.64, 0.9, 0.72];
  const colors = ['#3578C8', '#16A36A', '#0284C7', '#172D4D', '#0D9488'];
  const chartX = bx + 28;
  const chartW = bw - 56;
  const chartBottom = by + bh - 108;
  const maxBarH = Math.max(90, bh - 190);
  const barW = Math.min(54, (chartW - 60) / bars.length);
  const stepX = chartW / bars.length;

  bars.forEach((hFrac, idx) => {
    const bp = easeOutExpo(seg(p, 0.14 + idx * 0.09, 0.56 + idx * 0.09));
    const curH = maxBarH * hFrac * bp;
    const x = chartX + idx * stepX + (stepX - barW) / 2;
    drawRoundedRect(ctx, x, chartBottom - curH, barW, Math.max(6, curH), 6, colors[idx % colors.length]);
  });

  // Export action buttons
  const btnY = by + bh - 68;
  const btnW = (bw - 64) / 2;
  drawRoundedRect(ctx, bx + 24, btnY, btnW, 42, 8, '#172D4D');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Exporter PDF', bx + 24 + btnW / 2, btnY + 21);

  drawRoundedRect(ctx, bx + 40 + btnW, btnY, btnW, 42, 8, '#16A36A');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('Exporter CSV', bx + 40 + btnW + btnW / 2, btnY + 21);

  ctx.restore();
}

// ============================================================================
// MAIN ENTRY POINT
// ============================================================================

export function renderMotionFrame(
  ctx: CanvasRenderingContext2D,
  episode: MotionEpisode,
  timeSec: number,
  options: RenderOptions
): void {
  const { width: w, height: h } = getCanvasDimensions(options.aspectRatio);
  const dark = Boolean(options.darkCanvas);
  const resolved = resolveSceneAtTime(episode, timeSec);
  const { scene, sceneIndex, progress: p, totalDurationSec } = resolved;

  const isPortrait = h > w;

  ctx.save();
  ctx.clearRect(0, 0, w, h);

  if (scene.visualType === 'title_intro') {
    drawTitleIntro(ctx, w, h, episode, scene, p);
  } else {
    drawBackground(ctx, w, h, scene.accentHex, dark, p);
    drawTopFrameHeader(ctx, w, episode, sceneIndex, totalDurationSec, timeSec, dark);

    // Subtle fade in/out between scenes
    const sceneFade =
      Math.min(1, p / 0.08) * Math.min(1, (1 - p) / 0.06 || 1);
    ctx.save();
    ctx.globalAlpha = Math.max(0.2, sceneFade);

    const padX = isPortrait ? 48 : 64;
    const copyX = padX;
    const copyY = isPortrait ? 116 : 168;
    const copyW = isPortrait ? w - padX * 2 : 456;

    const afterCopyY = drawSceneCopy(ctx, copyX, copyY, copyW, scene, p, dark, isPortrait);

    const visualX = isPortrait ? padX : 566;
    const visualY = isPortrait ? Math.min(470, Math.max(afterCopyY + 28, 390)) : 138;
    const visualW = isPortrait ? w - padX * 2 : w - 566 - 64;
    const visualH = isPortrait ? Math.max(440, h - visualY - 148) : h - 138 - 118;

    switch (scene.visualType) {
      case 'sidebar_overview':
        drawSidebarMockup(ctx, visualX, visualY, visualW, visualH, p, dark);
        break;
      case 'task_creation_flow':
        drawTaskCreationMockup(ctx, visualX, visualY, visualW, visualH, p, dark);
        break;
      case 'task_progress_board':
        drawTaskProgressBoard(ctx, visualX, visualY, visualW, visualH, p, dark);
        break;
      case 'mission_color_states':
        drawMissionColorStates(ctx, visualX, visualY, visualW, visualH, p, dark);
        break;
      case 'mission_accept_split':
        drawMissionAcceptSplit(ctx, visualX, visualY, visualW, visualH, p, dark);
        break;
      case 'daily_rhythm_timeline':
        drawDailyRhythmTimeline(ctx, visualX, visualY, visualW, visualH, p, dark);
        break;
      case 'notification_stack':
        drawNotificationStack(ctx, visualX, visualY, visualW, visualH, p);
        break;
      case 'messenger_flow':
        drawMessengerMockup(ctx, visualX, visualY, visualW, visualH, p, dark, false);
        break;
      case 'attachment_share':
        drawMessengerMockup(ctx, visualX, visualY, visualW, visualH, p, dark, true);
        break;
      case 'pwa_install_flow':
        drawPwaInstallMockup(ctx, visualX, visualY, visualW, visualH, p, dark);
        break;
      case 'admin_users_panel':
        drawAdminUsersPanel(ctx, visualX, visualY, visualW, visualH, p, dark);
        break;
      case 'validation_2step_flow':
        drawValidation2StepFlow(ctx, visualX, visualY, visualW, visualH, p, dark);
        break;
      case 'calendar_grid_view':
        drawCalendarGridView(ctx, visualX, visualY, visualW, visualH, p, dark);
        break;
      case 'reports_export_panel':
        drawReportsExportPanel(ctx, visualX, visualY, visualW, visualH, p, dark);
        break;
      case 'outro_checklist':
        drawOutroChecklist(ctx, visualX, visualY, visualW, visualH, scene, p, dark);
        break;
    }

    ctx.restore();
  }

  // Subtitles overlay
  if (options.showSubtitles && scene.visualType !== 'title_intro') {
    const subA = Math.min(1, seg(p, 0.04, 0.14)) * Math.min(1, (1 - p) / 0.08 || 1);
    drawSubtitleBar(ctx, w, h, scene.voiceOver, subA, dark);
  }

  // Bottom progress rail
  drawProgressRail(ctx, w, h, timeSec / Math.max(0.1, totalDurationSec), scene.accentHex, dark);

  ctx.restore();
}
