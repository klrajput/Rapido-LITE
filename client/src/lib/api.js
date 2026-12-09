import axios from 'axios';

const sameOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5050';
// In a single-service deployment the SPA and the API share an origin, so building without
// VITE_API_URL/VITE_SOCKET_URL just works. Vite dev sets them in client/.env.
export const API_URL = import.meta.env.VITE_API_URL || `${sameOrigin}/api/v1`;
export const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || sameOrigin;
export const TOKEN_KEY = 'rapido_token';
export const USER_KEY = 'rapido_user';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setSession = (token, user) => {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
};
export const clearSession = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
};

const api = axios.create({ baseURL: API_URL, timeout: 20000 });

api.interceptors.request.use((cfg) => {
  const token = getToken();
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});

api.interceptors.response.use(
  (res) => res.data?.data ?? res.data,
  (err) => {
    const error = err.response?.data?.error || {
      code: err.code === 'ECONNABORTED' ? 'TIMEOUT' : 'NETWORK',
      message: err.message || 'Network error',
    };
    if (error.code === 'UNAUTHENTICATED') clearSession();
    return Promise.reject(error);
  }
);

export default api;
