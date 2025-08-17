// services/notifications.js
const nodemailer = require('nodemailer');
const twilio = require('twilio');
const User = require('../models/User');

const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST,
  port: Number(process.env.EMAIL_PORT || 587),
  secure: false,
  auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS }
});
const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

async function sendProgressEmail(customerId, booking) {
  const user = await User.findById(customerId);
  if (!user?.email) return;
  await transporter.sendMail({
    from: process.env.EMAIL_USER,
    to: user.email,
    subject: `Booking ${booking._id} update: ${booking.status}`,
    text: `Your repair is now "${booking.status}". Progress: ${booking?.progress?.percent ?? 0}% - ${booking?.progress?.label ?? ''}`
  });
}

async function sendProgressSMS(customerId, booking) {
  const user = await User.findById(customerId);
  if (!user?.phone || !process.env.TWILIO_PHONE_NUMBER) return;
  await twilioClient.messages.create({
    from: process.env.TWILIO_PHONE_NUMBER,
    to: user.phone,
    body: `Booking ${booking._id}: ${booking.status}. Progress ${booking?.progress?.percent ?? 0}%`
  });
}

module.exports = { sendProgressEmail, sendProgressSMS };
