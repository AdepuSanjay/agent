import axios from 'axios';

const DEFAULT_API_BASE_URL = 'https://agent-azure-phi.vercel.app/api';
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/+$/, '');

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('accred_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      const path = window.location.pathname;
      if (path !== '/login') {
        localStorage.removeItem('accred_token');
        localStorage.removeItem('accred_user');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export const extractError = (err, fallback = 'An unexpected error occurred.') => {
  if (!err) return fallback;
  const detail = err.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((d) => d.msg || d.message || JSON.stringify(d)).join(', ');
  }
  return err.message || fallback;
};

export default api;
