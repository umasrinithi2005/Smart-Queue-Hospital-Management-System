# SmartQueue — Hospital Queue Management System

SmartQueue is a full-stack hospital queue and consultation management web application built with **React (Vite)**, **Tailwind CSS**, **Node.js**, **Express**, **Supabase (PostgreSQL)**, and **Socket.IO**.

It separates **Patient** and **Doctor** portals with role-based JWT authentication and delivers real-time queue updates across connected clients without page refreshes.

---

## Features

### Patient Portal (`/login`, `/`, `/tokens`, `/reports`, `/profile`)
- **Authentication**: Register and sign in using phone number or email with JWT persistence.
- **Book Tokens**: Browse doctors from `GET /api/doctors`, filter by department, select a doctor, and book the next daily queue token (`POST /api/tokens`).
- **Live Queue Tracking**: View active token status, "Now serving", "Patients before you", progress bar, `"Your turn is near"` alert when 2 or fewer patients are ahead, cancel waiting tokens with confirmation, and receive instant Socket.IO `"queue:update"` updates.
- **Reports & Consultations**: Search and filter past consultations by text or date, inspect prescribed medicines/dosage/duration/advice in a modal, and download reports as PDF (`jsPDF`).
- **Profile Management**: View and update personal details (`GET` / `PUT /api/profile`) with read-only email and logout.

### Doctor Portal (`/doctor/login`, `/doctor/appointments`, `/doctor/prescribe`, `/doctor/profile`)
- **Authentication**: Register (with department) and sign in with strict doctor-role route protection.
- **Live Queue Management**: View today's patient queue, highlight the current `In Progress` patient and next `Waiting` token, call the next patient (`PATCH /api/doctor/call-next`), mark consultations completed (`PATCH /api/doctor/complete/:tokenId`), and receive live updates on new bookings or cancellations via Socket.IO.
- **Prescribe Reports**: Select a patient from today's list, enter diagnosis notes, manage dynamic medicine rows (name, dosage, duration), add advice, and save directly to the patient's Reports (`POST /api/reports`).
- **Doctor Profile & Schedule**: Manage name, department, qualification, phone, and consultation days/hours (`availableTimings`).

---

## Tech Stack

- **Frontend (`client/`)**: React 19, Vite 8, Tailwind CSS 3, React Router, Axios, `socket.io-client`, `jspdf`
- **Backend (`server/`)**: Node.js, Express 5, Supabase (`@supabase/supabase-js` / PostgreSQL), Socket.IO 4, JSON Web Tokens (`jsonwebtoken`), `bcrypt`, `cors`, `dotenv`

---

## Project Structure

```text
Hospital Queue/
├── client/
│   ├── public/
│   └── src/
│       ├── components/       # Navbar, DoctorLayout, ProtectedRoute
│       ├── context/          # AuthContext
│       ├── pages/            # Patient & Doctor screens
│       ├── services/         # Axios instance (api.js) & Socket.IO client (socket.js)
│       ├── utils/            # PDF generator (generateReportPdf.js)
│       ├── App.jsx
│       └── main.jsx
├── server/
│   ├── config/               # supabase.js, socket.js
│   ├── controllers/          # auth, queue, report, profile, health controllers
│   ├── middleware/           # protect, authorize/patientOnly/doctorOnly, errorHandler
│   ├── routes/               # Express route definitions
│   ├── supabase/             # schema.sql (PostgreSQL tables & indexes)
│   ├── utils/                # mappers.js, queueHelper.js (queue summary & Socket.IO emit)
│   └── server.js
└── README.md
```

---

## Setup Instructions

### Prerequisites
- **Node.js** (v18+ recommended) and **npm**
- **Supabase** project (run `server/supabase/schema.sql` in the Supabase Dashboard SQL Editor to create `users`, `tokens`, and `reports` tables)

### 1. Configure Environment Variables

#### Backend (`server/.env`)
Copy `server/.env.example` to `server/.env` and update the values:

