import axios, { AxiosInstance, AxiosError, InternalAxiosRequestConfig } from 'axios';
import { store } from '../store';
import { logout, setTokens } from '../store/slices/authSlice';

const BASE_URL = import.meta.env.VITE_API_URL || '/api';

// ── Refresh lock: a module-level Promise so ALL concurrent 401s
//    queue behind the SAME single refresh call. A boolean flag has
//    a race window between await ticks; a Promise does not.
let refreshPromise: Promise<string> | null = null;

export const api: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json',  'ngrok-skip-browser-warning': 'true' },
});

// ── Request interceptor: read the token fresh from the store on
//    every request so it always reflects the latest value after a
//    refresh rotation.
api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = store.getState().auth.accessToken;
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ── Response interceptor: handle 401 with a single-flight refresh ─
api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    // Only attempt refresh for 401s we haven't already retried
    if (error.response?.status !== 401 || originalRequest._retry) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    // If a refresh is already in-flight, wait for it instead of
    // starting a second one (which would consume the rotated token)
    if (!refreshPromise) {
      refreshPromise = (async (): Promise<string> => {
        try {
          const refreshToken = store.getState().auth.refreshToken;
          if (!refreshToken) throw new Error('No refresh token');

          // Use a plain axios instance (no interceptors) to avoid loops
          const res = await axios.post(
            `${BASE_URL}/auth/refresh`,
            { refreshToken },
            { timeout: 10000 }
          );

          const { accessToken, refreshToken: newRefreshToken } = res.data.data;
          store.dispatch(setTokens({ accessToken, refreshToken: newRefreshToken }));
          return accessToken;
        } catch (err) {
          store.dispatch(logout());
          window.location.href = '/login';
          throw err;
        } finally {
          refreshPromise = null;
        }
      })();
    }

    try {
      const newToken = await refreshPromise;
      originalRequest.headers = originalRequest.headers ?? {};
      originalRequest.headers.Authorization = `Bearer ${newToken}`;
      return api(originalRequest);
    } catch {
      return Promise.reject(error);
    }
  }
);

// ── Helper: resolve a populated-or-raw id field to a plain string ─
const resolveId = (idOrObj: unknown): string | undefined => {
  if (!idOrObj) return undefined;
  if (typeof idOrObj === 'string') return idOrObj;
  return (idOrObj as any)?._id;
};

// ── Helper: get current user's associationId from store ──────────
export const getAssociationId = (): string | null => {
  const state = store.getState();
  if (state.auth.associationId) return state.auth.associationId;
  return resolveId(state.auth.user?.associationId) || null;
};

// ── Helper: get current user's _id ───────────────────────────────
export const getUserId = (): string | null => {
  return store.getState().auth.user?._id || null;
};

