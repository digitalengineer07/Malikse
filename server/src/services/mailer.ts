import fs from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";

const LOGO_CID = "malikse-logo@malikse.com";

function getBrandLogoAttachment(): { filename: string; path: string; cid: string; contentType: string; contentDisposition: "inline" } | null {
  const candidates = [
    path.resolve(__dirname, "../../assets/malikse-logo.png"),
    path.resolve(process.cwd(), "assets/malikse-logo.png"),
    path.resolve(process.cwd(), "../website/assets/images/malikse-logo.png"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return {
        filename: "malikse-logo.png",
        path: candidate,
        cid: LOGO_CID,
        contentType: "image/png",
        contentDisposition: "inline",
      };
    }
  }
  return null;
}

export function isSmtpConfigured(): boolean {
  const user = process.env.SMTP_USER?.trim() || process.env.EMAIL_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim() || process.env.EMAIL_PASS?.trim() || process.env.SMTP_PASSWORD?.trim();
  return Boolean(user && pass);
}

function getMailTransporter() {
  const host = process.env.SMTP_HOST?.trim() || "smtp.hostinger.com";
  const port = Number(process.env.SMTP_PORT?.trim() || 465);
  const user = process.env.SMTP_USER?.trim() || process.env.EMAIL_USER?.trim() || "";
  const pass = process.env.SMTP_PASS?.trim() || process.env.EMAIL_PASS?.trim() || process.env.SMTP_PASSWORD?.trim() || "";
  const secure = process.env.SMTP_SECURE !== undefined ? process.env.SMTP_SECURE === "true" : port === 465;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderBrandEmailShell(options: {
  pageTitle: string;
  preheader: string;
  hasLogo: boolean;
  maxWidth?: number;
  bodyHtml: string;
  cardFooterHtml?: string;
}): string {
  const year = new Date().getFullYear();
  const maxWidth = options.maxWidth ?? 520;
  // Non-breaking filler prevents Gmail/Outlook from pulling body or footer text into the inbox preview line.
  const preheaderSpacer = "&nbsp;&zwnj;".repeat(48);

  const logoMarkHtml = options.hasLogo
    ? `<td valign="middle" style="padding-right: 12px;">
                          <img src="cid:${LOGO_CID}" width="38" height="38" alt="MalikSe" style="display: block; width: 38px; height: 38px; border-radius: 10px; border: 0; outline: none; text-decoration: none;" />
                        </td>`
    : `<td align="center" valign="middle" width="38" height="38" style="background-color: #FCC61C; border-radius: 10px; font-family: Georgia, 'Times New Roman', serif; font-size: 21px; font-weight: 700; color: #14263E; line-height: 38px; text-align: center;">
                          M
                        </td>
                        <td width="12" style="font-size: 0; line-height: 0;">&nbsp;</td>`;

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>${escapeHtml(options.pageTitle)}</title>
  <style>
    @media only screen and (max-width: 520px) {
      .ms-outer { padding: 20px 10px !important; }
      .ms-header { padding: 22px 20px !important; }
      .ms-body { padding: 28px 20px 24px !important; }
      .ms-card-footer { padding: 16px 20px !important; }
      .ms-otp-code { font-size: 28px !important; letter-spacing: 7px !important; padding-left: 7px !important; }
      .ms-heading { font-size: 22px !important; line-height: 28px !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #F7F4EC; font-family: 'Manrope', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #14263E; -webkit-font-smoothing: antialiased;">
  <!-- Hidden Inbox Preheader -->
  <div style="display: none; font-size: 1px; line-height: 1px; max-height: 0; max-width: 0; opacity: 0; overflow: hidden; mso-hide: all;">
    ${escapeHtml(options.preheader)}${preheaderSpacer}
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #F7F4EC; border-collapse: collapse;">
    <tr>
      <td class="ms-outer" align="center" style="padding: 38px 16px 40px;">
        <!-- Main Card -->
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: ${maxWidth}px; background-color: #FFFFFF; border-radius: 22px; border: 1px solid #E7E1D4; overflow: hidden; box-shadow: 0 14px 36px rgba(20, 38, 62, 0.07);">
          <!-- Deep Navy Header with Brand Logo -->
          <tr>
            <td class="ms-header" align="center" style="background-color: #14263E; padding: 24px 30px; border-bottom: 3px solid #FCC61C;">
              <a href="https://malikse.com" style="text-decoration: none; display: inline-block;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="border-collapse: collapse;">
                  <tr>
                    ${logoMarkHtml}
                    <td valign="middle" style="font-family: Georgia, 'Times New Roman', serif; font-size: 26px; font-weight: 700; letter-spacing: -0.3px; color: #FFFFFF; line-height: 30px;">
                      MalikSe<span style="color: #FCC61C;">.</span>
                    </td>
                  </tr>
                </table>
              </a>
            </td>
          </tr>

          <!-- Main Card Body -->
          <tr>
            <td class="ms-body" style="padding: 34px 32px 28px; background-color: #FFFFFF;">
              ${options.bodyHtml}
            </td>
          </tr>

          ${options.cardFooterHtml ? `
          <!-- Card Utility Strip -->
          <tr>
            <td class="ms-card-footer" style="background-color: #FBF9F4; border-top: 1px solid #EFEBE2; padding: 17px 32px;">
              ${options.cardFooterHtml}
            </td>
          </tr>` : ""}
        </table>

        <!-- Floating Footer on Cream Canvas -->
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: ${maxWidth}px; border-collapse: collapse;">
          <tr>
            <td align="center" style="padding: 22px 16px 0;">
              <p style="margin: 0 0 10px; font-size: 12px; line-height: 18px; color: #526174;">
                <a href="https://malikse.com" style="color: #14263E; font-weight: 600; text-decoration: none;">malikse.com</a>
                <span style="color: #C7BFA9; padding: 0 7px;">&middot;</span>
                <a href="https://malikse.com/support" style="color: #526174; text-decoration: none;">Help &amp; Support</a>
                <span style="color: #C7BFA9; padding: 0 7px;">&middot;</span>
                <a href="https://malikse.com/privacy-policy" style="color: #526174; text-decoration: none;">Privacy Policy</a>
                <span style="color: #C7BFA9; padding: 0 7px;">&middot;</span>
                <a href="https://malikse.com/terms-and-conditions" style="color: #526174; text-decoration: none;">Terms</a>
              </p>
              <p style="margin: 0 0 5px; font-size: 11.5px; line-height: 17px; color: #526174;">
                &copy; ${year} MalikSe &middot; Powered by AG Homes India
              </p>
              <p style="margin: 0; font-size: 10.5px; line-height: 16px; color: #94A0B0;">
                Private Real Estate Marketplace &middot; Automated message, please do not reply.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}

export async function sendEmailOtp(
  to: string,
  code: string,
  type: "register" | "forgot" | "delete" | "login" = "register"
): Promise<{ success: boolean; messageId?: string }> {
  const cleanEmail = to.trim().toLowerCase();
  const cleanCode = code.replace(/\D/g, "").slice(0, 6);

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw Object.assign(new Error("Invalid email address"), { status: 400 });
  }

  const configured = isSmtpConfigured();
  if (!configured) {
    console.warn("[Mailer] SMTP is not configured; OTP withheld from logs");
    if (process.env.NODE_ENV === "production" || !(process.env.ALLOW_DEV_OTP === "true" || (process.env.NODE_ENV === "test" && process.env.OTP_STUB_CODE))) {
      throw Object.assign(
        new Error("Email service is not configured on the server. Please set SMTP_USER and SMTP_PASS in server settings."),
        { status: 503 }
      );
    }
    return { success: true };
  }

  const subject =
    type === "register"
      ? `${cleanCode} is your MalikSe verification code`
      : type === "login"
        ? `${cleanCode} is your MalikSe sign-in code`
        : type === "delete"
          ? `${cleanCode} is your MalikSe account deletion verification code`
          : `${cleanCode} is your MalikSe password reset code`;

  const title =
    type === "register"
      ? "Verify your email address"
      : type === "login"
        ? "Sign in to MalikSe"
        : type === "delete"
          ? "Confirm account deletion"
          : "Reset your password";

  const description =
    type === "register"
      ? "Thank you for joining MalikSe. Enter the verification code below to confirm your email and activate your account. This code expires in 2 minutes."
      : type === "login"
        ? "We received a sign-in request for your account. Enter the verification code below to continue. This code expires in 2 minutes."
        : type === "delete"
          ? "We received a request to permanently delete your account. Enter the verification code below only if you want to proceed. This code expires in 2 minutes."
          : "We received a request to reset your password. Enter the verification code below to choose a new one. This code expires in 2 minutes.";

  const preheader =
    type === "login"
      ? `Your MalikSe verification code is ${cleanCode}. It expires in 2 minutes.`
      : `Your MalikSe verification code is ${cleanCode}. It expires in 2 minutes.`;

  const securityWarning =
    type === "delete"
      ? `
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #FFF9E8; border: 1px solid #F1DF9A; border-left: 3px solid #FCC61C; border-radius: 12px; margin: 0 0 22px;">
                <tr>
                  <td style="padding: 13px 16px;">
                    <p style="margin: 0 0 3px; font-size: 12.5px; font-weight: 700; color: #14263E;">Please verify before confirming</p>
                    <p style="margin: 0; font-size: 12.5px; line-height: 18px; color: #526174;">Once deleted, your profile and saved preferences are permanently removed and cannot be undone.</p>
                  </td>
                </tr>
              </table>`
      : "";

  const senderUser = process.env.SMTP_USER?.trim() || process.env.EMAIL_USER?.trim() || "noreply@malikse.devoxa.in";
  const fromHeader =
    process.env.SMTP_FROM?.trim() ||
    process.env.EMAIL_FROM?.trim() ||
    `"MalikSe" <${senderUser}>`;

  const logoAttachment = getBrandLogoAttachment();

  const bodyHtml = `
              <h1 class="ms-heading" style="margin: 0 0 12px; font-family: Georgia, 'Times New Roman', serif; font-size: 25px; line-height: 31px; font-weight: 700; color: #14263E;">${escapeHtml(title)}</h1>
              <p style="margin: 0 0 24px; font-size: 14.5px; line-height: 22px; color: #526174;">${description}</p>

              <!-- Highlighted OTP Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #FBF9F4; border: 1px solid #E7E1D4; border-top: 3px solid #FCC61C; border-radius: 16px; margin: 0 0 14px;">
                <tr>
                  <td align="center" style="padding: 26px 16px;">
                    <span class="ms-otp-code" style="font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', 'Courier New', Courier, monospace; font-size: 38px; line-height: 46px; font-weight: 800; letter-spacing: 12px; color: #14263E; display: inline-block; padding-left: 12px; white-space: nowrap;">${cleanCode}</span>
                  </td>
                </tr>
              </table>

              <p style="margin: 0 0 24px; text-align: center; font-size: 12px; line-height: 17px; color: #7C8797;">
                Tip: Double-tap or select the code to copy and paste it directly.
              </p>

              ${securityWarning}

              <!-- Security Tips Row -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-top: 1px solid #EFEBE2;">
                <tr>
                  <td style="padding-top: 18px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td width="28" valign="top" style="padding-top: 2px;">
                          <div style="width: 20px; height: 20px; border-radius: 999px; background-color: #14263E; color: #FCC61C; font-size: 11px; font-weight: 800; line-height: 20px; text-align: center;">!</div>
                        </td>
                        <td valign="top" style="padding-left: 8px;">
                          <p style="margin: 0 0 3px; font-size: 13px; font-weight: 700; color: #14263E;">Never share this code with anyone</p>
                          <p style="margin: 0; font-size: 12.5px; line-height: 19px; color: #64748B;">MalikSe staff will never call, SMS, or WhatsApp you asking for your one-time verification code.</p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>`;

  const cardFooterHtml = `
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td valign="middle" style="font-size: 12px; line-height: 18px; color: #64748B;">
                    Didn&apos;t request this? You can safely ignore this email.
                  </td>
                  <td align="right" valign="middle" style="padding-left: 12px; white-space: nowrap;">
                    <a href="mailto:support@malikse.com" style="font-size: 12px; font-weight: 700; color: #14263E; text-decoration: none; border-bottom: 1.5px solid #FCC61C; padding-bottom: 1px;">Get help &rarr;</a>
                  </td>
                </tr>
              </table>`;

  const html = renderBrandEmailShell({
    pageTitle: title,
    preheader,
    hasLogo: Boolean(logoAttachment),
    maxWidth: 500,
    bodyHtml,
    cardFooterHtml,
  });

  const text = `${title}\n\n${description}\n\nYour 6-Digit Code: ${cleanCode}\n\nNever share this code with anyone — MalikSe staff will never ask for it.\n\nIf you didn't request this, you can safely ignore this email. Need help? Contact support@malikse.com\n\n— MalikSe, Powered by AG Homes India (https://malikse.com)`;

  const transporter = getMailTransporter();

  try {
    const info = await transporter.sendMail({
      from: fromHeader,
      to: cleanEmail,
      subject,
      text,
      html,
      ...(logoAttachment ? { attachments: [logoAttachment] } : {}),
    });
    console.log("[Mailer] OTP dispatched");
    return { success: true, messageId: info.messageId };
  } catch (error: any) {
    console.error("[Mailer] OTP delivery failed", {
      code: error?.code,
      responseCode: error?.responseCode,
      command: error?.command,
    });
    throw Object.assign(
      new Error("Email OTP unavailable. Retry or contact support."),
      { status: 503 }
    );
  }
}

export async function sendPasswordChangeConfirmationEmail(
  to: string,
  userName?: string,
  metadata?: { time?: string; ip?: string; userAgent?: string; reason?: "changed" | "reset" }
): Promise<{ success: boolean; messageId?: string }> {
  const cleanEmail = to.trim().toLowerCase();

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { success: false };
  }

  const configured = isSmtpConfigured();
  if (!configured) {
    console.warn("[Mailer] SMTP is not configured; password change confirmation skipped");
    return { success: false };
  }

  const isReset = metadata?.reason === "reset";
  const subject = isReset
    ? "Security Alert: Your MalikSe password was reset"
    : "Security Alert: Your MalikSe password was successfully changed";
  const title = isReset ? "Your password was reset" : "Your password was changed";
  const pillLabel = isReset ? "Password Reset" : "Password Updated";
  const introText = isReset
    ? "This confirms that the password for your MalikSe account was reset using password recovery. For your protection, older sessions on other devices have been signed out."
    : "This confirms that the password for your MalikSe account was updated. For your protection, older sessions on other devices have been signed out.";
  const formattedTime = metadata?.time || new Date().toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });

  const displayName = userName?.trim() || "MalikSe User";
  const safeName = escapeHtml(displayName);
  const safeEmail = escapeHtml(cleanEmail);
  const safeTime = escapeHtml(formattedTime);
  const safeIp = metadata?.ip?.trim() ? escapeHtml(metadata.ip.trim()) : "";

  const senderUser = process.env.SMTP_USER?.trim() || process.env.EMAIL_USER?.trim() || "noreply@malikse.devoxa.in";
  const fromHeader =
    process.env.SMTP_FROM?.trim() ||
    process.env.EMAIL_FROM?.trim() ||
    `"MalikSe Security" <${senderUser}>`;

  const ipRow = safeIp
    ? `
                <tr>
                  <td style="padding: 12px 16px; border-bottom: 1px solid #EAE4D8; font-size: 12.5px; font-weight: 600; color: #64748B;">IP Address</td>
                  <td align="right" style="padding: 12px 16px; border-bottom: 1px solid #EAE4D8; font-family: 'SFMono-Regular', Consolas, 'Courier New', monospace; font-size: 12.5px; font-weight: 600; color: #14263E;">${safeIp}</td>
                </tr>`
    : "";

  const bodyHtml = `
              <span style="display: inline-block; background-color: #EDF7F1; color: #15803D; border: 1px solid #CBEAD7; border-radius: 999px; padding: 5px 12px; font-size: 11px; font-weight: 700; margin-bottom: 14px;">
                <span style="display: inline-block; width: 6px; height: 6px; border-radius: 999px; background-color: #15803D; margin-right: 6px; vertical-align: middle;"></span>${escapeHtml(pillLabel)}
              </span>
              <h1 class="ms-heading" style="margin: 0 0 12px; font-family: Georgia, 'Times New Roman', serif; font-size: 25px; line-height: 31px; font-weight: 700; color: #14263E;">${escapeHtml(title)}</h1>
              <p style="margin: 0 0 12px; font-size: 14.5px; line-height: 22px; color: #526174;">
                Hello <strong style="color: #14263E;">${safeName}</strong>,
              </p>
              <p style="margin: 0 0 22px; font-size: 14.5px; line-height: 22px; color: #526174;">
                ${escapeHtml(introText)}
              </p>

              <!-- Activity Details Card -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #FBF9F4; border: 1px solid #E7E1D4; border-radius: 14px; margin: 0 0 22px; overflow: hidden; border-collapse: separate;">
                <tr>
                  <td style="padding: 12px 16px; border-bottom: 1px solid #EAE4D8; font-size: 12.5px; font-weight: 600; color: #64748B; width: 34%;">Account</td>
                  <td align="right" style="padding: 12px 16px; border-bottom: 1px solid #EAE4D8; font-size: 13px; font-weight: 700; color: #14263E; word-break: break-all;">${safeEmail}</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; border-bottom: 1px solid #EAE4D8; font-size: 12.5px; font-weight: 600; color: #64748B;">Date &amp; Time</td>
                  <td align="right" style="padding: 12px 16px; border-bottom: 1px solid #EAE4D8; font-size: 13px; font-weight: 600; color: #14263E;">${safeTime} IST</td>
                </tr>${ipRow}
                <tr>
                  <td style="padding: 12px 16px; border-bottom: 1px solid #EAE4D8; font-size: 12.5px; font-weight: 600; color: #64748B;">Sessions</td>
                  <td align="right" style="padding: 12px 16px; border-bottom: 1px solid #EAE4D8; font-size: 13px; font-weight: 600; color: #14263E;">Other devices signed out</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; font-size: 12.5px; font-weight: 600; color: #64748B;">Status</td>
                  <td align="right" style="padding: 12px 16px; font-size: 13px; font-weight: 700; color: #15803D;">Completed</td>
                </tr>
              </table>

              <!-- Action Callout If Unauthorized -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #FFF9E8; border: 1px solid #F1DF9A; border-left: 3px solid #FCC61C; border-radius: 14px;">
                <tr>
                  <td style="padding: 16px 18px;">
                    <p style="margin: 0 0 5px; font-size: 13.5px; font-weight: 700; color: #14263E;">Didn&apos;t make this change?</p>
                    <p style="margin: 0 0 14px; font-size: 12.5px; line-height: 19px; color: #526174;">
                      Reset your password immediately and let our team know so we can secure your account.
                    </p>
                    <a href="https://malikse.com/login" style="display: inline-block; background-color: #14263E; color: #FFFFFF; font-size: 12.5px; font-weight: 700; text-decoration: none; padding: 9px 18px; border-radius: 999px;">Secure my account &rarr;</a>
                  </td>
                </tr>
              </table>`;

  const cardFooterHtml = `
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td valign="middle" style="font-size: 12px; line-height: 18px; color: #64748B;">
                    If you made this change, no further action is needed.
                  </td>
                  <td align="right" valign="middle" style="padding-left: 12px; white-space: nowrap;">
                    <a href="mailto:support@malikse.com" style="font-size: 12px; font-weight: 700; color: #14263E; text-decoration: none; border-bottom: 1.5px solid #FCC61C; padding-bottom: 1px;">support@malikse.com</a>
                  </td>
                </tr>
              </table>`;

  const logoAttachment = getBrandLogoAttachment();

  const html = renderBrandEmailShell({
    pageTitle: title,
    preheader: isReset
      ? `Your MalikSe password was reset on ${formattedTime} IST. Older sessions were signed out.`
      : `Your MalikSe password was updated on ${formattedTime} IST. Older sessions were signed out.`,
    hasLogo: Boolean(logoAttachment),
    maxWidth: 520,
    bodyHtml,
    cardFooterHtml,
  });

  const text = `${subject}\n\nHello ${displayName},\n\n${introText}\n\nDate & Time: ${formattedTime} IST\nAccount: ${cleanEmail}\n\nIf you made this change, no further action is required.\n\nIF YOU DID NOT MAKE THIS CHANGE:\nPlease immediately reset your password or contact our security team at support@malikse.com.\n\n— MalikSe, Powered by AG Homes India`;

  const transporter = getMailTransporter();

  try {
    const info = await transporter.sendMail({
      from: fromHeader,
      to: cleanEmail,
      subject,
      text,
      html,
      ...(logoAttachment ? { attachments: [logoAttachment] } : {}),
    });
    console.log("[Mailer] Password change confirmation email dispatched to", cleanEmail);
    return { success: true, messageId: info.messageId };
  } catch (error: any) {
    console.error("[Mailer] Password change confirmation email delivery failed:", error?.message || error);
    return { success: false };
  }
}
