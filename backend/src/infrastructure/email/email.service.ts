import nodemailer, { Transporter } from 'nodemailer';
import { escapeHtml } from '../../utils/validation';

let cachedTransporter: Transporter | null = null;

const getTransporter = (): Transporter => {
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      pool: true,
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  return cachedTransporter;
};

const getFrontendUrl = () =>
  (process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')[0]
    .trim()
    .replace(/\/+$/, '');
const getFromAddress = () => process.env.SMTP_FROM || 'Noxphere <noreply@noxphere.com>';

const baseTemplate = (content: string) => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Noxphere</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; background: #0a0a0f; color: #e2e8f0; margin: 0; padding: 0; }
    .container { max-width: 600px; margin: 0 auto; padding: 40px 20px; }
    .header { background: linear-gradient(135deg, #00ff88 0%, #00b4d8 100%); padding: 30px; border-radius: 12px 12px 0 0; text-align: center; }
    .header h1 { color: #0a0a0f; margin: 0; font-size: 28px; font-weight: 900; letter-spacing: -1px; }
    .body { background: #111827; padding: 40px; border-radius: 0 0 12px 12px; }
    .body p { line-height: 1.7; color: #94a3b8; }
    .btn { display: inline-block; background: linear-gradient(135deg, #00ff88, #00b4d8); color: #0a0a0f; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: 800; font-size: 14px; letter-spacing: 0.5px; margin: 20px 0; }
    .footer { text-align: center; margin-top: 30px; color: #374151; font-size: 12px; }
    .divider { border: none; border-top: 1px solid #1f2937; margin: 25px 0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>NOXSPHERE</h1>
    </div>
    <div class="body">
      ${content}
    </div>
    <div class="footer">
      <p>© ${new Date().getFullYear()} Noxphere. All rights reserved.</p>
    </div>
  </div>
</body>
</html>
`;

export class EmailService {
  static async sendVerificationEmail(email: string, firstName: string, token: string): Promise<void> {
    const verifyUrl = `${getFrontendUrl()}/verify-email?token=${encodeURIComponent(token)}`;
    const transporter = getTransporter();

    await transporter.sendMail({
      from: getFromAddress(),
      to: email,
      subject: 'Verify Your Noxphere Account',
      html: baseTemplate(`
        <h2 style="color: #f1f5f9; margin-top: 0;">Welcome, ${escapeHtml(firstName)}!</h2>
        <p>You're almost ready to start managing tournaments and auctions on Noxphere. Please verify your email address to activate your account.</p>
        <a href="${verifyUrl}" class="btn">VERIFY EMAIL ADDRESS</a>
        <hr class="divider">
        <p style="font-size: 13px;">If you didn't create this account, you can safely ignore this email.</p>
        <p style="font-size: 13px;">Link expires in 24 hours.</p>
      `),
    });
  }

  static async sendPasswordResetEmail(email: string, firstName: string, token: string): Promise<void> {
    const resetUrl = `${getFrontendUrl()}/reset-password?token=${encodeURIComponent(token)}`;
    const transporter = getTransporter();

    await transporter.sendMail({
      from: getFromAddress(),
      to: email,
      subject: 'Reset Your Noxphere Password',
      html: baseTemplate(`
        <h2 style="color: #f1f5f9; margin-top: 0;">Password Reset</h2>
        <p>Hi ${escapeHtml(firstName)}, we received a request to reset your password. Click the button below to set a new password.</p>
        <a href="${resetUrl}" class="btn">RESET PASSWORD</a>
        <hr class="divider">
        <p style="font-size: 13px;">This link expires in 1 hour. If you didn't request a password reset, please ignore this email.</p>
      `),
    });
  }

  static async sendPasswordSetupEmail(email: string, firstName: string, token: string): Promise<void> {
    const setupUrl = `${getFrontendUrl()}/reset-password?token=${encodeURIComponent(token)}`;
    const transporter = getTransporter();

    await transporter.sendMail({
      from: getFromAddress(),
      to: email,
      subject: 'Welcome to Noxphere — Set Up Your Manager Account',
      html: baseTemplate(`
        <h2 style="color: #f1f5f9; margin-top: 0;">Welcome, ${escapeHtml(firstName)}!</h2>
        <p>Your manager account has been created on Noxphere.</p>
        <p><strong>Email:</strong> ${escapeHtml(email)}</p>
        <p>Click the button below to choose your password and sign in securely.</p>
        <a href="${setupUrl}" class="btn">SET UP PASSWORD</a>
        <hr class="divider">
        <p style="font-size: 13px;">This link expires in 24 hours. If it expires, use "Forgot Password" on the login page.</p>
      `),
    });
  }

  static async sendAuctionInviteEmail(
    email: string,
    firstName: string,
    auctionName: string,
    roomCode: string,
    startTime: Date
  ): Promise<void> {
    const auctionUrl = `${getFrontendUrl()}/app/auctions`;
    const transporter = getTransporter();

    await transporter.sendMail({
      from: getFromAddress(),
      to: email,
      subject: `Auction Invitation: ${escapeHtml(auctionName)}`,
      html: baseTemplate(`
        <h2 style="color: #f1f5f9; margin-top: 0;">You're Invited to an Auction!</h2>
        <p>Hi ${escapeHtml(firstName)}, you've been invited to participate in the <strong style="color: #00ff88;">${escapeHtml(auctionName)}</strong> player auction.</p>
        <p><strong>Start Time:</strong> ${escapeHtml(startTime.toLocaleString())}</p>
        <p><strong>Room Code:</strong> <span style="font-family: monospace; background: #1f2937; padding: 4px 10px; border-radius: 4px; font-size: 18px; color: #00ff88;">${escapeHtml(roomCode)}</span></p>
        <a href="${auctionUrl}" class="btn">JOIN AUCTION ROOM</a>
        <hr class="divider">
        <p style="font-size: 13px;">Make sure to join on time. Late joiners may miss early rounds.</p>
      `),
    });
  }

  static async sendTournamentRegistrationEmail(
    email: string,
    firstName: string,
    tournamentName: string,
    registrationNumber: string
  ): Promise<void> {
    const transporter = getTransporter();

    await transporter.sendMail({
      from: getFromAddress(),
      to: email,
      subject: `Registration Confirmed: ${escapeHtml(tournamentName)}`,
      html: baseTemplate(`
        <h2 style="color: #f1f5f9; margin-top: 0;">Registration Confirmed!</h2>
        <p>Hi ${escapeHtml(firstName)}, your registration for <strong style="color: #00ff88;">${escapeHtml(tournamentName)}</strong> has been received.</p>
        <p><strong>Registration Number:</strong> <span style="font-family: monospace; background: #1f2937; padding: 4px 10px; border-radius: 4px; color: #00ff88;">${escapeHtml(registrationNumber)}</span></p>
        <p>Keep this number safe — you'll need it for check-ins and auction identification.</p>
        <hr class="divider">
        <p style="font-size: 13px;">Log in to Noxphere to manage your profile and track tournament updates.</p>
      `),
    });
  }

  static async sendWelcomeManagerEmail(
    email: string,
    firstName: string,
    setupTokenOrTempPassword: string
  ): Promise<void> {
    // Redirects to safe password-setup link flow instead of emailing plaintext passwords
    await EmailService.sendPasswordSetupEmail(email, firstName, setupTokenOrTempPassword);
  }

  static async sendNewEnquiryNotification(enquiry: {
    name: string;
    email: string;
    phone?: string;
    organisation?: string;
    portalType: string;
    message: string;
  }): Promise<void> {
    const adminEmail = process.env.SUPER_ADMIN_EMAIL?.trim();
    if (!adminEmail) return;

    const portalLabels: Record<string, string> = {
      tournament: 'Tournament Portal',
      auction: 'Auction Portal',
      auction_tournament: 'Auction + Tournament',
    };
    const adminUrl = `${getFrontendUrl()}/app/enquiries`;
    const transporter = getTransporter();

    await transporter.sendMail({
      from: getFromAddress(),
      to: adminEmail,
      replyTo: enquiry.email,
      subject: `New Enquiry: ${enquiry.organisation || enquiry.name} (${portalLabels[enquiry.portalType] || enquiry.portalType})`,
      html: baseTemplate(`
        <h2 style="color: #f1f5f9; margin-top: 0;">New Platform Enquiry</h2>
        <p>A new enquiry has been submitted through the Get Started form.</p>
        <div style="background: #1f2937; border-radius: 10px; padding: 20px; margin: 20px 0; line-height: 1.8; color: #e2e8f0; font-size: 14px;">
          <div><strong style="color: #94a3b8;">Name:</strong> ${escapeHtml(enquiry.name)}</div>
          <div><strong style="color: #94a3b8;">Email:</strong> ${escapeHtml(enquiry.email)}</div>
          ${enquiry.phone ? `<div><strong style="color: #94a3b8;">Phone:</strong> ${escapeHtml(enquiry.phone)}</div>` : ''}
          ${enquiry.organisation ? `<div><strong style="color: #94a3b8;">Organisation:</strong> ${escapeHtml(enquiry.organisation)}</div>` : ''}
          <div><strong style="color: #94a3b8;">Portal Interest:</strong> <span style="color: #00ff88; font-weight: 700;">${escapeHtml(portalLabels[enquiry.portalType] || enquiry.portalType)}</span></div>
        </div>
        <div style="background: #0f172a; border-left: 3px solid #00ff88; padding: 14px 16px; border-radius: 6px; margin: 16px 0;">
          <p style="margin: 0; color: #e2e8f0; white-space: pre-wrap;">${escapeHtml(enquiry.message)}</p>
        </div>
        <a href="${adminUrl}" class="btn">VIEW IN ADMIN PORTAL</a>
        <hr class="divider">
        <p style="font-size: 12px;">Reply directly to this email to respond to ${escapeHtml(enquiry.name)}.</p>
      `),
    });
  }

  static async sendMatchResultNotification(
    emails: string[],
    matchInfo: {
      homeTeam: string;
      awayTeam: string;
      homeScore: number;
      awayScore: number;
      tournamentName: string;
    }
  ): Promise<void> {
    if (!emails.length) return;
    const transporter = getTransporter();
    const subject = `Match Result: ${matchInfo.homeTeam} ${matchInfo.homeScore}-${matchInfo.awayScore} ${matchInfo.awayTeam}`;

    await transporter.sendMail({
      from: getFromAddress(),
      to: getFromAddress(),
      bcc: emails,
      subject,
      html: baseTemplate(`
        <h2 style="color: #f1f5f9; margin-top: 0;">Match Result</h2>
        <p><strong style="color: #94a3b8;">${escapeHtml(matchInfo.tournamentName)}</strong></p>
        <div style="background: #1f2937; border-radius: 12px; padding: 30px; text-align: center; margin: 20px 0;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span style="font-size: 16px; font-weight: 700; color: #f1f5f9;">${escapeHtml(matchInfo.homeTeam)}</span>
            <span style="font-size: 40px; font-weight: 900; color: #00ff88; font-family: monospace;">${escapeHtml(matchInfo.homeScore)} - ${escapeHtml(matchInfo.awayScore)}</span>
            <span style="font-size: 16px; font-weight: 700; color: #f1f5f9;">${escapeHtml(matchInfo.awayTeam)}</span>
          </div>
        </div>
        <p style="text-align: center;">Log in to Noxphere to view match details, events, and updated standings.</p>
      `),
    });
  }
}
