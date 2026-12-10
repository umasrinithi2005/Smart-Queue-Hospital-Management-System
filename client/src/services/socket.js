import { io } from 'socket.io-client';

/**
 * Shared Socket.IO client instance for real-time hospital queue updates.
 * autoConnect is disabled so components/contexts can connect explicitly when needed.
 */
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

const socket = io(SOCKET_URL, {
  autoConnect: false,
  withCredentials: true,
});

export default socket;
