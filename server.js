const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const session = require('express-session');
const passport = require('./auth');
const { Kafka } = require('kafkajs');
require('dotenv').config();
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

// Setup Kafka Producer
const kafka = new Kafka({
  clientId: 'location-tracker',
  brokers: [process.env.KAFKA_BROKER || 'localhost:9092'],
});
const producer = kafka.producer();

const sessionMiddleware = session({
  secret: process.env.SESSION_SECRET || 'secret',
  resave: false,
  saveUninitialized: false,
});

app.use(sessionMiddleware);
app.use(passport.initialize());
app.use(passport.session());

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

// Share session with Socket.io
io.use((socket, next) => {
  sessionMiddleware(socket.request, socket.request.res || {}, next);
});

// Authentication routes
app.get('/auth/google', passport.authenticate('google', { scope: ['profile', 'email'] }));

app.get(
  '/auth/google/callback',
  passport.authenticate('google', { failureRedirect: '/' }),
  (req, res) => {
    res.redirect('/');
  }
);

app.get('/api/user', (req, res) => {
  if (req.isAuthenticated()) {
    res.json({ authenticated: true, user: req.user });
  } else {
    res.json({ authenticated: false });
  }
});

app.get('/logout', (req, res) => {
  req.logout((err) => {
    if (err) return next(err);
    res.redirect('/');
  });
});

// Socket.io connection
io.on('connection', (socket) => {
  const session = socket.request.session;
  const passportUser = session.passport?.user;

  if (!passportUser) {
    console.log('Unauthenticated socket connected. Disconnecting.', socket.id);
    socket.disconnect(true);
    return;
  }

  console.log(`User connected: ${passportUser.displayName} (${socket.id})`);

  socket.on('send-location', async (data) => {
    // Validate data to prevent invalid/duplicate events
    if (!data.lat || !data.lng) {
      console.warn('Invalid location data from user', passportUser.id);
      return;
    }

    const locationEvent = {
      userId: passportUser.id,
      displayName: passportUser.displayName,
      photo: passportUser.photo,
      socketId: socket.id,
      lat: data.lat,
      lng: data.lng,
      timestamp: Date.now(),
    };

    try {
      // Publish to Kafka instead of broadcasting directly or writing to DB
      await producer.send({
        topic: 'location-updates',
        messages: [
          {
            key: String(passportUser.id), // Key by user ID to maintain ordering for the same user
            value: JSON.stringify(locationEvent),
          },
        ],
      });
    } catch (error) {
      console.error('Error publishing to Kafka:', error);
    }
  });

  socket.on('disconnect', () => {
    console.log(`User disconnected: ${passportUser.displayName} (${socket.id})`);
    // Optional: Send a disconnect event to Kafka so consumers know to remove the user
  });
});

async function startServer() {
  try {
    await producer.connect();
    console.log('Kafka Producer connected');
  } catch (err) {
    console.warn('Warning: Could not connect to Kafka:', err.message);
    console.warn('Server will run without Kafka. Location updates will not be stored.');
  }

  server.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
  });
}

// Ensure the io instance is available to consumers if needed
module.exports = { server, io, startServer };

if (require.main === module) {
  startServer();
}
