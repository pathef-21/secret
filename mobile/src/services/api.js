import axios from 'axios';
import { Platform } from 'react-native';
import storage from './storage';

const DEFAULT_API_URL = 'https://man-ak-bae.onrender.com/api';

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_URL;

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 65000, // Allow Render free-tier cold start (~50s)
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
});

// Request interceptor to attach JWT Access Token & handle FormData on Web
api.interceptors.request.use(
  async (config) => {
    try {
      const isPublicAuthCall = /\/auth\/(login|register|refresh)\/?$/.test(config.url || '');
      const accessToken = isPublicAuthCall ? null : await storage.getItem('access_token');
      if (accessToken) {
        config.headers.Authorization = `Bearer ${accessToken}`;
      }
    } catch (e) {
      console.warn('Could not read access_token from storage', e);
    }
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      // Let browser / RN set multipart/form-data with proper boundary
      delete config.headers['Content-Type'];
    }
    return config;
  },
  (error) => Promise.reject(error)
);

export async function appendImageToFormData(formData, fieldName, asset, fallbackName = 'image.jpg') {
  if (Platform.OS === 'web') {
    if (asset.file) {
      formData.append(fieldName, asset.file, asset.fileName || fallbackName);
    } else {
      const response = await fetch(asset.uri);
      const blob = await response.blob();
      formData.append(fieldName, blob, asset.fileName || fallbackName);
    }
  } else {
    formData.append(fieldName, {
      uri: asset.uri,
      name: asset.fileName || fallbackName,
      type: asset.mimeType || 'image/jpeg',
    });
  }
}

export function resolveMediaUrl(url) {
  if (!url || typeof url !== 'string') return null;
  if (url.startsWith('data:') || url.startsWith('blob:')) return url;
  if (url.startsWith('/media/')) {
    return `https://man-ak-bae.onrender.com${url}`;
  }
  return url.replace(/^http:\/\/man-ak-bae\.onrender\.com/, 'https://man-ak-bae.onrender.com');
}

// Lets the AuthContext react (return to login) when the session is definitively invalid
let authExpiredHandler = null;
export function setAuthExpiredHandler(fn) {
  authExpiredHandler = fn;
}

// Single-flight JWT refresh mutex so concurrent 401s never race or wipe tokens
let refreshInFlightPromise = null;

async function refreshAccessToken() {
  if (refreshInFlightPromise) {
    return refreshInFlightPromise;
  }
  refreshInFlightPromise = (async () => {
    const refreshToken = await storage.getItem('refresh_token');
    if (!refreshToken) {
      throw new Error('No refresh token available');
    }
    const res = await axios.post(
      `${API_BASE_URL}/auth/refresh/`,
      { refresh: refreshToken },
      { timeout: 65000 }
    );
    const newAccess = res.data?.access;
    const newRefresh = res.data?.refresh;
    if (!newAccess) {
      throw new Error('Invalid refresh response');
    }
    await storage.setItem('access_token', newAccess);
    if (newRefresh) {
      await storage.setItem('refresh_token', newRefresh);
    }
    return newAccess;
  })().finally(() => {
    refreshInFlightPromise = null;
  });
  return refreshInFlightPromise;
}

// Response interceptor: retry transient Render cold-start errors + auto-refresh JWT
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;

    // Auto-retry up to 2 times when Render free tier is waking up (429/502/503/504/network)
    if (
      originalRequest &&
      (status === 429 || status === 502 || status === 503 || status === 504 || !error.response) &&
      (originalRequest._coldRetry || 0) < 2
    ) {
      originalRequest._coldRetry = (originalRequest._coldRetry || 0) + 1;
      await new Promise((r) => setTimeout(r, 3500));
      return api(originalRequest);
    }

    if (status === 401 && originalRequest && !originalRequest._retry) {
      originalRequest._retry = true;
      try {
        const newAccess = await refreshAccessToken();
        originalRequest.headers.Authorization = `Bearer ${newAccess}`;
        return api(originalRequest);
      } catch (refreshErr) {
        const refreshStatus = refreshErr?.response?.status;
        // ONLY purge session if the server explicitly rejected the refresh token (401/403)
        // Never log the user out on temporary network or Render wake-up errors!
        const noRefreshToken = refreshErr?.message === 'No refresh token available';
        if (refreshStatus === 401 || refreshStatus === 403 || noRefreshToken) {
          await storage.deleteItem('access_token');
          await storage.deleteItem('refresh_token');
          await storage.deleteItem('cached_user');
          await storage.deleteItem('cached_couple');
          if (typeof authExpiredHandler === 'function') authExpiredHandler();
        }
      }
    }
    return Promise.reject(error);
  }
);

export default api;

