import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { cognitoRefreshSession } from '../utils/cognito';
import { tokenStore } from '../utils/tokenStore';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000';

const client = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
});

// ── Attach Bearer token from in-memory store on every request ─────────────────
client.interceptors.request.use((config) => {
  const token = tokenStore.getIdToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ── 401 handler: attempt silent token refresh, then retry once ────────────────
let isRefreshing = false;
let pendingQueue: Array<{
  resolve: (token: string) => void;
  reject: (err: unknown) => void;
}> = [];

function drainQueue(token: string | null, err: unknown) {
  pendingQueue.forEach((p) => (token ? p.resolve(token) : p.reject(err)));
  pendingQueue = [];
}

client.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    if (error.response?.status !== 401 || original._retry) {
      return Promise.reject(error);
    }

    original._retry = true;

    if (isRefreshing) {
      // Another request already kicked off a refresh — queue this one.
      return new Promise((resolve, reject) => {
        pendingQueue.push({
          resolve: (token) => {
            original.headers.Authorization = `Bearer ${token}`;
            resolve(client(original));
          },
          reject,
        });
      });
    }

    isRefreshing = true;

    try {
      const tokens = await cognitoRefreshSession();

      if (!tokens) {
        // Refresh failed — session is genuinely expired.
        drainQueue(null, error);
        tokenStore.clear();
        window.location.href = '/login';
        return Promise.reject(error);
      }

      tokenStore.set(tokens.idToken, tokens.accessToken);
      drainQueue(tokens.idToken, null);

      original.headers.Authorization = `Bearer ${tokens.idToken}`;
      return client(original);
    } catch (refreshErr) {
      drainQueue(null, refreshErr);
      tokenStore.clear();
      window.location.href = '/login';
      return Promise.reject(refreshErr);
    } finally {
      isRefreshing = false;
    }
  },
);

export default client;
