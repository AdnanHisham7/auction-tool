import axios, { AxiosInstance, AxiosError, InternalAxiosRequestConfig } from 'axios';
import { store } from '../store';
import { logout, setTokens, subscriptionExpired } from '../store/slices/authSlice';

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

    // New Subscription Expiration Interceptor Check
    if (error.response?.status === 403) {
      const data = error.response.data as any;
      if (data?.subscriptionExpired === true) {
        store.dispatch(subscriptionExpired());
        return Promise.reject(error);
      }
    }

    if (error.response?.status !== 401 || originalRequest._retry) return Promise.reject(error);

    // Do not try to refresh tokens or reload the page on auth credential failures
    const reqUrl = originalRequest.url || '';
    if (
      reqUrl.includes('/auth/login') ||
      reqUrl.includes('/auth/register') ||
      reqUrl.includes('/auth/refresh') ||
      reqUrl.includes('/auth/forgot-password') ||
      reqUrl.includes('/auth/reset-password')
    ) {
      return Promise.reject(error);
    }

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
          localStorage.removeItem('activeTournament');
          if (window.location.pathname !== '/login') {
            window.location.href = '/login';
          }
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
  logout: () => api.post('/auth/logout', { refreshToken: store.getState().auth.refreshToken }),
  refreshToken: (refreshToken: string) => api.post('/auth/refresh', { refreshToken }),
  me: () => api.get('/auth/me'),
  updateMe: (data: Record<string, unknown>) => api.patch('/auth/me', data),
  forgotPassword: (email: string) => api.post('/auth/forgot-password', { email }),
  resetPassword: (token: string, newPassword: string) =>
    api.post('/auth/reset-password', { token, newPassword }),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.post('/auth/change-password', { currentPassword, newPassword }),
  verifyEmail: (token: string) => api.get(`/auth/verify-email/${token}`),
  uploadAvatar: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post('/auth/avatar', form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
};

// ===================== Enquiry API (New) =====================
export const enquiryApi = {
  submit: (data: {
    name: string;
    email: string;
    phone?: string;
    organisation?: string;
    portalType: 'tournament' | 'auction' | 'auction_tournament';
    message: string;
  }) => api.post('/enquiries', data),
  list: (params?: { status?: string; portalType?: string; page?: number; limit?: number }) =>
    api.get('/enquiries', { params }),
  getById: (id: string) => api.get(`/enquiries/${id}`),
  update: (id: string, data: { status?: string; adminNotes?: string }) =>
    api.patch(`/enquiries/${id}`, data),
  convert: (id: string, data: Record<string, unknown>) =>
    api.post(`/enquiries/${id}/convert`, data),
};

// ===================== Pricing API (New) =====================
export const pricingApi = {
  listPublic: () => api.get('/pricing/public'),
  listAll: () => api.get('/pricing'),
  upsert: (portalType: string, cycle: string, data: { amount: number; description?: string; isActive?: boolean }) =>
    api.put(`/pricing/${portalType}/${cycle}`, data),
};

// ===================== Subscription API (New) =====================
export const subscriptionApi = {
  list: (params?: { page?: number; limit?: number }) => api.get('/subscriptions', { params }),
  getById: (id: string) => api.get(`/subscriptions/${id}`),
  markPaid: (id: string, data: { periodIndex: number; paymentDate: string; paymentReference?: string; notes?: string }) =>
    api.post(`/subscriptions/${id}/mark-paid`, data),
  addPeriod: (id: string) => api.post(`/subscriptions/${id}/add-period`),
  update: (id: string, data: { cycle?: string; notes?: string }) =>
    api.patch(`/subscriptions/${id}`, data),
};

// ===================== Admin API (New) =====================
export const adminApi = {
  stats: () => api.get('/admin/stats'),
};

