export const PUBLIC_BOOKING_EVENT_SELECT = {
  id: true,
  eventCode: true,
  title: true,
  venue: true,
  city: true,
  startsAt: true,
  endsAt: true,
  status: true,
} as const;

export const PUBLIC_BOOKING_SCALAR_SELECT = {
  id: true,
  bookingCode: true,
  userId: true,
  eventId: true,
  quantity: true,
  unitPriceCents: true,
  totalPriceCents: true,
  currency: true,
  status: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const PUBLIC_BOOKING_SELECT = {
  ...PUBLIC_BOOKING_SCALAR_SELECT,
  event: { select: PUBLIC_BOOKING_EVENT_SELECT },
} as const;
