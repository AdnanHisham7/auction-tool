import express from "express";
import http from "http";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import morgan from "morgan";
import rateLimit from "express-rate-limit";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { z } from "zod";

dotenv.config();

import { connectDatabase } from "./config/database";
import { connectRedis } from "./config/redis";
import { initSocketServer } from "./infrastructure/socket/socket.server";
import {
  errorHandler,
  notFoundHandler,
} from "./interfaces/http/middlewares/error.middleware";
import { logger } from "./utils/logger";
import {
  assertObjectId,
  clampPagination,
  escapeRegex,
  isValidObjectId,
} from "./utils/validation";

import {
  authRouter,
  tournamentRouter,
  playerRouter,
  auctionRouter,
  fixtureRouter,
  statsRouter,
  enquiryRouter,
  pricingRouter,
  subscriptionRouter,
  adminRouter,
  auctionPortalRouter,
} from "./interfaces/http/routes/index";

import { Router } from "express";
import {
  AssociationModel,
  TournamentModel,
} from "./infrastructure/database/models/Tournament.model";
import {
  TeamModel,
  NotificationModel,
  MatchModel,
} from "./infrastructure/database/models/Match.model";
import { PlayerModel } from "./infrastructure/database/models/Player.model";
import { AuctionPortalModel } from "./infrastructure/database/models/AuctionPortal.model";
import { UserModel } from "./infrastructure/database/models/User.model";
import { SubscriptionModel } from "./infrastructure/database/models/Subscription.model";
import { PricingConfigModel } from "./infrastructure/database/models/PricingConfig.model";
import { addUtcPeriodEnd, startOfUtcDay } from "./application/services/subscription.service";
import {
  authenticate,
  authorize,
} from "./interfaces/http/middlewares/auth.middleware";
import { checkSubscriptionActive, requireTournamentPortal } from "./interfaces/http/middlewares/subscription.middleware";
import {
  sendSuccess,
  sendCreated,
  sendPaginated,
  sendError,
} from "./utils/response";
import {
  MediaService,
  multerOptions,
} from "./infrastructure/media/cloudinary.service";
import { EmailService } from "./infrastructure/email/email.service";
import { AuthService } from "./application/services/auth.service";
import multer from "multer";

const upload = multer({
  storage: multer.memoryStorage(),
  ...multerOptions,
});

const createAssociationSchema = z
  .object({
    name: z.string().min(2).max(150).trim(),
    description: z.string().max(1000).trim().optional(),
    country: z.string().min(2).max(80).trim(),
    state: z.string().max(80).trim().optional(),
    city: z.string().max(80).trim().optional(),
    contactEmail: z.string().email(),
    contactPhone: z.string().max(30).trim().optional(),
    website: z.string().url().optional(),
  })
  .strict();

const updateAssociationSchema = createAssociationSchema.partial().strict();

const associationRouter = Router();
associationRouter.use(authenticate);

// Super admin: list all associations
associationRouter.get(
  "/",
  authorize("super_admin"),
  async (req: any, res, next) => {
    try {
      const { page, limit, skip } = clampPagination(
        req.query.page,
        req.query.limit,
      );
      const filter: any = { isDeleted: false };
      if (typeof req.query.search === "string" && req.query.search.trim()) {
        const safe = escapeRegex(req.query.search.trim());
        filter.$or = [
          { name: { $regex: safe, $options: "i" } },
          { country: { $regex: safe, $options: "i" } },
          { contactEmail: { $regex: safe, $options: "i" } },
        ];
      }
      const [associations, total] = await Promise.all([
        AssociationModel.find(filter)
          .populate("ownerId", "firstName lastName email")
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        AssociationModel.countDocuments(filter),
      ]);
      sendPaginated(res, associations, total, page, limit);
    } catch (err) {
      next(err);
    }
  },
);

// Super admin: directly onboard a new association (owner user + association + subscription)
const onboardAssociationSchema = z
  .object({
    firstName: z.string().min(1).max(80).trim(),
    lastName: z.string().max(80).trim().optional(),
    email: z.string().email(),
    password: z.string().min(8).max(128),
    associationName: z.string().min(2).max(150).trim(),
    country: z.string().min(2).max(80).trim(),
    city: z.string().max(80).trim().optional(),
    contactPhone: z.string().max(30).trim().optional(),
    portalType: z.enum(["tournament_only", "auction_only", "auction_tournament"]),
    subscriptionCycle: z.enum(["monthly", "yearly"]),
    subscriptionStartDate: z.string().min(1),
    subscriptionAmount: z.number().min(0).optional(),
    registrationFee: z.number().min(0).optional(),
    registrationPaymentRef: z.string().max(120).trim().optional(),
    markFirstPeriodPaid: z.boolean().optional(),
  })
  .strict();

