// Presentation helpers. No dependencies.
import type { Venue } from '../../shared/types.ts';

export function timeAgo(minutes: number | null | undefined): string {
  if (minutes == null) return 'never';
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${Math.round(minutes)} min ago`;
  const h = Math.floor(minutes / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.floor(h / 24)} d ago`;
}

export function distanceLabel(m: number): string {
  if (m < 950) return `${Math.round(m / 10) * 10} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

export function walkEstimate(m: number): string {
  const mins = Math.round(m / 80); // ~4.8 km/h
  return mins <= 1 ? '<1 min walk' : `~${mins} min walk`;
}

export function liveLabel(v: Venue): { label: string; cls: string } {
  switch (v.live.state) {
    case 'seats_free':
      return { label: 'Seats free', cls: 'free' };
    case 'filling_up':
      return { label: 'Filling up', cls: 'filling' };
    case 'no_seats':
      return { label: 'No seats', cls: 'full' };
    default:
      return { label: 'No reports', cls: 'unknown' };
  }
}

export function liveSub(v: Venue): string {
  if (v.live.state === 'unknown') return 'Be the first to report';
  const bits = [timeAgo(v.live.age_min)];
  if (v.live.report_count > 1) bits.push(`${v.live.report_count} reports`);
  if (v.live.source === 'operator') bits.push('from the venue');
  return bits.join(' · ');
}

export function hoursLabel(v: Venue): string {
  if (!v.hours_known) return 'Hours not listed';
  if (v.open_now) return v.closes_at ? `Open until ${v.closes_at}` : 'Open now';
  return 'Closed now';
}

export function priceLabel(v: Venue): string {
  // The operator's own wording is usually the most accurate and the most
  // specific ("Free but UCL card required"). Use it when it fits on a card.
  const note = (v.price_note ?? '').trim().replace(/\.$/, '');
  if (note && note.length <= 52) return note;

  if (!v.buy_in_required) return 'Free to sit';
  const money = v.min_spend_gbp ? ` · from £${v.min_spend_gbp.toFixed(2)}` : '';
  // A £5 library day pass is not a drink. Be specific to the venue type.
  if (v.category === 'cafe' || v.category === 'bar' || v.category === 'other') {
    return `Buy a drink${money}`;
  }
  return `Purchase or pass${money}`;
}

export function scoreLabel(v: Venue): string {
  return v.perch_score == null ? 'New' : String(v.perch_score);
}

export function stars(rating: number | null): string {
  if (!rating) return '☆☆☆☆☆';
  const full = Math.round(rating);
  return '★'.repeat(full) + '☆'.repeat(5 - full);
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function dayLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const diff = Date.now() - d.getTime();
  if (diff < 86400_000) return 'today';
  if (diff < 172800_000) return 'yesterday';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function offerActive(start: string, end: string): boolean {
  const now = Date.now();
  return new Date(start).getTime() <= now && new Date(end).getTime() > now;
}

export const WEEK = [
  ['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'],
  ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday'],
] as const;

export function todayKey(): string {
  return (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const)[new Date().getDay()];
}
