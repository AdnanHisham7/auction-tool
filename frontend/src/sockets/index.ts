import { useEffect, useRef, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import { useDispatch, useSelector } from 'react-redux';
import { RootState, AppDispatch } from '../store';
import {
  setConnected, updateBid, setCountdownEnds, playerSold,
  playerActivated, playerSkipped, setSecondRound, updateAuctionStatus,
  incrementParticipants, decrementParticipants, setParticipantCount, setAuction,
} from '../store/slices/auctionSlice';
import { addNotification } from '../store/slices/notificationSlice';
import { toast } from 'sonner';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || '';

let globalSocket: Socket | null = null;

export const useSocket = () => {
  const accessToken = useSelector((s: RootState) => s.auth.accessToken);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!accessToken) return;

    const socket = io(SOCKET_URL, {
      auth: { token: accessToken },
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
    });

    globalSocket = socket;
    socketRef.current = socket;

    return () => {
      socket.disconnect();
      globalSocket = null;
    };
  }, [accessToken]);

  return socketRef.current;
};

export const getSocket = () => globalSocket;

export const useAuctionSocket = (auctionId: string | undefined) => {
  const dispatch = useDispatch<AppDispatch>();
  const { user } = useSelector((s: RootState) => s.auth);
  const userRole = user?.role;

  const accessToken = useSelector((s: RootState) => s.auth.accessToken);
  const socketRef = useRef<Socket | null>(null);

  const playSoldSound = () => {
    const audio = new Audio('/sounds/sold.mp3');
    audio.play().catch(err => console.log("Audio playback blocked or failed:", err));
  };

  const playBidSound = () => {
    const audio = new Audio('/sounds/bid-alert.mp3');
    audio.play().catch(err => console.log("Audio playback blocked or failed:", err));
  };

  useEffect(() => {
    if (!auctionId) return;

    const socket = io(SOCKET_URL, {
      auth: { token: accessToken || '' },
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      dispatch(setConnected(true));
      socket.emit('auction:join', { auctionId });
    });

    socket.on('disconnect', () => {
      dispatch(setConnected(false));
    });

    socket.on('reconnect', () => {
      dispatch(setConnected(true));
      socket.emit('auction:join', { auctionId });
      toast.info('Reconnected to auction room');
    });

    socket.on('auction:state', (data: any) => {
      // Full state sync on join or reconnect
      if (data?.auction) {
        dispatch(setAuction(data.auction));
      }
      if (data?.participantCount !== undefined) {
        dispatch(setParticipantCount(data.participantCount));
      }
      if (data?.auction?.countdownEndsAt) {
        dispatch(setCountdownEnds(data.auction.countdownEndsAt));
      }
    });

    socket.on('auction:start', (data: any) => {
      dispatch(updateAuctionStatus({ status: 'active' }));
      toast.success('Auction has started!', { duration: 4000 });
    });

    socket.on('auction:pause', () => {
      dispatch(updateAuctionStatus({ status: 'paused' }));
      toast.warning('Auction paused by auctioneer');
    });

    socket.on('auction:resume', () => {
      dispatch(updateAuctionStatus({ status: 'active' }));
      toast.success('Auction resumed');
    });

    socket.on('auction:completed', () => {
      dispatch(updateAuctionStatus({ status: 'completed' }));
      toast.success('🏆 Auction completed!', { duration: 6000 });
    });

    socket.on('auction:bid', (data: any) => {
      if (userRole === 'association' || userRole === 'super_admin') {
        playBidSound();
      }
      
      dispatch(updateBid({
        managerId: data.managerId,
        managerName: data.managerName,
        teamName: data.teamName || '',
        amount: data.amount,
        nextMinBid: data.nextMinBid,
        timestamp: data.timestamp,
        playerId: data.playerId,
      }));
    });

    socket.on('auction:countdown', (data: any) => {
      dispatch(setCountdownEnds(data.endsAt));
    });

    socket.on('auction:playerSold', (data: any) => {
      if (userRole === 'association' || userRole === 'super_admin') {
        playSoldSound();
      }

      dispatch(playerSold({
        playerId: data.playerId,
        soldPrice: data.soldPrice,
        soldToManagerId: data.soldToManagerId,
        soldToManagerName: data.soldToManagerName,
      }));
      toast.success(`⚡ SOLD! ${data.soldToManagerName} wins for ₹${data.soldPrice.toLocaleString()}`, { duration: 5000 });
    });

    socket.on('auction:playerUnsold', (data: any) => {
      toast.warning(`Player passed - ${data.reason}`, { duration: 3000 });
    });

    socket.on('auction:playerActivated', (data: any) => {
      dispatch(playerActivated({ playerIndex: data.playerIndex, basePrice: data.basePrice, isSecondRound: data.isSecondRound }));
    });

    socket.on('auction:playerSkipped', (data: any) => {
      dispatch(playerSkipped({ playerId: data.playerId, reason: data.reason }));
      toast.info(`⏭ Player skipped — will return for second round`, { duration: 3000 });
    });

    socket.on('auction:secondRound', (data: any) => {
      dispatch(setSecondRound(true));
      toast.success(`🔄 ${data.message}`, { duration: 5000 });
    });

    socket.on('room:participantJoined', () => {
      dispatch(incrementParticipants());
    });

    socket.on('room:participantLeft', () => {
      dispatch(decrementParticipants());
    });

    socket.on('notification:new', (data: any) => {
      dispatch(addNotification(data));
      toast.info(data.title, { description: data.message });
    });

    socket.on('error', (data: any) => {
      toast.error(data.message || 'Socket error');
    });

    return () => {
      socket.emit('auction:leave', { auctionId });
      socket.disconnect();
      dispatch(setConnected(false));
    };
  }, [auctionId, accessToken, dispatch]);

  const placeBid = useCallback((amount: number) => {
    socketRef.current?.emit('auction:bid', { auctionId, amount });
  }, [auctionId]);

  return { socket: socketRef.current, placeBid };
};

export const useMatchSocket = (matchId: string | undefined) => {
  const socketRef = useRef<Socket | null>(null);
  const accessToken = useSelector((s: RootState) => s.auth.accessToken);

  useEffect(() => {
    if (!matchId) return;

    const socket = io(SOCKET_URL, {
      auth: { token: accessToken || '' },
      transports: ['websocket'],
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('match:join', { matchId });
    });

    return () => {
      socket.emit('match:leave', { matchId });
      socket.disconnect();
    };
  }, [matchId, accessToken]);

  return socketRef.current;
};
