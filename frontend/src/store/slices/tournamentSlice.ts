import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { tournamentApi } from '../../services/api';
import { Tournament } from '../../types';

interface TournamentState {
  tournaments: Tournament[];
  currentTournament: Tournament | null;
  isLoading: boolean;
  error: string | null;
  total: number;
  page: number;
}

const initialState: TournamentState = {
  tournaments: [],
  currentTournament: null,
  isLoading: false,
  error: null,
  total: 0,
  page: 1,
};

export const fetchTournaments = createAsyncThunk(
  'tournaments/fetchAll',
  async (params: Record<string, unknown> = {}, { rejectWithValue }) => {
    try {
      const res = await tournamentApi.list(params);
      return res.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch tournaments');
    }
  }
);

export const fetchTournamentById = createAsyncThunk(
  'tournaments/fetchById',
  async (id: string, { rejectWithValue }) => {
    try {
      const res = await tournamentApi.getById(id);
      return res.data.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch tournament');
    }
  }
);

const tournamentSlice = createSlice({
  name: 'tournaments',
  initialState,
  reducers: {
    setCurrentTournament: (state, action: PayloadAction<Tournament | null>) => {
      state.currentTournament = action.payload;
    },
    updateTournamentInList: (state, action: PayloadAction<Tournament>) => {
      const idx = state.tournaments.findIndex((t) => t._id === action.payload._id);
      if (idx >= 0) state.tournaments[idx] = action.payload;
    },
    clearError: (state) => { state.error = null; },
    resetTournaments: () => initialState,
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchTournaments.pending, (state) => { state.isLoading = true; state.error = null; })
      .addCase(fetchTournaments.fulfilled, (state, action) => {
        state.isLoading = false;
        state.tournaments = action.payload.data;
        state.total = action.payload.meta?.total || 0;
      })
      .addCase(fetchTournaments.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      })
      .addCase(fetchTournamentById.pending, (state) => { state.isLoading = true; })
      .addCase(fetchTournamentById.fulfilled, (state, action) => {
        state.isLoading = false;
        state.currentTournament = action.payload;
      })
      .addCase(fetchTournamentById.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      });
  },
});

export const { setCurrentTournament, updateTournamentInList, clearError: clearTournamentError, resetTournaments } = tournamentSlice.actions;
export default tournamentSlice.reducer;