// ===================== Auth API =====================
export const authApi = {
  login: (email: string, password: string) =>
    api.post('/auth/login', { email, password }),
  register: (data: Record<string, string>) =>
    api.post('/auth/register', data),
  logout: () => api.post('/auth/logout'),
  refreshToken: (refreshToken: string) =>
    api.post('/auth/refresh', { refreshToken }),
  me: () => api.get('/auth/me'),
  updateMe: (data: Record<string, unknown>) => api.patch('/auth/me', data),
  forgotPassword: (email: string) =>
    api.post('/auth/forgot-password', { email }),
  resetPassword: (token: string, password: string) =>
    api.post('/auth/reset-password', { token, password }),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.post('/auth/change-password', { currentPassword, newPassword }),
  verifyEmail: (token: string) =>
    api.get(`/auth/verify-email/${token}`),
  uploadAvatar: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post('/auth/avatar', form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
};

// ===================== Association API =====================
export const associationApi = {
  create: (data: Record<string, unknown>) => api.post('/associations', data),
  getManagers: () => api.get('/associations/managers/list'),
  getMine: () => api.get('/associations/mine'),
  getById: (id: string) => api.get(`/associations/${id}`),
  update: (id: string, data: Record<string, unknown>) => api.patch(`/associations/${id}`, data),
  uploadLogo: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post(`/associations/${id}/logo`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
};

// ===================== Tournament API =====================
export const tournamentApi = {
  create: (data: Record<string, unknown>) => {
    const associationId = getAssociationId();
    return api.post('/tournaments', { ...data, ...(associationId ? { associationId } : {}) });
  },
  list: (params?: Record<string, unknown>) => api.get('/tournaments', { params }),
  listPublic: (params?: Record<string, unknown>) => api.get('/tournaments/public', { params }),
  getById: (id: string) => api.get(`/tournaments/${id}`),
  getBySlug: (slug: string) => api.get(`/tournaments/slug/${slug}`),
  update: (id: string, data: Record<string, unknown>) => api.patch(`/tournaments/${id}`, data),
  updateStatus: (id: string, status: string) => api.patch(`/tournaments/${id}/status`, { status }),
  delete: (id: string) => api.delete(`/tournaments/${id}`),
  getStats: (id: string) => api.get(`/tournaments/${id}/stats`),
  uploadBanner: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post(`/tournaments/${id}/banner`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  uploadLogo: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post(`/tournaments/${id}/logo`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
};

// ===================== Player API =====================
export const playerApi = {
  register: (data: Record<string, unknown>) => {
    const associationId = getAssociationId();
    return api.post('/players', {
      ...data,
      associationId: data.associationId || associationId,
    });
  },
  registerViaQR: (slug: string, data: Record<string, unknown>) =>
    api.post(`/players/qr-register/${slug}`, data),
  listByTournament: (tournamentId: string, params?: Record<string, unknown>) =>
    api.get(`/players/tournament/${tournamentId}`, { params }),
  getEligible: (tournamentId: string) =>
    api.get(`/players/tournament/${tournamentId}/eligible`),
  getById: (id: string) => api.get(`/players/${id}`),
  update: (id: string, data: Record<string, unknown>) => api.patch(`/players/${id}`, data),
  uploadPhoto: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post(`/players/${id}/photo`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  updateEligibility: (id: string, eligibility: string) =>
    api.patch(`/players/${id}/eligibility`, { eligibility }),
  delete: (id: string) => api.delete(`/players/${id}`),
  verifyByRegNumber: (regNumber: string) =>
    api.get(`/players/verify/${regNumber}`),
};

// ===================== Auction API =====================
export const auctionApi = {
  create: (data: Record<string, unknown>) => {
    const associationId = getAssociationId();
    return api.post('/auctions', { ...data, ...(associationId ? { associationId } : {}) });
  },
  getByTournament: (tournamentId: string) => api.get(`/auctions/tournament/${tournamentId}`),
  getById: (id: string) => api.get(`/auctions/${id}`),
  getResults: (id: string) => api.get(`/auctions/${id}/results`),
  getBids: (id: string, playerId?: string) =>
    api.get(`/auctions/${id}/bids`, { params: { playerId } }),
  start: (id: string) => api.post(`/auctions/${id}/start`),
  pause: (id: string) => api.post(`/auctions/${id}/pause`),
  resume: (id: string) => api.post(`/auctions/${id}/resume`),
  restart: (id: string) => api.post(`/auctions/${id}/restart`),
  placeBid: (id: string, amount: number) => api.post(`/auctions/${id}/bid`, { amount }),
  skip: (id: string, reason?: string) => api.post(`/auctions/${id}/skip`, { reason }),
  end: (id: string) => api.post(`/auctions/${id}/end`),
  withdraw: (id: string, playerId: string) =>
    api.post(`/auctions/${id}/withdraw/${playerId}`),
};

// ===================== Fixture API =====================
export const fixtureApi = {
  listByTournament: (tournamentId: string, params?: Record<string, unknown>) =>
    api.get(`/fixtures/tournament/${tournamentId}`, { params }),
  getStandings: (tournamentId: string, groupId?: string) =>
    api.get(`/fixtures/tournament/${tournamentId}/standings`, { params: { groupId } }),
  generateGroupStage: (data: Record<string, unknown>) =>
    api.post('/fixtures/generate/group-stage', data),
  generateLeague: (data: Record<string, unknown>) =>
    api.post('/fixtures/generate/league', data),
  updateResult: (id: string, data: Record<string, unknown>) =>
    api.patch(`/fixtures/${id}/result`, data),
  setLive: (id: string) => api.patch(`/fixtures/${id}/live`),
  reschedule: (id: string, newDate: string, reason?: string) =>
    api.patch(`/fixtures/${id}/reschedule`, { newDate, reason }),
};

// ===================== Stats API =====================
export const statsApi = {
  getTopScorers: (tournamentId: string, limit?: number) =>
    api.get(`/stats/tournament/${tournamentId}/scorers`, { params: { limit } }),
  getTopAssists: (tournamentId: string, limit?: number) =>
    api.get(`/stats/tournament/${tournamentId}/assists`, { params: { limit } }),
  getAwards: (tournamentId: string) =>
    api.get(`/stats/tournament/${tournamentId}/awards`),
  getOverview: (tournamentId: string) =>
    api.get(`/stats/tournament/${tournamentId}/overview`),
  getPlayerStats: (playerId: string, tournamentId: string) =>
    api.get(`/stats/player/${playerId}/tournament/${tournamentId}`),
  getTeamStats: (teamId: string) => api.get(`/stats/team/${teamId}`),
};

// ===================== Team API =====================
export const teamApi = {
  create: (data: Record<string, unknown>) => {
    const associationId = getAssociationId();
    const managerId = getUserId();
    return api.post('/teams', {
      ...data,
      associationId: data.associationId || associationId,
      managerId: data.managerId || managerId,
    });
  },
  listByTournament: (tournamentId: string) =>
    api.get(`/teams/tournament/${tournamentId}`),
  getById: (id: string) => api.get(`/teams/${id}`),
  update: (id: string, data: Record<string, unknown>) => api.patch(`/teams/${id}`, data),
  confirm: (id: string) => api.patch(`/teams/${id}/confirm`),
  confirmAll: (tournamentId: string) => api.patch(`/teams/tournament/${tournamentId}/confirm-all`),
  uploadLogo: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post(`/teams/${id}/logo`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
};

// ===================== Dashboard API =====================
export const dashboardApi = {
  getSuperAdmin: () => api.get('/dashboard/super-admin'),
  getAssociation: () => api.get('/dashboard/association'),
  getManager: () => api.get('/dashboard/manager'),
  getPlayer: () => api.get('/dashboard/player'),
};

// ===================== Notification API =====================
export const notificationApi = {
  list: () => api.get('/notifications'),
  markRead: (id: string) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.patch('/notifications/read-all'),
};

// ===================== User API (super admin) =====================
export const userApi = {
  list: (params?: Record<string, unknown>) => api.get('/users', { params }),
  toggleActive: (id: string) => api.patch(`/users/${id}/toggle`),
};