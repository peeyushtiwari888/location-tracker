let map;
let socket;
let currentUser = null;
const userMarkers = {}; // Store other users' markers

// Initialize Map
function initMap() {
  // Default to a central location (e.g., London)
  map = L.map('map').setView([51.505, -0.09], 13);
  
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap contributors'
  }).addTo(map);
}

// Create a custom HTML marker for users
function createCustomIcon(user) {
  const avatarUrl = user.photo || 'https://via.placeholder.com/30';
  const name = user.displayName || 'Unknown';
  
  return L.divIcon({
    className: 'custom-marker',
    html: `
      <img src="${avatarUrl}" class="marker-avatar" alt="${name}">
      <div class="marker-name">${name}</div>
    `,
    iconSize: [40, 50],
    iconAnchor: [20, 50] // Point of the icon which will correspond to marker's location
  });
}

// Setup Socket and Geolocation
function setupTracking() {
  socket = io();

  // Listen for location updates from the server
  socket.on('location-update', (event) => {
    // We can also show our own marker via the event, or just handle other users
    // Let's handle all users including ourselves through the server to confirm it went round-trip.
    
    if (userMarkers[event.userId]) {
      // Update existing marker position
      userMarkers[event.userId].setLatLng([event.lat, event.lng]);
      userMarkers[event.userId].lastUpdate = Date.now();
    } else {
      // Create new marker
      const marker = L.marker([event.lat, event.lng], {
        icon: createCustomIcon(event)
      }).addTo(map);
      
      marker.lastUpdate = Date.now();
      userMarkers[event.userId] = marker;

      // If it's the current user and the first time, center map on them
      if (event.userId === currentUser.id && Object.keys(userMarkers).length === 1) {
         map.setView([event.lat, event.lng], 15);
      }
    }
  });

  // Watch local geolocation and send to server
  if ("geolocation" in navigator) {
    navigator.geolocation.watchPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        socket.emit('send-location', { lat: latitude, lng: longitude });
      },
      (error) => {
        console.error("Geolocation error:", error);
        alert("Please allow location access to use this app.");
      },
      {
        enableHighAccuracy: true,
        maximumAge: 10000,
        timeout: 5000
      }
    );
  } else {
    alert("Geolocation is not supported by your browser.");
  }
}

// Cleanup stale markers (e.g., users who disconnected or stopped sending data)
setInterval(() => {
  const now = Date.now();
  for (const userId in userMarkers) {
    // If no update for 30 seconds, remove marker
    if (now - userMarkers[userId].lastUpdate > 30000) {
      map.removeLayer(userMarkers[userId]);
      delete userMarkers[userId];
    }
  }
}, 5000);

// Check Authentication Status
async function checkAuth() {
  try {
    const response = await fetch('/api/user');
    const data = await response.json();

    if (data.authenticated) {
      currentUser = data.user;
      
      // Update UI
      document.getElementById('auth-overlay').style.display = 'none';
      document.getElementById('app-container').style.display = 'flex';
      
      document.getElementById('user-name').textContent = currentUser.displayName;
      if (currentUser.photo) {
        document.getElementById('user-avatar').src = currentUser.photo;
        document.getElementById('user-avatar').style.display = 'block';
      }

      initMap();
      setupTracking();
    } else {
      // Not authenticated, show login overlay
      document.getElementById('auth-overlay').style.display = 'flex';
      document.getElementById('app-container').style.display = 'none';
    }
  } catch (error) {
    console.error('Error checking auth status:', error);
  }
}

// Start
document.addEventListener('DOMContentLoaded', checkAuth);
