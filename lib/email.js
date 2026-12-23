import nodemailer from 'nodemailer';

function getSmtpConfig() {
  const missing = [];
  if (!process.env.SMTP_EMAIL) missing.push('SMTP_EMAIL');
  if (!process.env.SMTP_APP_PASSWORD) missing.push('SMTP_APP_PASSWORD');

  if (missing.length > 0) {
    const err = new Error(
      `Email verification is not configured on the server. Missing environment variable(s): ${missing.join(', ')}.`
    );
    err.statusCode = 503;
    throw err;
  }

  return {
    email: process.env.SMTP_EMAIL.trim(),
    appPassword: process.env.SMTP_APP_PASSWORD.replace(/\s+/g, ''),
  };
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildOtpEmailContent({ fullName, otpCode, expiryMinutes = 10 }) {
  const safeName = escapeHtml(fullName || 'there');
  const firstName = String(fullName || 'there').trim().split(/\s+/)[0];
  const safeFirstName = escapeHtml(firstName);

  const subject = `${otpCode} is your ONE-K verification code`;

  const text = [
    `Hi ${firstName},`,
    '',
    `Welcome to ONE-K (K One Clothing)!`,
    '',
    `Your 6-digit email verification code is: ${otpCode}`,
    '',
    `This code expires in ${expiryMinutes} minutes and can only be used once.`,
    '',
    `If you did not request this account, you can safely ignore this email.`,
    '',
    `— ONE-K (K One Clothing), Kurunegala, Sri Lanka`,
  ].join('\n');

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#faf9f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111110;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#faf9f6;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e6e1d7;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background-color:#111110;padding:28px 32px;text-align:center;">
                <div style="font-family:Georgia,'Times New Roman',serif;font-size:30px;font-weight:700;letter-spacing:0.22em;color:#ffffff;">ONE-K</div>
                <div style="margin-top:4px;font-size:10px;letter-spacing:0.28em;text-transform:uppercase;color:#f59e0b;">K One Clothing · Kurunegala</div>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <h1 style="margin:0 0 12px;font-size:22px;font-weight:600;color:#111110;">Verify your email address</h1>
                <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#66635e;">
                  Hi ${safeFirstName}, thanks for creating an account with ONE-K. Enter the 6-digit code below to finish setting up your account for ${safeName}.
                </p>
                <div style="margin:24px 0;padding:20px;border-radius:12px;background-color:#faf9f6;border:1px dashed #b45309;text-align:center;">
                  <div style="font-size:11px;font-weight:600;letter-spacing:0.2em;text-transform:uppercase;color:#b45309;margin-bottom:8px;">Verification Code</div>
                  <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:34px;font-weight:700;letter-spacing:0.28em;color:#111110;">${escapeHtml(otpCode)}</div>
                </div>
                <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#66635e;">
                  This code expires in <strong>${expiryMinutes} minutes</strong> and can only be used once. For your security, never share this code with anyone.
                </p>
                <p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#8a867f;">
                  If you didn't request a ONE-K account, you can safely ignore this email.
                </p>
              </td>
            </tr>
            <tr>
              <td style="background-color:#f2efe9;padding:18px 32px;text-align:center;font-size:11px;color:#66635e;">
                ONE-K (K One Clothing) · Curated in Bangkok · Kurunegala, Sri Lanka
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

export async function sendOtpEmail({ to, fullName, otpCode, expiryMinutes = 10 }) {
  const { email, appPassword } = getSmtpConfig();

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: email,
      pass: appPassword,
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });

  const { subject, text, html } = buildOtpEmailContent({ fullName, otpCode, expiryMinutes });

  await transporter.sendMail({
    from: `"ONE-K Clothing" <${email}>`,
    to,
    subject,
    text,
    html,
  });
}
