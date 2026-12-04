import { api } from './client.js';

// Auth is an httpOnly cookie set by the server; nothing is stored client-side.
export const register = (payload) => api.post('/api/auth/register', payload);
export const login = (payload) => api.post('/api/auth/login', payload);
export const logout = () => api.post('/api/auth/logout');
export const me = () => api.get('/api/auth/me');
