import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { verifyAccessToken } from '../../utils/jwt';
import { AuctionModel } from '../database/models/Auction.model';
import { AuctionPortalModel } from '../database/models/AuctionPortal.model';
import { MatchModel } from '../database/models/Match.model';
import { UserModel } from '../database/models/User.model';
import { CacheService } from '../../config/redis';
import { isValidObjectId } from '../../utils/validation';
import { logger } from '../../utils/logger';

let io: Server;

const sanitizePortalForSocket = (portal: any, canSeeSensitive: boolean) => ({
  _id: portal._id,
  name: portal.name,
  roomCode: portal.roomCode,
  status: portal.status,
  config: portal.config,
  currentPlayerIndex: portal.currentPlayerIndex || 0,
  currentHighestBid: portal.currentHighestBid,
  currentHighestBidderId: portal.currentHighestBidderId,
  currentBidderName: portal.currentBidderName,
  currentBidderTeamName: portal.currentBidderTeamName,
  currentPlayerBasePrice: portal.currentPlayerBasePrice,
  countdownEndsAt: portal.countdownEndsAt,
  isSecondRound: portal.isSecondRound || false,
  totalBids: portal.totalBids || 0,
  teams: (portal.teams || []).map((t: any) => ({
    _id: t._id,
    name: t.name,
    shortName: t.shortName,
    logo: t.logo,
    primaryColor: t.primaryColor,
    managerId: t.managerId,
    managerName: t.managerName,
    ...(canSeeSensitive ? { managerEmail: t.managerEmail } : {}),
    budget: t.budget,
    initialBudget: t.initialBudget ?? t.budget,
    remainingBudget: t.remainingBudget ?? t.budget,
    amountSpent: t.amountSpent ?? 0,
    playersAcquired: t.playersAcquired ?? 0,
  })),
  players: (portal.players || [])
    .filter((p: any) => canSeeSensitive || p.registrationStatus === 'approved')
    .map((p: any) => ({
      _id: p._id,
      firstName: p.firstName,
      lastName: p.lastName,
      position: p.position,
      category: p.category,
      basePrice: p.basePrice,
      photo: p.photo,
      registrationStatus: p.registrationStatus,
      auctionStatus: p.auctionStatus,
      soldPrice: p.soldPrice,
      soldToTeamId: p.soldToTeamId,
      soldToTeamName: p.soldToTeamName,
      soldToManagerName: p.soldToManagerName,
    })),
});

