// Draws a reminder card (see cards.js) as a PNG for WhatsApp: 1080 px wide, as tall as the
// content needs (square up to 9:16), in the app's warm look with the page's accent colour.
const W = 1080;
const PAD = 88;
const MIN_H = 760;
const MAX_H = 1920;
const FOOT_H = 150;

const FONT_DISPLAY = "'Newsreader', Georgia, serif";
const FONT_BODY = "'Plus Jakarta Sans', -apple-system, 'Segoe UI', sans-serif";
const FONT_HAND = "'Caveat', cursive";

async function fontsReady() {
  if (typeof document === 'undefined' || !document.fonts?.load) return;
  try {
    await Promise.all([
      document.fonts.load(`600 72px ${FONT_DISPLAY}`),
      document.fonts.load(`700 30px ${FONT_BODY}`),
      document.fonts.load(`500 36px ${FONT_BODY}`),
      document.fonts.load(`600 52px ${FONT_HAND}`)
    ]);
  } catch (_) { /* fall back to system fonts */ }
}

function wrap(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width <= maxWidth || !line) line = next;
    else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Lay the content out as a list of draw steps with y positions, so the canvas height can
// follow the content. Steps past the height limit are dropped and counted as "more".
function layout(ctx, card) {
  const steps = [];
  const inner = W - PAD * 2;
  let y = 250;
  const limit = MAX_H - FOOT_H - 40;

  const text = (font, color, str, lineH, indent = 0, extra = {}) => {
    ctx.font = font;
    for (const l of wrap(ctx, str, inner - indent)) {
      steps.push({ kind: 'text', font, color, str: l, x: PAD + indent, y: y + lineH * 0.78, ...extra });
      y += lineH;
    }
  };

  text(`600 76px ${FONT_DISPLAY}`, '#1C1917', card.title, 88);
  if (card.subtitle) { y += 6; text(`500 34px ${FONT_BODY}`, '#6B645C', card.subtitle, 46); }
  y += 44;

  if (card.quote) {
    const start = y;
    y += 48;
    ctx.font = `600 56px ${FONT_HAND}`;
    const lines = wrap(ctx, `“${card.quote.text}”`, inner - 96);
    const shown = lines.slice(0, 7);
    if (lines.length > shown.length) shown[shown.length - 1] += '…';
    const box = { kind: 'note', y: start, h: 0 };
    steps.push(box);
    shown.forEach(l => { steps.push({ kind: 'text', font: `600 56px ${FONT_HAND}`, color: '#3B2F1E', str: l, x: PAD + 48, y: y + 48 }); y += 64; });
    if (card.quote.by) { y += 8; steps.push({ kind: 'text', font: `600 32px ${FONT_BODY}`, color: '#7C6A4F', str: `— ${card.quote.by}`, x: PAD + 48, y: y + 34 }); y += 48; }
    y += 40;
    box.h = y - start;
    y += 40;
  }

  let hidden = 0;
  for (const g of card.groups) {
    if (y + 120 > limit) { hidden += g.items.length; continue; }
    y += 8;
    text(`800 28px ${FONT_BODY}`, card.accent, g.heading.toUpperCase(), 40, 0, { spacing: true });
    y += 8;
    for (const item of g.items) {
      ctx.font = `500 38px ${FONT_BODY}`;
      const lines = wrap(ctx, item, inner - 44);
      if (y + lines.length * 52 > limit) { hidden++; continue; }
      steps.push({ kind: 'dot', color: card.accent, y: y + 27 });
      lines.forEach(l => { steps.push({ kind: 'text', font: `500 38px ${FONT_BODY}`, color: '#1C1917', str: l, x: PAD + 44, y: y + 40 }); y += 52; });
      y += 8;
    }
    y += 28;
  }
  if (hidden) { text(`600 32px ${FONT_BODY}`, '#6B645C', `…and ${hidden} more in the app`, 46); y += 20; }
  if (!card.groups.length && !card.quote) text(`500 40px ${FONT_BODY}`, '#6B645C', card.empty, 56);

  return { steps, height: Math.min(MAX_H, Math.max(MIN_H, y + FOOT_H + 40)) };
}

/**
 * Draw the card. Returns a PNG Blob.
 * from: { name, emoji } of the sender; host: shown in the footer (e.g. "andinu.cc").
 */
export async function renderCardImage(card, { from, host = '' } = {}) {
  await fontsReady();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = W;
  const { steps, height } = layout(ctx, card);
  canvas.height = height;

  // Background and accent band
  ctx.fillStyle = '#FAF8F5';
  ctx.fillRect(0, 0, W, height);
  ctx.fillStyle = card.accent;
  ctx.fillRect(0, 0, W, 18);

  // Header: big emoji badge and "AndiNú · Page"
  ctx.fillStyle = card.accent;
  ctx.globalAlpha = 0.12;
  roundRect(ctx, PAD, 78, 112, 112, 30);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.font = `64px ${FONT_BODY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(card.emoji, PAD + 56, 136);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = card.accent;
  ctx.font = `800 28px ${FONT_BODY}`;
  ctx.fillText(`ANDINÚ · ${card.page.toUpperCase()}`, PAD + 140, 124);
  ctx.fillStyle = '#6B645C';
  ctx.font = `500 30px ${FONT_BODY}`;
  ctx.fillText(from ? `A little reminder from ${from.name} ${from.emoji}` : 'A little reminder', PAD + 140, 168);

  for (const s of steps) {
    if (s.kind === 'note') {
      ctx.save();
      ctx.shadowColor = 'rgba(28, 25, 23, 0.12)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = '#FEF3C7';
      roundRect(ctx, PAD, s.y, W - PAD * 2, s.h, 20);
      ctx.fill();
      ctx.restore();
    } else if (s.kind === 'dot') {
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(PAD + 12, s.y, 8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.font = s.font;
      ctx.fillStyle = s.color;
      if ('letterSpacing' in ctx) ctx.letterSpacing = s.spacing ? '2px' : '0px';
      ctx.fillText(s.str, s.x, s.y);
    }
  }
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

  // Footer: a call to open the app
  const fy = height - FOOT_H;
  ctx.strokeStyle = '#E6E0D5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD, fy);
  ctx.lineTo(W - PAD, fy);
  ctx.stroke();
  ctx.fillStyle = card.accent;
  roundRect(ctx, PAD, fy + 40, 360, 72, 36);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 30px ${FONT_BODY}`;
  ctx.textAlign = 'center';
  ctx.fillText('Have a look →', PAD + 180, fy + 87);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#6B645C';
  ctx.font = `600 30px ${FONT_BODY}`;
  ctx.fillText(`${host}${card.path === '/' ? '' : card.path}`, W - PAD, fy + 87);
  ctx.textAlign = 'left';

  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not draw the image'))), 'image/png'));
}
