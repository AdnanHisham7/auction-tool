import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { Auction, AuctionPlayerSlot, ManagerWallet } from '../../types';

interface BidEvent {
  managerId: string;
  managerName: string;
  teamName: string;
  amount: number;
  nextMinBid: number;
  timestamp: string;
  playerId: string;
}

interface AuctionState {
  auction: Auction | null;
  isConnected: boolean;
  countdownEndsAt: string | null;
  countdownSeconds: number;
  recentBids: BidEvent[];
  isLoading: boolean;
  error: string | null;
  participantCount: number;
  isSecondRound: boolean;
}

const initialState: AuctionState = {
  auction: null,
  isConnected: false,
  countdownEndsAt: null,
  countdownSeconds: 0,
  recentBids: [],
  isLoading: false,
  error: null,
  participantCount: 0,
  isSecondRound: false,
};

const auctionSlice = createSlice({
  name: 'auction',
  initialState,
  reducers: {
    setAuction: (state, action: PayloadAction<Auction>) => {
      state.auction = action.payload;
      if (action.payload.countdownEndsAt) {
        state.countdownEndsAt = action.payload.countdownEndsAt;
      }
    },
    setConnected: (state, action: PayloadAction<boolean>) => {
      state.isConnected = action.payload;
    },
    updateAuctionStatus: (state, action: PayloadAction<{ status: string }>) => {
      if (state.auction) state.auction.status = action.payload.status as any;
    },
    updateBid: (state, action: PayloadAction<BidEvent>) => {
      if (state.auction) {
        state.auction.currentHighestBid = action.payload.amount;
        state.auction.currentBidderName = action.payload.managerName;
        state.auction.currentHighestBidderId = action.payload.managerId;
        (state.auction as any).currentBidderTeamName = action.payload.teamName;
        state.auction.totalBids += 1;
      }
      state.recentBids = [action.payload, ...state.recentBids.slice(0, 49)];
    },
    setCountdownEnds: (state, action: PayloadAction<string>) => {
      state.countdownEndsAt = action.payload;
      const remaining = Math.max(0, Math.floor((new Date(action.payload).getTime() - Date.now()) / 1000));
      state.countdownSeconds = remaining;
    },
    tickCountdown: (state) => {
      if (state.countdownSeconds > 0) state.countdownSeconds -= 1;
    },
    playerSold: (state, action: PayloadAction<{ playerId: string; soldPrice: number; soldToManagerId: string; soldToManagerName: string }>) => {
      if (state.auction) {
        const slot = state.auction.playerSlots[state.auction.currentPlayerIndex];
        if (slot) {
          slot.status = 'sold';
          slot.soldPrice = action.payload.soldPrice;
          slot.soldToManagerId = action.payload.soldToManagerId;
        }
        // Update wallet
        const wallet = state.auction.managerWallets.find(w => {
          const mid = typeof w.managerId === 'object' ? (w.managerId as any)._id : w.managerId;
          return mid === action.payload.soldToManagerId;
        });
        if (wallet) {
          wallet.remainingBudget -= action.payload.soldPrice;
          wallet.amountSpent += action.payload.soldPrice;
          wallet.playersAcquired += 1;
        }
        state.auction.currentHighestBid = undefined;
        state.auction.currentBidderName = undefined;
        state.auction.currentHighestBidderId = undefined;
      }
    },
    playerActivated: (state, action: PayloadAction<{ playerIndex: number; basePrice?: number; isSecondRound?: boolean }>) => {
      if (state.auction) {
        state.auction.currentPlayerIndex = action.payload.playerIndex;
        state.auction.currentHighestBid = undefined;
        state.auction.currentBidderName = undefined;
        state.auction.currentHighestBidderId = undefined;
        // Store this player's base price as the bid floor on the local state
        if (action.payload.basePrice !== undefined) {
          (state.auction as any).currentPlayerBasePrice = action.payload.basePrice;
        }
        // Mark the newly activated slot as active
        const slot = state.auction.playerSlots[action.payload.playerIndex];
        if (slot && (slot.status === 'queued' || slot.status === 'skipped')) {
          slot.status = 'active';
        }
      }
      if (action.payload.isSecondRound !== undefined) {
        state.isSecondRound = action.payload.isSecondRound;
      }
      state.recentBids = [];
    },
    playerSkipped: (state, action: PayloadAction<{ playerId: string; reason: string }>) => {
      if (state.auction) {
        const slot = state.auction.playerSlots[state.auction.currentPlayerIndex];
        if (slot) slot.status = 'skipped';
        state.auction.currentHighestBid = undefined;
        state.auction.currentBidderName = undefined;
        state.auction.currentHighestBidderId = undefined;
      }
    },
    playerUnsold: (state, _action: PayloadAction<{ playerId: string; reason: string }>) => {
      if (state.auction) {
        const slot = state.auction.playerSlots[state.auction.currentPlayerIndex];
        if (slot) slot.status = 'unsold';
        state.auction.currentHighestBid = undefined;
        state.auction.currentBidderName = undefined;
        state.auction.currentHighestBidderId = undefined;
      }
    },
    auctionRestarted: (state) => {
      if (state.auction) {
        state.auction.status = 'pending';
        state.auction.currentPlayerIndex = 0;
        state.auction.currentHighestBid = undefined;
        state.auction.currentBidderName = undefined;
        state.auction.currentHighestBidderId = undefined;
        state.auction.totalBids = 0;
        state.auction.playerSlots.forEach((s) => {
          s.status = 'queued';
          s.soldPrice = undefined;
          s.soldToManagerId = undefined;
        });
        state.auction.managerWallets.forEach((w) => {
          w.remainingBudget = w.initialBudget;
          w.amountSpent = 0;
          w.playersAcquired = 0;
        });
      }
      state.recentBids = [];
      state.isSecondRound = false;
      state.countdownEndsAt = null;
      state.countdownSeconds = 0;
    },
    setSecondRound: (state, action: PayloadAction<boolean>) => {
      state.isSecondRound = action.payload;
    },
    setParticipantCount: (state, action: PayloadAction<number>) => {
      state.participantCount = action.payload;
    },
    incrementParticipants: (state) => { state.participantCount += 1; },
    decrementParticipants: (state) => { state.participantCount = Math.max(0, state.participantCount - 1); },
    clearAuction: () => initialState,
  },
});

export const {
  setAuction, setConnected, updateAuctionStatus, updateBid,
  setCountdownEnds, tickCountdown, playerSold, playerUnsold, playerActivated,
  playerSkipped, setSecondRound, auctionRestarted,
  setParticipantCount, incrementParticipants, decrementParticipants, clearAuction,
} = auctionSlice.actions;
export default auctionSlice.reducer;
