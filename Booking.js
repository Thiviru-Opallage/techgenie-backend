// backend/models/Booking.js
const mongoose = require('mongoose');

const bookingProgressSchema = new mongoose.Schema({
  percent: { type: Number, min: 0, max: 100, default: 0 },
  label: { type: String, default: 'Pending' },
  history: [
    {
      at: { type: Date, default: Date.now },
      percent: Number,
      label: String,
    }
  ]
}, { _id: false });

const bookingSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },   // customer
  shopId: { type: mongoose.Schema.Types.ObjectId, ref: 'RepairShop', required: true },
  issue: { type: String, required: true },
  date: { type: Date, required: true }, // requested date by customer
  allocatedTime: { type: Date, default: null }, // set by vendor
  status: {
    type: String,
    enum: ['Pending', 'Accepted', 'In Progress', 'Completed'],
    default: 'Pending'
  },
  progress: { type: bookingProgressSchema, default: () => ({}) }
}, { timestamps: true });

bookingSchema.index({ vendorId: 1, createdAt: -1 });
bookingSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('Booking', bookingSchema);