export const initSocketServer = (httpServer: HttpServer): Server => {
  const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/+$/, '');
        if (allowedOrigins.includes(normalized)) return callback(null, true);
        return callback(new Error(`Socket CORS blocked for origin: ${origin}`));
      },
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  // Auth middleware: reject invalid tokens, allow token-less connections only for public match/tournament rooms
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers.authorization?.split(' ')[1];
      if (!token) {
        socket.data.user = null;
        return next();
      }
      try {
        const isBlacklisted = await CacheService.exists(`blacklist:${token}`);
        if (isBlacklisted) {
          return next(new Error('Token has been invalidated'));
        }
      } catch {
        // Continue to JWT + DB validation
      }
      const payload = verifyAccessToken(token);
      const user = await UserModel.findById(payload.userId)
        .select('isActive role associationId email')
        .lean();
      if (!user || !user.isActive) {
        return next(new Error('User account is inactive or not found'));
      }
      socket.data.user = {
        userId: payload.userId,
        email: user.email,
        role: user.role,
        associationId: user.associationId?.toString(),
      };
      next();
    } catch {
      next(new Error('Invalid authentication token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user;
    const userId = user?.userId;
    logger.info(`Socket connected: ${socket.id} user: ${userId || 'guest'}`);

    // ---- Auction Room Events ----
    socket.on('auction:join', async (payload: unknown) => {
      try {
        if (!payload || typeof payload !== 'object') {
          socket.emit('error', { message: 'Invalid auction:join payload' });
          return;
        }
        const auctionId = (payload as any).auctionId;
        if (!isValidObjectId(auctionId)) {
          socket.emit('error', { message: 'Invalid auctionId' });
          return;
        }

        if (!user) {
          socket.emit('error', { message: 'Authentication required to join auction room' });
          return;
        }

        let auction: any = await AuctionModel.findOne({ _id: auctionId, isDeleted: false }).lean();
        let isPortal = false;
        if (!auction) {
          auction = await AuctionPortalModel.findOne({ _id: auctionId, isDeleted: false }).lean();
          isPortal = true;
        }
        if (!auction) {
          socket.emit('error', { message: 'Auction not found' });
          return;
        }

        const isSuperAdmin = user.role === 'super_admin';
        const sameAssoc =
          user.associationId &&
          auction.associationId?.toString() === user.associationId.toString();
        const isParticipant = isPortal
          ? (auction.teams || []).some((t: any) => t.managerId?.toString() === userId)
          : (auction.managerWallets || []).some((w: any) => w.managerId?.toString() === userId);

        if (!isSuperAdmin && !sameAssoc && !isParticipant) {
          socket.emit('error', { message: 'Access denied to this auction room' });
          return;
        }

        const canSeeSensitive = Boolean(isSuperAdmin || (sameAssoc && user.role === 'association'));

        const roomName = `auction:${auctionId}`;
        socket.join(roomName);
        const participantCount = io.sockets.adapter.rooms.get(roomName)?.size || 1;

        socket.emit('auction:state', {
          auctionId,
          isPortal,
          auction: isPortal ? sanitizePortalForSocket(auction, canSeeSensitive) : undefined,
          status: auction.status,
          currentPlayerIndex: auction.currentPlayerIndex,
          currentHighestBid: auction.currentHighestBid,
          currentBidderName: auction.currentBidderName,
          currentBidderTeamName: auction.currentBidderTeamName,
          currentPlayerBasePrice: auction.currentPlayerBasePrice,
          countdownEndsAt: auction.countdownEndsAt,
          totalBids: auction.totalBids || 0,
          participantCount,
        });

        socket.to(roomName).emit('room:participantJoined', {
          userId,
          socketId: socket.id,
          participantCount,
          timestamp: new Date(),
        });
      } catch (err) {
        logger.error('auction:join error:', err);
        socket.emit('error', { message: 'Failed to join auction room' });
      }
    });

    socket.on('auction:leave', (payload: unknown) => {
      try {
        const auctionId = (payload as any)?.auctionId;
        if (!isValidObjectId(auctionId)) return;
        const roomName = `auction:${auctionId}`;
        socket.leave(roomName);
        const participantCount = io.sockets.adapter.rooms.get(roomName)?.size || 0;
        if (userId) {
          socket.to(roomName).emit('room:participantLeft', { userId, socketId: socket.id, participantCount });
        }
      } catch (err) {
        logger.error('auction:leave error:', err);
      }
    });

    socket.on('auction:bid', async (payload: unknown) => {
      try {
        if (!user || !['manager', 'association', 'super_admin'].includes(user.role)) {
          socket.emit('error', { message: 'Not authorized to place bids' });
          return;
        }
        if (!payload || typeof payload !== 'object') {
          socket.emit('error', { message: 'Invalid bid payload' });
          return;
        }
        const { auctionId, amount } = payload as { auctionId?: string; amount?: number };
        if (!isValidObjectId(auctionId) || typeof amount !== 'number' || !Number.isFinite(amount)) {
          socket.emit('error', { message: 'Invalid auctionId or amount' });
          return;
        }

        const isPortal = Boolean(await AuctionPortalModel.exists({ _id: auctionId, isDeleted: false }));
        if (isPortal) {
          const { AuctionPortalService } = await import('../../application/services/auctionPortal.service');
          await AuctionPortalService.placeBid(auctionId, userId, amount);
        } else {
          const { AuctionService } = await import('../../application/services/auction.service');
          await AuctionService.placeBid(auctionId, userId, amount);
        }
      } catch (err: any) {
        socket.emit('auction:bidError', { message: err?.message || 'Bid rejected' });
      }
    });

    // ---- Match Events (public read-only live updates) ----
    socket.on('match:join', async (payload: unknown) => {
      try {
        const matchId = (payload as any)?.matchId;
        if (!isValidObjectId(matchId)) {
          socket.emit('error', { message: 'Invalid matchId' });
          return;
        }
        const match = await MatchModel.findOne({ _id: matchId, isDeleted: false })
          .select('status result events tournamentId')
          .lean();
        if (!match) {
          socket.emit('error', { message: 'Match not found' });
          return;
        }
        socket.join(`match:${matchId}`);
        socket.emit('match:state', {
          matchId,
          status: match.status,
          result: match.result,
          events: match.events,
        });
      } catch (err) {
        logger.error('match:join error:', err);
      }
    });

    socket.on('match:leave', (payload: unknown) => {
      try {
        const matchId = (payload as any)?.matchId;
        if (!isValidObjectId(matchId)) return;
        socket.leave(`match:${matchId}`);
      } catch {
        // ignore
      }
    });

    // ---- Tournament Room ----
    socket.on('tournament:join', (payload: unknown) => {
      try {
        const tournamentId = (payload as any)?.tournamentId;
        if (!isValidObjectId(tournamentId)) return;
        socket.join(`tournament:${tournamentId}`);
      } catch {
        // ignore
      }
    });

    socket.on('tournament:leave', (payload: unknown) => {
      try {
        const tournamentId = (payload as any)?.tournamentId;
        if (!isValidObjectId(tournamentId)) return;
        socket.leave(`tournament:${tournamentId}`);
      } catch {
        // ignore
      }
    });

    // ---- Notification subscription ----
    socket.on('notifications:subscribe', () => {
      if (userId) {
        socket.join(`user:${userId}`);
      }
    });

    socket.on('disconnect', (reason) => {
      logger.info(`Socket disconnected: ${socket.id} reason: ${reason}`);
    });

    socket.on('error', (err) => {
      logger.error(`Socket error ${socket.id}:`, err);
    });
  });

  return io;
};

export const getSocketServer = (): Server => {
  if (!io) throw new Error('Socket.IO server not initialized');
  return io;
};

export const emitToAuctionRoom = (auctionId: string, event: string, data: unknown) => {
  if (io) io.to(`auction:${auctionId}`).emit(event, data);
};

export const emitToMatch = (matchId: string, event: string, data: unknown) => {
  if (io) io.to(`match:${matchId}`).emit(event, data);
};

export const emitToTournament = (tournamentId: string, event: string, data: unknown) => {
  if (io) io.to(`tournament:${tournamentId}`).emit(event, data);
};

export const emitToUser = (userId: string, event: string, data: unknown) => {
  if (io) io.to(`user:${userId}`).emit(event, data);
};
