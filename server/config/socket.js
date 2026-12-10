const { Server } = require('socket.io');

/**
 * Initialize Socket.IO on top of the HTTP server.
 * Clients join a doctor's queue room via "queue:join" to receive "queue:update" events.
 */
const initSocket = (httpServer) => {
  const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      credentials: true,
    },
  });

  io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.id}`);

    // Join room named by doctorId
    socket.on('queue:join', (payload) => {
      const doctorId = typeof payload === 'object' && payload !== null ? payload.doctorId : payload;
      if (doctorId) {
        socket.join(String(doctorId));
      }
    });

    // Leave room named by doctorId
    socket.on('queue:leave', (payload) => {
      const doctorId = typeof payload === 'object' && payload !== null ? payload.doctorId : payload;
      if (doctorId) {
        socket.leave(String(doctorId));
      }
    });

    socket.on('disconnect', () => {
      console.log(`Socket disconnected: ${socket.id}`);
    });
  });

  return io;
};

module.exports = initSocket;