associationRouter.post(
  "/onboard",
  authorize("super_admin"),
  async (req: any, res, next) => {
    let createdUser: any = null;
    let createdAssoc: any = null;
    let createdSub: any = null;
    try {
      const dto = onboardAssociationSchema.parse(req.body);
      const startDateRaw = new Date(dto.subscriptionStartDate);
      if (Number.isNaN(startDateRaw.getTime())) {
        sendError(res, "Invalid subscriptionStartDate", 400);
        return;
      }
      const emailLower = dto.email.toLowerCase().trim();
      const existing = await UserModel.findOne({ email: emailLower }).lean();
      if (existing) {
        sendError(res, "Email already registered", 409);
        return;
      }

      let subscriptionAmount = dto.subscriptionAmount;
      if (subscriptionAmount === undefined || subscriptionAmount === null) {
        const pricing = await PricingConfigModel.findOne({
          portalType: dto.portalType,
          cycle: dto.subscriptionCycle,
          isActive: true,
        }).lean();
        subscriptionAmount = pricing ? pricing.amount : 0;
      }

      const passwordHash = await bcrypt.hash(dto.password, 12);
      createdUser = await UserModel.create({
        email: emailLower,
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName || "",
        role: "association",
        phone: dto.contactPhone,
        isActive: true,
        isEmailVerified: true,
        refreshTokens: [],
      });

      const slug = `${dto.associationName
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "-")
        .replace(/-+/g, "-")}-${Date.now()}`;

      createdAssoc = await AssociationModel.create({
        ownerId: createdUser._id,
        name: dto.associationName,
        slug,
        country: dto.country,
        city: dto.city,
        contactEmail: emailLower,
        contactPhone: dto.contactPhone,
        isVerified: true,
        isActive: true,
        portalType: dto.portalType,
        registrationFee: dto.registrationFee,
        registrationPaymentRef: dto.registrationPaymentRef,
        onboardedBy: req.user.userId,
      });

      await UserModel.findByIdAndUpdate(createdUser._id, {
        associationId: createdAssoc._id,
      });

      const periodStart = startOfUtcDay(startDateRaw);
      const periodEnd = addUtcPeriodEnd(periodStart, dto.subscriptionCycle);
      const isPaid = Boolean(dto.markFirstPeriodPaid || dto.registrationPaymentRef);

      createdSub = await SubscriptionModel.create({
        associationId: createdAssoc._id,
        portalType: dto.portalType,
        cycle: dto.subscriptionCycle,
        status: "active",
        startDate: periodStart,
        periods: [
          {
            periodStart,
            periodEnd,
            amount: subscriptionAmount,
            paymentStatus: isPaid ? "paid" : "unpaid",
            ...(isPaid
              ? {
                  paymentDate: new Date(),
                  paymentReference: dto.registrationPaymentRef,
                  markedPaidBy: req.user.userId,
                }
              : {}),
          },
        ],
        createdBy: req.user.userId,
      });

      await AssociationModel.findByIdAndUpdate(createdAssoc._id, {
        subscriptionId: createdSub._id,
      });

      sendCreated(
        res,
        { association: createdAssoc, subscription: createdSub },
        "Association onboarded successfully",
      );
    } catch (err) {
      if (createdSub?._id) await SubscriptionModel.findByIdAndDelete(createdSub._id);
      if (createdAssoc?._id) await AssociationModel.findByIdAndDelete(createdAssoc._id);
      if (createdUser?._id) await UserModel.findByIdAndDelete(createdUser._id);
      next(err);
    }
  },
);

// Only super_admin may provision new associations directly
associationRouter.post(
  "/",
  authorize("super_admin"),
  async (req: any, res, next) => {
    try {
      const dto = createAssociationSchema.parse(req.body);
      const slug = `${dto.name
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "-")
        .replace(/-+/g, "-")}-${Date.now()}`;
      const ownerId =
        req.body.ownerId && isValidObjectId(req.body.ownerId)
          ? req.body.ownerId
          : req.user.userId;
      const assoc = await AssociationModel.create({
        ...dto,
        ownerId,
        slug,
        portalType: "tournament_only",
      });
      if (ownerId !== req.user.userId) {
        await UserModel.findByIdAndUpdate(ownerId, {
          associationId: assoc._id,
        });
      }
      sendCreated(res, assoc, "Association created");
    } catch (err) {
      next(err);
    }
  },
);

// Scoped manager list: association sees only its own managers (or super_admin sees all)
associationRouter.get(
  "/managers/list",
  authorize("association", "super_admin"),
  async (req: any, res, next) => {
    try {
      const filter: any = { role: "manager", isActive: true };
      if (req.user.role !== "super_admin") {
        if (!req.user.associationId) {
          sendSuccess(res, []);
          return;
        }
        filter.associationId = req.user.associationId;
      }
      const managers = await UserModel.find(filter)
        .select("firstName lastName email")
        .sort({ firstName: 1 })
        .lean();

      sendSuccess(res, managers);
    } catch (err) {
      next(err);
    }
  },
);

