import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { verifyAccessToken } from '../../utils/jwt';
import { AuctionModel } from '../database/models/Auction.model';
import { AuctionPortalModel } from '../database/models/AuctionPortal.model';
import { MatchModel } from '../database/models/Match.model';
import { logger } from '../../utils/logger';

let io: Server;

export const initSocketServer = (httpServer: HttpServer): Server => {
  io = new Server(httpServer, {
    cors: {
      origin: process.env.FRONTEND_URL || 'http://localhost:5173',
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  // Auth middleware
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.split(' ')[1];
      if (!token) {
        // Allow unauthenticated for public rooms (spectators)
        socket.data.user = null;
        return next();
      }
      const payload = verifyAccessToken(token);
      socket.data.user = payload;
      next();
    } catch {
      socket.data.user = null;
      next();
    }
  });

  io.on('connection', (socket: Socket) => {
    const userId = socket.data.user?.userId;
    logger.info(`Socket connected: ${socket.id} user: ${userId || 'guest'}`);

    // ---- Auction Room Events ----
    socket.on('auction:join', async ({ auctionId }) => {
      try {
        // Support both tournament-linked auctions (AuctionModel) and standalone auction portals (AuctionPortalModel)
        let auction: any = await AuctionModel.findById(auctionId).lean();
        let isPortal = false;
        if (!auction) {
          auction = await AuctionPortalModel.findById(auctionId).lean();
          isPortal = true;
        }
        if (!auction) {
          socket.emit('error', { message: 'Auction not found' });
          return;
        }

        socket.join(`auction:${auctionId}`);

        // Send current auction state on join — normalised for both models
        const currentPlayer = isPortal
          ? (auction.players || []).filter((p: any) => p.auctionStatus === 'queued')[auction.currentPlayerIndex]
          : null;
        socket.emit('auction:state', {
          auctionId,
          isPortal,
          auction: isPortal ? auction : undefined,
          status: auction.status,
          currentPlayerIndex: auction.currentPlayerIndex,
          currentHighestBid: auction.currentHighestBid,
          currentBidderName: auction.currentBidderName,
          countdownEndsAt: auction.countdownEndsAt,
          totalBids: auction.totalBids || 0,
          teams: isPortal ? auction.teams : undefined,
          config: isPortal ? auction.config : undefined,
        });

        // Notify room of new participant
        if (userId) {
          socket.to(`auction:${auctionId}`).emit('room:participantJoined', {
            userId,
            socketId: socket.id,
            timestamp: new Date(),
          });
        }

        logger.info(`User ${userId || 'guest'} joined auction room ${auctionId}`);
      } catch (err) {
        logger.error('auction:join error:', err);
        socket.emit('error', { message: 'Failed to join auction room' });
      }
    });

    socket.on('auction:leave', ({ auctionId }) => {
      socket.leave(`auction:${auctionId}`);
      if (userId) {
        socket.to(`auction:${auctionId}`).emit('room:participantLeft', { userId, socketId: socket.id });
      }
    });

    // ---- Match Events ----
    socket.on('match:join', async ({ matchId }) => {
      try {
        const match = await MatchModel.findById(matchId).lean();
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

    socket.on('match:leave', ({ matchId }) => {
      socket.leave(`match:${matchId}`);
    });

    // ---- Tournament Room ----
    socket.on('tournament:join', ({ tournamentId }) => {
      socket.join(`tournament:${tournamentId}`);
    });

    socket.on('tournament:leave', ({ tournamentId }) => {
      socket.leave(`tournament:${tournamentId}`);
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

// Emitter helpers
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