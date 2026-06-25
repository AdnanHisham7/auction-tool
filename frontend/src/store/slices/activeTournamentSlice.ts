import { createSlice, PayloadAction } from '@reduxjs/toolkit';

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

const initialState: ActiveTournamentState = {
  tournament: null,
};

const activeTournamentSlice = createSlice({
  name: 'activeTournament',
  initialState,
  reducers: {
    setActiveTournament: (state, action: PayloadAction<ActiveTournament | null>) => {
      state.tournament = action.payload;
    },
    clearActiveTournament: (state) => {
      state.tournament = null;
    },
  },
});

export const { setActiveTournament, clearActiveTournament } = activeTournamentSlice.actions;
export default activeTournamentSlice.reducer;
