import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { authApi } from '../../services/api';
import { User, SubscriptionStatus } from '../../types';

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  associationId: string | null;
  subscriptionStatus: SubscriptionStatus;
  isLoading: boolean;
  isAuthenticated: boolean;
  error: string | null;
}

const resolveAssociationId = (user: User | null): string | null => {
  if (!user?.associationId) return null;
  if (typeof user.associationId === 'string') return user.associationId;
  return (user.associationId as any)?._id || null;
};

const stored = {
  accessToken: localStorage.getItem('accessToken'),
  refreshToken: localStorage.getItem('refreshToken'),
  user: (() => {
    try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch { return null; }
  })(),
};

const initialState: AuthState = {
  user: stored.user,
  accessToken: stored.accessToken,
  refreshToken: stored.refreshToken,
  associationId: resolveAssociationId(stored.user),
  subscriptionStatus: (stored.user?.subscriptionStatus as SubscriptionStatus) || 'not_applicable',
  isLoading: false,
  isAuthenticated: !!stored.accessToken,
  error: null,
};

const persistAuth = (user: User, accessToken: string, refreshToken: string) => {
  localStorage.setItem('accessToken', accessToken);
  localStorage.setItem('refreshToken', refreshToken);
  localStorage.setItem('user', JSON.stringify(user));
  const aId = resolveAssociationId(user);
  if (aId) localStorage.setItem('associationId', aId);
  else localStorage.removeItem('associationId');
};

const clearAuth = () => {
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('user');
  localStorage.removeItem('associationId');
  localStorage.removeItem('activeTournament');
};

export const loginThunk = createAsyncThunk(
  'auth/login',
  async (credentials: { email: string; password: string }, { rejectWithValue }) => {
    try {
      const res = await authApi.login(credentials.email, credentials.password);
      return res.data.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Login failed');
    }
  }
);

export const registerThunk = createAsyncThunk(
  'auth/register',
  async (data: Record<string, string>, { rejectWithValue }) => {
    try {
      const res = await authApi.register(data);
      return res.data.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Registration failed');
    }
  }
);

export const fetchMeThunk = createAsyncThunk(
  'auth/fetchMe',
  async (_, { rejectWithValue }) => {
    try {
      const res = await authApi.me();
      return res.data.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch profile');
    }
  }
);

export const logoutThunk = createAsyncThunk('auth/logout', async () => {
  try { await authApi.logout(); } catch { }
});

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setTokens: (state, action: PayloadAction<{ accessToken: string; refreshToken: string }>) => {
      state.accessToken = action.payload.accessToken;
      state.refreshToken = action.payload.refreshToken;
      localStorage.setItem('accessToken', action.payload.accessToken);
      localStorage.setItem('refreshToken', action.payload.refreshToken);
    },
    logout: (state) => {
      state.user = null;
      state.accessToken = null;
      state.refreshToken = null;
      state.associationId = null;
      state.isAuthenticated = false;
      state.subscriptionStatus = 'not_applicable';
      state.error = null;
      clearAuth();
    },
    clearError: (state) => { state.error = null; },
    subscriptionExpired: (state) => {
      state.subscriptionStatus = 'expired';
    },
    setSubscriptionStatus: (state, action: PayloadAction<SubscriptionStatus>) => {
      state.subscriptionStatus = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loginThunk.pending, (state) => { state.isLoading = true; state.error = null; })
      .addCase(loginThunk.fulfilled, (state, action) => {
        const { user, accessToken, refreshToken } = action.payload;
        state.isLoading = false;
        state.user = user;
        state.accessToken = accessToken;
        state.refreshToken = refreshToken;
        state.associationId = resolveAssociationId(user);
        state.isAuthenticated = true;
        state.subscriptionStatus = user.subscriptionStatus || 'not_applicable';
        persistAuth(user, accessToken, refreshToken);
      })
      .addCase(loginThunk.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      });

    builder
      .addCase(registerThunk.pending, (state) => { state.isLoading = true; state.error = null; })
      .addCase(registerThunk.fulfilled, (state, action) => {
        const { user, accessToken, refreshToken } = action.payload;
        state.isLoading = false;
        state.user = user;
        state.accessToken = accessToken;
        state.refreshToken = refreshToken;
        state.associationId = resolveAssociationId(user);
        state.isAuthenticated = true;
        state.subscriptionStatus = user.subscriptionStatus || 'not_applicable';
        persistAuth(user, accessToken, refreshToken);
      })
      .addCase(registerThunk.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      });

    builder
      .addCase(fetchMeThunk.fulfilled, (state, action) => {
        state.user = action.payload;
        state.associationId = resolveAssociationId(action.payload);
        state.subscriptionStatus = action.payload.subscriptionStatus || 'not_applicable';
        localStorage.setItem('user', JSON.stringify(action.payload));
        const aId = resolveAssociationId(action.payload);
        if (aId) localStorage.setItem('associationId', aId);
        else localStorage.removeItem('associationId');
      });

    builder
      .addCase(logoutThunk.fulfilled, (state) => {
        state.user = null;
        state.accessToken = null;
        state.refreshToken = null;
        state.associationId = null;
        state.isAuthenticated = false;
        state.subscriptionStatus = 'not_applicable';
        clearAuth();
      });
  },
});

export const { setTokens, logout, clearError, subscriptionExpired, setSubscriptionStatus } = authSlice.actions;
export default authSlice.reducer;
