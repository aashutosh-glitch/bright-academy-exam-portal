import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

let transporterPromise;

function getTransporter() {
  transporterPromise ||= import('nodemailer').then(({ default: nodemailer }) => nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: env.gmailUser, pass: env.gmailAppPassword.replace(/\s/g, '') },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000
  }));
  return transporterPromise;
}

export async function sendStudentVerificationCode(email, code) {
  if (!env.gmailUser || !env.gmailAppPassword) {
    throw new AppError(503, 'EMAIL_DELIVERY_UNAVAILABLE', 'Email verification is not configured. Try again later.');
  }

  try {
    const transporter = await getTransporter();
    await transporter.sendMail({
      from: `Bright Academy <${env.gmailUser}>`,
      to: email,
      subject: 'Verify your Bright Academy account',
      text: `Your Bright Academy verification code is ${code}. It expires in 10 minutes.`
    });
  } catch {
    throw new AppError(503, 'EMAIL_DELIVERY_UNAVAILABLE', 'Could not send the verification email. Try again shortly.');
  }
}