associationRouter.get(
  "/mine",
  authorize("association", "super_admin"),
  async (req: any, res, next) => {
    try {
      const filter: any = { isDeleted: false };
      if (req.user.role !== "super_admin") {
        filter.$or = [{ ownerId: req.user.userId }];
        if (req.user.associationId)
          filter.$or.push({ _id: req.user.associationId });
      }
      const assoc = await AssociationModel.findOne(filter).lean();
      sendSuccess(res, assoc);
    } catch (err) {
      next(err);
    }
  },
);

associationRouter.get("/:id", async (req: any, res, next) => {
  try {
    const id = assertObjectId(req.params.id, "association ID");
    const assoc = await AssociationModel.findOne({
      _id: id,
      isDeleted: false,
    }).lean();
    if (!assoc) {
      sendError(res, "Association not found", 404);
      return;
    }
    const isSuperAdmin = req.user.role === "super_admin";
    const isMember =
      req.user.associationId && req.user.associationId === assoc._id.toString();
    const isOwner = assoc.ownerId?.toString() === req.user.userId;
    if (!isSuperAdmin && !isMember && !isOwner) {
      sendError(res, "Access denied", 403);
      return;
    }
    sendSuccess(res, assoc);
  } catch (err) {
    next(err);
  }
});

associationRouter.patch(
  "/:id",
  authorize("association", "super_admin"),
  async (req: any, res, next) => {
    try {
      const id = assertObjectId(req.params.id, "association ID");
      const dto = updateAssociationSchema.parse(req.body);
      const filter: any = { _id: id, isDeleted: false };
      if (req.user.role !== "super_admin") {
        filter.ownerId = req.user.userId;
      }
      const assoc = await AssociationModel.findOneAndUpdate(
        filter,
        { $set: dto },
        { new: true, runValidators: true },
      );
      if (!assoc) {
        sendError(res, "Association not found", 404);
        return;
      }
      sendSuccess(res, assoc, "Updated");
    } catch (err) {
      next(err);
    }
  },
);

associationRouter.post(
  "/:id/logo",
  authorize("association", "super_admin"),
  upload.single("file"),
  async (req: any, res, next) => {
    try {
      const id = assertObjectId(req.params.id, "association ID");
      if (!req.file) {
        sendError(res, "No file", 400);
        return;
      }
      const filter: any = { _id: id, isDeleted: false };
      if (req.user.role !== "super_admin") filter.ownerId = req.user.userId;
      const assoc = await AssociationModel.findOne(filter).select("_id").lean();
      if (!assoc) {
        sendError(res, "Association not found or access denied", 404);
        return;
      }
      const result = await MediaService.uploadImage(
        req.file.buffer,
        "associations",
        {
          publicId: `assoc_logo_${id}`,
        },
      );
      await AssociationModel.findByIdAndUpdate(id, { logo: result.url });
      sendSuccess(res, { url: result.url });
    } catch (err) {
      next(err);
    }
  },
);

// ===================== Team Router =====================
const createTeamSchema = z
  .object({
    name: z.string().min(1).max(120).trim(),
    shortName: z.string().min(1).max(10).trim(),
    tournamentId: z.string().refine(isValidObjectId, "Invalid tournamentId"),
    primaryColor: z.string().max(20).optional(),
    secondaryColor: z.string().max(20).optional(),
    managerId: z
      .string()
      .refine(isValidObjectId, "Invalid managerId")
      .optional(),
    isNewManager: z.boolean().optional(),
    newManager: z
      .object({
        email: z.string().email(),
        firstName: z.string().min(1).max(80).trim(),
        lastName: z.string().max(80).trim().optional(),
        phone: z.string().max(30).trim().optional(),
      })
      .optional(),
    budget: z
      .object({
        initial: z.number().min(0).optional(),
      })
      .optional(),
  })
  .strict();

const updateTeamSchema = z
  .object({
    name: z.string().min(1).max(120).trim().optional(),
    shortName: z.string().min(1).max(10).trim().optional(),
    primaryColor: z.string().max(20).optional(),
    secondaryColor: z.string().max(20).optional(),
    captainId: z
      .string()
      .refine(isValidObjectId, "Invalid captainId")
      .nullable()
      .optional(),
  })
  .strict();

const teamRouter = Router();
teamRouter.use(authenticate, checkSubscriptionActive, requireTournamentPortal);

