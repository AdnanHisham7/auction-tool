import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  Zap, Timer, Users, TrendingUp, ArrowLeft, Play, Pause, SkipForward,
  Trophy, Wallet, ChevronRight, StopCircle, RefreshCw, AlertTriangle,
  ShoppingBag, RotateCcw, CheckCircle2, User, ChevronDown, ChevronUp,
} from 'lucide-react';
import { auctionApi, auctionPortalApi } from '../../services/api';
import { RootState, AppDispatch } from '../../store';
import { setAuction, tickCountdown, clearAuction, setSecondRound } from '../../store/slices/auctionSlice';
import { useAuctionSocket } from '../../sockets';
import { Auction, Player, ManagerWallet } from '../../types';
import { Button, Badge, Card, Skeleton, Modal } from '../../components/ui';
import { toast } from 'sonner';
import { clsx } from 'clsx';

// ======================== Countdown Ring ========================
const CountdownRing: React.FC<{ seconds: number; total: number }> = ({ seconds, total }) => {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const progress = total > 0 ? (seconds / total) * circumference : 0;
  const color = seconds <= 5 ? '#ff6b35' : seconds <= 10 ? '#ccff00' : '#00ff88';
  return (
    <div className="relative w-36 h-36 flex items-center justify-center">
      <svg className="absolute inset-0 -rotate-90" width="144" height="144">
        <circle cx="72" cy="72" r={radius} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="8" />
        <circle cx="72" cy="72" r={radius} fill="none" stroke={color} strokeWidth="8"
          strokeDasharray={circumference} strokeDashoffset={circumference - progress} strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 1s linear, stroke 0.3s' }} />
      </svg>
      <div className="text-center z-10">
        <p className="font-display font-black text-4xl leading-none" style={{ color }}>{seconds}</p>
        <p className="text-[10px] text-slate-500 uppercase tracking-wider">seconds</p>
      </div>
    </div>
  );
};

