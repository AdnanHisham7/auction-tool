import { Response, NextFunction } from 'express';
import { TournamentService } from '../../../application/services/tournament.service';
import { sendSuccess, sendCreated, sendPaginated, sendError } from '../../../utils/response';
import { clampPagination } from '../../../utils/validation';
import { AuthRequest } from '../middlewares/auth.middleware';

const assocScopeForUser = (req: AuthRequest): string | undefined =>
  req.user?.role === 'super_admin' ? undefined : req.user?.associationId;

export class TournamentController {
  static async create(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const associationId =
        req.user!.role === 'super_admin' && req.body.associationId
          ? req.body.associationId
          : req.user!.associationId;
      if (!associationId) {
        sendError(res, 'associationId is required to create a tournament', 400);
        return;
      }
      const tournament = await TournamentService.createTournament(associationId, req.body);
      sendCreated(res, tournament, 'Tournament created');
    } catch (err) {
      next(err);
    }
  }

  static async list(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const role = req.user!.role;

      if (role === 'manager') {
        const { tournaments, total } = await TournamentService.listTournamentsForManager(
          req.user!.userId
        );
        sendPaginated(res, tournaments, total, 1, total || 10);
        return;
      }

      const associationId = assocScopeForUser(req);
      const { page, limit } = clampPagination(req.query.page, req.query.limit, 10);

      const { tournaments, total } = await TournamentService.listTournaments(associationId, {
        status: req.query.status as string,
        format: req.query.format as string,
        page,
        limit,
        search: req.query.search as string,
      });

      sendPaginated(res, tournaments, total, page, limit);
    } catch (err) {
      next(err);
    }
  }

  static async listPublic(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { page, limit } = clampPagination(req.query.page, req.query.limit, 12);
      const { tournaments, total } = await TournamentService.listPublicTournaments({
        status: req.query.status as string,
        format: req.query.format as string,
        page,
        limit,
        search: req.query.search as string,
      });
      sendPaginated(res, tournaments, total, page, limit);
    } catch (err) {
      next(err);
    }
  }

  static async getById(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const role = req.user?.role;

      if (role === 'manager') {
        const tournament = await TournamentService.getTournamentByIdForManager(
          req.params.id,
          req.user!.userId
        );
        sendSuccess(res, tournament);
        return;
      }

      if (role === 'association' || role === 'super_admin') {
        const tournament = await TournamentService.getTournamentByIdForAssociation(
          req.params.id,
          assocScopeForUser(req)
        );
        sendSuccess(res, tournament);
        return;
      }

      const tournament = await TournamentService.getTournamentById(req.params.id);
      sendSuccess(res, tournament);
    } catch (err) {
      next(err);
    }
  }

  static async getBySlug(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const tournament = await TournamentService.getTournamentBySlug(req.params.slug);
      sendSuccess(res, tournament);
    } catch (err) {
      next(err);
    }
  }

  static async update(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const tournament = await TournamentService.updateTournament(
        req.params.id,
        assocScopeForUser(req),
        req.body
      );
      sendSuccess(res, tournament, 'Tournament updated');
    } catch (err) {
      next(err);
    }
  }

  static async updateStatus(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const tournament = await TournamentService.updateStatus(
        req.params.id,
        assocScopeForUser(req),
        req.body.status
      );
      sendSuccess(res, tournament, 'Status updated');
    } catch (err) {
      next(err);
    }
  }

  static async delete(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      await TournamentService.deleteTournament(req.params.id, assocScopeForUser(req));
      sendSuccess(res, null, 'Tournament deleted');
    } catch (err) {
      next(err);
    }
  }

  static async uploadBanner(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      if (!req.file) {
        sendError(res, 'No file uploaded', 400);
        return;
      }
      const url = await TournamentService.uploadBanner(
        req.params.id,
        assocScopeForUser(req),
        req.file.buffer
      );
      sendSuccess(res, { url }, 'Banner uploaded');
    } catch (err) {
      next(err);
    }
  }

  static async uploadLogo(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      if (!req.file) {
        sendError(res, 'No file uploaded', 400);
        return;
      }
      const url = await TournamentService.uploadLogo(
        req.params.id,
        assocScopeForUser(req),
        req.file.buffer
      );
      sendSuccess(res, { url }, 'Logo uploaded');
    } catch (err) {
      next(err);
    }
  }

  static async uploadTrophy(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      if (!req.file) {
        sendError(res, 'No file uploaded', 400);
        return;
      }
      const url = await TournamentService.uploadTrophy(
        req.params.id,
        assocScopeForUser(req),
        req.file.buffer
      );
      sendSuccess(res, { url }, 'Trophy image uploaded');
    } catch (err) {
      next(err);
    }
  }

  static async getStats(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const stats = await TournamentService.getTournamentStats(req.params.id, req.user);
      sendSuccess(res, stats);
    } catch (err) {
      next(err);
    }
  }

  static async registerTeam(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await TournamentService.registerTeamOnline(req.params.id, req.body);
      sendCreated(res, result, 'Registration submitted');
    } catch (err) {
      next(err);
    }
  }

  static async registerTeamInHand(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await TournamentService.registerTeamInHand(
        req.params.id,
        assocScopeForUser(req),
        req.body
      );
      sendCreated(res, result, 'Team registered');
    } catch (err) {
      next(err);
    }
  }

  static async approveRegistration(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await TournamentService.approveTeamRegistration(
        req.params.id,
        assocScopeForUser(req),
        req.params.registrationId,
        req.user!.userId
      );
      sendSuccess(res, result, 'Registration approved');
    } catch (err) {
      next(err);
    }
  }

  static async rejectRegistration(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await TournamentService.rejectTeamRegistration(
        req.params.id,
        assocScopeForUser(req),
        req.params.registrationId,
        req.body?.reason
      );
      sendSuccess(res, result, 'Registration rejected');
    } catch (err) {
      next(err);
    }
  }

  static async markPaymentReceived(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await TournamentService.markPaymentReceived(
        req.params.id,
        assocScopeForUser(req),
        req.params.registrationId,
        req.body?.reference
      );
      sendSuccess(res, result, 'Payment marked as received');
    } catch (err) {
      next(err);
    }
  }

  static async closeRegistration(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await TournamentService.closeRegistration(
        req.params.id,
        assocScopeForUser(req)
      );
      sendSuccess(res, result, 'Registration closed');
    } catch (err) {
      next(err);
    }
  }
}
