import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL
    ? `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/api`
    : '/api',
  timeout: 15000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json'
  }
});
let accessToken = null;
let refreshPromise = null;

export const setAccessToken = (token) => {
  accessToken = token;
};

export const clearAccessToken = () => {
  accessToken = null;
};

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const config = error.config;
    if (error.response?.status !== 401 || config?.url === '/auth/refresh' || config?._retry) {
      if (error.response?.status === 401) clearAccessToken();
      return Promise.reject(error);
    }

    config._retry = true;
    refreshPromise ||= api.post('/auth/refresh').then((response) => {
      setAccessToken(response.data.token);
      return response.data.token;
    }).finally(() => {
      refreshPromise = null;
    });

    return refreshPromise
      .then((token) => {
        config.headers.Authorization = `Bearer ${token}`;
        return api(config);
      })
      .catch(() => Promise.reject(error));
  }
);

export default api;