// ======================== Player Card ========================
const AuctionPlayerCard: React.FC<{ player: Player; isActive?: boolean; isSecondRound?: boolean }> = ({ player, isActive, isSecondRound }) => {
  const positionColors: Record<string, string> = {
    GK: 'text-gold-400', CB: 'text-ice-400', RB: 'text-ice-400', LB: 'text-ice-400',
    DMF: 'text-field-400', CMF: 'text-field-400', AMF: 'text-field-400',
    CF: 'text-ember-400', RWF: 'text-ember-400', LWF: 'text-ember-400', SS: 'text-ember-400',
  };
  return (
    <div className={clsx('relative aspect-[2/3] rounded-2xl overflow-hidden border transition-all duration-300',
      isActive ? 'border-volt-400/60 shadow-2xl shadow-volt-400/20 auction-live' : 'border-white/10')}>
      {isSecondRound && (
        <div className="absolute top-0 left-0 right-0 z-30 bg-amber-500/90 py-1 text-center">
          <span className="inline-flex items-center justify-center gap-1 text-[10px] font-black text-black uppercase tracking-wider">
            <RefreshCw className="w-3 h-3" /> Second Round
          </span>
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-br from-pitch-600 to-pitch-900" />
      {player.photo ? (
        <img src={player.photo} alt={`${player.firstName} ${player.lastName}`} className="absolute inset-0 w-full h-full object-cover object-top" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="font-display font-black text-[100px] leading-none text-white/5 select-none">{player.jerseyNumber || '?'}</span>
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-black/10" />
      <div className="absolute top-3 left-3 right-3 z-20 flex items-start justify-between" style={{ top: isSecondRound ? '28px' : undefined }}>
        <div>
          <p className={clsx('text-xs font-black uppercase', positionColors[player.position] || 'text-slate-400')}>{player.position}</p>
          <h3 className="font-display font-black text-white text-xl leading-tight uppercase mt-1">
            {player.firstName}<br />{player.lastName}
          </h3>
        </div>
        <div className="text-right">
          <p className="text-[10px] text-slate-400 uppercase">Overall</p>
          <p className="font-display font-black text-3xl text-volt-400 leading-none">{player.skills?.overall || '-'}</p>
        </div>
      </div>
      <div className="absolute top-3 right-3 z-30">
        <Badge variant={player.category === 'icon' ? 'gold' : player.category === 'A' ? 'red' : player.category === 'B' ? 'blue' : 'gray'} size="sm">
          {player.category?.toUpperCase()}
        </Badge>
      </div>
      <div className="absolute bottom-0 left-0 right-0 z-20 p-3">
        <div className="grid grid-cols-3 gap-1 mb-2">
          {[['PAC', player.skills?.pace], ['SHO', player.skills?.shooting], ['PAS', player.skills?.passing],
            ['DRI', player.skills?.dribbling], ['DEF', player.skills?.defending], ['PHY', player.skills?.physical],
          ].map(([k, v]) => v ? (
            <div key={k as string} className="text-center">
              <p className="text-[8px] text-white/40 uppercase">{k}</p>
              <p className="text-[10px] font-bold text-white">{v}</p>
            </div>
          ) : null)}
        </div>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] text-slate-400 uppercase">Base Price</p>
            <p className="text-sm font-bold text-field-400">₹{player.basePrice?.toLocaleString()}</p>
          </div>
          {player.nationality && <p className="text-xs text-slate-500">{player.nationality}</p>}
        </div>
      </div>
      {isActive && <div className="absolute inset-0 border-2 border-volt-400/30 rounded-2xl pointer-events-none animate-pulse-slow" />}
    </div>
  );
};

// ======================== Bid History ========================
const BidHistory: React.FC<{ bids: any[] }> = ({ bids }) => (
  <div className="space-y-1.5 max-h-48 overflow-y-auto scrollbar-none">
    {bids.length === 0 ? (
      <p className="text-xs text-slate-600 text-center py-4">No bids yet</p>
    ) : bids.map((bid, i) => (
      <div key={i} className={clsx('flex items-center justify-between px-3 py-2 rounded-lg text-xs',
        i === 0 ? 'bg-volt-400/10 border border-volt-400/20' : 'bg-white/[0.02]')}>
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-1.5 h-1.5 rounded-full bg-volt-400 flex-shrink-0" />
          <div className="min-w-0">
            <p className={clsx('font-bold truncate leading-tight', i === 0 ? 'text-volt-400' : 'text-white')}>{bid.teamName || bid.managerName}</p>
            {bid.teamName && (
              <p className={clsx('text-[10px] truncate leading-tight', i === 0 ? 'text-volt-400/70' : 'text-slate-500')}>{bid.managerName}</p>
            )}
          </div>
        </div>
        <span className={clsx('font-mono font-bold flex-shrink-0 ml-2', i === 0 ? 'text-volt-400' : 'text-slate-400')}>₹{bid.amount?.toLocaleString()}</span>
      </div>
    ))}
  </div>
);

// ======================== Wallet Card ========================
const WalletCard: React.FC<{ wallet: ManagerWallet; isCurrentBidder?: boolean }> = ({ wallet, isCurrentBidder }) => {
  const manager = wallet.managerId as any;
  const team = wallet.teamId as any;
  const budgetUsedPct = wallet.initialBudget > 0 ? (wallet.amountSpent / wallet.initialBudget) * 100 : 0;
  return (
    <div className={clsx('p-3 rounded-xl border transition-all duration-200',
      isCurrentBidder ? 'border-volt-400/50 bg-volt-400/5' : 'border-white/5 bg-pitch-800/50')}>
      <div className="flex items-center justify-between mb-2">
        <div>
          <p className="text-xs font-bold text-white">{team?.name || 'Unknown Team'}</p>
          <p className="text-[10px] text-slate-500">{manager?.firstName} {manager?.lastName}</p>
        </div>
        {isCurrentBidder && <span className="text-[10px] font-bold text-volt-400 bg-volt-400/10 px-2 py-0.5 rounded-full border border-volt-400/20 animate-pulse">LEADING</span>}
      </div>
      <div className="flex items-center justify-between text-xs mb-1.5">
        <span className="text-slate-500">Budget</span>
        <span className="font-mono font-bold text-field-400">₹{wallet.remainingBudget?.toLocaleString()}</span>
      </div>
      <div className="h-1 bg-pitch-700 rounded-full overflow-hidden">
        <div className="h-full bg-volt-400 rounded-full transition-all duration-500" style={{ width: `${100 - budgetUsedPct}%` }} />
      </div>
      <div className="flex items-center justify-between mt-1">
        <span className="text-[10px] text-slate-600">{wallet.playersAcquired} players</span>
        <span className="text-[10px] text-slate-600">₹{wallet.amountSpent?.toLocaleString()} spent</span>
      </div>
    </div>
  );
};

// ======================== My Squad Panel ========================
const MySquadPanel: React.FC<{ auction: Auction; userId: string }> = ({ auction, userId }) => {
  const myWallet = auction.managerWallets?.find((w: ManagerWallet) => {
    const mid = typeof w.managerId === 'object' ? (w.managerId as any)._id : w.managerId;
    return mid === userId;
  });

  const mySoldSlots = auction.playerSlots?.filter((s: any) => {
    const mid = typeof s.soldToManagerId === 'object' ? (s.soldToManagerId as any)?._id : s.soldToManagerId;
    return s.status === 'sold' && mid === userId;
  }) || [];

  if (!myWallet) return null;

  const team = (myWallet.teamId as any);
  const budgetPct = myWallet.initialBudget > 0 ? (myWallet.remainingBudget / myWallet.initialBudget) * 100 : 0;

  return (
    <div className="space-y-3">
      {/* Budget summary */}
      <div className="bg-pitch-800 border border-white/5 rounded-xl p-3">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-bold text-white">{team?.name || 'My Team'}</p>
          <span className="text-[10px] text-slate-500">{myWallet.playersAcquired} / {auction.config?.maxPlayersPerManager} players</span>
        </div>
        <div className="flex items-center justify-between text-xs mb-1.5">
          <span className="text-slate-500">Remaining Budget</span>
          <span className="font-mono font-bold text-field-400 text-sm">₹{myWallet.remainingBudget?.toLocaleString()}</span>
        </div>
        <div className="h-1.5 bg-pitch-700 rounded-full overflow-hidden">
          <div className="h-full rounded-full transition-all duration-500"
            style={{ width: `${budgetPct}%`, backgroundColor: budgetPct > 40 ? '#00ff88' : budgetPct > 20 ? '#ccff00' : '#ff6b35' }} />
        </div>
        <div className="flex justify-between mt-1 text-[10px] text-slate-600">
          <span>₹{myWallet.amountSpent?.toLocaleString()} spent</span>
          <span>of ₹{myWallet.initialBudget?.toLocaleString()}</span>
        </div>
      </div>

      {/* My players */}
      <div>
        <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-2 font-bold">
          Players I Bought ({mySoldSlots.length})
        </p>
        {mySoldSlots.length === 0 ? (
          <p className="text-xs text-slate-600 text-center py-4">No players bought yet</p>
        ) : (
          <div className="space-y-1.5 max-h-64 overflow-y-auto scrollbar-none">
            {mySoldSlots.map((slot: any, i: number) => {
              const p = slot.playerId as Player;
              return (
                <div key={i} className="flex items-center justify-between px-3 py-2 rounded-lg bg-field-400/5 border border-field-400/10">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3 h-3 text-field-400 flex-shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-white">{p?.firstName} {p?.lastName}</p>
                      <p className="text-[10px] text-slate-500">{p?.position} · Cat {p?.category?.toUpperCase()}</p>
                    </div>
                  </div>
                  <span className="text-xs font-mono font-bold text-field-400">₹{slot.soldPrice?.toLocaleString()}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

// ======================== Association Sold Players Panel ========================
const AssociationSoldPanel: React.FC<{ auction: Auction }> = ({ auction }) => {
  const [expandedManager, setExpandedManager] = useState<string | null>(null);

  const soldSlots = auction.playerSlots?.filter((s: any) => s.status === 'sold') || [];

  // Group sold players by manager
  const byManager = auction.managerWallets?.map((wallet: ManagerWallet) => {
    const mid = typeof wallet.managerId === 'object' ? (wallet.managerId as any)._id : wallet.managerId;
    const players = soldSlots.filter((s: any) => {
      const smid = typeof s.soldToManagerId === 'object' ? (s.soldToManagerId as any)?._id : s.soldToManagerId;
      return smid === mid;
    });
    return { wallet, players, mid };
  }) || [];

  return (
    <div className="space-y-2">
      <p className="text-[10px] text-slate-500 uppercase tracking-wider font-bold">
        Sold Players — {soldSlots.length} total
      </p>
      {byManager.map(({ wallet, players, mid }) => {
        const manager = wallet.managerId as any;
        const team = wallet.teamId as any;
        const isExpanded = expandedManager === mid;
        return (
          <div key={mid} className="border border-white/5 rounded-xl overflow-hidden">
            <button
              className="w-full flex items-center justify-between px-3 py-2.5 bg-pitch-800/60 hover:bg-pitch-700/50 transition-colors"
              onClick={() => setExpandedManager(isExpanded ? null : mid)}
            >
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: team?.primaryColor || '#00ff88' }} />
                <div className="text-left">
                  <p className="text-xs font-bold text-white">{team?.name || 'Unknown'}</p>
                  <p className="text-[10px] text-slate-500">{manager?.firstName} {manager?.lastName}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold text-field-400">{players.length} players</span>
                {isExpanded ? <ChevronUp className="w-3 h-3 text-slate-500" /> : <ChevronDown className="w-3 h-3 text-slate-500" />}
              </div>
            </button>
            {isExpanded && (
              <div className="p-2 space-y-1 bg-pitch-900/40">
                {players.length === 0 ? (
                  <p className="text-xs text-slate-600 text-center py-2">No players yet</p>
                ) : players.map((slot: any, i: number) => {
                  const p = slot.playerId as Player;
                  return (
                    <div key={i} className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-white/[0.02]">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold text-slate-600 w-5">{p?.jerseyNumber || '#'}</span>
                        <div>
                          <p className="text-xs font-semibold text-white">{p?.firstName} {p?.lastName}</p>
                          <p className="text-[10px] text-slate-500">{p?.position}</p>
                        </div>
                      </div>
                      <span className="text-xs font-mono font-bold text-field-400">₹{slot.soldPrice?.toLocaleString()}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      {soldSlots.length === 0 && <p className="text-xs text-slate-600 text-center py-4">No players sold yet</p>}
    </div>
  );
};

// ======================== Confirm Modals ========================
const EndAuctionModal: React.FC<{ isOpen: boolean; onClose: () => void; onConfirm: () => void; isLoading: boolean; remainingCount: number }> = ({
  isOpen, onClose, onConfirm, isLoading, remainingCount,
}) => (
  <Modal isOpen={isOpen} onClose={onClose} title="End Auction Early" size="sm">
    <div className="space-y-4">
      <div className="flex items-start gap-3 bg-ember-400/10 border border-ember-400/30 rounded-xl p-4">
        <AlertTriangle className="w-5 h-5 text-ember-400 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-ember-400 mb-1">This action cannot be undone</p>
          <p className="text-xs text-slate-400">
            {remainingCount > 0
              ? `${remainingCount} player(s) still in queue will be marked as unsold. Tournament moves to fixture generation.`
              : 'The auction will be marked as complete.'}
          </p>
        </div>
      </div>
      <div className="flex gap-3 pt-1">
        <Button className="flex-1" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button className="flex-1 bg-ember-400 hover:bg-ember-500 border-ember-400" isLoading={isLoading} onClick={onConfirm} icon={<StopCircle className="w-4 h-4" />}>
          End Auction
        </Button>
      </div>
    </div>
  </Modal>
);

const RestartAuctionModal: React.FC<{ isOpen: boolean; onClose: () => void; onConfirm: () => void; isLoading: boolean }> = ({
  isOpen, onClose, onConfirm, isLoading,
}) => (
  <Modal isOpen={isOpen} onClose={onClose} title="Restart Auction" size="sm">
    <div className="space-y-4">
      <div className="flex items-start gap-3 bg-amber-400/10 border border-amber-400/30 rounded-xl p-4">
        <RotateCcw className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-amber-400 mb-1">Restart from scratch</p>
          <p className="text-xs text-slate-400">
            All bids, sold players and wallet changes will be reset. Players are reshuffled and the auction returns to Pending state. This cannot be undone.
          </p>
        </div>
      </div>
      <div className="flex gap-3 pt-1">
        <Button className="flex-1" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button className="flex-1 bg-amber-500 hover:bg-amber-600 border-amber-500 text-black" isLoading={isLoading} onClick={onConfirm} icon={<RotateCcw className="w-4 h-4" />}>
          Yes, Restart
        </Button>
      </div>
    </div>
  </Modal>
);

// ======================== Main Auction Room Page ========================
export const AuctionRoomPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const dispatch = useDispatch<AppDispatch>();
  const { user } = useSelector((s: RootState) => s.auth);
  const { auction, countdownSeconds, recentBids, isConnected, participantCount, isSecondRound } = useSelector((s: RootState) => s.auction);

  const [bidAmount, setBidAmount] = useState('');
  const [isLoadingBid, setIsLoadingBid] = useState(false);
  const [isControlLoading, setIsControlLoading] = useState(false);
  const [showBudgetPanel, setShowBudgetPanel] = useState(false);
  const [showEndModal, setShowEndModal] = useState(false);
  const [isEndLoading, setIsEndLoading] = useState(false);
  const [showRestartModal, setShowRestartModal] = useState(false);
  const [isRestartLoading, setIsRestartLoading] = useState(false);
  // Right panel tab: 'bids' | 'sold' | 'my_squad'
  const [rightTab, setRightTab] = useState<'bids' | 'sold' | 'my_squad'>('bids');
  const countdownRef = useRef<ReturnType<typeof setTimeout>>();

  const isAdmin = user?.role === 'association' || user?.role === 'super_admin';
  const isManager = user?.role === 'manager';

  const loadAuction = useCallback(() => {
    if (!id) return;
    auctionApi.getById(id)
      .then((r) => {
        dispatch(setAuction(r.data.data));
        if (r.data.data.isSecondRound) dispatch(setSecondRound(true));
      })
      .catch(() => {
        auctionPortalApi.getById(id)
          .then((r: any) => {
            const portal = r.data.data;
            const normalised: any = {
              _id: portal._id,
              name: portal.name,
              status: portal.status,
              isPortal: true,
              roomCode: portal.roomCode,
              config: {
                baseBidIncrement: portal.config?.baseBidIncrement || 1000,
                countdownDuration: portal.config?.countdownDuration || 30,
                maxPlayersPerManager: portal.config?.maxPlayersPerManager || 15,
                minPlayersPerManager: portal.config?.minPlayersPerManager || 11,
                autoAdvance: portal.config?.autoAdvance ?? true,
              },
              currentPlayerIndex: portal.currentPlayerIndex || 0,
              currentHighestBid: portal.currentHighestBid,
              currentHighestBidderId: portal.currentHighestBidderId,
              currentBidderName: portal.currentBidderName,
              currentBidderTeamName: portal.currentBidderTeamName,
              currentPlayerBasePrice: portal.currentPlayerBasePrice,
              countdownEndsAt: portal.countdownEndsAt,
              totalBids: portal.totalBids || 0,
              activeRoom: portal.activeRoom,
              playerSlots: (portal.players || [])
                .filter((p: any) => p.registrationStatus === 'approved')
                .map((p: any) => ({
                  _id: p._id,
                  playerId: p,
                  status: p.auctionStatus || 'queued',
                  soldPrice: p.soldPrice,
                  soldToManagerId: p.soldToManagerId,
                  soldToTeamId: p.soldToTeamId,
                  order: p.order,
                })),
              managerWallets: (portal.teams || []).map((t: any) => ({
                managerId: { _id: t.managerId, firstName: t.managerName, lastName: '' },
                teamId: { _id: t._id, name: t.teamName, shortName: t.shortName || t.teamName?.slice(0, 3).toUpperCase(), primaryColor: t.primaryColor || '#3b82f6' },
                initialBudget: t.initialBudget ?? t.budget ?? 0,
                remainingBudget: t.remainingBudget ?? t.budget ?? 0,
                amountSpent: t.amountSpent ?? 0,
                playersAcquired: t.playersAcquired ?? 0,
              })),
              isSecondRound: Boolean(portal.isSecondRound),
            };
            dispatch(setAuction(normalised));
            if (portal.isSecondRound) dispatch(setSecondRound(true));
          })
          .catch(() => toast.error('Failed to load auction room'));
      });
  }, [id, dispatch]);

  useAuctionSocket(id, loadAuction);

  useEffect(() => {
    loadAuction();
    return () => { dispatch(clearAuction()); };
  }, [loadAuction, dispatch]);

  useEffect(() => {
    if (auction?.status !== 'active') return;
    countdownRef.current = setInterval(() => { dispatch(tickCountdown()); }, 1000);
    return () => clearInterval(countdownRef.current);
  }, [auction?.status, dispatch]);

  const currentSlot = auction?.playerSlots?.[auction.currentPlayerIndex];
  const currentPlayer = currentSlot?.playerId as Player;

  // Bid amount defaults to current player's base price when player changes
  useEffect(() => {
    // Use currentPlayerBasePrice from the auction doc (set via $set when player is activated)
    // as the definitive floor — never fall back to previous player's bid data.
    const floor = (auction as any)?.currentPlayerBasePrice || currentPlayer?.basePrice || 0;
    if (auction?.currentHighestBid && auction?.config?.baseBidIncrement) {
      setBidAmount(String(auction.currentHighestBid + auction.config.baseBidIncrement));
    } else {
      setBidAmount(String(floor));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auction?.currentHighestBid, auction?.currentPlayerIndex]);

  const myWallet = auction?.managerWallets?.find((w: ManagerWallet) => {
    const mid = typeof w.managerId === 'object' ? (w.managerId as any)._id : w.managerId;
    return mid === user?._id;
  });

  // Starting bid floor — always derived from currentPlayerBasePrice (set on the doc when
  // player is activated using $set, so it survives player transitions reliably).
  // Never use the previous player's currentHighestBid as a fallback.
  const currentBasePrice = (auction as any)?.currentPlayerBasePrice || (currentPlayer as any)?.basePrice || 0;
  const nextMinBid = auction?.currentHighestBid
    ? auction.currentHighestBid + (auction?.config?.baseBidIncrement || 1000)
    : currentBasePrice;

  // Budget guard check for UI warning
  const playersStillNeeded = Math.max(
    0,
    (auction?.config?.minPlayersPerManager || 0) - (myWallet?.playersAcquired || 0) - 1
  );
  const budgetAfterBid = (myWallet?.remainingBudget || 0) - Number(bidAmount || 0);
  const budgetTooLow = isManager && Number(bidAmount) > 0 && budgetAfterBid < playersStillNeeded * currentBasePrice;

  const canBid = isManager &&
    auction?.status === 'active' &&
    currentSlot?.status === 'active' &&
    (myWallet?.remainingBudget || 0) >= nextMinBid &&
    !budgetTooLow;

  const isPortal = Boolean((auction as any)?.isPortal);

  const handleBid = useCallback(async () => {
    const amount = Number(bidAmount);
    if (!amount || !id) return;
    setIsLoadingBid(true);
    try {
      if (isPortal) {
        await auctionPortalApi.placeBid(id, amount);
      } else {
        await auctionApi.placeBid(id, amount);
      }
      setBidAmount(String(amount + (auction?.config?.baseBidIncrement || 1000)));
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Bid failed');
    } finally {
      setIsLoadingBid(false);
    }
  }, [bidAmount, id, isPortal, auction?.config?.baseBidIncrement]);

  const handleControl = async (action: string) => {
    if (!id) return;
    setIsControlLoading(true);
    try {
      const apiClient = isPortal ? auctionPortalApi : auctionApi;
      if (action === 'start') await apiClient.start(id);
      else if (action === 'pause') await apiClient.pause(id);
      else if (action === 'resume') await apiClient.resume(id);
      else if (action === 'skip') await apiClient.skip(id);
      else if (action === 'advance') await apiClient.advance(id);
    } catch (err: any) {
      toast.error(err.response?.data?.message || `Failed to ${action}`);
    } finally {
      setIsControlLoading(false);
    }
  };

  const handleForceEnd = async () => {
    if (!id) return;
    setIsEndLoading(true);
    try {
      if (isPortal) await auctionPortalApi.end(id);
      else await auctionApi.end(id);
      toast.success('Auction ended');
      setShowEndModal(false);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to end auction');
    } finally {
      setIsEndLoading(false);
    }
  };

  const handleRestart = async () => {
    if (!id) return;
    setIsRestartLoading(true);
    try {
      if (isPortal) {
        await auctionPortalApi.restart(id);
        loadAuction();
      } else {
        const r = await auctionApi.restart(id);
        dispatch(setAuction(r.data.data));
      }
      dispatch(setSecondRound(false));
      toast.success('Auction restarted!');
      setShowRestartModal(false);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to restart');
    } finally {
      setIsRestartLoading(false);
    }
  };

  if (!auction) return (
    <div className="flex items-center justify-center h-96">
      <div className="text-center">
        <div className="w-12 h-12 border-2 border-volt-400/30 border-t-volt-400 rounded-full animate-spin mx-auto mb-4" />
        <p className="text-slate-500">Connecting to auction room...</p>
      </div>
    </div>
  );

  const queuedCount = auction.playerSlots?.filter((s: any) => s.status === 'queued').length || 0;
  const skippedCount = auction.playerSlots?.filter((s: any) => s.status === 'skipped').length || 0;
  const soldCount = auction.playerSlots?.filter((s: any) => s.status === 'sold').length || 0;
  const totalSlots = auction.playerSlots?.length || 0;
  const remainingCount = queuedCount + skippedCount + (currentSlot?.status === 'active' ? 1 : 0);

  // Tabs available for the right panel
  const rightTabs = [
    { key: 'bids', label: 'Bids', show: true },
    { key: 'sold', label: `Sold (${soldCount})`, show: isAdmin },
    { key: 'my_squad', label: 'My Squad', show: isManager },
  ].filter(t => t.show);

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="btn-ghost p-2 rounded-xl"><ArrowLeft className="w-5 h-5" /></button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display font-black text-white text-2xl uppercase tracking-tight">{auction.name}</h1>
              {isSecondRound && (
                <span className="flex items-center gap-1 text-xs font-bold text-amber-400 bg-amber-400/10 border border-amber-400/30 px-2 py-0.5 rounded-full">
                  <RefreshCw className="w-3 h-3" />2ND ROUND
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 mt-0.5">
              <div className={clsx('flex items-center gap-1.5 text-xs', isConnected ? 'text-field-400' : 'text-ember-400')}>
                <div className={clsx('w-1.5 h-1.5 rounded-full', isConnected ? 'bg-field-400 animate-pulse' : 'bg-ember-400')} />
                {isConnected ? 'Connected' : 'Reconnecting...'}
              </div>
              <span className="text-slate-600">·</span>
              <span className="text-xs text-slate-500 flex items-center gap-1"><Users className="w-3 h-3" />{participantCount} online</span>
              <span className="text-slate-600">·</span>
              <span className="text-xs font-mono bg-pitch-700 px-2 py-0.5 rounded text-slate-400">#{auction.roomCode}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={auction.status === 'active' ? 'green' : auction.status === 'paused' ? 'yellow' : auction.status === 'completed' ? 'gray' : 'blue'} dot>
            {auction.status.toUpperCase()}
          </Badge>
          <Button variant="secondary" size="sm" icon={<Wallet className="w-4 h-4" />} onClick={() => setShowBudgetPanel(true)}>Budgets</Button>
        </div>
      </div>

      {/* Progress bar */}
      <div className="bg-pitch-800 rounded-xl p-3 flex items-center gap-4">
        <div className="flex-1 h-2 bg-pitch-700 rounded-full overflow-hidden">
          <div className="h-full bg-volt-400 rounded-full transition-all duration-500" style={{ width: `${totalSlots > 0 ? ((soldCount / totalSlots) * 100) : 0}%` }} />
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-500 flex-shrink-0">
          <span className="text-field-400 font-bold">{soldCount} sold</span>
          {skippedCount > 0 && !isSecondRound && <span className="text-amber-400 font-bold">{skippedCount} skipped</span>}
          <span>{queuedCount} queued</span>
          <span>{auction.totalBids} bids</span>
        </div>
      </div>

      {/* Second round banner */}
      {isSecondRound && auction.status !== 'completed' && (
        <div className="bg-amber-400/10 border border-amber-400/30 rounded-xl p-3 flex items-center gap-3">
          <RefreshCw className="w-4 h-4 text-amber-400 flex-shrink-0 animate-spin" style={{ animationDuration: '3s' }} />
          <div>
            <p className="text-sm font-bold text-amber-400">Second Round in Progress</p>
            <p className="text-xs text-slate-400">Players who received no bids in the first round get another chance.</p>
          </div>
        </div>
      )}

      {/* Admin Controls */}
      {isAdmin && (
        <Card className="p-3 flex items-center gap-2 flex-wrap">
          <p className="section-title mr-2">Controls</p>
          {auction.status === 'pending' && (
            <Button size="sm" icon={<Play className="w-4 h-4" />} isLoading={isControlLoading} onClick={() => handleControl('start')}>Start Auction</Button>
          )}
          {auction.status === 'active' && (
            <Button size="sm" variant="secondary" icon={<Pause className="w-4 h-4" />} isLoading={isControlLoading} onClick={() => handleControl('pause')}>Pause</Button>
          )}
          {auction.status === 'paused' && (
            <Button size="sm" icon={<Play className="w-4 h-4" />} isLoading={isControlLoading} onClick={() => handleControl('resume')}>Resume</Button>
          )}
          {auction.status === 'active' && !auction.config?.autoAdvance && (
            <Button size="sm" variant="secondary" icon={<Play className="w-4 h-4" />} isLoading={isControlLoading} onClick={() => handleControl('advance')}>
              Next Player
            </Button>
          )}
          {['active', 'paused'].includes(auction.status) && (
            <Button size="sm" variant="ghost" icon={<SkipForward className="w-4 h-4" />} isLoading={isControlLoading} onClick={() => handleControl('skip')}>
              {isSecondRound ? 'Mark Unsold' : 'Skip Player'}
            </Button>
          )}
          {/* Restart — available if not completed */}
          {auction.status !== 'completed' && (
            <Button size="sm" variant="ghost" className="text-amber-400 border-amber-400/30 hover:bg-amber-400/10"
              icon={<RotateCcw className="w-4 h-4" />} onClick={() => setShowRestartModal(true)}>
              Restart
            </Button>
          )}
          {['active', 'paused'].includes(auction.status) && (
            <Button size="sm" variant="ghost" className="ml-auto text-ember-400 border-ember-400/30 hover:bg-ember-400/10"
              icon={<StopCircle className="w-4 h-4" />} onClick={() => setShowEndModal(true)}>
              End Auction
            </Button>
          )}
        </Card>
      )}

      {/* Main layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* LEFT: Player queue */}
        <div className="space-y-3">
          <p className="section-title">Player Queue</p>
          <div className="space-y-2 max-h-[520px] overflow-y-auto scrollbar-none">
            {auction.playerSlots?.map((slot: any, idx: number) => {
              const p = slot.playerId as Player;
              const isCurrent = idx === auction.currentPlayerIndex;
              if (slot.status === 'sold' || slot.status === 'unsold' || slot.status === 'withdrawn') return null;
              const isSkippedSlot = slot.status === 'skipped';
              return (
                <div key={idx} className={clsx('flex items-center gap-3 p-3 rounded-xl border transition-all',
                  isCurrent ? 'border-volt-400/50 bg-volt-400/5' :
                  isSkippedSlot ? 'border-amber-400/30 bg-amber-400/5' :
                  'border-white/5 bg-pitch-800/40')}>
                  <span className={clsx('text-xs font-mono font-bold w-6 text-right', isCurrent ? 'text-volt-400' : isSkippedSlot ? 'text-amber-400' : 'text-slate-600')}>{idx + 1}</span>
                  {p?.photo ? <img src={p.photo} className="w-8 h-8 rounded-lg object-cover flex-shrink-0" /> :
                    <div className="w-8 h-8 rounded-lg bg-pitch-600 flex items-center justify-center text-xs text-slate-400 flex-shrink-0">{p?.jerseyNumber || '?'}</div>}
                  <div className="flex-1 min-w-0">
                    <p className={clsx('text-sm font-bold truncate', isCurrent ? 'text-volt-400' : isSkippedSlot ? 'text-amber-400' : 'text-white')}>{p?.firstName} {p?.lastName}</p>
                    <p className="text-[10px] text-slate-500">{p?.position} · ₹{p?.basePrice?.toLocaleString()}</p>
                  </div>
                  {isCurrent && <div className="w-2 h-2 rounded-full bg-volt-400 animate-pulse flex-shrink-0" />}
                  {isSkippedSlot && !isCurrent && <span className="text-[9px] text-amber-400 bg-amber-400/10 px-1.5 py-0.5 rounded-full font-bold flex-shrink-0">2nd Rd</span>}
                </div>
              );
            })}
            {queuedCount === 0 && skippedCount === 0 && currentSlot?.status !== 'active' && (
              <p className="text-xs text-slate-600 text-center py-6">Queue empty</p>
            )}
          </div>
        </div>

        {/* CENTER: Current player + bidding */}
        <div className="space-y-4">
          {currentPlayer && currentSlot?.status === 'active' ? (
            <>
              <div className="max-w-[200px] mx-auto">
                <AuctionPlayerCard player={currentPlayer} isActive isSecondRound={isSecondRound} />
              </div>

              {/* Countdown + current bid */}
              <div className="flex items-center justify-around bg-pitch-800 border border-white/5 rounded-2xl p-5">
                <CountdownRing seconds={countdownSeconds} total={auction.config?.countdownDuration || 30} />
                <div className="text-center">
                  <p className="section-title mb-1">Current Bid</p>
                  {auction.currentHighestBid ? (
                    <>
                      <p className="font-display font-black text-4xl text-volt-400 leading-none">₹{auction.currentHighestBid}</p>
                      <p className="text-xs text-slate-400 mt-1 font-semibold">{auction.currentBidderName}</p>
                    </>
                  ) : (
                    <>
                      <p className="font-display font-black text-3xl text-slate-600 leading-none">NO BID</p>
                      <p className="text-xs text-slate-600 mt-1">Base: ₹{currentPlayer.basePrice?.toLocaleString()}</p>
                      {isSecondRound && <p className="text-[10px] text-amber-400 mt-0.5">No bid = Unsold</p>}
                      {!isSecondRound && <p className="text-[10px] text-amber-400 mt-0.5">No bid = Retry 2nd round</p>}
                    </>
                  )}
                </div>
              </div>

              {/* Bid input */}
              {isManager && (
                <div className="space-y-3">
                  <div className="bg-pitch-800 border border-white/10 rounded-2xl p-4">
                    <div className="flex items-center gap-2 mb-3">
                      <p className="section-title">Place Bid</p>
                      {myWallet && (
                        <span className="ml-auto text-xs text-field-400 font-bold">
                          Balance: ₹{myWallet.remainingBudget?.toLocaleString()}
                        </span>
                      )}
                    </div>

                    <div className="flex gap-2 mb-3">
                      <input
                        type="number"
                        value={bidAmount}
                        onChange={(e) => setBidAmount(e.target.value)}
                        className="input flex-1 font-mono text-lg font-bold text-volt-400"
                        min={nextMinBid}
                        step={auction.config?.baseBidIncrement}
                      />
                      <Button onClick={handleBid} isLoading={isLoadingBid}
                        disabled={!canBid || Number(bidAmount) < nextMinBid}
                        icon={<Zap className="w-4 h-4" />} size="lg">
                        BID
                      </Button>
                    </div>

                    <div className="flex gap-2 mb-2">
                      {[nextMinBid, nextMinBid + auction.config?.baseBidIncrement, nextMinBid + auction.config?.baseBidIncrement * 2].map((amt) => (
                        <button key={amt} onClick={() => setBidAmount(String(amt))}
                          className="flex-1 py-1.5 text-xs font-bold rounded-lg bg-pitch-700 border border-white/10 hover:border-volt-400/30 text-slate-300 hover:text-volt-400 transition-all">
                          ₹{amt}
                        </button>
                      ))}
                    </div>

                    {/* Budget guard warning */}
                    {budgetTooLow && (
                      <div className="flex items-center gap-2 bg-ember-400/10 border border-ember-400/30 rounded-lg px-3 py-2 mt-2">
                        <AlertTriangle className="w-3.5 h-3.5 text-ember-400 flex-shrink-0" />
                        <p className="text-[11px] text-ember-300">
                          Bidding this amount would leave you unable to buy {playersStillNeeded} more required player(s).
                        </p>
                      </div>
                    )}

                    <p className="text-[10px] text-slate-600 mt-2 text-center">
                      Min bid: ₹{nextMinBid?.toLocaleString()} · Increment: ₹{auction.config?.baseBidIncrement?.toLocaleString()}
                      {playersStillNeeded > 0 && ` · Must keep budget for ${playersStillNeeded} more player(s)`}
                    </p>
                  </div>
                </div>
              )}
            </>
          ) : auction.status === 'completed' ? (
            <div className="text-center py-12">
              <Trophy className="w-16 h-16 text-gold-400 mx-auto mb-4" />
              <h2 className="font-display font-black text-white text-3xl uppercase mb-2">Auction Complete!</h2>
              <p className="text-slate-400 mb-6">{soldCount} players sold · {auction.totalBids} total bids</p>
              <Button onClick={() => navigate(isPortal ? `/app/auction-portals/${id}/results` : `/app/auctions/${id}/results`)}>View Results</Button>
            </div>
          ) : auction.status === 'pending' ? (
            <div className="text-center py-12">
              <div className="w-16 h-16 border-2 border-volt-400/30 rounded-full flex items-center justify-center mx-auto mb-4">
                <Zap className="w-8 h-8 text-volt-400/50" />
              </div>
              <p className="text-slate-400">Waiting for auctioneer to start...</p>
            </div>
          ) : auction.status === 'paused' ? (
            <div className="text-center py-12">
              <div className="w-16 h-16 border-2 border-amber-400/30 rounded-full flex items-center justify-center mx-auto mb-4">
                <Pause className="w-8 h-8 text-amber-400/70" />
              </div>
              <p className="text-amber-400 font-bold">Auction Paused</p>
              <p className="text-slate-500 text-sm mt-1">Timer is frozen. Waiting to resume...</p>
            </div>
          ) : (
            <div className="text-center py-12">
              <p className="text-slate-500">No active player</p>
            </div>
          )}
        </div>

        {/* RIGHT: Tabbed panel */}
        <div className="space-y-3">
          {/* Tabs */}
          <div className="flex gap-1 bg-pitch-800 rounded-xl p-1">
            {rightTabs.map(tab => (
              <button key={tab.key}
                onClick={() => setRightTab(tab.key as any)}
                className={clsx('flex-1 text-xs font-bold py-1.5 rounded-lg transition-all',
                  rightTab === tab.key
                    ? 'bg-pitch-600 text-white'
                    : 'text-slate-500 hover:text-slate-300')}>
                {tab.label}
              </button>
            ))}
          </div>

          {rightTab === 'bids' && (
            <Card className="p-3">
              <p className="section-title mb-2">Recent Bids</p>
              <BidHistory bids={recentBids} />
            </Card>
          )}

          {rightTab === 'sold' && isAdmin && (
            <Card className="p-3">
              <AssociationSoldPanel auction={auction} />
            </Card>
          )}

          {rightTab === 'my_squad' && isManager && user?._id && (
            <Card className="p-3">
              <MySquadPanel auction={auction} userId={user._id} />
            </Card>
          )}
        </div>
      </div>

      {/* Budget Panel Modal */}
      <Modal isOpen={showBudgetPanel} onClose={() => setShowBudgetPanel(false)} title="Manager Budgets" size="md">
        <div className="space-y-3 max-h-[60vh] overflow-y-auto">
          {auction.managerWallets?.map((wallet: ManagerWallet, i: number) => {
            const mid = typeof wallet.managerId === 'object' ? (wallet.managerId as any)._id : wallet.managerId;
            return (
              <WalletCard key={i} wallet={wallet}
                isCurrentBidder={mid === auction.currentHighestBidderId} />
            );
          })}
        </div>
      </Modal>

      <EndAuctionModal isOpen={showEndModal} onClose={() => setShowEndModal(false)}
        onConfirm={handleForceEnd} isLoading={isEndLoading} remainingCount={remainingCount} />

      <RestartAuctionModal isOpen={showRestartModal} onClose={() => setShowRestartModal(false)}
        onConfirm={handleRestart} isLoading={isRestartLoading} />
    </div>
  );
};

// ======================== Auctions List Page ========================
export const AuctionsPage: React.FC = () => {
  const [auctions, setAuctions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { user } = useSelector((s: RootState) => s.auth);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const { tournamentApi, auctionApi } = await import('../../services/api');
        const fn = (user?.role === 'association' || user?.role === 'super_admin')
          ? tournamentApi.list : tournamentApi.listPublic;
        const res = await fn({});
        const tournaments: any[] = res.data.data || [];
        const tournsWithAuction = tournaments.filter((t: any) => t.auctionId);
        const auctionResults = await Promise.allSettled(
          tournsWithAuction.map((t: any) =>
            auctionApi.getById(typeof t.auctionId === 'object' ? t.auctionId._id : t.auctionId)
              .then((r: any) => ({ ...r.data.data, tournamentName: t.name, tournamentId: t._id }))
          )
        );
        const loaded = auctionResults
          .filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled')
          .map((r) => r.value);
        setAuctions(loaded);
      } catch { /* ignore */ } finally { setLoading(false); }
    };
    load();
  }, [user?.role]);

  const statusColor: Record<string, string> = {
    pending: 'text-volt-400 bg-volt-400/10 border-volt-400/20',
    active: 'text-field-400 bg-field-400/10 border-field-400/20',
    paused: 'text-ember-400 bg-ember-400/10 border-ember-400/20',
    completed: 'text-slate-400 bg-slate-400/10 border-slate-400/20',
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <p className="section-title mb-1">Live Bidding</p>
        <h1 className="font-display font-black text-white text-3xl uppercase tracking-tight">Auctions</h1>
        <p className="text-sm text-slate-500 mt-0.5">{auctions.length} auction{auctions.length !== 1 ? 's' : ''} found</p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1,2,3].map(i => <div key={i} className="h-48 bg-pitch-800 animate-pulse rounded-2xl" />)}
        </div>
      ) : auctions.length === 0 ? (
        <Card className="p-8">
          <div className="text-center">
            <Zap className="w-12 h-12 text-volt-400/30 mx-auto mb-4" />
            <h3 className="font-bold text-white mb-2">No Auctions Yet</h3>
            <p className="text-sm text-slate-500 mb-6">Auctions are created inside a tournament. Go to a tournament to set one up.</p>
            <Button onClick={() => navigate('/app/tournaments')}>Browse Tournaments</Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {auctions.map((auction) => (
            <Card key={auction._id} className="overflow-hidden cursor-pointer group" hover
              onClick={() => navigate(`/app/auctions/${auction._id}`)}>
              <div className="p-5">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="font-display font-black text-white text-lg uppercase leading-tight group-hover:text-volt-400 transition-colors">
                      {auction.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">{auction.tournamentName}</p>
                  </div>
                  <span className={`text-[10px] font-bold px-2 py-1 rounded-lg border ${statusColor[auction.status] || statusColor.pending}`}>
                    {auction.status.toUpperCase()}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 mb-4">
                  <div className="text-center bg-pitch-700/50 rounded-xl p-2">
                    <p className="font-display font-black text-volt-400 text-xl">{auction.playerSlots?.length || 0}</p>
                    <p className="text-[10px] text-slate-500 uppercase">Players</p>
                  </div>
                  <div className="text-center bg-pitch-700/50 rounded-xl p-2">
                    <p className="font-display font-black text-field-400 text-xl">{auction.managerWallets?.length || 0}</p>
                    <p className="text-[10px] text-slate-500 uppercase">Managers</p>
                  </div>
                  <div className="text-center bg-pitch-700/50 rounded-xl p-2">
                    <p className="font-display font-black text-ice-400 text-base">{auction.roomCode || '--'}</p>
                    <p className="text-[10px] text-slate-500 uppercase">Room</p>
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">{auction.totalBids || 0} bids total</span>
                  <span className="text-xs text-volt-400 font-semibold group-hover:underline flex items-center gap-1">
                    {auction.status === 'active' ? 'Join Live →' : auction.status === 'completed' ? 'View Results →' : 'Open Room →'}
                  </span>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};