teamRouter.get("/tournament/:tournamentId", async (req: any, res, next) => {
  try {
    const tournamentId = assertObjectId(
      req.params.tournamentId,
      "tournament ID",
    );
    const tournament = await TournamentModel.findOne({
      _id: tournamentId,
      isDeleted: false,
    })
      .select("associationId")
      .lean();
    if (!tournament) {
      sendError(res, "Tournament not found", 404);
      return;
    }
    const isSuperAdmin = req.user.role === "super_admin";
    const sameAssoc =
      req.user.associationId &&
      tournament.associationId?.toString() === req.user.associationId;
    if (!isSuperAdmin && !sameAssoc) {
      sendError(res, "Access denied", 403);
      return;
    }
    const includeEmail =
      isSuperAdmin || (sameAssoc && req.user.role === "association");
    const teams = await TeamModel.find({ tournamentId, isDeleted: false })
      .populate(
        "managerId",
        includeEmail
          ? "firstName lastName avatar email"
          : "firstName lastName avatar",
      )
      .sort({ "stats.points": -1 })
      .lean();
    sendSuccess(res, teams);
  } catch (err) {
    next(err);
  }
});

teamRouter.get("/:id", async (req: any, res, next) => {
  try {
    const id = assertObjectId(req.params.id, "team ID");
    const team = await TeamModel.findOne({ _id: id, isDeleted: false })
      .populate(
        "players",
        "firstName lastName position photo jerseyNumber category basePrice soldPrice skills",
      )
      .populate("managerId", "firstName lastName avatar email")
      .populate("captainId", "firstName lastName")
      .lean();
    if (!team) {
      sendError(res, "Team not found", 404);
      return;
    }
    const isSuperAdmin = req.user.role === "super_admin";
    const sameAssoc =
      req.user.associationId &&
      team.associationId?.toString() === req.user.associationId;
    const isManager =
      team.managerId &&
      (team.managerId as any)._id?.toString() === req.user.userId;
    if (!isSuperAdmin && !sameAssoc && !isManager) {
      sendError(res, "Access denied", 403);
      return;
    }
    const result: any = { ...team };
    if (
      !isSuperAdmin &&
      !(sameAssoc && req.user.role === "association") &&
      !isManager &&
      result.managerId
    ) {
      delete result.managerId.email;
    }
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

teamRouter.post(
  "/",
  authorize("association", "super_admin", "manager"),
  async (req: any, res, next) => {
    try {
      const dto = createTeamSchema.parse(req.body);
      const tournament = await TournamentModel.findOne({
        _id: dto.tournamentId,
        isDeleted: false,
        ...(req.user.role !== "super_admin" && req.user.associationId
          ? { associationId: req.user.associationId }
          : {}),
      }).lean();
      if (!tournament) {
        sendError(res, "Tournament not found", 404);
        return;
      }

      const assocId = tournament.associationId;
      let managerId: string = req.user.userId;

      if (["association", "super_admin"].includes(req.user.role)) {
        if (dto.isNewManager && dto.newManager) {
          const emailLower = dto.newManager.email.toLowerCase();
          const existingUser = await UserModel.findOne({ email: emailLower });
          if (existingUser) {
            sendError(
              res,
              "A user account with this email already exists",
              400,
            );
            return;
          }
          const randomSecret = crypto.randomBytes(32).toString("hex");
          const passwordHash = await bcrypt.hash(randomSecret, 12);
          const newManagerUser = await UserModel.create({
            email: emailLower,
            passwordHash,
            role: "manager",
            firstName: dto.newManager.firstName,
            lastName: dto.newManager.lastName || "",
            phone: dto.newManager.phone,
            isActive: true,
            isEmailVerified: false,
            associationId: assocId,
          });
          managerId = newManagerUser._id.toString();
          AuthService.createPasswordSetupToken(managerId, 24)
            .then((tok) =>
              EmailService.sendPasswordSetupEmail(
                emailLower,
                dto.newManager!.firstName,
                tok,
              ),
            )
            .catch((e) =>
              logger.warn("Failed to send manager setup email:", e),
            );
        } else if (dto.managerId) {
          const existingMgr = await UserModel.findOne({
            _id: dto.managerId,
            role: "manager",
            isActive: true,
          }).lean();
          if (!existingMgr) {
            sendError(
              res,
              "Selected manager not found or not an active manager",
              400,
            );
            return;
          }
          if (
            existingMgr.associationId &&
            existingMgr.associationId.toString() !== assocId.toString()
          ) {
            sendError(res, "Manager belongs to a different association", 403);
            return;
          }
          managerId = existingMgr._id.toString();
        } else {
          sendError(
            res,
            "Please specify an existing manager or provide new manager details.",
            400,
          );
          return;
        }
      }

      // Enforce one team per manager per tournament
      const dupTeam = await TeamModel.findOne({
        tournamentId: tournament._id,
        managerId,
        isDeleted: false,
      }).lean();
      if (dupTeam) {
        sendError(
          res,
          "This manager already owns a team in this tournament",
          409,
        );
        return;
      }

      const activeTeamCount = await TeamModel.countDocuments({
        tournamentId: tournament._id,
        isDeleted: false,
      });
      if (tournament.maxTeams && activeTeamCount >= tournament.maxTeams) {
        sendError(res, "Tournament has reached maximum team capacity", 400);
        return;
      }

      const initialBudget = dto.budget?.initial ?? 0;
      const team = await TeamModel.create({
        name: dto.name,
        shortName: dto.shortName.toUpperCase(),
        tournamentId: tournament._id,
        associationId: assocId,
        managerId,
        primaryColor: dto.primaryColor || "#1e40af",
        secondaryColor: dto.secondaryColor || "#ffffff",
        budget: { initial: initialBudget, spent: 0, remaining: initialBudget },
        isConfirmed: req.user.role !== "manager",
      });

      await TournamentModel.findByIdAndUpdate(tournament._id, {
        registeredTeams: activeTeamCount + 1,
      });

      sendCreated(res, team, "Team created successfully");
    } catch (err) {
      next(err);
    }
  },
);

teamRouter.patch(
  "/:id",
  authorize("association", "super_admin", "manager"),
  async (req: any, res, next) => {
    try {
      const id = assertObjectId(req.params.id, "team ID");
      const dto = updateTeamSchema.parse(req.body);
      const filter: any = { _id: id, isDeleted: false };
      if (req.user.role === "manager") filter.managerId = req.user.userId;
      else if (req.user.role === "association")
        filter.associationId = req.user.associationId;

      const team = await TeamModel.findOneAndUpdate(
        filter,
        { $set: dto },
        { new: true, runValidators: true },
      );
      if (!team) {
        sendError(res, "Team not found", 404);
        return;
      }
      sendSuccess(res, team, "Team updated");
    } catch (err) {
      next(err);
    }
  },
);

teamRouter.post(
  "/:id/logo",
  authorize("association", "super_admin", "manager"),
  upload.single("file"),
  async (req: any, res, next) => {
    try {
      const id = assertObjectId(req.params.id, "team ID");
      if (!req.file) {
        sendError(res, "No file", 400);
        return;
      }
      const filter: any = { _id: id, isDeleted: false };
      if (req.user.role === "manager") filter.managerId = req.user.userId;
      else if (req.user.role === "association")
        filter.associationId = req.user.associationId;

      const existing = await TeamModel.findOne(filter).select("_id").lean();
      if (!existing) {
        sendError(res, "Team not found or access denied", 404);
        return;
      }
      const result = await MediaService.uploadTeamLogo(req.file.buffer, id);
      await TeamModel.findByIdAndUpdate(id, { logo: result.url });
      sendSuccess(res, { url: result.url });
    } catch (err) {
      next(err);
    }
  },
);

teamRouter.patch(
  "/:id/confirm",
  authorize("association", "super_admin"),
  async (req: any, res, next) => {
    try {
      const id = assertObjectId(req.params.id, "team ID");
      const filter: any = { _id: id, isDeleted: false };
      if (req.user.role !== "super_admin")
        filter.associationId = req.user.associationId;
      const team = await TeamModel.findOneAndUpdate(
        filter,
        { isConfirmed: true },
        { new: true },
      );
      if (!team) {
        sendError(res, "Team not found", 404);
        return;
      }
      sendSuccess(res, team, "Team confirmed");
    } catch (err) {
      next(err);
    }
  },
);

teamRouter.patch(
  "/tournament/:tournamentId/confirm-all",
  authorize("association", "super_admin"),
  async (req: any, res, next) => {
    try {
      const tournamentId = assertObjectId(
        req.params.tournamentId,
        "tournament ID",
      );
      const filter: any = { tournamentId, isDeleted: false };
      if (req.user.role !== "super_admin")
        filter.associationId = req.user.associationId;
      await TeamModel.updateMany(filter, { isConfirmed: true });
      sendSuccess(res, null, "All teams confirmed");
    } catch (err) {
      next(err);
    }
  },
);

// ===================== Notification Router =====================
const notificationRouter = Router();
notificationRouter.use(authenticate);

notificationRouter.get("/", async (req: any, res, next) => {
  try {
    const notifs = await NotificationModel.find({
      recipientId: req.user.userId,
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    sendSuccess(res, notifs);
  } catch (err) {
    next(err);
  }
});

notificationRouter.patch("/read-all", async (req: any, res, next) => {
  try {
    await NotificationModel.updateMany(
      { recipientId: req.user.userId, isRead: false },
      { isRead: true },
    );
    sendSuccess(res, null, "All marked as read");
  } catch (err) {
    next(err);
  }
});

notificationRouter.patch("/:id/read", async (req: any, res, next) => {
  try {
    const id = assertObjectId(req.params.id, "notification ID");
    await NotificationModel.findOneAndUpdate(
      { _id: id, recipientId: req.user.userId },
      { isRead: true },
    );
    sendSuccess(res, null, "Marked as read");
  } catch (err) {
    next(err);
  }
});

// ===================== User Management (Super Admin) =====================
const userRouter = Router();
userRouter.use(authenticate, authorize("super_admin"));

userRouter.get("/", async (req, res, next) => {
  try {
    const { page, limit, skip } = clampPagination(
      (req.query as any).page,
      (req.query as any).limit,
    );
    const filter: any = {};
    if (
      typeof (req.query as any).role === "string" &&
      (req.query as any).role
    ) {
      filter.role = (req.query as any).role;
    }
    if (
      typeof (req.query as any).search === "string" &&
      (req.query as any).search.trim()
    ) {
      const safe = escapeRegex((req.query as any).search.trim());
      filter.$or = [
        { firstName: { $regex: safe, $options: "i" } },
        { lastName: { $regex: safe, $options: "i" } },
        { email: { $regex: safe, $options: "i" } },
      ];
    }
    const [users, total] = await Promise.all([
      UserModel.find(filter)
        .select(
          "-passwordHash -refreshTokens -emailVerificationToken -passwordResetToken -passwordResetExpires",
        )
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      UserModel.countDocuments(filter),
    ]);
    sendPaginated(res, users, total, page, limit);
  } catch (err) {
    next(err);
  }
});

userRouter.patch("/:id/toggle", async (req: any, res, next) => {
  try {
    const id = assertObjectId(req.params.id, "user ID");
    if (id === req.user.userId) {
      sendError(res, "You cannot deactivate your own account", 400);
      return;
    }
    const user = await UserModel.findById(id);
    if (!user) {
      sendError(res, "User not found", 404);
      return;
    }
    user.isActive = !user.isActive;
    if (!user.isActive) user.refreshTokens = [];
    await user.save();
    sendSuccess(
      res,
      { isActive: user.isActive },
      `User ${user.isActive ? "activated" : "deactivated"}`,
    );
  } catch (err) {
    next(err);
  }
});

// ===================== Dashboard Routes =====================
const dashboardRouter = Router();
dashboardRouter.use(authenticate);

dashboardRouter.get(
  "/super-admin",
  authorize("super_admin"),
  async (_req, res, next) => {
    try {
      const [
        totalUsers,
        totalAssociations,
        totalTournaments,
        activeTournaments,
        totalPlayers,
        totalTeams,
      ] = await Promise.all([
        UserModel.countDocuments({ isActive: true }),
        AssociationModel.countDocuments({ isDeleted: false }),
        TournamentModel.countDocuments({ isDeleted: false }),
        TournamentModel.countDocuments({ status: "ongoing", isDeleted: false }),
        PlayerModel.countDocuments({ isDeleted: false }),
        TeamModel.countDocuments({ isDeleted: false }),
      ]);
      sendSuccess(res, {
        totalUsers,
        totalAssociations,
        totalTournaments,
        activeTournaments,
        totalPlayers,
        totalTeams,
      });
    } catch (err) {
      next(err);
    }
  },
);

dashboardRouter.get(
  "/association",
  authorize("association", "super_admin"),
  async (req: any, res, next) => {
    try {
      const assocId = req.user.associationId;
      if (!assocId) {
        sendSuccess(res, {
          portalType: "tournament_only",
          tournamentsTotal: 0,
          activeTournaments: 0,
          totalPlayers: 0,
          totalTeams: 0,
          auctionPortalsTotal: 0,
          activeAuctionPortals: 0,
          recentTournaments: [],
          recentAuctionPortals: [],
        });
        return;
      }

      const association = await AssociationModel.findById(assocId).lean();
      const portalType = (association as any)?.portalType || "tournament_only";

      const [
        tournamentsTotal,
        activeTournaments,
        totalPlayers,
        totalTeams,
        auctionPortalsTotal,
        activeAuctionPortals,
        recentTournaments,
        recentAuctionPortals,
      ] = await Promise.all([
        TournamentModel.countDocuments({
          associationId: assocId,
          isDeleted: false,
        }),
        TournamentModel.countDocuments({
          associationId: assocId,
          status: "ongoing",
          isDeleted: false,
        }),
        PlayerModel.countDocuments({
          associationId: assocId,
          isDeleted: false,
        }),
        TeamModel.countDocuments({ associationId: assocId, isDeleted: false }),
        AuctionPortalModel.countDocuments({
          associationId: assocId,
          isDeleted: false,
        }),
        AuctionPortalModel.countDocuments({
          associationId: assocId,
          status: "active",
          isDeleted: false,
        }),
        TournamentModel.find({ associationId: assocId, isDeleted: false })
          .sort({ createdAt: -1 })
          .limit(5)
          .lean(),
        AuctionPortalModel.find({ associationId: assocId, isDeleted: false })
          .sort({ createdAt: -1 })
          .limit(5)
          .lean(),
      ]);

      let resolvedTotalPlayers = totalPlayers;
      let resolvedTotalTeams = totalTeams;

      if (portalType === "auction_only" || portalType === "auction_tournament") {
        const [portalAgg] = await AuctionPortalModel.aggregate([
          {
            $match: {
              associationId: (association as any)?._id,
              isDeleted: false,
            },
          },
          {
            $project: {
              teamsCount: { $size: { $ifNull: ["$teams", []] } },
              approvedPlayersCount: {
                $size: {
                  $filter: {
                    input: { $ifNull: ["$players", []] },
                    as: "p",
                    cond: { $eq: ["$$p.registrationStatus", "approved"] },
                  },
                },
              },
            },
          },
          {
            $group: {
              _id: null,
              totalTeams: { $sum: "$teamsCount" },
              totalPlayers: { $sum: "$approvedPlayersCount" },
            },
          },
        ]);

        const portalTeams = portalAgg?.totalTeams ?? 0;
        const portalPlayers = portalAgg?.totalPlayers ?? 0;

        if (portalType === "auction_only") {
          resolvedTotalPlayers = portalPlayers;
          resolvedTotalTeams = portalTeams;
        } else {
          resolvedTotalPlayers = totalPlayers + portalPlayers;
          resolvedTotalTeams = totalTeams + portalTeams;
        }
      }

      sendSuccess(res, {
        portalType,
        tournamentsTotal,
        activeTournaments,
        totalPlayers: resolvedTotalPlayers,
        totalTeams: resolvedTotalTeams,
        auctionPortalsTotal,
        activeAuctionPortals,
        recentTournaments,
        recentAuctionPortals,
      });
    } catch (err) {
      next(err);
    }
  },
);

dashboardRouter.get(
  "/manager",
  authorize("manager"),
  async (req: any, res, next) => {
    try {
      const [teams, rawPortals] = await Promise.all([
        TeamModel.find({
          managerId: req.user.userId,
          isDeleted: false,
        })
          .populate({
            path: "tournamentId",
            match: { isDeleted: false },
            select: "name status slug format logo",
          })
          .lean(),
        AuctionPortalModel.find({
          isDeleted: false,
          "teams.managerId": req.user.userId,
        })
          .sort({ updatedAt: -1 })
          .lean(),
      ]);
      const activeTeams = teams.filter((t: any) => t.tournamentId);
      const auctionPortals = rawPortals.map((p: any) => {
        const myTeam = (p.teams || []).find(
          (t: any) => t.managerId?.toString() === req.user.userId,
        );
        const approvedPlayersCount = (p.players || []).filter(
          (pl: any) => pl.registrationStatus === "approved",
        ).length;
        return {
          _id: p._id,
          name: p.name,
          description: p.description,
          roomCode: p.roomCode,
          status: p.status,
          teamName: myTeam?.teamName || "",
          shortName: myTeam?.shortName || "",
          primaryColor: myTeam?.primaryColor || "#3b82f6",
          budget: myTeam?.initialBudget ?? myTeam?.budget ?? 0,
          remainingBudget: myTeam?.remainingBudget ?? myTeam?.budget ?? 0,
          amountSpent: myTeam?.amountSpent ?? 0,
          playersAcquired: myTeam?.playersAcquired ?? 0,
          approvedPlayersCount,
          teamsCount: (p.teams || []).length,
          convertedTournamentId: p.convertedTournamentId,
        };
      });
      const upcomingMatches =
        activeTeams.length === 0
          ? []
          : await MatchModel.find({
              isDeleted: false,
              $or: activeTeams.map((t) => ({
                $or: [{ homeTeamId: t._id }, { awayTeamId: t._id }],
              })),
              status: "scheduled",
              scheduledAt: { $gte: new Date() },
            })
              .sort({ scheduledAt: 1 })
              .limit(5)
              .populate("homeTeamId", "name shortName primaryColor")
              .populate("awayTeamId", "name shortName primaryColor")
              .lean();
      sendSuccess(res, { teams: activeTeams, upcomingMatches, auctionPortals });
    } catch (err) {
      next(err);
    }
  },
);

dashboardRouter.get(
  "/player",
  authorize("player"),
  async (req: any, res, next) => {
    try {
      const playerRecords = await PlayerModel.find({
        userId: req.user.userId,
        isDeleted: false,
      })
        .populate("tournamentId", "name status startDate")
        .populate("teamId", "name shortName primaryColor logo")
        .lean();
      sendSuccess(res, { playerRecords });
    } catch (err) {
      next(err);
    }
  },
);

dashboardRouter.get(
  "/scorer",
  authorize("scorer"),
  async (req: any, res, next) => {
    try {
      if (!req.user.associationId) {
        sendSuccess(res, {
          liveMatches: [],
          upcomingMatches: [],
          completedCount: 0,
        });
        return;
      }
      const baseFilter = {
        associationId: req.user.associationId,
        isDeleted: false,
      };
      const [liveMatches, upcomingMatches, completedCount] = await Promise.all([
        MatchModel.find({ ...baseFilter, status: "live" })
          .sort({ scheduledAt: 1 })
          .limit(10)
          .populate("homeTeamId", "name shortName primaryColor")
          .populate("awayTeamId", "name shortName primaryColor")
          .populate("tournamentId", "name slug")
          .lean(),
        MatchModel.find({ ...baseFilter, status: "scheduled" })
          .sort({ scheduledAt: 1 })
          .limit(10)
          .populate("homeTeamId", "name shortName primaryColor")
          .populate("awayTeamId", "name shortName primaryColor")
          .populate("tournamentId", "name slug")
          .lean(),
        MatchModel.countDocuments({ ...baseFilter, status: "completed" }),
      ]);
      sendSuccess(res, { liveMatches, upcomingMatches, completedCount });
    } catch (err) {
      next(err);
    }
  },
);

// ===================== Express App Setup =====================

const app = express();
const httpServer = http.createServer(app);

// Trust Render / reverse proxy headers for accurate client IP & rate limiting
app.set("trust proxy", 1);

const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.use(helmet({ crossOriginEmbedderPolicy: false }));
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow server-to-server / health checks / curl without Origin header
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, "");
      if (allowedOrigins.includes(normalized)) return callback(null, true);
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
  }),
);
app.use(compression());
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true, limit: "5mb" }));

