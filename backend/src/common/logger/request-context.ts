import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestLogContext {
  requestId: string;
}

export const requestContextStorage = new AsyncLocalStorage<RequestLogContext>();

export function getRequestId(): string | undefined {
  return requestContextStorage.getStore()?.requestId;
}
