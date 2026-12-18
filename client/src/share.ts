import { PLAYER_PALETTE, type Ranking } from '@turfwar/shared';

/** 1080x1080 result card (names drawn with fillText, never as HTML). */
export function drawCard(rankings: Ranking[], reason: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 1080;
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, 0, 1080);
  bg.addColorStop(0, '#6BC8FF'); bg.addColorStop(1, '#3a7bd5');
  g.fillStyle = bg; g.fillRect(0, 0, 1080, 1080);
  g.textAlign = 'center';
  g.fillStyle = '#FFD426'; g.strokeStyle = '#8a5a00'; g.lineWidth = 10; g.font = '900 120px sans-serif';
  g.strokeText('TURF WAR', 540, 170); g.fillText('TURF WAR', 540, 170);
  g.fillStyle = '#fff'; g.font = 'bold 44px sans-serif';
  g.fillText('Coach 98 \u2022 Qabza Karo!', 540, 235);
  g.fillText(rankings[0]?.slot === 0 ? 'I WON!' : `Finished ${rankings.findIndex((r) => r.slot === 0) + 1}/${rankings.length}`, 540, 330);
  rankings.forEach((r, i) => {
    const y = 420 + i * 100;
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(140, y - 60, 800, 84);
    g.fillStyle = PLAYER_PALETTE[r.slot].color; g.fillRect(140, y - 60, 14, 84);
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = 'bold 46px sans-serif';
    g.fillText(`${i + 1}. ${r.name}`, 180, y);
    g.textAlign = 'right'; g.fillText(`${r.pct.toFixed(1)}%  KO ${r.kos}`, 910, y);
  });
  g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.8)'; g.font = '30px sans-serif';
  g.fillText(`Ended by ${reason}`, 540, 1040);
  return c;
}

/** Native share sheet with the PNG when supported; else download + WhatsApp text link. */
export async function shareCard(card: HTMLCanvasElement, text: string): Promise<void> {
  const blob = await new Promise<Blob | null>((r) => card.toBlob(r, 'image/png'));
  if (!blob) return;
  const file = new File([blob], 'turfwar.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text }); return; } catch { /* cancelled: fall through */ }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'turfwar.png'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}
