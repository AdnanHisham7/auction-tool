import QRCode from 'qrcode';
import { MediaService } from '../media/cloudinary.service';

export class QRCodeService {
  static async generateTournamentQR(tournamentId: string, tournamentSlug: string): Promise<string> {
    const registrationUrl = `${process.env.FRONTEND_URL}/register/${tournamentSlug}`;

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
    const registrationUrl = `${process.env.FRONTEND_URL}/auction-register/${roomCode}`;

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

  static async generatePlayerRegistrationQR(playerId: string, registrationNumber: string): Promise<string> {
    const verifyUrl = `${process.env.FRONTEND_URL}/verify-player/${registrationNumber}`;
    return QRCode.toDataURL(verifyUrl, {
      width: 300,
      margin: 2,
      errorCorrectionLevel: 'H',
    });
  }
}
