import { TOKEN_STORAGE_KEY } from '../auth/tokenStorage';
import type {
  AuthResponse,
  AuthUser,
  BookingItem,
  BookingStatus,
  EventCategory,
  EventItem,
  EventStatus,
  PaginatedResponse,
} from '../types/api';

const BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:3001/api';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers,
  });

  const text = await response.text();
  let parsed: Record<string, unknown> | null = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const rawMsg = parsed?.message;
    const msg = Array.isArray(rawMsg)
      ? rawMsg.join(', ')
      : typeof rawMsg === 'string'
        ? rawMsg
        : `Request failed with status ${response.status}`;
    throw new ApiError(response.status, msg);
  }

  return parsed as T;
}

export interface ListEventsParams {
  search?: string;
  category?: EventCategory | '';
  city?: string;
  status?: EventStatus | '';
  fromDate?: string;
  toDate?: string;
  minPriceCents?: number;
  maxPriceCents?: number;
  currency?: string;
  inStockOnly?: boolean;
  includePast?: boolean;
  sortBy?: 'startsAt' | 'priceCents' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface CreateEventPayload {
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
  status?: EventStatus;
}

export const apiClient = {
  register(payload: { name: string; email: string; password: string }): Promise<AuthResponse> {
    return request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login(payload: { email: string; password: string }): Promise<AuthResponse> {
    return request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getMe(): Promise<AuthUser> {
    return request<AuthUser>('/auth/me');
  },

  listEvents(params: ListEventsParams = {}): Promise<PaginatedResponse<EventItem>> {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.category) qs.set('category', params.category);
    if (params.city) qs.set('city', params.city);
    if (params.status) qs.set('status', params.status);
    if (params.fromDate) qs.set('fromDate', params.fromDate);
    if (params.toDate) qs.set('toDate', params.toDate);
    if (params.minPriceCents !== undefined) qs.set('minPriceCents', String(params.minPriceCents));
    if (params.maxPriceCents !== undefined) qs.set('maxPriceCents', String(params.maxPriceCents));
    if (params.currency) qs.set('currency', params.currency);
    if (params.inStockOnly) qs.set('inStockOnly', 'true');
    if (params.includePast) qs.set('includePast', 'true');
    if (params.sortBy) qs.set('sortBy', params.sortBy);
    if (params.sortOrder) qs.set('sortOrder', params.sortOrder);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    const hasSearchFilter = Boolean(
      params.search ||
        params.category ||
        params.city ||
        params.fromDate ||
        params.toDate ||
        params.minPriceCents !== undefined ||
        params.maxPriceCents !== undefined ||
        params.currency ||
        params.inStockOnly,
    );
    const path = hasSearchFilter
      ? `/events/search${query ? `?${query}` : ''}`
      : `/events${query ? `?${query}` : ''}`;
    return request<PaginatedResponse<EventItem>>(path);
  },

  getEvent(id: string): Promise<EventItem> {
    return request<EventItem>(`/events/${id}`);
  },

  createEvent(payload: CreateEventPayload): Promise<EventItem> {
    return request<EventItem>('/events', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateEvent(id: string, payload: Partial<CreateEventPayload>): Promise<EventItem> {
    return request<EventItem>(`/events/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteEvent(id: string): Promise<{ deleted: true; id: string }> {
    return request<{ deleted: true; id: string }>(`/events/${id}`, {
      method: 'DELETE',
    });
  },

  addSeats(id: string, additionalSeats: number): Promise<EventItem> {
    return request<EventItem>(`/events/${id}/add-seats`, {
      method: 'POST',
      body: JSON.stringify({ seats: additionalSeats }),
    });
  },

  getEventBookings(id: string, page = 1): Promise<PaginatedResponse<BookingItem>> {
    return request<PaginatedResponse<BookingItem>>(`/events/${id}/bookings?page=${page}&limit=20`);
  },

  createBooking(payload: {
    eventId: string;
    quantity: number;
    idempotencyKey: string;
  }): Promise<BookingItem> {
    if (!payload.idempotencyKey || !payload.idempotencyKey.trim()) {
      throw new ApiError(400, 'Idempotency-Key is required');
    }
    return request<BookingItem>(`/events/${payload.eventId}/book`, {
      method: 'POST',
      headers: {
        'Idempotency-Key': payload.idempotencyKey.trim(),
      },
      body: JSON.stringify({ tickets: payload.quantity }),
    });
  },

  getMyBookings(params: { status?: BookingStatus | ''; page?: number } = {}): Promise<PaginatedResponse<BookingItem>> {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.page) qs.set('page', String(params.page));
    const query = qs.toString();
    return request<PaginatedResponse<BookingItem>>(`/bookings/me${query ? `?${query}` : ''}`);
  },

  cancelBooking(id: string): Promise<BookingItem> {
    return request<BookingItem>(`/bookings/${id}/cancel`, {
      method: 'POST',
    });
  },
};
