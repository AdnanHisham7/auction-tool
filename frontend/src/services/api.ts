import axios, { AxiosInstance, AxiosError, InternalAxiosRequestConfig } from 'axios';
import { store } from '../store';
import { logout, setTokens } from '../store/slices/authSlice';

const BASE_URL = import.meta.env.VITE_API_URL || '/api';

let refreshPromise: Promise<string> | null = null;

export const api: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json', 'ngrok-skip-browser-warning': 'true' },
});

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = store.getState().auth.accessToken;
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };
    if (error.response?.status !== 401 || originalRequest._retry) return Promise.reject(error);
    originalRequest._retry = true;
    if (!refreshPromise) {
      refreshPromise = (async (): Promise<string> => {
        try {
          const refreshToken = store.getState().auth.refreshToken;
          if (!refreshToken) throw new Error('No refresh token');
          const res = await axios.post(`${BASE_URL}/auth/refresh`, { refreshToken }, { timeout: 10000 });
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

const resolveId = (idOrObj: unknown): string | undefined => {
  if (!idOrObj) return undefined;
  if (typeof idOrObj === 'string') return idOrObj;
  return (idOrObj as any)?._id;
};

export const getAssociationId = (): string | null => {
  const state = store.getState();
  if (state.auth.associationId) return state.auth.associationId;
  return resolveId(state.auth.user?.associationId) || null;
};

export const getUserId = (): string | null => store.getState().auth.user?._id || null;

// ===================== Auth API =====================
export const authApi = {
  login: (email: string, password: string) => api.post('/auth/login', { email, password }),
  register: (data: Record<string, string>) => api.post('/auth/register', data),
  logout: () => api.post('/auth/logout'),
  refreshToken: (refreshToken: string) => api.post('/auth/refresh', { refreshToken }),
  me: () => api.get('/auth/me'),
  updateMe: (data: Record<string, unknown>) => api.patch('/auth/me', data),
  forgotPassword: (email: string) => api.post('/auth/forgot-password', { email }),
  resetPassword: (token: string, password: string) => api.post('/auth/reset-password', { token, password }),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.post('/auth/change-password', { currentPassword, newPassword }),
  verifyEmail: (token: string) => api.get(`/auth/verify-email/${token}`),
  uploadAvatar: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post('/auth/avatar', form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
};

// ===================== Association API =====================
export const associationApi = {
  list: (params?: Record<string, unknown>) => api.get('/associations', { params }),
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
  /** Full public tournament page data (no auth). Returns overview + matches + standings + stats */
  getPublicPage: (slug: string) => api.get(`/tournaments/public/${slug}`),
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
  registerTeam: (id: string, data: Record<string, unknown>) =>
    api.post(`/tournaments/${id}/register-team`, data),
  registerTeamInHand: (id: string, data: Record<string, unknown>) =>
    api.post(`/tournaments/${id}/register-team-inhand`, data),
  approveRegistration: (tournamentId: string, regId: string) =>
    api.patch(`/tournaments/${tournamentId}/registrations/${regId}/approve`),
  rejectRegistration: (tournamentId: string, regId: string) =>
    api.patch(`/tournaments/${tournamentId}/registrations/${regId}/reject`),
  markPaymentReceived: (tournamentId: string, regId: string, reference?: string) =>
    api.patch(`/tournaments/${tournamentId}/registrations/${regId}/payment`, { reference }),
  closeRegistration: (id: string) =>
    api.post(`/tournaments/${id}/close-registration`),
};

// ===================== Player API =====================
export const playerApi = {
  register: (data: Record<string, unknown>) => {
    const associationId = getAssociationId();
    return api.post('/players', { ...data, associationId: data.associationId || associationId });
  },
  registerViaQR: (slug: string, data: Record<string, unknown>) => api.post(`/players/qr-register/${slug}`, data),
  listByTournament: (tournamentId: string, params?: Record<string, unknown>) =>
    api.get(`/players/tournament/${tournamentId}`, { params }),
  getEligible: (tournamentId: string) => api.get(`/players/tournament/${tournamentId}/eligible`),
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
  verifyByRegNumber: (regNumber: string) => api.get(`/players/verify/${regNumber}`),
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
  getBids: (id: string, playerId?: string) => api.get(`/auctions/${id}/bids`, { params: { playerId } }),
  start: (id: string) => api.post(`/auctions/${id}/start`),
  pause: (id: string) => api.post(`/auctions/${id}/pause`),
  resume: (id: string) => api.post(`/auctions/${id}/resume`),
  restart: (id: string) => api.post(`/auctions/${id}/restart`),
  placeBid: (id: string, amount: number) => api.post(`/auctions/${id}/bid`, { amount }),
  skip: (id: string, reason?: string) => api.post(`/auctions/${id}/skip`, { reason }),
  end: (id: string) => api.post(`/auctions/${id}/end`),
  withdraw: (id: string, playerId: string) => api.post(`/auctions/${id}/withdraw/${playerId}`),
};

// ===================== Fixture API =====================
export const fixtureApi = {
  listByTournament: (tournamentId: string, params?: Record<string, unknown>) =>
    api.get(`/fixtures/tournament/${tournamentId}`, { params }),
  getStandings: (tournamentId: string, groupId?: string) =>
    api.get(`/fixtures/tournament/${tournamentId}/standings`, { params: { groupId } }),
  /** Full bracket/stage overview for a tournament */
  getOverview: (tournamentId: string) => api.get(`/fixtures/tournament/${tournamentId}/overview`),
  generateGroupStage: (data: Record<string, unknown>) => api.post('/fixtures/generate/group-stage', data),
  generateLeague: (data: Record<string, unknown>) => api.post('/fixtures/generate/league', data),
  /**
   * Generate knockout fixtures.
   * Pass `teamIds` for direct pairing, or `crossPairings` for group cross-bracket (e.g. A1 vs B2).
   */
  generateKnockout: (data: Record<string, unknown>) => api.post('/fixtures/generate/knockout', data),
  /**
   * Generate TBD (To Be Determined) knockout placeholders.
   * slots: [{ homeSlotDesc, awaySlotDesc, homeGroupId?, homeRank?, awayGroupId?, awayRank? }]
   */
  generateTBD: (data: Record<string, unknown>) => api.post('/fixtures/generate/tbd', data),
  /** Resolve TBD placeholders after group stage is complete */
  resolveTBD: (tournamentId: string, stage?: string) => api.post(`/fixtures/tournament/${tournamentId}/resolve-tbd`, { stage }),
  updateResult: (id: string, data: Record<string, unknown>) => api.patch(`/fixtures/${id}/result`, data),
  addEvent: (matchId: string, event: Record<string, unknown>) =>
    api.post(`/fixtures/${matchId}/events`, event),

  editEvent: (matchId: string, eventId: string, patch: Record<string, unknown>) =>
    api.patch(`/fixtures/${matchId}/events/${eventId}`, patch),

  deleteEvent: (matchId: string, eventId: string) =>
    api.delete(`/fixtures/${matchId}/events/${eventId}`),

  completeMatch: (matchId: string, data: Record<string, unknown>) =>
    api.patch(`/fixtures/${matchId}/complete`, data),

  setLive: (id: string) => api.patch(`/fixtures/${id}/live`),
  reschedule: (id: string, newDate: string, reason?: string) =>
    api.patch(`/fixtures/${id}/reschedule`, { newDate, reason }),
  /**
   * Get all registered players for both teams in a match.
   * Returns { homeTeamId, awayTeamId, homePlayers[], awayPlayers[] }
   * Used in the result/event entry modal so admins pick real players.
   */
  getMatchPlayers: (matchId: string) => api.get(`/fixtures/${matchId}/players`),
};

// ===================== Stats API =====================
export const statsApi = {
  getTopScorers: (tournamentId: string, limit?: number) =>
    api.get(`/stats/tournament/${tournamentId}/scorers`, { params: { limit } }),
  getTopAssists: (tournamentId: string, limit?: number) =>
    api.get(`/stats/tournament/${tournamentId}/assists`, { params: { limit } }),
  getAwards: (tournamentId: string) => api.get(`/stats/tournament/${tournamentId}/awards`),
  getOverview: (tournamentId: string) => api.get(`/stats/tournament/${tournamentId}/overview`),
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
  listByTournament: (tournamentId: string) => api.get(`/teams/tournament/${tournamentId}`),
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