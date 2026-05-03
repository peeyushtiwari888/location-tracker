# Real-Time Location Tracking System

## Project Overview
This project is a real-time location tracking system that allows authenticated users to share their live location on a map and see other users' movements in real-time. It is built to handle high throughput by leveraging Apache Kafka as the central event stream, decoupling real-time broadcasting from heavy persistence operations.

### Links
- **YouTube Demo Video:** [INSERT YOUR YOUTUBE LINK HERE]
- **Live Deployed Link:** [INSERT DEPLOYMENT LINK HERE OR REMOVE]

## Tech Stack
- **Frontend:** HTML/CSS/Vanilla JS, Leaflet.js (for maps)
- **Backend:** Node.js, Express.js
- **Authentication:** Passport.js with Google OAuth 2.0
- **Real-Time Communication:** Socket.IO
- **Event Streaming:** Apache Kafka (KafkaJS)
- **Containerization:** Docker Compose (for local Kafka setup)

## Setup Steps

### 1. Prerequisites
- Node.js (v18+ recommended)
- Docker and Docker Compose
- A Google Cloud Console project with OAuth credentials (Client ID and Secret)

### 2. Environment Variables
Copy the example environment file and fill in your credentials:
```bash
cp .env.example .env
```

Update `.env` with your actual Google OAuth credentials:
```
PORT=3000
SESSION_SECRET=your-secure-session-secret
GOOGLE_CLIENT_ID=your_google_client_id_here
GOOGLE_CLIENT_SECRET=your_google_client_secret_here
KAFKA_BROKER=localhost:9092
```
*Note: The callback URL registered in Google Cloud Console must be: `http://localhost:3000/auth/google/callback`*

### 3. Start Infrastructure (Kafka)
Start the local Kafka cluster (runs in KRaft mode, no Zookeeper required):
```bash
docker-compose up -d
```

### 4. Install Dependencies & Start Server
```bash
npm install
npm start
```

### 5. Access the Application
Open `http://localhost:3000` in your browser. 
To test with multiple users, open a normal window and an incognito window, logging in with two different Google accounts.

## OIDC Auth Setup
The application uses **Passport.js** with the `passport-google-oauth20` strategy. 
1. When a user clicks "Sign in with Google", they are redirected to Google's consent screen.
2. Upon successful login, Google redirects back to `/auth/google/callback`.
3. Passport serializes the user profile into an Express session.
4. The `socket.io` server is configured to use the same session middleware, ensuring that only authenticated sockets can connect and broadcast their locations. The socket's identity is intrinsically tied to the user ID provided by Google.

## Socket Event Flow
1. **Connection:** Client establishes a Socket.IO connection. The backend verifies the session; if unauthenticated, the socket is disconnected.
2. **Sending Data:** The client's browser uses `navigator.geolocation.watchPosition` to send location updates (`send-location` event) at regular intervals.
3. **Receiving Data:** The server's `socket-broadcaster-group` Kafka consumer receives events and emits a `location-update` event to all connected sockets.
4. **Rendering:** The client receives the `location-update`, checks the `userId`, and either creates a new Leaflet marker or updates the existing marker's position.
5. **Cleanup:** A client-side interval removes markers for users who haven't sent an update in the last 30 seconds.

## Kafka Event Flow and System Understanding
In a high-throughput location tracking app (like Uber or food delivery), writing every single coordinate update directly to a database via the socket handler is a major bottleneck.

### Why Kafka?
Instead of writing to the DB or broadcasting immediately in the socket handler:
1. **Producer:** The `server.js` acts as a producer. When a socket sends a location, it is immediately published to the `location-updates` Kafka topic. This is extremely fast and non-blocking.
2. **Consumer Groups:** We utilize two separate consumer groups:
   - `socket-broadcaster-group`: Consumes events quickly and fans them out via Socket.IO to connected clients.
   - `db-processor-group`: Consumes the *same* events but at its own pace. It can batch writes, filter out redundant coordinates, or write to a slow database (simulated here with a delay) without lagging the real-time map experience.

This architecture ensures that the system is scalable. If the database goes down or becomes slow, real-time tracking continues to function perfectly.

## Assumptions and Limitations
- **Mock Persistence:** The Database Processor consumer currently simulates a heavy DB write by logging to the console with a `setTimeout`. In a production app, this would use bulk inserts to PostgreSQL or a Time-Series Database (like InfluxDB).
- **In-Memory Sessions:** Express sessions are stored in memory for this demo. In a production environment, a Redis store should be used.
- **Location Accuracy:** The smoothness of the movement depends heavily on the browser's geolocation API update rate, which can vary across devices and OS permissions.