// ===================== Association API =====================
export const associationApi = {
  list: (params?: Record<string, unknown>) => api.get('/associations', { params }),
  create: (data: Record<string, unknown>) => api.post('/associations', data),
  onboard: (data: Record<string, unknown>) => api.post('/associations/onboard', data),
  getManagers: () => api.get('/associations/managers/list'),
  listManagers: () => api.get('/associations/managers/list'), // Kept alias from new file
  getMine: () => api.get('/associations/mine'),
  mine: () => api.get('/associations/mine'), // Kept alias from new file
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
  getPublic: (params?: Record<string, unknown>) => api.get('/tournaments/public', { params }),
  getById: (id: string) => api.get(`/tournaments/${id}`),
  getBySlug: (slug: string) => api.get(`/tournaments/slug/${slug}`),
  getPublicBySlug: (slug: string) => api.get(`/tournaments/public/${slug}`),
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
  uploadTrophy: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post(`/tournaments/${id}/trophy`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  registerTeam: (id: string, data: Record<string, unknown>) =>
    api.post(`/tournaments/${id}/register-team`, data),
  registerTeamInHand: (id: string, data: Record<string, unknown>) =>
    api.post(`/tournaments/${id}/register-team-inhand`, data),
  approveRegistration: (tournamentId: string, regId: string) =>
    api.patch(`/tournaments/${tournamentId}/registrations/${regId}/approve`),
  rejectRegistration: (tournamentId: string, regId: string, reason?: string) =>
    api.patch(`/tournaments/${tournamentId}/registrations/${regId}/reject`, { reason }),
  markPaymentReceived: (tournamentId: string, regId: string, data?: any) => {
    const payload = typeof data === 'string' ? { reference: data } : data;
    return api.patch(`/tournaments/${tournamentId}/registrations/${regId}/payment`, payload);
  },
  closeRegistration: (id: string) => api.post(`/tournaments/${id}/close-registration`),
};

// ===================== Player API =====================
export const playerApi = {
  register: (data: Record<string, unknown>) => {
    const { associationId: _omit, ...rest } = data;
    return api.post('/players', rest);
  },
  registerViaQR: (slug: string, data: Record<string, unknown>) => api.post(`/players/qr-register/${slug}`, data),
  qrRegister: (slug: string, data: Record<string, unknown>) => api.post(`/players/qr-register/${slug}`, data), // Alias compatibility
  listByTournament: (tournamentId: string, params?: Record<string, unknown>) =>
    api.get(`/players/tournament/${tournamentId}`, { params }),
  list: (tournamentId: string, params?: Record<string, unknown>) =>
    api.get(`/players/tournament/${tournamentId}`, { params }), // Alias compatibility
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
  updateRegistrationStatus: (id: string, registrationStatus: string) =>
    api.patch(`/players/${id}/registration-status`, { registrationStatus }),
  delete: (id: string) => api.delete(`/players/${id}`),
  exportCsv: (tournamentId: string) =>
    api.get(`/players/tournament/${tournamentId}/export`, { responseType: 'blob' }),
  verifyByRegNumber: (regNumber: string) => api.get(`/players/verify/${regNumber}`),
  verifyByNumber: (registrationNumber: string) => api.get(`/players/verify/${registrationNumber}`), // Alias compatibility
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
  advance: (id: string) => api.post(`/auctions/${id}/advance`),
  end: (id: string) => api.post(`/auctions/${id}/end`),
  withdraw: (id: string, playerId: string) => api.post(`/auctions/${id}/withdraw/${playerId}`),
  updateConfig: (id: string, data: Record<string, unknown>) => api.patch(`/auctions/${id}/config`, data),
  addPlayers: (id: string, playerIds: string[]) => api.post(`/auctions/${id}/players`, { playerIds }),
  setupManagers: (id: string, managers: unknown[]) => api.post(`/auctions/${id}/managers`, { managers }),
  convertToTournament: (id: string, data: { paymentReference?: string }) =>
    api.post(`/auctions/${id}/convert-to-tournament`, data),
};

// ===================== Fixture API =====================
export const fixtureApi = {
  listByTournament: (tournamentId: string, params?: Record<string, unknown>) =>
    api.get(`/fixtures/tournament/${tournamentId}`, { params }),
  list: (tournamentId: string, params?: Record<string, unknown>) =>
    api.get(`/fixtures/tournament/${tournamentId}`, { params }), // Alias compatibility
  getStandings: (tournamentId: string, groupId?: string) =>
    api.get(`/fixtures/tournament/${tournamentId}/standings`, { params: { groupId } }),
  getOverview: (tournamentId: string) => api.get(`/fixtures/tournament/${tournamentId}/overview`),
  generateGroupStage: (data: Record<string, unknown>) => api.post('/fixtures/generate/group-stage', data),
  generateLeague: (data: Record<string, unknown>) => api.post('/fixtures/generate/league', data),
  generateKnockout: (data: Record<string, unknown>) => api.post('/fixtures/generate/knockout', data),
  generateTBD: (data: Record<string, unknown>) => api.post('/fixtures/generate/tbd', data),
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
  complete: (id: string, data: Record<string, unknown>) => // Alias compatibility
    api.patch(`/fixtures/${id}/complete`, data),
  setLive: (id: string) => api.patch(`/fixtures/${id}/live`),
  reschedule: (id: string, dataOrDate: any, reason?: string) => {
    const payload = typeof dataOrDate === 'string' ? { newDate: dataOrDate, reason } : dataOrDate;
    return api.patch(`/fixtures/${id}/reschedule`, payload);
  },
  getMatchPlayers: (matchId: string) => api.get(`/fixtures/${matchId}/players`),
  getPlayers: (id: string) => api.get(`/fixtures/${id}/players`), // Alias compatibility
  getDetail: (matchId: string) => api.get(`/fixtures/${matchId}/detail`),
  updateLineup: (
    matchId: string,
    data: {
      side: 'home' | 'away';
      formation: string;
      slots: Array<{ slotIndex: number; x: number; y: number; role: string; playerId: string | null }>;
    }
  ) => api.put(`/fixtures/${matchId}/lineup`, data),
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

// ===================== Team API (Restored) =====================
export const teamApi = {
  create: (data: Record<string, unknown>) => {
    const { associationId: _omit, ...rest } = data;
    return api.post('/teams', rest);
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

// ===================== Dashboard API (Restored) =====================
export const dashboardApi = {
  getSuperAdmin: () => api.get('/dashboard/super-admin'),
  getAssociation: () => api.get('/dashboard/association'),
  getManager: () => api.get('/dashboard/manager'),
  getPlayer: () => api.get('/dashboard/player'),
  getScorer: () => api.get('/dashboard/scorer'),
};

// ===================== Notification API =====================
export const notificationApi = {
  list: () => api.get('/notifications'),
  markRead: (id: string) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.patch('/notifications/read-all'),
};

// ===================== User API (super admin - Restored) =====================
export const userApi = {
  list: (params?: Record<string, unknown>) => api.get('/users', { params }),
  toggleActive: (id: string) => api.patch(`/users/${id}/toggle`),
};
// ===================== Tournament: Start Tournament =====================
// Extends tournamentApi with the start endpoint
export const tournamentStartApi = {
  start: (id: string) => api.post(`/tournaments/${id}/start`),
};

// ===================== Manager: My Team Players API =====================
export const managerTeamApi = {
  // Add a player to the manager's own team in a tournament
  addPlayer: (data: Record<string, unknown>) => api.post('/players/my-team', data),
  // Get the manager's own team and their players for a tournament
  getMyTeamPlayers: (tournamentId: string) => api.get(`/players/my-team/${tournamentId}`),
};

// ===================== Auction Portal API (standalone, no tournament) =====================
export const auctionPortalApi = {
  // Association side
  list: (params?: { page?: number; limit?: number }) => api.get('/auction-portals', { params }),
  create: (data: { name: string; description?: string; config?: Record<string, unknown> }) =>
    api.post('/auction-portals', data),
  getById: (id: string) => api.get(`/auction-portals/${id}`),
  updateConfig: (id: string, data: Record<string, unknown>) => api.patch(`/auction-portals/${id}/config`, data),
  openRegistration: (id: string) => api.post(`/auction-portals/${id}/open-registration`),

  // Teams
  addTeam: (id: string, data: { managerName: string; managerEmail: string; teamName: string; budget: number }) =>
    api.post(`/auction-portals/${id}/teams`, data),
  removeTeam: (id: string, teamId: string) => api.delete(`/auction-portals/${id}/teams/${teamId}`),

  // Players
  addPlayer: (id: string, data: Record<string, unknown>) => api.post(`/auction-portals/${id}/players`, data),
  removePlayer: (id: string, playerId: string) => api.delete(`/auction-portals/${id}/players/${playerId}`),
  approvePlayer: (id: string, playerId: string) => api.patch(`/auction-portals/${id}/players/${playerId}/approve`),
  rejectPlayer: (id: string, playerId: string) => api.patch(`/auction-portals/${id}/players/${playerId}/reject`),

  // Auction lifecycle
  start: (id: string) => api.post(`/auction-portals/${id}/start`),
  pause: (id: string) => api.post(`/auction-portals/${id}/pause`),
  resume: (id: string) => api.post(`/auction-portals/${id}/resume`),
  restart: (id: string) => api.post(`/auction-portals/${id}/restart`),
  placeBid: (id: string, amount: number) => api.post(`/auction-portals/${id}/bid`, { amount }),
  skip: (id: string, reason?: string) => api.post(`/auction-portals/${id}/skip`, { reason }),
  advance: (id: string) => api.post(`/auction-portals/${id}/advance`),
  end: (id: string) => api.post(`/auction-portals/${id}/end`),
  getBids: (id: string) => api.get(`/auction-portals/${id}/bids`),
  getResults: (id: string) => api.get(`/auction-portals/${id}/results`),
  convertToTournament: (id: string, data: { tournamentName?: string; startDate: string; endDate: string; venue?: string; paymentReference?: string }) =>
    api.post(`/auction-portals/${id}/convert-to-tournament`, data),

  // Public: QR self-registration (no auth)
  registerViaQR: (roomCode: string, data: Record<string, unknown>) =>
    api.post(`/auction-portals/qr-register/${roomCode}`, data),
};
