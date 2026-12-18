/*
 * Landing page copy. Every claim here mirrors behaviour in the API:
 *   hold length        app/core/config.py BOOKING_HOLD_MINUTES (15)
 *   unpaid limit       MAX_PENDING_BOOKINGS_PER_CUSTOMER (3)
 *   slot step          SLOT_STEP_MINUTES (30)
 *   auto-complete      AUTO_COMPLETE_GRACE_HOURS (2)
 *   commission         DEFAULT_COMMISSION_BPS (1500), overridable per vendor
 *   refunds            app/modules/ledger/policy.py
 *   no double booking  bookings.no_overlapping_bookings exclusion constraint
 *   catalog visibility catalog/service.py: approved vendor with payouts enabled
 * Update this file if any of those change.
 */

export const HOLD_MINUTES = 15;

export const PROBLEMS = [
  {
    before: "Messaging around to find out who is free this week",
    after:
      "Every vendor’s open times are generated from their weekly hours and shown in your own time zone.",
  },
  {
    before: "Two customers promised the same slot",
    after:
      "The database refuses overlapping bookings for a vendor, so a time can only be sold once.",
  },
  {
    before: "Paying a stranger up front and hoping it goes well",
    after:
      "The platform holds your payment. The vendor’s share is transferred only after the appointment.",
  },
  {
    before: "Haggling over a refund when plans change",
    after:
      "Cancel from your booking page and the refund is worked out from the time left: all, half or none.",
  },
  {
    before: "Vendors chasing invoices after the job",
    after:
      "Customers pay when they book. Payouts go out automatically once the work is done.",
  },
] as const;

export const JOURNEY = [
  {
    time: "10:02",
    title: "Find a service",
    body: "Search or pick a category. Only approved vendors with a payout account are listed.",
  },
  {
    time: "10:04",
    title: "Pick an open time",
    body: `Choose a day and a start time. It is held for you for ${HOLD_MINUTES} minutes.`,
  },
  {
    time: "10:07",
    title: "Pay to confirm",
    body: "Pay through Stripe Checkout. The booking is confirmed and an email is on its way.",
  },
  {
    time: "Sat 9:00",
    title: "The appointment",
    body: "Plans changed before then? Cancel and the refund is calculated for you.",
  },
  {
    time: "Sat 13:00",
    title: "The vendor is paid",
    body: "When the vendor marks it done, or two hours after it ends, their share is transferred.",
  },
] as const;

export const CUSTOMER_BENEFITS = [
  "Live openings instead of back-and-forth messages",
  `A ${HOLD_MINUTES}-minute hold, so nobody takes your time while you pay`,
  "Payment held by the platform until the appointment",
  "Refunds calculated automatically, in full if the vendor cancels",
  "Every booking, its status and its refund on one page",
] as const;

export const VENDOR_BENEFITS = [
  "Set weekly hours once; open times are generated for you",
  "Bookings can never overlap, even across your services",
  "Paid through Stripe Connect, straight to your payout account",
  "A studio with incoming bookings, earnings and transfers",
  "Commission shown up front: 15% unless the admin sets your rate",
] as const;

export const VENDOR_STEPS = [
  "Register as a vendor",
  "Connect a payout account",
  "Get approved",
  "Publish services and hours",
] as const;

export const TRUST = [
  {
    icon: "wallet",
    title: "Payments through Stripe",
    body: "Checkout and vendor payouts run on Stripe Checkout and Stripe Connect. Card details are entered on Stripe, not here.",
  },
  {
    icon: "shield",
    title: "Every vendor approved",
    body: "Services only appear once an admin has approved the vendor and their payout account is ready.",
  },
  {
    icon: "refresh",
    title: "Nothing left half-done",
    body: "Signed payment events are processed exactly once, and a check every two minutes retries any unfinished payment work.",
  },
  {
    icon: "user",
    title: "Protected accounts",
    body: "Sign-ins lock after repeated failed attempts, sessions renew securely, and password reset links expire after 30 minutes.",
  },
  {
    icon: "info",
    title: "An audit trail",
    body: "Approvals, suspensions and commission changes are recorded, so the platform can always say who changed what.",
  },
  {
    icon: "clock",
    title: "Holds that let go",
    body: `Unpaid bookings expire after ${HOLD_MINUTES} minutes and the time opens up again for everyone else.`,
  },
] as const;

export const FAQ = [
  {
    q: "Is there a booking fee?",
    a: "No. You pay the price shown on the service. The platform’s commission comes out of the vendor’s share, not your total.",
  },
  {
    q: "How long is a time held while I pay?",
    a: `${HOLD_MINUTES} minutes. If the payment is not completed by then, the booking expires and the time is released. You can have up to three unpaid bookings at once.`,
  },
  {
    q: "What happens if I cancel?",
    a: "Cancel more than 24 hours before the start and you get everything back. Within 24 hours you get half back. After the start time there is no refund.",
  },
  {
    q: "What if the vendor cancels?",
    a: "You always get a full refund.",
  },
  {
    q: "Which time zone are times shown in?",
    a: "Yours. Vendors set their hours in their own time zone, and the app converts them for whoever is looking.",
  },
  {
    q: "How do vendors get paid?",
    a: "Vendors connect a payout account through Stripe Connect. After an appointment is marked complete, or automatically two hours after it ends, their share is transferred. The default commission is 15% and an admin can set a different rate per vendor.",
  },
  {
    q: "Who can offer services?",
    a: "Anyone can register as a vendor. Services become visible once an admin approves the vendor and their payout account is set up.",
  },
  {
    q: "What kinds of services are there?",
    a: "Home cleaning, personal training, tutoring, consulting, wellness, repairs and beauty.",
  },
] as const;
