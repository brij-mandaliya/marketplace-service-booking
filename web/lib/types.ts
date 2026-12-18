export type Role = "CUSTOMER" | "VENDOR" | "ADMIN";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  status: string;
  created_at: string;
}

// Hand-written mirror of the API schema. `npm run gen:types` generates
// lib/api-schema.d.ts from /openapi.json for drift checks.

export interface AuthResponse {
  access_token: string;
  /** null when the refresh token is delivered as an HttpOnly cookie. */
  refresh_token: string | null;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string | null;
  token_type: string;
  expires_in: number;
}

export interface Service {
  id: string;
  vendor_id: string;
  vendor_display_name?: string | null;
  category: string;
  title: string;
  description: string;
  duration_minutes: number;
  price_minor: number;
  currency: string;
  is_active: boolean;
  created_at: string;
}

export interface ServiceListResponse {
  items: Service[];
  next_cursor?: string | null;
}

export interface Slot {
  start: string;
  end: string;
}

export interface SlotsResponse {
  vendor_id: string;
  service_id: string;
  duration_minutes: number;
  slots: Slot[];
}

export type BookingStatus =
  | "PENDING_PAYMENT"
  | "CONFIRMED"
  | "COMPLETED"
  | "EXPIRED"
  | "CANCELLED_BY_CUSTOMER"
  | "CANCELLED_BY_VENDOR"
  | "REFUNDED";

export interface Booking {
  id: string;
  customer_id: string;
  vendor_id: string;
  service_id: string;
  service_title?: string | null;
  vendor_display_name?: string | null;
  starts_at: string;
  ends_at: string;
  status: BookingStatus;
  expires_at: string | null;
  price_minor: number;
  currency: string;
  payment_status?: string | null;
  created_at: string;
  checkout_url?: string | null;
}

export interface BookingListResponse {
  items: Booking[];
  next_cursor?: string | null;
}

export interface CompleteResponse {
  booking_id: string;
  status: string;
  platform_fee_minor: number;
  vendor_share_minor: number;
}

export interface VendorMe {
  user_id: string;
  display_name: string;
  bio: string | null;
  stripe_account_id: string | null;
  onboarding_status: string;
  payouts_enabled: boolean;
  approved_by_admin: boolean;
  commission_bps: number | null;
  can_publish: boolean;
  created_at: string;
}

export interface VendorPublic {
  user_id: string;
  display_name: string;
  bio: string | null;
  member_since: string;
  service_count: number;
}

export interface EarningsSummary {
  currency: string;
  total_earned_minor: number;
  pending_minor: number;
  paid_minor: number;
  completed_bookings: number;
}

export interface Transfer {
  id: string;
  booking_id: string;
  amount_minor: number;
  status: string;
  provider_transfer_id: string | null;
  created_at: string;
}

export interface AvailabilityRule {
  id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  timezone: string;
}

export interface VendorAdmin {
  user_id: string;
  email: string;
  full_name: string;
  display_name: string;
  approved_by_admin: boolean;
  payouts_enabled: boolean;
  onboarding_status: string;
  commission_bps: number | null;
  account_status: string;
  created_at: string;
}

export interface PaymentAdmin {
  id: string;
  booking_id: string;
  provider: string;
  amount_minor: number;
  currency: string;
  status: string;
  failure_reason: string | null;
  payment_intent_id: string | null;
  created_at: string;
}

export interface RefundAdmin {
  id: string;
  booking_id: string;
  amount_minor: number;
  reason: string;
  status: string;
  provider_refund_id: string | null;
  created_at: string;
}

export interface WebhookAdmin {
  id: string;
  provider: string;
  provider_event_id: string;
  event_type: string;
  status: string;
  attempts: number;
  last_error: string | null;
  received_at: string;
  processed_at: string | null;
}

export interface AuditLog {
  id: number;
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface MessageResponse {
  message: string;
}
