import QRCode from 'qrcode';
import { MediaService } from '../media/cloudinary.service';

const getFrontendUrl = (): string => {
  const url = process.env.FRONTEND_URL;
  if (!url) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('FRONTEND_URL is not configured');
    }
    return 'http://localhost:5173';
  }
  return url.replace(/\/+$/, '');
};

export class QRCodeService {
  static async generateTournamentQR(tournamentId: string, tournamentSlug: string): Promise<string> {
    const registrationUrl = `${getFrontendUrl()}/register/${encodeURIComponent(tournamentSlug)}`;

    // Generate QR as PNG buffer
    const qrBuffer = await QRCode.toBuffer(registrationUrl, {
      type: 'png',
      width: 800,
      margin: 3,
      color: {
        dark: '#000000',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'H',
    });

    // Upload to cloudinary
    const result = await MediaService.uploadImage(qrBuffer, 'qrcodes', {
      publicId: `qr_tournament_${tournamentId}`,
    });

    return result.url;
  }

  static async generateQRDataUrl(data: string): Promise<string> {
    return QRCode.toDataURL(data, {
      type: 'image/png',
      width: 400,
      margin: 2,
      color: { dark: '#000000', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    });
  }

  static async generateAuctionQR(portalId: string, roomCode: string): Promise<string> {
    const registrationUrl = `${getFrontendUrl()}/auction-register/${encodeURIComponent(roomCode)}`;

    const qrBuffer = await QRCode.toBuffer(registrationUrl, {
      type: 'png',
      width: 800,
      margin: 3,
      color: { dark: '#000000', light: '#FFFFFF' },
      errorCorrectionLevel: 'H',
    });

    const result = await MediaService.uploadImage(qrBuffer, 'qrcodes', {
      publicId: `qr_auction_${portalId}`,
    });

    return result.url;
  }

  static async generatePlayerRegistrationQR(_playerId: string, registrationNumber: string): Promise<string> {
    const verifyUrl = `${getFrontendUrl()}/verify-player/${encodeURIComponent(registrationNumber)}`;
    return QRCode.toDataURL(verifyUrl, {
      width: 300,
      margin: 2,
      errorCorrectionLevel: 'H',
    });
  }
}