```env
PORT=5000
JWT_SECRET=replace_with_a_strong_secret_key
CLIENT_URL=http://localhost:5173
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_REST_URL=https://your-project-ref.supabase.co/rest/v1/
SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
SUPABASE_SECRET_KEY=your_supabase_secret_key
```

| Variable | Description | Default |
| --- | --- | --- |
| `PORT` | HTTP server port | `5000` |
| `JWT_SECRET` | Secret key used to sign/verify JWTs | `smartqueue_dev_secret` (fallback in dev) |
| `CLIENT_URL` | Allowed frontend origin(s) for CORS and Socket.IO (comma-separated supported) | `http://localhost:5173` |
| `SUPABASE_URL` | Supabase project URL | — |
| `SUPABASE_REST_URL` | Supabase REST API base URL | — |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key | — |
| `SUPABASE_SECRET_KEY` | Supabase server-side secret key (never expose in `client/`) | — |

#### Frontend (`client/.env`) *(optional — defaults match local server)*
Copy `client/.env.example` to `client/.env`:

```env
VITE_API_URL=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000
```

| Variable | Description | Default |
| --- | --- | --- |
| `VITE_API_URL` | Base URL for Axios REST requests | `http://localhost:5000/api` |
| `VITE_SOCKET_URL` | Socket.IO server URL | `http://localhost:5000` |

### 2. Install Dependencies

```bash
# Install backend dependencies
cd server
npm install

# Install frontend dependencies
cd ../client
npm install
```

### 3. Run the Application

Open two terminals:

```bash
# Terminal 1: Start backend server (from server/)
npm run dev

# Terminal 2: Start frontend dev server (from client/)
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5000`
- Health check: `GET http://localhost:5000/api/health`

---

## API Reference

### Health
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Server and MongoDB connection status |

### Authentication
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register a `patient` or `doctor` and return JWT |
| `POST` | `/api/auth/login` | Public | Login with email (or phone) and password, return JWT |
| `GET` | `/api/auth/me` | Private | Get currently authenticated user |

### Doctors & Live Queue
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/doctors?department=` | Public | List doctors with optional case-insensitive department filter |
| `GET` | `/api/queue/:doctorId` | Public | Get live queue summary (`nowServing`, `waitingCount`, `waitingTokenNumbers`) |

### Patient Tokens
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/tokens` | Patient | Book next sequential token per doctor/day (blocks duplicate active bookings) |
| `GET` | `/api/tokens/my` | Patient | Get logged-in patient's tokens |
| `PATCH` | `/api/tokens/:id/cancel` | Patient | Cancel a `Waiting` token owned by the patient |

### Doctor Queue Operations
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/doctor/appointments` | Doctor | Get today's appointment tokens for the logged-in doctor |
| `PATCH` | `/api/doctor/call-next` | Doctor | Move next `Waiting` token to `In Progress` |
| `PATCH` | `/api/doctor/complete/:tokenId` | Doctor | Mark an `In Progress` token as `Completed` |

### Reports & Prescriptions
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/reports` | Doctor | Create a medical report & prescription for a patient's token |
| `GET` | `/api/reports/my` | Patient | Get all consultation reports for the logged-in patient |

### Profile
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/profile` | Private | Get logged-in user's profile |
| `PUT` | `/api/profile` | Private | Update profile fields (and doctor schedule/credentials when role is `doctor`) |

---

## Socket.IO Events

| Direction | Event | Payload | Description |
| --- | --- | --- | --- |
| Client -> Server | `queue:join` | `doctorId` | Subscribe client socket to a doctor's queue room |
| Client -> Server | `queue:leave` | `doctorId` | Unsubscribe client socket from a doctor's queue room |
| Server -> Room | `queue:update` | `{ doctorId, date, nowServing, waitingCount, waitingTokenNumbers, completedCount, totalCount }` | Emitted automatically whenever a token is booked, cancelled, called, or completed |
#   S m a r t - Q u e u e - H o s p i t a l - M a n a g e m e n t - S y s t e m  
 