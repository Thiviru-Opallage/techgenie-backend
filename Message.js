const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  senderId: String,
  receiverId: String,
  shopId: String,        // Tie message to a specific shop
  serviceName: String,   // Tie message to a specific service
  message: String,
  imageUrl: String,      // optional image
  timestamp: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Message', messageSchema);
