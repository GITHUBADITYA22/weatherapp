import axios from 'axios';
import { storage } from '../utils/storage';

const DEFAULT_API_URL = 'https://weatherapp-backend-kmuj.onrender.com/api';

export const getBaseUrl = () => {
  return process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_URL;
};

const apiClient = axios.create({
  baseURL: getBaseUrl(),
  // 60s timeout allows Render free-tier instances to wake up from cold start
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export const getApiErrorMessage = (err, fallback = 'Something went wrong. Please try again.') => {
  if (!err) return fallback;
  if (err.code === 'ECONNABORTED' || err.message?.toLowerCase().includes('timeout')) {
    return 'Server is taking too long to respond (it may be waking up). Please try again.';
  }
  if (!err.response) {
    return 'Cannot reach the weather server. Please check your internet connection or try mobile data.';
  }
  const status = err.response.status;
  const data = err.response.data;
  if (status >= 500) {
    return `Server error (${status}). The backend may be restarting or misconfigured.`;
  }
  if (data && typeof data === 'object') {
    if (typeof data.detail === 'string') return data.detail;
    if (typeof data.error === 'string') return data.error;
    if (Array.isArray(data.non_field_errors) && data.non_field_errors[0]) {
      return data.non_field_errors[0];
    }
    const firstKey = Object.keys(data)[0];
    if (firstKey) {
      const val = data[firstKey];
      if (Array.isArray(val) && val[0]) return `${val[0]}`;
      if (typeof val === 'string') return val;
    }
  }
  return fallback;
};

let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach(prom => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

// Request Interceptor: Attach JWT Bearer Token
apiClient.interceptors.request.use(
  async (config) => {
    const token = await storage.getItem('accessToken');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Handle Token Refresh on 401
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 401 && !originalRequest?._retry) {
      if (originalRequest.url?.includes('login') || originalRequest.url?.includes('register')) {
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return apiClient(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshToken = await storage.getItem('refreshToken');
        if (!refreshToken) {
          throw new Error('No refresh token available');
        }

        const res = await axios.post(
          `${getBaseUrl()}/token/refresh/`,
          { refresh: refreshToken },
          { timeout: 60000 }
        );

        const newAccessToken = res.data.access;
        await storage.setItem('accessToken', newAccessToken);

        if (res.data.refresh) {
          await storage.setItem('refreshToken', res.data.refresh);
        }

        apiClient.defaults.headers.common.Authorization = `Bearer ${newAccessToken}`;
        processQueue(null, newAccessToken);

        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        const refreshStatus = refreshError?.response?.status;
        if (refreshStatus === 400 || refreshStatus === 401 || refreshStatus === 403 || !await storage.getItem('refreshToken')) {
          await storage.removeItem('accessToken');
          await storage.removeItem('refreshToken');
          await storage.removeItem('userProfile');
        }
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export default apiClient;
