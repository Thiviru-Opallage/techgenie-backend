// backend/routes/bookings.js
const express = require('express');
const router = express.Router();
const Booking = require('../models/Booking');
const User = require('../models/User'); 

// Create a new booking
router.post('/', async (req, res) => {
  try {
    const { userId, shopId, vendorId, issue, date } = req.body;

    if (!userId || !shopId || !vendorId || !issue || !date) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    // make sure vendor exists
    const vendor = await User.findOne({ _id: vendorId, role: "vendor", isVendorApproved: true });
    if (!vendor) {
      return res.status(404).json({ error: 'Vendor not found' });
    }

    const booking = new Booking({
      userId,
      shopId,
      vendorId,
      issue,
      date,
      status: 'Pending'
    });

    await booking.save();
    res.status(201).json(booking);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not create booking' });
  }
});

module.exports = router;
