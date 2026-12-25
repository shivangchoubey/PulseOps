import axios from 'axios';

export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api', timeout: 12000 });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('pulseops_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
api.interceptors.response.use((response) => response, (error) => {
  if (error.response?.status === 401) window.dispatchEvent(new Event('pulseops:unauthorized'));
  const message = error.response?.data?.error?.message || 'The request could not be completed.';
  return Promise.reject(new Error(message));
});

export const authApi = {
  register: (body) => api.post('/auth/register', body),
  login: (body) => api.post('/auth/login', body),
  me: () => api.get('/auth/me'),
};
export const monitorApi = {
  list: () => api.get('/monitors'),
  get: (id) => api.get(`/monitors/${id}`),
  create: (body) => api.post('/monitors', body),
  update: (id, body) => api.patch(`/monitors/${id}`, body),
  remove: (id) => api.delete(`/monitors/${id}`),
  pause: (id) => api.post(`/monitors/${id}/pause`),
  resume: (id) => api.post(`/monitors/${id}/resume`),
  checks: (id) => api.get(`/monitors/${id}/checks?limit=50`),
  incidents: (id) => api.get(`/monitors/${id}/incidents?limit=50`),
};
export const incidentApi = {
  list: (params = {}) => api.get('/incidents', { params }),
  get: (id) => api.get(`/incidents/${id}`),
};
