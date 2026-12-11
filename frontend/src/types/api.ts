export type Role = 'USER' | 'ADMIN';

export type EventCategory =
  | 'CONCERT'
  | 'CONFERENCE'
  | 'WORKSHOP'
  | 'SPORTS'
  | 'THEATER'
  | 'OTHER';

export type EventStatus = 'DRAFT' | 'PUBLISHED' | 'CANCELLED';

export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface AuthResponse {
  user: AuthUser;
  accessToken: string;
}

export interface EventItem {
  id: string;
  eventCode: string;
  title: string;
  description: string;
  venue: string;
  city: string;
  category: EventCategory;
  startsAt: string;
  endsAt: string;
  priceCents: number;
  currency: string;
  totalSeats: number;
  bookedSeats: number;
  availableSeats: number;
  status: EventStatus;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface BookingEventSummary {
  id: string;
  eventCode?: string;
  title: string;
  venue: string;
  city: string;
  startsAt: string;
  endsAt: string;
  status: EventStatus;
}

export interface BookingItem {
  id: string;
  bookingCode: string;
  userId: string;
  eventId: string;
  quantity: number;
  unitPriceCents: number;
  totalPriceCents: number;
  currency: string;
  status: BookingStatus;
  cancelledAt: string | null;
  createdAt: string;
  event?: BookingEventSummary;
  user?: {
    id: string;
    name: string;
    email: string;
  };
}
