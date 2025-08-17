const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bodyParser = require('body-parser');
require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken'); // for Socket.IO auth
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { searchProductsOnRapidAPI } = require('./controllers/productController');

const app = express();
const server = http.createServer(app);

// Initialize Socket.IO
const io = new Server(server, {
  cors: { origin: "*" },
});

// 🔑 Socket.IO authentication middleware
io.use((socket, next) => {
  const token = socket.handshake.auth?.token || null;
  if (!token) return next(new Error('No token'));
  try {
    const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET || 'dev_secret');
    socket.user = payload;
    return next();
  } catch {
    return next(new Error('Invalid token'));
  }
});

// 🔌 Socket.IO connection handling
io.on('connection', (socket) => {
  console.log(`New client connected: ${socket.id}, User: ${socket.user.sub}`);

  // Join the user's personal room
  socket.join(`user:${socket.user.sub}`);

  socket.on('joinRoom', (room) => {
    socket.join(room);
    console.log(`User ${socket.user.sub} joined room: ${room}`);
  });

  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id}, User: ${socket.user.sub}`);
  });
});


// Make io available in routes
app.set('io', io);

// Middleware
app.use(cors());
app.use(express.json());
app.use(bodyParser.json());

// MongoDB Connection
mongoose.connect(process.env.MONGODB_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
  .then(() => console.log("✅ MongoDB Connected"))
  .catch(err => console.error("❌ MongoDB Connection Error:", err));

// Load Gemini API Key
const apiKey = process.env.GEMINI_API_KEY;
const genAI = new GoogleGenerativeAI(apiKey);

// Routes
const repairShopRoutes = require('./routes/repairShops');
const bookingRoutes = require('./routes/bookings');
const usersRoutes = require('./routes/users'); 
const messageRoutes = require('./routes/messages');
const authRoutes = require('./routes/auth');
const productsRoutes = require('./routes/products');
const adminRoutes = require('./routes/admin');
const vendorRoutes = require('./routes/vendor');
const adminProductsRoutes = require('./routes/adminProducts');
const adminUsersRoutes = require('./routes/adminUsers');
const adminBookingsRoutes = require('./routes/adminBookings');

app.use('/api/repair-shops', repairShopRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/users', usersRoutes); 
app.use('/api/messages', messageRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/google-places', require('./routes/googlePlaces'));
app.use('/api/products', productsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/vendor', vendorRoutes);
app.use('/api/admin/products', adminProductsRoutes);
app.use('/api/admin/users', adminUsersRoutes);
app.use('/api/admin/bookings', adminBookingsRoutes);
app.use('/uploads', express.static('uploads'));

// Gemini Product Finder Endpoint
app.post('/api/product-finder', async (req, res) => {
  try {
    const { query } = req.body;
    if (!query) return res.status(400).json({ reply: 'Please provide a query.' });

    const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
    const prompt = `
      Return ONLY compact JSON (no code fences) with keys:
      - category (string)
      - features (array of strings)
      - priceRange (string like "LKR 100000-200000", "< LKR 150000", "> LKR 250000", or just a number)
      - useCase (string)
      User query: "${query}"
    `;

    const result = await model.generateContent(prompt);
    let generatedText = (result?.response?.text && result.response.text()) || '';
    generatedText = generatedText.replace(/^```json\s*|\s*```$/g, '').trim();

    let productInfo;
    try {
      productInfo = JSON.parse(generatedText);
      if (typeof productInfo.features === 'string') productInfo.features = [productInfo.features];
      if (!Array.isArray(productInfo.features)) productInfo.features = [];
    } catch (parseErr) {
      console.error('[ProductFinder] JSON parsing error. Raw:', generatedText);
      return res.status(500).json({ reply: 'Invalid response format from AI. Please try again.' });
    }

    // Normalize priceRange
    if (productInfo.priceRange) {
      const pr = String(productInfo.priceRange).trim();
      if (pr.includes('-')) {
        const [minStr, maxStr] = pr.split('-');
        productInfo.priceRangeLKR = {
          min: Number(minStr.replace(/[^\d]/g, '')) || 0,
          max: Number(maxStr.replace(/[^\d]/g, '')) || Infinity,
        };
      } else if (pr.startsWith('<')) {
        productInfo.priceRangeLKR = { min: 0, max: Number(pr.replace(/[^\d]/g, '')) || Infinity };
      } else if (pr.startsWith('>')) {
        productInfo.priceRangeLKR = { min: Number(pr.replace(/[^\d]/g, '')) || 0, max: Infinity };
      } else {
        productInfo.priceRangeLKR = { min: 0, max: Number(pr.replace(/[^\d]/g, '')) || Infinity };
      }
    } else {
      productInfo.priceRangeLKR = null;
    }

    const products = await searchProductsOnRapidAPI(productInfo);
    return res.json({ reply: products });

  } catch (err) {
    console.error('Error:', err.message);
    return res.status(500).json({ reply: 'Failed to process your request.' });
  }
});

// Start Server
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
