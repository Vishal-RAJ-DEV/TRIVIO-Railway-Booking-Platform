import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';
const NO_REFRESH_ENDPOINTS = [
  '/users/auth/forgot-password',
  '/users/auth/reset-password',
  '/users/auth/login',
  '/users/auth/send-otp',
  '/users/auth/verify-otp',
  '/users/auth/google-auth',
  '/users/auth/refresh',
  '/users/auth/logout',
];

const client = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

let isRefreshing = false;
let failedQueue = [];

function processQueue(error) {
  failedQueue.forEach(({ resolve, reject }) => {
    if (error) reject(error);
    else resolve();
  });
  failedQueue = [];
}

function toClientError(error) {
  const message = error.response?.data?.message || error.response?.data?.error || error.message || 'Request failed';
  const enhancedError = new Error(message);
  enhancedError.status = error.response?.status;
  enhancedError.code = error.response?.data?.code || error.response?.data?.error;
  enhancedError.data = error.response?.data;
  return enhancedError;
}

function shouldRefresh(originalRequest) {
  if (!originalRequest || originalRequest._retry) return false;
  const url = originalRequest.url || '';
  return !NO_REFRESH_ENDPOINTS.some((endpoint) => url.includes(endpoint));
}

client.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 401 && shouldRefresh(originalRequest)) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then(() => client(originalRequest)).catch((queueError) => Promise.reject(toClientError(queueError)));
      }

      originalRequest._retry = true;
      isRefreshing = true;
      try {
        await axios.post(API_BASE + '/users/auth/refresh', {}, { withCredentials: true });
        processQueue(null);
        return client(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError);
        if (typeof window !== 'undefined') window.dispatchEvent(new Event('auth:logout'));
        return Promise.reject(toClientError(refreshError));
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(toClientError(error));
  }
);

export default client;
