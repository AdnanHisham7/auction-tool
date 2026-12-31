import { v2 as cloudinary } from 'cloudinary';
import { logger } from '../../utils/logger';

const ensureConfigured = () => {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
};

export interface UploadResult {
  url: string;
  publicId: string;
  width: number;
  height: number;
  format: string;
  bytes: number;
}

export class MediaService {
  static async uploadImage(
    file: Buffer,
    folder: string,
    options: {
      transformation?: Array<{ width?: number; height?: number; crop?: string; quality?: string }>;
      publicId?: string;
    } = {}
  ): Promise<UploadResult> {
    ensureConfigured();
    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: `football-system/${folder}`,
          public_id: options.publicId,
          overwrite: true,
          transformation: options.transformation || [
            { width: 800, height: 800, crop: 'limit', quality: 'auto:good' },
          ],
          allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
        },
        (error, result) => {
          if (error) {
            logger.error('Cloudinary upload error:', error);
            reject(new Error('Image upload failed'));
            return;
          }
          resolve({
            url: result!.secure_url,
            publicId: result!.public_id,
            width: result!.width,
            height: result!.height,
            format: result!.format,
            bytes: result!.bytes,
          });
        }
      );
      uploadStream.end(file);
    });
  }

  static async uploadPlayerPhoto(file: Buffer, playerId: string): Promise<UploadResult> {
    return MediaService.uploadImage(file, 'players', {
      publicId: `player_${playerId}`,
      transformation: [{ width: 600, height: 800, crop: 'fill', quality: 'auto:good' }],
    });
  }

  static async uploadTournamentBanner(file: Buffer, tournamentId: string): Promise<UploadResult> {
    return MediaService.uploadImage(file, 'tournaments/banners', {
      publicId: `tournament_banner_${tournamentId}`,
      transformation: [{ width: 1200, height: 400, crop: 'fill', quality: 'auto:good' }],
    });
  }

  static async uploadTournamentLogo(file: Buffer, tournamentId: string): Promise<UploadResult> {
    return MediaService.uploadImage(file, 'tournaments/logos', {
      publicId: `tournament_logo_${tournamentId}`,
      transformation: [{ width: 400, height: 400, crop: 'fill', quality: 'auto:good' }],
    });
  }

  static async uploadTournamentTrophy(file: Buffer, tournamentId: string): Promise<UploadResult> {
    return MediaService.uploadImage(file, 'tournaments/trophies', {
      publicId: `tournament_trophy_${tournamentId}`,
      transformation: [{ width: 600, height: 800, crop: 'limit', quality: 'auto:good' }],
    });
  }

  static async uploadTeamLogo(file: Buffer, teamId: string): Promise<UploadResult> {
    return MediaService.uploadImage(file, 'teams', {
      publicId: `team_logo_${teamId}`,
      transformation: [{ width: 400, height: 400, crop: 'fill', quality: 'auto:good' }],
    });
  }

  static async uploadAvatar(file: Buffer, userId: string): Promise<UploadResult> {
    return MediaService.uploadImage(file, 'avatars', {
      publicId: `avatar_${userId}`,
      transformation: [{ width: 300, height: 300, crop: 'fill', quality: 'auto:good' }],
    });
  }

  static async deleteImage(publicId: string): Promise<void> {
    try {
      ensureConfigured();
      await cloudinary.uploader.destroy(publicId);
    } catch (error) {
      logger.error('Cloudinary delete error:', error);
    }
  }
}

export const multerOptions = {
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (_req: Express.Request, file: Express.Multer.File, cb: Function) => {
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, and WebP images are allowed'));
    }
  },
};