if (process.env.NODE_ENV !== "test") {
  morgan.token("safe-url", (req: any) =>
    String(req.originalUrl || req.url || "")
      .replace(/(\/verify-email\/)[^/?#]+/i, "$1[REDACTED]")
      .replace(/([?&]token=)[^&#]+/i, "$1[REDACTED]"),
  );
  app.use(
    morgan(":method :safe-url :status", {
      stream: { write: (msg) => process.stdout.write(msg) },
    }),
  );
}

// Rate limiting
const globalLimiter = rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX) || 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests, please try again later.",
  },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many authentication attempts, please try again later.",
  },
});

const publicWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many submissions, please try again later.",
  },
});

app.use("/api/", globalLimiter);
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
app.use("/api/auth/forgot-password", authLimiter);
app.use("/api/auth/reset-password", authLimiter);
app.use("/api/auth/refresh", authLimiter);
app.use("/api/enquiries", (req, res, next) =>
  req.method === "POST" ? publicWriteLimiter(req, res, next) : next(),
);
app.use("/api/players/qr-register", publicWriteLimiter);
app.use("/api/auction-portals/qr-register", publicWriteLimiter);
app.use("/api/players/verify", publicWriteLimiter);

// Routes
app.use("/api/auth", authRouter);
app.use("/api/enquiries", enquiryRouter);
app.use("/api/pricing", pricingRouter);
app.use("/api/subscriptions", subscriptionRouter);
app.use("/api/admin", adminRouter);
app.use("/api/associations", associationRouter);
app.use("/api/tournaments", tournamentRouter);
app.use("/api/players", playerRouter);
app.use("/api/auctions", auctionRouter);
app.use("/api/fixtures", fixtureRouter);
app.use("/api/stats", statsRouter);
app.use("/api/teams", teamRouter);
app.use("/api/notifications", notificationRouter);
app.use("/api/users", userRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/auction-portals", auctionPortalRouter);

app.get("/health", (_req, res) => {
  res.json({
    status: "healthy",
    timestamp: new Date().toISOString(),
    version: "1.0.0",
  });
});

app.use(notFoundHandler);
app.use(errorHandler);

const PORT = Number(process.env.PORT) || 5000;

const bootstrap = async () => {
  try {
    await connectDatabase();
    await connectRedis();
    initSocketServer(httpServer);

    httpServer.listen(PORT, "0.0.0.0", () => {
      logger.info(`Football System API running on port ${PORT}`);
      logger.info("Socket.IO ready");
      logger.info(`Environment: ${process.env.NODE_ENV}`);
    });
  } catch (err) {
    logger.error("Bootstrap failed:", err);
    process.exit(1);
  }
};

bootstrap();

process.on("unhandledRejection", (err) => {
  logger.error("Unhandled Rejection:", err);
  process.exit(1);
});

process.on("uncaughtException", (err) => {
  logger.error("Uncaught Exception:", err);
  process.exit(1);
});

export { app, httpServer };
