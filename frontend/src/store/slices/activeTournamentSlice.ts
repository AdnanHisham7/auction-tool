import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { loginThunk, logoutThunk, logout } from './authSlice';

export interface ActiveTournament {
  _id: string;
  name: string;
  slug: string;
  status: string;
  format?: string;
  logo?: string;
}

interface ActiveTournamentState {
  tournament: ActiveTournament | null;
}

const storedTournament = (() => {
  try { return JSON.parse(localStorage.getItem('activeTournament') || 'null'); } catch { return null; }
})();

const initialState: ActiveTournamentState = {
  tournament: storedTournament,
};

const activeTournamentSlice = createSlice({
  name: 'activeTournament',
  initialState,
  reducers: {
    setActiveTournament: (state, action: PayloadAction<ActiveTournament | null>) => {
      state.tournament = action.payload;
      if (action.payload) localStorage.setItem('activeTournament', JSON.stringify(action.payload));
      else localStorage.removeItem('activeTournament');
    },
    clearActiveTournament: (state) => {
      state.tournament = null;
      localStorage.removeItem('activeTournament');
    },
  },
  extraReducers: (builder) => {
    builder
      // Automatically intercept successful logins to configure the active tournament payload
      .addCase(loginThunk.fulfilled, (state, action: any) => {
        if (action.payload?.activeTournament) {
          state.tournament = action.payload.activeTournament;
          localStorage.setItem('activeTournament', JSON.stringify(action.payload.activeTournament));
        } else {
          state.tournament = null;
          localStorage.removeItem('activeTournament');
        }
      })
      .addCase(logout, (state) => {
        state.tournament = null;
        localStorage.removeItem('activeTournament');
      })
      .addCase(logoutThunk.fulfilled, (state) => {
        state.tournament = null;
        localStorage.removeItem('activeTournament');
      });
  }
});

export const { setActiveTournament, clearActiveTournament } = activeTournamentSlice.actions;
export default activeTournamentSlice.reducer;
