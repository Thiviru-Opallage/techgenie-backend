// routes/messages.js
const express = require('express');
const router = express.Router();
const Message = require('../models/Message');
const { authRequired } = require('../middleware/auth');

// POST: send a new message (only sender can send)
router.post('/', authRequired, async (req, res) => {
  try {
    const { senderId, receiverId, message } = req.body;

    // ✅ Validate input
    if (!senderId || !receiverId || !message) {
      return res.status(400).json({ error: 'All fields are required.' });
    }

    // ✅ Sender must be the logged-in user
    if (req.user.sub !== senderId) {
      return res.status(403).json({ error: 'Cannot send as another user' });
    }

    // ✅ Save message with timestamp
    const newMessage = new Message({
      senderId,
      receiverId,
      message,
      timestamp: new Date(),
    });

    const saved = await newMessage.save();

    // ✅ Emit via Socket.IO to both participants
    const io = req.app.get('io');
    io.to(`user:${receiverId}`).emit('message:new', saved);
    io.to(`user:${senderId}`).emit('message:new', saved);

    res.status(201).json(saved);
  } catch (err) {
    console.error('Error sending message:', err);
    res.status(500).json({ error: 'Failed to send message.' });
  }
});

// GET: all messages between two users (only participants can read)
router.get('/:senderId/:receiverId', authRequired, async (req, res) => {
  try {
    const { senderId, receiverId } = req.params;
    const me = req.user.sub;

    // ✅ Only participants can fetch the conversation
    if (me !== senderId && me !== receiverId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const messages = await Message.find({
      $or: [
        { senderId, receiverId },
        { senderId: receiverId, receiverId: senderId },
      ],
    }).sort({ timestamp: 1 });

    res.json(messages);
  } catch (err) {
    console.error('Error fetching messages:', err);
    res.status(500).json({ error: 'Failed to fetch messages.' });
  }
});

module.exports = router;
