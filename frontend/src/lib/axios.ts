import axios from 'axios';
import { useAuthStore } from '@/store/authStore';

const rawApiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').trim();
const resolvedBaseUrl = rawApiUrl.endsWith('/api')
  ? rawApiUrl
  : `${rawApiUrl.replace(/\/$/, '')}/api`;

const api = axios.create({
  baseURL: resolvedBaseUrl,
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;
      try {
        const { data } = await axios.post(
          `${resolvedBaseUrl}/auth/refresh-token`,
          {},
          { withCredentials: true }
        );
        const store = useAuthStore.getState();
        store.setAuth(store.user!, data.data.accessToken);
        originalRequest.headers.Authorization = `Bearer ${data.data.accessToken}`;
        return api(originalRequest);
      } catch {
        useAuthStore.getState().logout();
        window.location.href = '/login';
        return Promise.reject(error);
      }
    }

    if (error.response?.data?.error?.message && !error.response.data.message) {
      error.response.data.message = error.response.data.error.message;
    } else if (!error.response) {
      const fallbackMsg =
        error.code === 'ECONNABORTED'
          ? 'Server javob berishi kechikdi. Internet aloqasini tekshiring'
          : 'Server bilan aloqa uzildi. Internetni tekshiring';
      error.response = {
        data: { message: fallbackMsg, error: { message: fallbackMsg } },
      };
    }

    return Promise.reject(error);
  }
);

export default api;
