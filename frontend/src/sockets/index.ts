import { useEffect, useRef, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import { useDispatch, useSelector } from 'react-redux';
import { RootState, AppDispatch } from '../store';
import {
  setConnected,
  updateBid,
  setCountdownEnds,
  playerSold,
  playerUnsold,
  playerActivated,
  playerSkipped,
  setSecondRound,
  updateAuctionStatus,
  auctionRestarted,
  incrementParticipants,
  decrementParticipants,
  setParticipantCount,
} from '../store/slices/auctionSlice';
import { addNotification } from '../store/slices/notificationSlice';
import { toast } from 'sonner';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || '';

let globalSocket: Socket | null = null;

export const useSocket = (enabled = true) => {
  const dispatch = useDispatch<AppDispatch>();
  const accessToken = useSelector((s: RootState) => s.auth.accessToken);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!accessToken || !enabled) return;

    const socket = io(SOCKET_URL, {
      auth: { token: accessToken },
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
    });

    globalSocket = socket;
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('notifications:subscribe');
    });

    socket.on('reconnect', () => {
      socket.emit('notifications:subscribe');
    });

    socket.on('notification:new', (data: any) => {
      dispatch(addNotification(data));
      toast.info(data.title, { description: data.message });
    });

    return () => {
      socket.disconnect();
      globalSocket = null;
      socketRef.current = null;
    };
  }, [accessToken, enabled, dispatch]);

  return socketRef.current;
};

export const getSocket = () => globalSocket;

export const useAuctionSocket = (
  auctionId: string | undefined,
  onSyncNeeded?: () => void
) => {
  const dispatch = useDispatch<AppDispatch>();
  const userRole = useSelector((s: RootState) => s.auth.user?.role);
  const accessToken = useSelector((s: RootState) => s.auth.accessToken);
  const socketRef = useRef<Socket | null>(null);
  const onSyncRef = useRef(onSyncNeeded);
  onSyncRef.current = onSyncNeeded;

  useEffect(() => {
    if (!auctionId || !accessToken) return;

    const playSound = (path: string) => {
      const audio = new Audio(path);
      audio.play().catch(() => {});
    };

    const socket = io(SOCKET_URL, {
      auth: { token: accessToken },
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
      if (data?.participantCount !== undefined) {
        dispatch(setParticipantCount(data.participantCount));
      }
      if (data?.status) {
        dispatch(updateAuctionStatus({ status: data.status }));
      }
      if (data?.countdownEndsAt) {
        dispatch(setCountdownEnds(data.countdownEndsAt));
      }
      // Pull full normalised auction/portal state over HTTP to avoid raw portal schema overwrites
      if (onSyncRef.current) onSyncRef.current();
    });

    socket.on('auction:start', () => {
      dispatch(updateAuctionStatus({ status: 'active' }));
      toast.success('Auction has started!', { duration: 4000 });
      if (onSyncRef.current) onSyncRef.current();
    });

    socket.on('auction:pause', () => {
      dispatch(updateAuctionStatus({ status: 'paused' }));
      toast.warning('Auction paused by auctioneer');
    });

    socket.on('auction:resume', () => {
      dispatch(updateAuctionStatus({ status: 'active' }));
      toast.success('Auction resumed');
    });

    socket.on('auction:restarted', () => {
      dispatch(auctionRestarted());
      toast.info('Auction has been restarted');
      if (onSyncRef.current) onSyncRef.current();
    });

    socket.on('auction:completed', () => {
      dispatch(updateAuctionStatus({ status: 'completed' }));
      toast.success('Auction completed!', { duration: 6000 });
    });

    socket.on('auction:bid', (data: any) => {
      if (userRole === 'association' || userRole === 'super_admin') {
        playSound('/sounds/bid-alert.mp3');
      }
      dispatch(
        updateBid({
          managerId: data.managerId,
          managerName: data.managerName,
          teamName: data.teamName || '',
          amount: data.amount,
          nextMinBid: data.nextMinBid,
          timestamp: data.timestamp,
          playerId: data.playerId,
        })
      );
    });

    socket.on('auction:bidError', (data: any) => {
      toast.error(data?.message || 'Bid rejected');
    });

    socket.on('auction:countdown', (data: any) => {
      dispatch(setCountdownEnds(data.endsAt));
    });

    socket.on('auction:playerSold', (data: any) => {
      if (userRole === 'association' || userRole === 'super_admin') {
        playSound('/sounds/sold.mp3');
      }
      dispatch(
        playerSold({
          playerId: data.playerId,
          soldPrice: data.soldPrice,
          soldToManagerId: data.soldToManagerId,
          soldToManagerName: data.soldToManagerName,
        })
      );
      toast.success(
        `SOLD! ${data.soldToManagerName} wins for ₹${Number(data.soldPrice || 0).toLocaleString()}`,
        { duration: 5000 }
      );
    });

    socket.on('auction:playerUnsold', (data: any) => {
      dispatch(playerUnsold({ playerId: data.playerId, reason: data.reason }));
      toast.warning(`Player unsold — ${data.reason}`, { duration: 3000 });
    });

    socket.on('auction:playerActivated', (data: any) => {
      dispatch(
        playerActivated({
          playerIndex: data.playerIndex,
          basePrice: data.basePrice,
          isSecondRound: data.isSecondRound,
        })
      );
    });

    socket.on('auction:playerSkipped', (data: any) => {
      dispatch(playerSkipped({ playerId: data.playerId, reason: data.reason }));
      toast.info('Player skipped — will return for second round', { duration: 3000 });
    });

    socket.on('auction:secondRound', (data: any) => {
      dispatch(setSecondRound(true));
      toast.success(data.message, { duration: 5000 });
    });

    socket.on('room:participantJoined', (data: any) => {
      if (data?.participantCount !== undefined) {
        dispatch(setParticipantCount(data.participantCount));
      } else {
        dispatch(incrementParticipants());
      }
    });

    socket.on('room:participantLeft', (data: any) => {
      if (data?.participantCount !== undefined) {
        dispatch(setParticipantCount(data.participantCount));
      } else {
        dispatch(decrementParticipants());
      }
    });

    socket.on('error', (data: any) => {
      toast.error(data.message || 'Socket error');
    });

    return () => {
      socket.emit('auction:leave', { auctionId });
      socket.disconnect();
      dispatch(setConnected(false));
    };
  }, [auctionId, accessToken, userRole, dispatch]);

  const placeBid = useCallback(
    (amount: number) => {
      socketRef.current?.emit('auction:bid', { auctionId, amount });
    },
    [auctionId]
  );

  return { socket: socketRef.current, placeBid };
};

export const useMatchSocket = (
  matchId: string | undefined,
  onState?: (data: any) => void
) => {
  const socketRef = useRef<Socket | null>(null);
  const accessToken = useSelector((s: RootState) => s.auth.accessToken);
  const onStateRef = useRef(onState);
  onStateRef.current = onState;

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

    socket.on('match:state', (data: any) => {
      if (onStateRef.current) onStateRef.current(data);
    });

    return () => {
      socket.emit('match:leave', { matchId });
      socket.disconnect();
    };
  }, [matchId, accessToken]);

  return socketRef.current;
};
