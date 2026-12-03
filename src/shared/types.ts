// Paths and constants shared by the client. Kept dependency-free.
export type Category =
  | 'cafe' | 'library' | 'coworking' | 'hotel_lobby' | 'museum' | 'community_hall' | 'bar' | 'other';

export type LiveState = 'seats_free' | 'filling_up' | 'no_seats' | 'unknown';
export type Confidence = 'high' | 'medium' | 'low' | 'none';

export interface Live {
  state: LiveState;
  age_min: number | null;
  report_count: number;
  count_30: number;
  confidence: Confidence;
  source: string | null;
}

export interface Venue {
  id: string;
  slug: string;
  name: string;
  category: Category;
  description: string | null;
  seat_tip: string | null;
  address_line1: string;
  address_line2: string | null;
  city: string;
  postcode: string;
  lat: number;
  lng: number;
  price_note: string | null;
  buy_in_required: number;
  min_spend_gbp: number | null;
  total_seats: number | null;
  desk_seats: number | null;
  time_limit_minutes: number | null;
  wifi: number;
  power: number;
  quiet: number;
  welcome: number;
  step_free: number;
  accessible_toilet: number;
  has_toilets: number;
  opening_hours: string;
  status: string;
  verified: number;
  completeness: number;
  review_count: number;
  avg_rating: number | null;
  perch_score: number | null;
  wifi_avg?: number | null;
  power_avg?: number | null;
  quiet_avg?: number | null;
  welcome_avg?: number | null;
  distance_m: number;
  open_now: boolean;
  hours_known: boolean;
  closes_at: string | null;
  live: Live;
  saved?: boolean;
  sponsored?: boolean;
}

export interface Review {
  id: string;
  venue_id: string;
  user_id: string | null;
  display_name: string | null;
  rating: number;
  wifi: number | null;
  power: number | null;
  quiet: number | null;
  welcome: number | null;
  title: string | null;
  body: string;
  visited_on: string | null;
  spend_gbp: number | null;
  status: string;
  helpful_count: number;
  operator_reply: string | null;
  operator_replied_at: string | null;
  created_at: string;
}

export interface User {
  id: string;
  email: string;
  display_name: string;
  role: 'user' | 'operator' | 'admin';
  created_at: string;
}

export interface Offer {
  id: string;
  venue_id: string;
  venue_name?: string;
  venue_slug?: string;
  kind: 'offer' | 'sponsored' | 'event';
  title: string;
  body: string | null;
  cta_label: string | null;
  cta_url: string | null;
  starts_at: string;
  ends_at: string;
  status: string;
  impressions: number;
  clicks: number;
  rejection_reason?: string | null;
}

export const CATEGORIES: { id: Category; label: string; icon: string }[] = [
  { id: 'cafe', label: 'Café', icon: '☕' },
  { id: 'library', label: 'Library', icon: '📚' },
  { id: 'museum', label: 'Museum', icon: '🏛' },
  { id: 'hotel_lobby', label: 'Hotel lobby', icon: '🛎' },
  { id: 'community_hall', label: 'Community hall', icon: '🏘' },
  { id: 'coworking', label: 'Coworking', icon: '💼' },
  { id: 'bar', label: 'Bar', icon: '🍸' },
  { id: 'other', label: 'Other', icon: '📍' },
];

export const AXES = [
  { id: 'wifi', label: 'WiFi', low: 'unusable', high: 'fast, no portal' },
  { id: 'power', label: 'Power', low: 'no sockets', high: 'socket at every seat' },
  { id: 'quiet', label: 'Quiet', low: 'can’t take a call', high: 'library-quiet' },
  { id: 'welcome', label: 'Welcome', low: 'glared at', high: 'laptops encouraged' },
] as const;
