// backend/routes/vendor.js
const express = require("express");
const router = express.Router();
const Booking = require("../models/Booking");
const { authRequired, requireApprovedVendor } = require("../middleware/auth");
const { sendProgressEmail, sendProgressSMS } = require("../utils/notifications");

// helper: parse and validate future datetime
function parseFutureDate(dt) {
  const d = new Date(dt);
  if (Number.isNaN(d.getTime())) return { ok: false, error: "Invalid datetime format." };
  const now = Date.now();
  if (d.getTime() <= now) return { ok: false, error: "Allocated time must be in the future." };
  return { ok: true, value: d };
}

// GET my bookings (as vendor)
router.get("/bookings", authRequired, requireApprovedVendor, async (req, res) => {
  const vendorId = req.user.sub;
  const bookings = await Booking.find({ vendorId }).sort({ createdAt: -1 })
    .populate('userId', 'name email')
    .populate('shopId', 'name');
  res.json(bookings);
});

// Update status/progress
router.put("/bookings/:id/status", authRequired, requireApprovedVendor, async (req, res) => {
  try {
    const { status, progress } = req.body;
    const vendorId = req.user.sub;

    const booking = await Booking.findOne({ _id: req.params.id, vendorId });
    if (!booking) return res.status(404).json({ error: "Booking not found" });

    if (status) {
      const allowed = ['Pending', 'Accepted', 'In Progress', 'Completed'];
      if (!allowed.includes(status)) {
        return res.status(400).json({ error: "Invalid status value." });
      }
      booking.status = status;
    }

    if (progress && (progress.label || typeof progress.percent === 'number')) {
      if (typeof progress.percent === 'number') {
        if (progress.percent < 0 || progress.percent > 100) {
          return res.status(400).json({ error: "Progress percent must be between 0 and 100." });
        }
        booking.progress.percent = progress.percent;
      }
      if (progress.label) booking.progress.label = progress.label;

      booking.progress.history.push({
        at: new Date(),
        percent: booking.progress.percent,
        label: booking.progress.label
      });
    }

    await booking.save();

    try {
      await sendProgressEmail(booking.userId, booking);
      await sendProgressSMS(booking.userId, booking);
    } catch (e) {
      console.error('Notification failed:', e.message);
    }

    const io = req.app.get("io");
    io.to(`user:${booking.userId}`).emit("bookingStatusUpdated", {
      bookingId: booking._id,
      status: booking.status,
      progress: booking.progress || null,
    });

    res.json({ message: "Status updated", booking });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to update status/progress." });
  }
});

// Allocate time (vendor) — with validation
router.put("/bookings/:id/allocate", authRequired, requireApprovedVendor, async (req, res) => {
  try {
    const { allocatedTime } = req.body;
    const vendorId = req.user.sub;

    if (!allocatedTime) return res.status(400).json({ error: "allocatedTime is required" });

    const parsed = parseFutureDate(allocatedTime);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const booking = await Booking.findOne({ _id: req.params.id, vendorId });
    if (!booking) return res.status(404).json({ error: "Booking not found" });

    booking.allocatedTime = parsed.value;
    booking.status = 'Accepted';
    await booking.save();

    const io = req.app.get("io");
    io.to(`user:${booking.userId}`).emit("bookingStatusUpdated", {
      bookingId: booking._id,
      status: booking.status,
      allocatedTime: booking.allocatedTime
    });

    res.json({ message: "Time allocated", booking });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to allocate time." });
  }
});

module.exports = router;
