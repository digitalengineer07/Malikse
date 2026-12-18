import nodemailer from "nodemailer";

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
      ? "Verify Your Email Address"
      : type === "login"
        ? "Sign In to MalikSe"
        : type === "delete"
          ? "Confirm Account Deletion"
          : "Reset Your MalikSe Password";

  const description =
    type === "register"
      ? "Thank you for creating an account with MalikSe. Enter the 6-digit verification code below to verify your email address:"
      : type === "login"
        ? "Enter the 6-digit verification code below to sign in to your MalikSe account:"
        : type === "delete"
          ? "We received a request to permanently delete your MalikSe account. Enter the 6-digit verification code below to confirm ownership:"
          : "We received a request to reset your password on MalikSe. Enter the 6-digit code below to proceed:";

  const senderUser = process.env.SMTP_USER?.trim() || process.env.EMAIL_USER?.trim() || "noreply@malikse.devoxa.in";
  const fromHeader =
    process.env.SMTP_FROM?.trim() ||
    process.env.EMAIL_FROM?.trim() ||
    `"MalikSe" <${senderUser}>`;

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F7F4EC; font-family: 'Manrope', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #14263E;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F7F4EC; padding: 36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 480px; background-color: #FFFFFF; border-radius: 20px; border: 1px solid #E5E0D4; overflow: hidden;">
          <!-- Header -->
          <tr>
            <td style="background-color: #14263E; padding: 26px 32px; text-align: center; border-bottom: 3px solid #FCC61C;">
              <h1 style="margin: 0; font-family: Georgia, 'Times New Roman', serif; color: #FFFFFF; font-size: 28px; font-weight: 700; letter-spacing: -0.3px;">MalikSe<span style="color: #FCC61C;">.</span></h1>
              <p style="margin: 6px 0 0 0; color: rgba(255, 255, 255, 0.72); font-size: 12px; font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase;">Verified Property Marketplace</p>
            </td>
          </tr>

          <!-- Content Body -->
          <tr>
            <td style="padding: 32px 30px;">
              <h2 style="margin: 0 0 10px 0; font-family: Georgia, 'Times New Roman', serif; color: #14263E; font-size: 22px; font-weight: 700; line-height: 28px;">${title}</h2>
              <p style="margin: 0 0 24px 0; color: #526174; font-size: 14.5px; line-height: 22px;">${description}</p>

              <!-- OTP Code Display -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F7F4EC; border: 1px solid #E5E0D4; border-radius: 16px; margin: 0 0 24px 0;">
                <tr>
                  <td style="padding: 24px 16px; text-align: center;">
                    <span style="font-family: 'Courier New', Courier, monospace; font-size: 34px; font-weight: 800; letter-spacing: 10px; color: #14263E; display: inline-block; padding-left: 10px;">${cleanCode}</span>
                    <div style="margin-top: 12px;">
                      <span style="display: inline-block; background-color: #FFF1C0; color: #14263E; border: 1px solid rgba(252, 198, 28, 0.55); border-radius: 999px; padding: 4px 12px; font-size: 11.5px; font-weight: 700;">Expires in 2 minutes</span>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Security Notice -->
              <p style="margin: 0 0 8px 0; color: #14263E; font-size: 13px; font-weight: 600; line-height: 19px;">
                Never share this code with anyone.
              </p>
              <p style="margin: 0; color: #64748B; font-size: 12.5px; line-height: 18px;">
                If you didn&apos;t request this code, you can safely ignore this email. Need help? Contact <a href="mailto:support@malikse.com" style="color: #14263E; font-weight: 700; text-decoration: underline;">support@malikse.com</a>.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #FBF9F4; border-top: 1px solid #ECE7DC; padding: 18px 28px; text-align: center;">
              <p style="margin: 0; color: #64748B; font-size: 11.5px;">&copy; ${new Date().getFullYear()} MalikSe &middot; Private Real Estate Marketplace</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();

  const text = `${title}\n\n${description}\n\nYour 6-Digit Code: ${cleanCode}\n\nThis code expires in 2 minutes. Do not share this code with anyone.\n\nMalikSe Team`;

  const transporter = getMailTransporter();

  try {
    const info = await transporter.sendMail({
      from: fromHeader,
      to: cleanEmail,
      subject,
      text,
      html,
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
  metadata?: { time?: string; ip?: string; userAgent?: string }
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

  const subject = "Security Alert: Your MalikSe password was successfully changed";
  const title = "Password Changed Successfully";
  const formattedTime = metadata?.time || new Date().toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });

  const displayName = userName?.trim() || "MalikSe User";
  const senderUser = process.env.SMTP_USER?.trim() || process.env.EMAIL_USER?.trim() || "noreply@malikse.devoxa.in";
  const fromHeader =
    process.env.SMTP_FROM?.trim() ||
    process.env.EMAIL_FROM?.trim() ||
    `"MalikSe Security" <${senderUser}>`;

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F7F4EC; font-family: 'Manrope', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #14263E;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F7F4EC; padding: 36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 500px; background-color: #FFFFFF; border-radius: 20px; border: 1px solid #E5E0D4; overflow: hidden;">
          <!-- Header Banner -->
          <tr>
            <td style="background-color: #14263E; padding: 26px 32px; text-align: center; border-bottom: 3px solid #FCC61C;">
              <h1 style="margin: 0; font-family: Georgia, 'Times New Roman', serif; color: #FFFFFF; font-size: 28px; font-weight: 700; letter-spacing: -0.3px;">MalikSe<span style="color: #FCC61C;">.</span></h1>
              <p style="margin: 6px 0 0 0; color: rgba(255, 255, 255, 0.72); font-size: 12px; font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase;">Account Security Notice</p>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 32px 30px;">
              <span style="display: inline-block; background-color: #FFF1C0; color: #14263E; border: 1px solid rgba(252, 198, 28, 0.55); border-radius: 999px; padding: 4px 12px; font-size: 11.5px; font-weight: 700; margin-bottom: 14px;">Password Updated</span>
              <h2 style="margin: 0 0 12px 0; font-family: Georgia, 'Times New Roman', serif; color: #14263E; font-size: 22px; font-weight: 700; line-height: 28px;">Password Changed Successfully</h2>
              <p style="margin: 0 0 14px 0; color: #526174; font-size: 14.5px; line-height: 22px;">
                Hello <strong style="color: #14263E;">${displayName}</strong>,
              </p>
              <p style="margin: 0 0 22px 0; color: #526174; font-size: 14.5px; line-height: 22px;">
                Your MalikSe account password for <strong style="color: #14263E;">${cleanEmail}</strong> was updated. Older sessions on other devices have been signed out.
              </p>

              <!-- Activity Details Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F7F4EC; border: 1px solid #E5E0D4; border-radius: 14px; margin-bottom: 22px; overflow: hidden;">
                <tr>
                  <td style="padding: 12px 16px; border-bottom: 1px solid #E5E0D4; font-size: 12.5px; font-weight: 600; color: #64748B; width: 38%;">Action</td>
                  <td style="padding: 12px 16px; border-bottom: 1px solid #E5E0D4; font-size: 13.5px; font-weight: 700; color: #14263E;">Password Change</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; border-bottom: 1px solid #E5E0D4; font-size: 12.5px; font-weight: 600; color: #64748B;">Date &amp; Time</td>
                  <td style="padding: 12px 16px; border-bottom: 1px solid #E5E0D4; font-size: 13.5px; font-weight: 600; color: #14263E;">${formattedTime} IST</td>
                </tr>
                <tr>
                  <td style="padding: 12px 16px; font-size: 12.5px; font-weight: 600; color: #64748B;">Status</td>
                  <td style="padding: 12px 16px; font-size: 13.5px; font-weight: 700; color: #15803D;">Completed</td>
                </tr>
              </table>

              <p style="margin: 0; color: #64748B; font-size: 13px; line-height: 20px;">
                If you didn&apos;t make this change, reset your password right away or contact <a href="mailto:support@malikse.com" style="color: #14263E; font-weight: 700; text-decoration: underline;">support@malikse.com</a>.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #FBF9F4; border-top: 1px solid #ECE7DC; padding: 18px 28px; text-align: center;">
              <p style="margin: 0 0 4px 0; color: #526174; font-size: 12px; font-weight: 600;">
                MalikSe &middot; Verified Property Marketplace
              </p>
              <p style="margin: 0 0 8px 0; color: #94A3B8; font-size: 11px;">
                4th Floor, Om Ganga Complex, Saguna Danapur Station Road, Patna 801503
              </p>
              <p style="margin: 0; color: #94A3B8; font-size: 11px;">
                © ${new Date().getFullYear()} MalikSe (Devoxa Technologies). All rights reserved.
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

  const text = `Security Alert: Your MalikSe password was successfully changed\n\nHello ${displayName},\n\nThis email confirms that your MalikSe account password (${cleanEmail}) was successfully updated on ${formattedTime} IST.\n\nIf you made this change, no further action is required.\n\nIF YOU DID NOT MAKE THIS CHANGE:\nPlease immediately reset your password or contact our security team at support@malikse.com.\n\n— The MalikSe Security Team`;

  const transporter = getMailTransporter();

  try {
    const info = await transporter.sendMail({
      from: fromHeader,
      to: cleanEmail,
      subject,
      text,
      html,
    });
    console.log("[Mailer] Password change confirmation email dispatched to", cleanEmail);
    return { success: true, messageId: info.messageId };
  } catch (error: any) {
    console.error("[Mailer] Password change confirmation email delivery failed:", error?.message || error);
    return { success: false };
  }
}
