import { configureStore } from '@reduxjs/toolkit';
import authReducer from './slices/authSlice';
import tournamentReducer from './slices/tournamentSlice';
import auctionReducer from './slices/auctionSlice';
import notificationReducer from './slices/notificationSlice';
import activeTournamentReducer from './slices/activeTournamentSlice';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    tournaments: tournamentReducer,
    auction: auctionReducer,
    notifications: notificationReducer,
    activeTournament: activeTournamentReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({ serializableCheck: { ignoredActions: ['auction/setCountdownEnds'] } }),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
