import { Response, NextFunction } from 'express';
import { TournamentService } from '../../../application/services/tournament.service';
import { sendSuccess, sendCreated, sendPaginated } from '../../../utils/response';
import { AuthRequest } from '../middlewares/auth.middleware';

export class TournamentController {
  static async create(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const tournament = await TournamentService.createTournament(
        req.user!.associationId!,
        req.body
      );
      sendCreated(res, tournament, 'Tournament created');
    } catch (err) { next(err); }
  }

  static async list(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const role = req.user!.role;

      // 1. Handle Manager Scoped List
      if (role === 'manager') {
        const { tournaments, total } = await TournamentService.listTournamentsForManager(req.user!.userId);
        sendPaginated(res, tournaments, total, 1, total || 10);
        return;
      }
      
      // 2. Determine if we scope by association (super_admin sees everything)
      const associationId = role === 'super_admin' ? undefined : req.user!.associationId;
      
      const { tournaments, total } = await TournamentService.listTournaments(
        associationId,
        {
          status: req.query.status as string,
          format: req.query.format as string,
          page: Number(req.query.page) || 1,
          limit: Number(req.query.limit) || 10,
          search: req.query.search as string,
        }
      );

      sendPaginated(res, tournaments, total, Number(req.query.page) || 1, Number(req.query.limit) || 10);
    } catch (err) { next(err); }
  }
  
  static async listPublic(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { tournaments, total } = await TournamentService.listPublicTournaments({
        status: req.query.status as string,
        format: req.query.format as string,
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 12,
        search: req.query.search as string,
      });
      sendPaginated(res, tournaments, total, Number(req.query.page) || 1, Number(req.query.limit) || 12);
    } catch (err) { next(err); }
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
          req.user!.associationId!
        );
        sendSuccess(res, tournament);
        return;
      }

      const tournament = await TournamentService.getTournamentById(req.params.id);
      sendSuccess(res, tournament);
    } catch (err) { next(err); }
  }

  static async getBySlug(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const tournament = await TournamentService.getTournamentBySlug(req.params.slug);
      sendSuccess(res, tournament);
    } catch (err) { next(err); }
  }

  static async update(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const tournament = await TournamentService.updateTournament(
        req.params.id,
        req.user!.associationId!,
        req.body
      );
      sendSuccess(res, tournament, 'Tournament updated');
    } catch (err) { next(err); }
  }

  static async updateStatus(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const tournament = await TournamentService.updateStatus(
        req.params.id,
        req.user!.associationId!,
        req.body.status
      );
      sendSuccess(res, tournament, 'Status updated');
    } catch (err) { next(err); }
  }

  static async delete(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      await TournamentService.deleteTournament(req.params.id, req.user!.associationId!);
      sendSuccess(res, null, 'Tournament deleted');
    } catch (err) { next(err); }
  }

  static async uploadBanner(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      if (!req.file) { res.status(400).json({ success: false, message: 'No file uploaded' }); return; }
      const url = await TournamentService.uploadBanner(req.params.id, req.user!.associationId!, req.file.buffer);
      sendSuccess(res, { url }, 'Banner uploaded');
    } catch (err) { next(err); }
  }

  static async uploadLogo(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      if (!req.file) { res.status(400).json({ success: false, message: 'No file uploaded' }); return; }
      const url = await TournamentService.uploadLogo(req.params.id, req.user!.associationId!, req.file.buffer);
      sendSuccess(res, { url }, 'Logo uploaded');
    } catch (err) { next(err); }
  }

  static async getStats(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const stats = await TournamentService.getTournamentStats(req.params.id);
      sendSuccess(res, stats);
    } catch (err) { next(err); }
  }

  // Public team registration (online payment)
  static async registerTeam(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await TournamentService.registerTeamOnline(req.params.id, req.body);
      sendCreated(res, result, 'Registration submitted');
    } catch (err) { next(err); }
  }

  // Association-side in-hand registration
  static async registerTeamInHand(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await TournamentService.registerTeamInHand(
        req.params.id,
        req.user!.associationId!,
        req.body
      );
      sendCreated(res, result, 'Team registered');
    } catch (err) { next(err); }
  }

  static async approveRegistration(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await TournamentService.approveTeamRegistration(
        req.params.id,
        req.user!.associationId!,
        req.params.registrationId,
        req.user!.userId
      );
      sendSuccess(res, result, 'Registration approved');
    } catch (err) { next(err); }
  }

  static async rejectRegistration(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await TournamentService.rejectTeamRegistration(
        req.params.id,
        req.user!.associationId!,
        req.params.registrationId
      );
      sendSuccess(res, result, 'Registration rejected');
    } catch (err) { next(err); }
  }

  static async markPaymentReceived(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await TournamentService.markPaymentReceived(
        req.params.id,
        req.user!.associationId!,
        req.params.registrationId,
        req.body.reference
      );
      sendSuccess(res, result, 'Payment marked as received');
    } catch (err) { next(err); }
  }

  static async closeRegistration(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await TournamentService.closeRegistration(
        req.params.id,
        req.user!.associationId!
      );
      sendSuccess(res, result, 'Registration closed');
    } catch (err) { next(err); }
  }
}
