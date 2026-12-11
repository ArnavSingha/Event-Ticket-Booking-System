import { createContext } from 'react';
import type { AuthUser } from '../types/api';

export type AuthActionResult =
  | { status: 'authenticated'; user: AuthUser }
  | { status: 'superseded' };

export interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isLoading: boolean;
  sessionError: string | null;
  retrySession: () => Promise<void>;
  login: (email: string, password: string) => Promise<AuthActionResult>;
  register: (name: string, email: string, password: string) => Promise<AuthActionResult>;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);
