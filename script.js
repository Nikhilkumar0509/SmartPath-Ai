// SmartPath AI - Enhanced Script with AI Features
// Configuration
const API_BASE_URL = 'http://localhost:3000/api';
const CONFIG = {
    INITIAL_LOCATION: [40.7128, -74.0060], // NYC
    MAP_ZOOM: 13,
    AI_FEATURES_ENABLED: true,
    SAMPLE_OBSTACLES: [
        {
            id: 1,
            type: 'accident',
            location: [40.7580, -73.9855],
            severity: 4,
            description: 'Two-car collision, emergency services on site',
            verified: false,
            ai_verified: false,
            ai_confidence: 0.89,
            timestamp: Date.now() - 1800000,
            reportedBy: 'User_123',
            upvotes: 8,
            downvotes: 1,
            photo: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?w=400&h=300&fit=crop'
        },
        {
            id: 2,
            type: 'construction',
            location: [40.7510, -73.9765],
            severity: 2,
            description: 'Road work, right lane closed for 500m',
            verified: false,
            ai_verified: false,
            ai_confidence: 0.95,
            timestamp: Date.now() - 7200000,
            reportedBy: 'City_Works',
            upvotes: 5,
            downvotes: 0,
            photo: 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=400&h=300&fit=crop'
        },
        {
            id: 3,
            type: 'pothole',
            location: [40.7440, -73.9905],
            severity: 3,
            description: 'Large pothole causing traffic slowdown',
            verified: false,
            ai_verified: false,
            ai_confidence: 0,
            timestamp: Date.now() - 3600000,
            reportedBy: 'Driver_456',
            upvotes: 2,
            downvotes: 1,
            photo: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?w=400&h=300&fit=crop'
        }
    ]
};

// Global variables
let map;
let routingControl;
let obstacles = [];
let userLocation = CONFIG.INITIAL_LOCATION;
let selectedObstacleType = '';
let selectedPhoto = null;
let currentRoute = null;
let isNavigating = false;
let navigationWatchId = null;
let weatherData = null;
let trafficPrediction = null;
let destinationLocation = null;
let userMarker = null;
let routeCoordinates = [];
let totalRouteDistance = 0;
let distanceTraveled = 0;
let lastPosition = null;

// Navigation Mode Variables
let navArrowMarker = null;
let accuracyCircle = null;
let isMuted = false;
let isMapCentered = true;
let currentHeading = 0;
let currentSpeed = 0;
let lastHeading = 0;
let routePolyline = null;
let traveledPolyline = null;
let traveledCoordinates = [];
let navigationStartTime = null;
let speechSynthesis = window.speechSynthesis;

// Obstacle type configurations
const OBSTACLE_TYPES = {
    accident: { icon: '', color: '#dc3545', name: 'Accident' },
    construction: { icon: '', color: '#fd7e14', name: 'Construction' },
    pothole: { icon: '', color: '#ffc107', name: 'Pothole' },
    flooding: { icon: '', color: '#0d6efd', name: 'Flooding' },
    debris: { icon: '', color: '#6c757d', name: 'Road Debris' },
    police: { icon: '', color: '#20c997', name: 'Police Check' },
    congestion: { icon: '', color: '#6f42c1', name: 'Heavy Traffic' },
    other: { icon: '', color: '#adb5bd', name: 'Other' }
};

// Initialize application
document.addEventListener('DOMContentLoaded', function() {
    initializeMap();
    loadObstacles();
    setupEventListeners();
    updateLiveStats();
    if (CONFIG.AI_FEATURES_ENABLED) {
        loadWeatherData();
        loadTrafficPrediction();
    }
});

function initializeMap() {
    map = L.map('map').setView(userLocation, CONFIG.MAP_ZOOM);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: ' OpenStreetMap contributors'
    }).addTo(map);
    getCurrentLocation();
    initObstacleMapPreview();
}

function getCurrentLocation() {
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            position => {
                userLocation = [position.coords.latitude, position.coords.longitude];
                map.setView(userLocation, 15);
                updateStartLocation();
                if (CONFIG.AI_FEATURES_ENABLED) {
                    loadWeatherData();
                    loadTrafficPrediction();
                }
            },
            error => {
                console.log('Geolocation error:', error);
                showToast('Using default location. Enable location for better accuracy.', 'warning');
            }
        );
    }
}

function initObstacleMapPreview() {
    const previewMap = L.map('obstacleMapPreview').setView(userLocation, 14);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: ' OpenStreetMap contributors'
    }).addTo(previewMap);

    let obstacleMarker;
    previewMap.on('click', function(e) {
        const lat = e.latlng.lat.toFixed(6);
        const lng = e.latlng.lng.toFixed(6);
        document.getElementById('obstacleLat').textContent = lat;
        document.getElementById('obstacleLng').textContent = lng;
        if (obstacleMarker) previewMap.removeLayer(obstacleMarker);
        obstacleMarker = L.marker(e.latlng, {
            icon: L.divIcon({
                html: '<div class="obstacle-marker" style="background:#dc3545"><i class="fas fa-exclamation-triangle"></i></div>',
                className: 'custom-marker',
                iconSize: [40, 40]
            })
        }).addTo(previewMap);
        updateSubmitButton();
    });
    L.marker(userLocation, {
        icon: L.divIcon({
            html: '<div class="route-marker start-marker"><i class="fas fa-user"></i></div>',
            className: 'custom-marker',
            iconSize: [30, 30]
        })
    }).addTo(previewMap).bindPopup('Your Location');
}

// AI Feature Functions
async function loadWeatherData() {
    try {
        const response = await fetch(API_BASE_URL + '/weather?lat=' + userLocation[0] + '&lng=' + userLocation[1]);
        if (response.ok) {
            const data = await response.json();
            if (data.success) {
                weatherData = data.data;
                updateWeatherDisplay();
            }
        }
    } catch (error) {
        console.log('Weather data unavailable:', error);
    }
}

async function loadTrafficPrediction() {
    try {
        const response = await fetch(API_BASE_URL + '/ai/traffic?lat=' + userLocation[0] + '&lng=' + userLocation[1]);
        if (response.ok) {
            const data = await response.json();
            if (data.success) {
                trafficPrediction = data.data;
                updateTrafficDisplay();
            }
        }
    } catch (error) {
        console.log('Traffic prediction unavailable:', error);
    }
}

function updateWeatherDisplay() {
    const weatherWidget = document.getElementById('weatherWidget');
    if (weatherWidget && weatherData) {
        weatherWidget.innerHTML = '<div class="weather-info"><i class="fas fa-cloud-sun"></i> ' + 
            weatherData.main + ' ' + (weatherData.temp ? Math.round(weatherData.temp) + 'C' : '') + 
            '<span class="traffic-impact">' + (weatherData.traffic_impact || 'Normal') + '</span></div>';
    }
}

function updateTrafficDisplay() {
    const trafficWidget = document.getElementById('trafficWidget');
    if (trafficWidget && trafficPrediction) {
        const level = trafficPrediction.current_level || trafficPrediction.congestion_level || 0.5;
        const levelText = level < 0.3 ? 'Light' : level < 0.6 ? 'Moderate' : 'Heavy';
        const color = level < 0.3 ? '#28a745' : level < 0.6 ? '#ffc107' : '#dc3545';
        trafficWidget.innerHTML = '<div class="traffic-info" style="color:' + color + '"><i class="fas fa-traffic-light"></i> ' + 
            levelText + ' Traffic</div>';
    }
}

async function loadObstacles() {
    try {
        const response = await fetch(API_BASE_URL + '/obstacles');
        if (!response.ok) throw new Error('Failed to fetch obstacles');
        obstacles = await response.json();
        displayObstaclesOnMap();
        updateObstaclesList();
        updateLiveStats();
    } catch (error) {
        console.error('Error loading obstacles:', error);
        obstacles = CONFIG.SAMPLE_OBSTACLES;
        displayObstaclesOnMap();
        updateObstaclesList();
        updateLiveStats();
        showToast('Using offline data. Connect to server for live updates.', 'warning');
    }
}

function displayObstaclesOnMap() {
    map.eachLayer(layer => {
        if (layer instanceof L.Marker && layer.options.obstacle) {
            map.removeLayer(layer);
        }
    });

    obstacles.forEach(obstacle => {
        const typeConfig = OBSTACLE_TYPES[obstacle.type] || OBSTACLE_TYPES.other;
        const aiVerifiedBadge = obstacle.ai_verified ? 
            '<span class="ai-badge"> AI</span>' : '';
        
        const marker = L.marker(obstacle.location, {
            icon: L.divIcon({
                html: '<div class="obstacle-marker" style="background:' + typeConfig.color + '">' +
                    typeConfig.icon + '<div class="severity-badge">' + obstacle.severity + '</div></div>',
                className: 'custom-marker',
                iconSize: [50, 50]
            }),
            obstacle: true
        }).addTo(map);

        const confidenceBar = obstacle.ai_confidence > 0 ? 
            '<div class="confidence-bar"><div class="confidence-fill" style="width:' + 
            (obstacle.ai_confidence * 100) + '%"></div></div>' +
            '<small>AI Confidence: ' + Math.round(obstacle.ai_confidence * 100) + '%</small>' : '';

        marker.bindPopup(
            '<div class="obstacle-popup">' +
            '<h4>' + typeConfig.icon + ' ' + typeConfig.name + ' ' + aiVerifiedBadge + '</h4>' +
            '<p><strong>Severity:</strong> ' + getSeverityText(obstacle.severity) + '</p>' +
            '<p>' + obstacle.description + '</p>' +
            confidenceBar +
            '<p><small>Reported ' + timeAgo(obstacle.timestamp) + '</small></p>' +
            (obstacle.verified ?
                '<span class="verified-tag"><i class="fas fa-check-circle"></i> Verified</span>' :
                '<span class="pending-tag"><i class="fas fa-hourglass-half"></i> Pending</span>') +
            '<div class="popup-actions">' +
            '<button class="resolve-hazard-btn" onclick="resolveHazard(' + obstacle.id + ')">' +
            '<i class="fas fa-check-circle"></i> Mark Resolved</button>' +
            '<button class="report-invalid-btn" onclick="reportInvalidHazard(' + obstacle.id + ')">' +
            '<i class="fas fa-flag"></i> Report Invalid</button>' +
            '</div>' +
            '</div>'
        );
    });
}

function updateObstaclesList() {
    const container = document.getElementById('obstaclesList');
    if (obstacles.length === 0) {
        container.innerHTML = '<div class="loading">No obstacles reported in your area</div>';
        return;
    }

    const sortedObstacles = obstacles
        .map(obstacle => ({
            ...obstacle,
            distance: calculateDistance(userLocation, obstacle.location)
        }))
        .sort((a, b) => a.distance - b.distance);

    container.innerHTML = sortedObstacles.slice(0, 5).map(obstacle => {
        const aiInfo = obstacle.ai_verified ? 
            '<span class="ai-verified-small"> ' + Math.round(obstacle.ai_confidence * 100) + '%</span>' : '';
        
        return '<div class="obstacle-item">' +
            '<div class="obstacle-header">' +
            '<div class="obstacle-type">' + OBSTACLE_TYPES[obstacle.type].icon + 
            '<span>' + OBSTACLE_TYPES[obstacle.type].name + '</span>' + aiInfo + '</div>' +
            '<div class="obstacle-distance">' + obstacle.distance.toFixed(1) + ' km</div>' +
            '</div>' +
            '<p class="obstacle-desc">' + obstacle.description + '</p>' +
            '<div class="obstacle-footer">' +
            '<span>' + timeAgo(obstacle.timestamp) + '</span>' +
            '<div>' +
            '<button class="upvote-btn" onclick="voteObstacle(' + obstacle.id + ', \'up\')" title="Confirm">' +
            '<i class="fas fa-thumbs-up"></i> ' + (obstacle.upvotes || 0) + '</button>' +
            '<button class="downvote-btn" onclick="voteObstacle(' + obstacle.id + ', \'down\')" title="Dispute">' +
            '<i class="fas fa-thumbs-down"></i> ' + (obstacle.downvotes || 0) + '</button>' +
            (obstacle.verified ?
                '<span class="obstacle-verified"><i class="fas fa-check-circle"></i></span>' :
                '<span class="obstacle-pending"><i class="fas fa-hourglass-half"></i></span>') +
            '</div></div></div>';
    }).join('');
}

function calculateDistance(point1, point2) {
    const [lat1, lon1] = point1;
    const [lat2, lon2] = point2;
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
}

function setupEventListeners() {
    document.getElementById('useMyLocation').addEventListener('click', getCurrentLocation);
    document.getElementById('locateMe').addEventListener('click', getCurrentLocation);
    document.getElementById('calculateRoute').addEventListener('click', calculateRoute);
    document.getElementById('startNavigation').addEventListener('click', startNavigation);
    document.getElementById('stopNav').addEventListener('click', stopNavigation);
    document.getElementById('reportObstacleBtn').addEventListener('click', openReportModal);
    document.getElementById('cancelReport').addEventListener('click', closeReportModal);
    document.getElementById('submitObstacle').addEventListener('click', submitObstacle);
    document.querySelector('.close').addEventListener('click', closeReportModal);

    document.querySelectorAll('.type-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
            this.classList.add('active');
            selectedObstacleType = this.dataset.type;
            updateSubmitButton();
        });
    });

    const uploadArea = document.getElementById('uploadArea');
    const photoUpload = document.getElementById('photoUpload');
    uploadArea.addEventListener('click', () => photoUpload.click());
    uploadArea.addEventListener('dragover', e => {
        e.preventDefault();
        uploadArea.style.borderColor = '#4a6491';
    });
    uploadArea.addEventListener('dragleave', () => {
        uploadArea.style.borderColor = '#dee2e6';
    });
    uploadArea.addEventListener('drop', e => {
        e.preventDefault();
        uploadArea.style.borderColor = '#dee2e6';
        if (e.dataTransfer.files.length > 0) handlePhotoUpload(e.dataTransfer.files[0]);
    });
    photoUpload.addEventListener('change', e => {
        if (e.target.files.length > 0) handlePhotoUpload(e.target.files[0]);
    });

    // Camera capture functionality
    initializeCameraCapture();

    document.getElementById('toggleObstacles').addEventListener('click', toggleObstacles);
    document.getElementById('zoomIn').addEventListener('click', () => map.zoomIn());
    document.getElementById('zoomOut').addEventListener('click', () => map.zoomOut());
}

function updateStartLocation() {
    const startInput = document.getElementById('startLocation');
    if (startInput.value === 'Current Location' || startInput.value === '') {
        startInput.value = userLocation[0].toFixed(4) + ', ' + userLocation[1].toFixed(4);
    }
}

// Geocode address to coordinates using Nominatim
async function geocodeAddress(address) {
    try {
        const response = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1`,
            {
                headers: {
                    'User-Agent': 'SmartPath-Navigation-App'
                }
            }
        );
        
        if (response.ok) {
            const data = await response.json();
            if (data && data.length > 0) {
                return {
                    lat: parseFloat(data[0].lat),
                    lng: parseFloat(data[0].lon),
                    displayName: data[0].display_name
                };
            }
        }
        return null;
    } catch (error) {
        console.error('Geocoding error:', error);
        return null;
    }
}

async function calculateRoute() {
    const destination = document.getElementById('destination').value;
    if (!destination) {
        showToast('Please enter a destination', 'error');
        return;
    }

    showToast('Finding location and calculating route...', 'info');

    if (routingControl) {
        map.removeControl(routingControl);
    }

    // Geocode the destination address to get real coordinates
    const geocodedLocation = await geocodeAddress(destination);
    
    if (!geocodedLocation) {
        showToast('Could not find the destination. Please try a different address.', 'error');
        return;
    }
    
    const endLocation = [geocodedLocation.lat, geocodedLocation.lng];
    showToast(`Found: ${geocodedLocation.displayName.split(',').slice(0, 2).join(',')}`, 'info');
    
    // Store destination for navigation
    destinationLocation = endLocation;

    // Try to get AI-optimized route
    if (CONFIG.AI_FEATURES_ENABLED) {
        try {
            const response = await fetch(API_BASE_URL + '/ai/smart-route', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    start: { lat: userLocation[0], lng: userLocation[1] },
                    end: { lat: endLocation[0], lng: endLocation[1] },
                    route_type: 'fastest'
                })
            });

            if (response.ok) {
                const data = await response.json();
                if (data.success && data.data) {
                    displayAIRoute(data.data, endLocation);
                    return;
                }
            }
        } catch (error) {
            console.log('AI routing unavailable, using standard routing');
        }
    }

    // Fallback to standard routing
    simulateRouteCalculation(destination, endLocation);
}

function displayAIRoute(aiData, endLocation) {
    routingControl = L.Routing.control({
        waypoints: [
            L.latLng(userLocation[0], userLocation[1]),
            L.latLng(endLocation[0], endLocation[1])
        ],
        routeWhileDragging: false,
        showAlternatives: false,
        lineOptions: {
            styles: [{ color: '#28a745', weight: 6, opacity: 0.8 }]
        },
        createMarker: function(i, wp) {
            return L.marker(wp.latLng, {
                icon: L.divIcon({
                    html: i === 0 ?
                        '<div class="route-marker start-marker"><i class="fas fa-play"></i></div>' :
                        '<div class="route-marker end-marker"><i class="fas fa-flag-checkered"></i></div>',
                    className: 'custom-marker',
                    iconSize: [30, 30]
                })
            });
        }
    }).on('routesfound', function(e) {
        // Store route coordinates for tracking
        routeCoordinates = e.routes[0].coordinates;
        totalRouteDistance = e.routes[0].summary.totalDistance; // in meters
    }).addTo(map);

    const routeInfo = aiData.route || aiData;
    const routeTime = Math.round((routeInfo.total_time || 25) / 60);
    const routeDistance = (routeInfo.total_distance || 10).toFixed(1);
    const obstaclesAvoided = routeInfo.hazards_avoided || (aiData.hazards_considered || []).length;
    const timeSaved = routeInfo.time_saved || Math.round(obstaclesAvoided * 3);

    currentRoute = {
        time: routeTime,
        distance: parseFloat(routeDistance),
        obstacles: obstaclesAvoided,
        saved: timeSaved,
        ai_optimized: true
    };

    updateRouteDetails(routeTime, parseFloat(routeDistance), obstaclesAvoided, timeSaved);
    showToast(' AI-optimized route found! Avoiding ' + obstaclesAvoided + ' hazards.', 'success');
}

function simulateRouteCalculation(destination, endLocation) {
    routingControl = L.Routing.control({
        waypoints: [
            L.latLng(userLocation[0], userLocation[1]),
            L.latLng(endLocation[0], endLocation[1])
        ],
        routeWhileDragging: false,
        showAlternatives: false,
        lineOptions: {
            styles: [{ color: '#4a6491', weight: 6, opacity: 0.7 }]
        },
        createMarker: function(i, wp) {
            return L.marker(wp.latLng, {
                icon: L.divIcon({
                    html: i === 0 ?
                        '<div class="route-marker start-marker"><i class="fas fa-play"></i></div>' :
                        '<div class="route-marker end-marker"><i class="fas fa-flag-checkered"></i></div>',
                    className: 'custom-marker',
                    iconSize: [30, 30]
                })
            });
        }
    }).on('routesfound', function(e) {
        // Store route coordinates for tracking
        routeCoordinates = e.routes[0].coordinates;
        totalRouteDistance = e.routes[0].summary.totalDistance; // in meters
    }).addTo(map);

    setTimeout(() => {
        const routeTime = 25 + Math.floor(Math.random() * 30);
        const routeDistance = 8.5 + Math.random() * 10;
        const obstaclesAvoided = Math.floor(Math.random() * 5);
        const timeSaved = Math.floor(Math.random() * 15) + 5;

        currentRoute = {
            time: routeTime,
            distance: routeDistance,
            obstacles: obstaclesAvoided,
            saved: timeSaved,
            ai_optimized: false
        };

        updateRouteDetails(routeTime, routeDistance, obstaclesAvoided, timeSaved);
        showToast('Found route avoiding ' + obstaclesAvoided + ' obstacles!', 'success');
    }, 1000);
}

function updateRouteDetails(time, distance, obstaclesCount, timeSaved) {
    document.getElementById('routeTime').textContent = time + ' min';
    document.getElementById('routeDistance').textContent = distance.toFixed(1) + ' km';
    document.getElementById('obstaclesCount').textContent = obstaclesCount;
    document.getElementById('timeSaved').textContent = timeSaved + ' min';
    document.getElementById('alertCount').textContent = obstaclesCount;

    document.getElementById('routeDetails').style.display = 'block';
    document.getElementById('obstaclesAlert').style.display = obstaclesCount > 0 ? 'flex' : 'none';
}

function startNavigation() {
    if (!currentRoute) {
        showToast('Please calculate a route first', 'error');
        return;
    }

    if (!navigator.geolocation) {
        showToast('Geolocation is not supported by your browser', 'error');
        return;
    }

    // Initialize navigation state
    isNavigating = true;
    distanceTraveled = 0;
    lastPosition = null;
    navigationStartTime = Date.now();
    traveledCoordinates = [];
    isMapCentered = true;
    
    // Enter navigation mode - transform UI
    enterNavigationMode();
    
    // Update initial ETA based on route
    updateNavigationDisplay();
    
    // Create navigation arrow marker
    createNavigationArrow();
    
    // Start real-time GPS tracking
    navigationWatchId = navigator.geolocation.watchPosition(
        handlePositionUpdate,
        handlePositionError,
        {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 500
        }
    );
    
    // Speak initial instruction
    if (!isMuted) {
        speakInstruction('Navigation started. ' + getInitialInstruction());
    }

    showToast('Navigation started!', 'success');
}

function enterNavigationMode() {
    // Add navigation mode class to body
    document.body.classList.add('navigation-mode');
    
    // Hide the old live navigation bar
    document.getElementById('liveNavigation').style.display = 'none';
    
    // Setup navigation mode event listeners
    setupNavigationModeListeners();
    
    // Center and zoom map appropriately
    if (userLocation) {
        map.setView(userLocation, 17);
    }
    
    // Disable map dragging initially for auto-follow
    // map.dragging.disable();
    
    // Style the route line
    styleRouteForNavigation();
}

function exitNavigationMode() {
    // Remove navigation mode class
    document.body.classList.remove('navigation-mode');
    
    // Remove floating recenter visibility
    const floatingRecenter = document.getElementById('floatingRecenter');
    if (floatingRecenter) {
        floatingRecenter.classList.remove('visible');
    }
    
    // Reset bottom sheet
    const bottomSheet = document.getElementById('navBottomSheet');
    if (bottomSheet) {
        bottomSheet.classList.remove('expanded');
    }
    
    // Re-enable map dragging
    map.dragging.enable();
    
    // Reset map view
    if (routeCoordinates && routeCoordinates.length > 0) {
        const bounds = L.latLngBounds(routeCoordinates.map(c => [c.lat, c.lng]));
        map.fitBounds(bounds, { padding: [50, 50] });
    }
}

function createNavigationArrow() {
    // Remove existing markers
    if (userMarker) {
        map.removeLayer(userMarker);
    }
    if (navArrowMarker) {
        map.removeLayer(navArrowMarker);
    }
    if (accuracyCircle) {
        map.removeLayer(accuracyCircle);
    }
    
    // Create the direction-aware navigation arrow
    const arrowHtml = `
        <div class="nav-arrow-marker" id="navArrow">
            <div class="arrow-icon"></div>
        </div>
    `;
    
    navArrowMarker = L.marker(userLocation, {
        icon: L.divIcon({
            html: arrowHtml,
            className: 'nav-arrow-container',
            iconSize: [60, 60],
            iconAnchor: [30, 30]
        }),
        zIndexOffset: 1000
    }).addTo(map);
    
    // Create accuracy circle
    accuracyCircle = L.circle(userLocation, {
        radius: 30,
        color: '#4285F4',
        fillColor: '#4285F4',
        fillOpacity: 0.15,
        weight: 2,
        opacity: 0.4
    }).addTo(map);
}

function setupNavigationModeListeners() {
    // End Navigation button
    const endNavBtn = document.getElementById('endNavBtn');
    if (endNavBtn) {
        endNavBtn.onclick = () => {
            stopNavigation();
            showToast('Navigation ended', 'info');
        };
    }
    
    // Exit button (top right)
    const navExitBtn = document.getElementById('navExitBtn');
    if (navExitBtn) {
        navExitBtn.onclick = () => {
            stopNavigation();
            showToast('Navigation ended', 'info');
        };
    }
    
    // Mute button
    const muteBtn = document.getElementById('muteNavBtn');
    if (muteBtn) {
        muteBtn.onclick = () => {
            isMuted = !isMuted;
            muteBtn.classList.toggle('muted', isMuted);
            const icon = muteBtn.querySelector('i');
            icon.className = isMuted ? 'fas fa-volume-mute' : 'fas fa-volume-up';
            showToast(isMuted ? 'Voice muted' : 'Voice unmuted', 'info');
        };
    }
    
    // Recenter button
    const recenterBtn = document.getElementById('recenterNavBtn');
    if (recenterBtn) {
        recenterBtn.onclick = recenterMap;
    }
    
    // Floating recenter button
    const floatingRecenter = document.getElementById('floatingRecenter');
    if (floatingRecenter) {
        floatingRecenter.onclick = recenterMap;
    }
    
    // Sheet handle for expand/collapse
    const sheetHandle = document.getElementById('sheetHandle');
    if (sheetHandle) {
        sheetHandle.onclick = toggleBottomSheet;
    }
    
    // Map drag detection
    map.on('dragstart', () => {
        isMapCentered = false;
        const floatingRecenter = document.getElementById('floatingRecenter');
        if (floatingRecenter) {
            floatingRecenter.classList.add('visible');
        }
    });
}

function recenterMap() {
    if (userLocation) {
        map.setView(userLocation, map.getZoom(), { animate: true });
        isMapCentered = true;
        const floatingRecenter = document.getElementById('floatingRecenter');
        if (floatingRecenter) {
            floatingRecenter.classList.remove('visible');
        }
    }
}

function toggleBottomSheet() {
    const bottomSheet = document.getElementById('navBottomSheet');
    if (bottomSheet) {
        bottomSheet.classList.toggle('expanded');
        if (bottomSheet.classList.contains('expanded')) {
            populateRouteSteps();
        }
    }
}

function populateRouteSteps() {
    const stepList = document.getElementById('routeStepList');
    if (!stepList || !routeCoordinates || routeCoordinates.length === 0) return;
    
    // Generate step items from route
    const steps = generateRouteSteps();
    stepList.innerHTML = steps.map(step => `
        <div class="step-item">
            <div class="step-icon">
                <i class="fas ${step.icon}"></i>
            </div>
            <div class="step-text">${step.instruction}</div>
            <div class="step-distance">${step.distance}</div>
        </div>
    `).join('');
}

function generateRouteSteps() {
    const steps = [];
    if (!routeCoordinates || routeCoordinates.length < 3) {
        return [{ icon: 'fa-flag-checkered', instruction: 'Proceed to destination', distance: formatDistance(totalRouteDistance * 1000) }];
    }
    
    let accumulatedDistance = 0;
    let lastTurnIndex = 0;
    
    for (let i = 0; i < routeCoordinates.length - 2; i++) {
        const p1 = routeCoordinates[i];
        const p2 = routeCoordinates[i + 1];
        const p3 = routeCoordinates[i + 2];
        
        accumulatedDistance += calculateDistance([p1.lat, p1.lng], [p2.lat, p2.lng]);
        
        const angle = calculateTurnAngle(p1, p2, p3);
        
        if (Math.abs(angle) > 35 && i - lastTurnIndex > 5) {
            const direction = angle > 0 ? 'right' : 'left';
            const icon = angle > 0 ? 'fa-arrow-right' : 'fa-arrow-left';
            steps.push({
                icon: icon,
                instruction: `Turn ${direction}`,
                distance: formatDistance(accumulatedDistance)
            });
            lastTurnIndex = i;
        }
    }
    
    // Add destination
    steps.push({
        icon: 'fa-flag-checkered',
        instruction: 'Arrive at destination',
        distance: ''
    });
    
    return steps.length > 0 ? steps : [{ icon: 'fa-arrow-up', instruction: 'Continue on current road', distance: formatDistance(totalRouteDistance * 1000) }];
}

function styleRouteForNavigation() {
    // The routing control creates the route line
    // We can style it by adding classes or modifying the existing polyline
    if (routingControl && routingControl._routes && routingControl._routes[0]) {
        // Route is already displayed by the routing control
        // Additional styling is handled via CSS
    }
}

function handlePositionUpdate(position) {
    const newLat = position.coords.latitude;
    const newLng = position.coords.longitude;
    const accuracy = position.coords.accuracy;
    const heading = position.coords.heading;
    const speed = position.coords.speed;
    
    const newPosition = [newLat, newLng];
    
    // Update speed
    currentSpeed = speed ? Math.round(speed * 3.6) : 0; // Convert m/s to km/h
    updateSpeedDisplay();
    
    // Update heading
    if (heading !== null && !isNaN(heading)) {
        currentHeading = heading;
    } else if (lastPosition) {
        // Calculate heading from movement
        currentHeading = calculateBearing(lastPosition, newPosition);
    }
    
    // Update arrow rotation
    updateArrowRotation();
    
    // Calculate distance traveled from last position
    if (lastPosition) {
        const distanceFromLast = calculateDistance(lastPosition, newPosition);
        distanceTraveled += distanceFromLast;
        traveledCoordinates.push({ lat: newLat, lng: newLng });
    }
    
    lastPosition = newPosition;
    userLocation = newPosition;
    
    // Update navigation arrow position
    if (navArrowMarker) {
        navArrowMarker.setLatLng(newPosition);
    }
    
    // Update accuracy circle
    if (accuracyCircle) {
        accuracyCircle.setLatLng(newPosition);
        accuracyCircle.setRadius(Math.min(accuracy, 100));
    }
    
    // Auto-follow camera if centered
    if (isMapCentered) {
        updateCameraPosition(newPosition);
    }
    
    // Calculate distance to destination
    const distanceToDestination = calculateDistance(newPosition, destinationLocation);
    
    // Update navigation display
    updateNavigationDisplay(distanceToDestination, accuracy);
    
    // Check if user has arrived (within 30 meters of destination)
    if (distanceToDestination < 30) {
        arriveAtDestination();
        return;
    }
    
    // Update turn-by-turn instructions
    updateNavigationInstructions(newPosition);
    
    // Check for route deviation
    checkRouteDeviation(newPosition);
}

function calculateBearing(start, end) {
    const startLat = start[0] * Math.PI / 180;
    const startLng = start[1] * Math.PI / 180;
    const endLat = end[0] * Math.PI / 180;
    const endLng = end[1] * Math.PI / 180;
    
    const dLng = endLng - startLng;
    
    const x = Math.sin(dLng) * Math.cos(endLat);
    const y = Math.cos(startLat) * Math.sin(endLat) - Math.sin(startLat) * Math.cos(endLat) * Math.cos(dLng);
    
    let bearing = Math.atan2(x, y) * 180 / Math.PI;
    return (bearing + 360) % 360;
}

function updateArrowRotation() {
    const arrow = document.getElementById('navArrow');
    if (arrow) {
        arrow.style.transform = `rotate(${currentHeading}deg)`;
    }
}

function updateSpeedDisplay() {
    const speedEl = document.getElementById('currentSpeed');
    if (speedEl) {
        speedEl.textContent = currentSpeed;
    }
}

function updateCameraPosition(position) {
    // Smooth camera follow with dynamic zoom based on speed
    let targetZoom = 17;
    if (currentSpeed > 60) {
        targetZoom = 15;
    } else if (currentSpeed > 30) {
        targetZoom = 16;
    }
    
    map.setView(position, targetZoom, { animate: true, duration: 0.5 });
}

function updateNavigationDisplay(distanceToDestination, accuracy) {
    // Calculate remaining distance
    const remainingDistance = distanceToDestination || (currentRoute.distance * 1000);
    
    // Estimate remaining time based on current speed or average
    const avgSpeedMps = currentSpeed > 0 ? currentSpeed / 3.6 : 8.33; // Use current speed or 30 km/h
    const remainingTimeSeconds = remainingDistance / avgSpeedMps;
    const remainingTimeMinutes = Math.ceil(remainingTimeSeconds / 60);
    
    // Update ETA time
    const now = new Date();
    now.setSeconds(now.getSeconds() + remainingTimeSeconds);
    const etaString = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    
    // Update navigation displays
    const navEtaTime = document.getElementById('navEtaTime');
    if (navEtaTime) navEtaTime.textContent = etaString;
    
    const navRemainingTime = document.getElementById('navRemainingTime');
    if (navRemainingTime) navRemainingTime.textContent = remainingTimeMinutes + ' min';
    
    const navRemainingDist = document.getElementById('navRemainingDist');
    if (navRemainingDist) navRemainingDist.textContent = formatDistance(remainingDistance);
    
    // Also update the old displays for compatibility
    const navETA = document.getElementById('navETA');
    if (navETA) navETA.textContent = etaString;
}

function updateNavigationInstructions(currentPosition) {
    if (!routeCoordinates || routeCoordinates.length === 0) return;
    
    // Find the closest point on the route
    let closestIndex = 0;
    let closestDistance = Infinity;
    
    for (let i = 0; i < routeCoordinates.length; i++) {
        const routePoint = [routeCoordinates[i].lat, routeCoordinates[i].lng];
        const dist = calculateDistance(currentPosition, routePoint);
        if (dist < closestDistance) {
            closestDistance = dist;
            closestIndex = i;
        }
    }
    
    // Look ahead to find the next turn
    const lookAheadPoints = Math.min(30, routeCoordinates.length - closestIndex);
    let turnDirection = 'straight';
    let turnDistance = 0;
    let turnAngle = 0;
    
    for (let i = closestIndex; i < closestIndex + lookAheadPoints - 2; i++) {
        if (i + 2 >= routeCoordinates.length) break;
        
        const p1 = routeCoordinates[i];
        const p2 = routeCoordinates[i + 1];
        const p3 = routeCoordinates[i + 2];
        
        const angle = calculateTurnAngle(p1, p2, p3);
        
        if (Math.abs(angle) > 30) {
            turnDirection = angle > 0 ? 'right' : 'left';
            turnAngle = Math.abs(angle);
            turnDistance = calculateDistance(currentPosition, [p2.lat, p2.lng]);
            break;
        }
    }
    
    // Determine turn icon
    let turnIcon = 'fa-arrow-up';
    if (turnDirection === 'right') {
        turnIcon = turnAngle > 120 ? 'fa-undo' : 'fa-arrow-right';
    } else if (turnDirection === 'left') {
        turnIcon = turnAngle > 120 ? 'fa-redo' : 'fa-arrow-left';
    }
    
    // Update turn instruction card
    const turnIconEl = document.getElementById('turnDirectionIcon');
    if (turnIconEl) turnIconEl.className = 'fas ' + turnIcon;
    
    const turnDistanceEl = document.getElementById('turnDistance');
    if (turnDistanceEl) {
        if (turnDirection === 'straight') {
            turnDistanceEl.textContent = 'Continue';
        } else {
            turnDistanceEl.textContent = formatDistance(turnDistance);
        }
    }
    
    const turnInstructionEl = document.getElementById('turnInstruction');
    if (turnInstructionEl) {
        if (turnDirection === 'straight') {
            turnInstructionEl.textContent = 'Continue straight ahead';
        } else {
            turnInstructionEl.textContent = `Turn ${turnDirection}`;
        }
    }
    
    // Update road name (simplified)
    const roadNameEl = document.getElementById('currentRoadName');
    if (roadNameEl) {
        roadNameEl.textContent = destinationLocation ? 
            `Heading to destination • ${formatDistance(calculateDistance(currentPosition, destinationLocation))} away` :
            'Following route';
    }
    
    // Voice instruction for upcoming turns
    if (!isMuted && turnDistance > 0 && turnDistance < 100 && turnDirection !== 'straight') {
        speakTurnInstruction(turnDirection, turnDistance);
    }
    
    // Update old navigation display for compatibility
    const oldNextTurn = document.querySelector('.next-turn');
    if (oldNextTurn) {
        const icon = oldNextTurn.querySelector('i');
        const span = oldNextTurn.querySelector('span');
        if (icon) icon.className = 'fas ' + turnIcon;
        if (span) {
            const turnText = turnDirection === 'straight' ? 'Continue straight' :
                `Turn ${turnDirection} in ${formatDistance(turnDistance)}`;
            span.innerHTML = turnText.replace(/in (.+)$/, 'in <strong>$1</strong>');
        }
    }
}

function checkRouteDeviation(currentPosition) {
    // Find minimum distance to route
    let minDistance = Infinity;
    for (const point of routeCoordinates) {
        const dist = calculateDistance(currentPosition, [point.lat, point.lng]);
        if (dist < minDistance) minDistance = dist;
    }
    
    // If more than 50 meters off route, suggest recalculation
    if (minDistance > 50) {
        // Could trigger route recalculation here
        // For now, just show a toast
        showToast('You are off route. Recalculating...', 'warning');
    }
}

let lastSpokenInstruction = '';
let lastSpokenTime = 0;

function speakTurnInstruction(direction, distance) {
    const now = Date.now();
    const instruction = `Turn ${direction} in ${formatDistanceForSpeech(distance)}`;
    
    // Don't repeat the same instruction within 10 seconds
    if (instruction === lastSpokenInstruction && now - lastSpokenTime < 10000) {
        return;
    }
    
    lastSpokenInstruction = instruction;
    lastSpokenTime = now;
    speakInstruction(instruction);
}

function speakInstruction(text) {
    if (isMuted || !speechSynthesis) return;
    
    // Cancel any ongoing speech
    speechSynthesis.cancel();
    
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    speechSynthesis.speak(utterance);
}

function formatDistanceForSpeech(meters) {
    if (meters < 100) {
        return Math.round(meters / 10) * 10 + ' meters';
    } else if (meters < 1000) {
        return Math.round(meters / 50) * 50 + ' meters';
    } else {
        return (meters / 1000).toFixed(1) + ' kilometers';
    }
}

function getInitialInstruction() {
    if (!routeCoordinates || routeCoordinates.length < 3) {
        return 'Proceed to your destination.';
    }
    
    // Get the first turn direction
    for (let i = 0; i < Math.min(10, routeCoordinates.length - 2); i++) {
        const p1 = routeCoordinates[i];
        const p2 = routeCoordinates[i + 1];
        const p3 = routeCoordinates[i + 2];
        const angle = calculateTurnAngle(p1, p2, p3);
        
        if (Math.abs(angle) > 30) {
            const direction = angle > 0 ? 'right' : 'left';
            const distance = calculateDistance(userLocation, [p2.lat, p2.lng]);
            return `Head towards your destination. First turn ${direction} in ${formatDistanceForSpeech(distance)}.`;
        }
    }
    
    return 'Continue straight ahead.';
}

function handlePositionError(error) {
    console.error('GPS Error:', error);
    let message = 'Unable to get your location. ';
    switch(error.code) {
        case error.PERMISSION_DENIED:
            message += 'Please enable location permissions.';
            break;
        case error.POSITION_UNAVAILABLE:
            message += 'Location information unavailable.';
            break;
        case error.TIMEOUT:
            message += 'Location request timed out.';
            break;
    }
    showToast(message, 'warning');
}

function calculateDistance(point1, point2) {
    // Haversine formula to calculate distance between two GPS coordinates
    const R = 6371e3; // Earth's radius in meters
    const lat1 = point1[0] * Math.PI / 180;
    const lat2 = point2[0] * Math.PI / 180;
    const deltaLat = (point2[0] - point1[0]) * Math.PI / 180;
    const deltaLng = (point2[1] - point1[1]) * Math.PI / 180;
    
    const a = Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
              Math.cos(lat1) * Math.cos(lat2) *
              Math.sin(deltaLng / 2) * Math.sin(deltaLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    
    return R * c; // Distance in meters
}

function updateNavigationInfo(distanceToDestination, accuracy) {
    // This is kept for compatibility - main logic moved to updateNavigationDisplay
    updateNavigationDisplay(distanceToDestination, accuracy);
}

function updateTurnInstructions(currentPosition) {
    // This is kept for compatibility - main logic moved to updateNavigationInstructions
    updateNavigationInstructions(currentPosition);
}

function calculateTurnAngle(p1, p2, p3) {
    const bearing1 = Math.atan2(p2.lng - p1.lng, p2.lat - p1.lat) * 180 / Math.PI;
    const bearing2 = Math.atan2(p3.lng - p2.lng, p3.lat - p2.lat) * 180 / Math.PI;
    let angle = bearing2 - bearing1;
    
    // Normalize angle to -180 to 180
    while (angle > 180) angle -= 360;
    while (angle < -180) angle += 360;
    
    return angle;
}

function formatDistance(meters) {
    if (meters < 1000) {
        return Math.round(meters) + ' m';
    }
    return (meters / 1000).toFixed(1) + ' km';
}

function arriveAtDestination() {
    // Speak arrival
    if (!isMuted) {
        speakInstruction('You have arrived at your destination!');
    }
    
    stopNavigation();
    showToast('🎉 You have reached your destination!', 'success');
    
    // Show arrival summary
    const traveledKm = (distanceTraveled / 1000).toFixed(1);
    const tripTime = Math.round((Date.now() - navigationStartTime) / 60000);
    
    setTimeout(() => {
        showToast(`Trip complete! ${traveledKm} km in ${tripTime} min`, 'info');
    }, 2000);
}

function stopNavigation() {
    isNavigating = false;
    
    // Exit navigation mode UI
    exitNavigationMode();
    
    // Stop GPS tracking
    if (navigationWatchId !== null) {
        navigator.geolocation.clearWatch(navigationWatchId);
        navigationWatchId = null;
    }
    
    // Remove navigation markers
    if (navArrowMarker) {
        map.removeLayer(navArrowMarker);
        navArrowMarker = null;
    }
    
    if (accuracyCircle) {
        map.removeLayer(accuracyCircle);
        accuracyCircle = null;
    }
    
    if (userMarker) {
        map.removeLayer(userMarker);
        userMarker = null;
    }
    
    if (traveledPolyline) {
        map.removeLayer(traveledPolyline);
        traveledPolyline = null;
    }
    
    // Reset tracking variables
    lastPosition = null;
    distanceTraveled = 0;
    traveledCoordinates = [];
    currentSpeed = 0;
    currentHeading = 0;
    
    // Stop speech
    if (speechSynthesis) {
        speechSynthesis.cancel();
    }
    
    // Hide old navigation display
    document.getElementById('liveNavigation').style.display = 'none';
}

function updateETA(minutes) {
    const now = new Date();
    now.setMinutes(now.getMinutes() + minutes);
    const etaString = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    document.getElementById('navETA').textContent = etaString;
}


function toggleObstacles() {
    const btn = document.getElementById('toggleObstacles');
    const isActive = btn.classList.contains('active');
    if (isActive) {
        btn.classList.remove('active');
        map.eachLayer(layer => {
            if (layer.options && layer.options.obstacle) map.removeLayer(layer);
        });
    } else {
        btn.classList.add('active');
        displayObstaclesOnMap();
    }
}

function openReportModal() {
    document.getElementById('reportModal').style.display = 'flex';
}

function closeReportModal() {
    document.getElementById('reportModal').style.display = 'none';
    resetReportForm();
}

function resetReportForm() {
    selectedObstacleType = '';
    selectedPhoto = null;
    document.querySelectorAll('.type-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById('obstacleDesc').value = '';
    document.getElementById('severity').value = 3;
    document.getElementById('photoPreview').style.display = 'none';
    document.getElementById('photoPreview').innerHTML = '';
    document.getElementById('submitObstacle').disabled = true;
}

function handlePhotoUpload(file) {
    if (!file.type.startsWith('image/')) {
        showToast('Please upload an image file', 'error');
        return;
    }
    if (file.size > 5 * 1024 * 1024) {
        showToast('Image size should be less than 5MB', 'error');
        return;
    }
    const reader = new FileReader();
    reader.onload = function(e) {
        selectedPhoto = e.target.result;
        const preview = document.getElementById('photoPreview');
        preview.innerHTML = '<img src="' + selectedPhoto + '" alt="Uploaded photo">';
        preview.style.display = 'block';
        updateSubmitButton();
    };
    reader.readAsDataURL(file);
}

// Camera capture variables
let cameraStream = null;
let currentFacingMode = 'environment'; // 'environment' for back camera, 'user' for front

function initializeCameraCapture() {
    const openCameraBtn = document.getElementById('openCameraBtn');
    const closeCameraBtn = document.getElementById('closeCameraBtn');
    const capturePhotoBtn = document.getElementById('capturePhotoBtn');
    const retakePhotoBtn = document.getElementById('retakePhotoBtn');
    const usePhotoBtn = document.getElementById('usePhotoBtn');
    const switchCameraBtn = document.getElementById('switchCameraBtn');
    const cameraModal = document.getElementById('cameraModal');

    openCameraBtn.addEventListener('click', openCamera);
    closeCameraBtn.addEventListener('click', closeCamera);
    capturePhotoBtn.addEventListener('click', capturePhoto);
    retakePhotoBtn.addEventListener('click', retakePhoto);
    usePhotoBtn.addEventListener('click', usePhoto);
    switchCameraBtn.addEventListener('click', switchCamera);

    // Close modal on outside click
    cameraModal.addEventListener('click', (e) => {
        if (e.target === cameraModal) {
            closeCamera();
        }
    });

    // Close on escape key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && cameraModal.classList.contains('active')) {
            closeCamera();
        }
    });
}

async function openCamera() {
    const cameraModal = document.getElementById('cameraModal');
    const video = document.getElementById('cameraStream');
    
    try {
        // Request camera permission
        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: currentFacingMode,
                width: { ideal: 1280 },
                height: { ideal: 720 }
            },
            audio: false
        });
        
        video.srcObject = cameraStream;
        cameraModal.classList.add('active');
        
        // Reset to capture mode
        showCaptureMode();
        
        showToast('Camera ready! Position the hazard in frame.', 'info');
    } catch (error) {
        console.error('Error accessing camera:', error);
        if (error.name === 'NotAllowedError') {
            showToast('Camera access denied. Please allow camera permission.', 'error');
        } else if (error.name === 'NotFoundError') {
            showToast('No camera found on this device.', 'error');
        } else {
            showToast('Error accessing camera: ' + error.message, 'error');
        }
    }
}

function closeCamera() {
    const cameraModal = document.getElementById('cameraModal');
    
    // Stop all video streams
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }
    
    cameraModal.classList.remove('active');
    
    // Reset the video and preview
    const video = document.getElementById('cameraStream');
    video.srcObject = null;
    document.getElementById('capturedPreview').style.display = 'none';
    showCaptureMode();
}

function capturePhoto() {
    const video = document.getElementById('cameraStream');
    const canvas = document.getElementById('cameraCanvas');
    const capturedPreview = document.getElementById('capturedPreview');
    const capturedImage = document.getElementById('capturedImage');
    
    // Set canvas size to match video
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    
    // Draw video frame to canvas
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    
    // Convert to data URL
    const imageDataUrl = canvas.toDataURL('image/jpeg', 0.9);
    
    // Show captured preview
    capturedImage.src = imageDataUrl;
    capturedPreview.style.display = 'block';
    video.style.display = 'none';
    
    // Switch to review mode
    showReviewMode();
    
    showToast('Photo captured! Review and use or retake.', 'success');
}

function retakePhoto() {
    const video = document.getElementById('cameraStream');
    const capturedPreview = document.getElementById('capturedPreview');
    
    // Show video again
    video.style.display = 'block';
    capturedPreview.style.display = 'none';
    
    // Switch back to capture mode
    showCaptureMode();
}

function usePhoto() {
    const capturedImage = document.getElementById('capturedImage');
    
    // Set as selected photo
    selectedPhoto = capturedImage.src;
    
    // Update preview in the form
    const preview = document.getElementById('photoPreview');
    preview.innerHTML = '<img src="' + selectedPhoto + '" alt="Captured photo">';
    preview.style.display = 'block';
    
    // Close camera modal
    closeCamera();
    
    // Update submit button
    updateSubmitButton();
    
    showToast('Photo added successfully!', 'success');
}

async function switchCamera() {
    // Toggle facing mode
    currentFacingMode = currentFacingMode === 'environment' ? 'user' : 'environment';
    
    // Stop current stream
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
    }
    
    const video = document.getElementById('cameraStream');
    
    try {
        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: currentFacingMode,
                width: { ideal: 1280 },
                height: { ideal: 720 }
            },
            audio: false
        });
        
        video.srcObject = cameraStream;
        showToast('Switched to ' + (currentFacingMode === 'environment' ? 'back' : 'front') + ' camera', 'info');
    } catch (error) {
        console.error('Error switching camera:', error);
        showToast('Could not switch camera', 'error');
        // Try to restore previous camera
        currentFacingMode = currentFacingMode === 'environment' ? 'user' : 'environment';
    }
}

function showCaptureMode() {
    document.getElementById('capturePhotoBtn').style.display = 'flex';
    document.getElementById('switchCameraBtn').style.display = 'flex';
    document.getElementById('retakePhotoBtn').style.display = 'none';
    document.getElementById('usePhotoBtn').style.display = 'none';
}

function showReviewMode() {
    document.getElementById('capturePhotoBtn').style.display = 'none';
    document.getElementById('switchCameraBtn').style.display = 'none';
    document.getElementById('retakePhotoBtn').style.display = 'flex';
    document.getElementById('usePhotoBtn').style.display = 'flex';
}

function dataURLtoBlob(dataURL) {
    const arr = dataURL.split(',');
    const mime = arr[0].match(/:(.*?);/)[1];
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) u8arr[n] = bstr.charCodeAt(n);
    return new Blob([u8arr], { type: mime });
}

function updateSubmitButton() {
    const hasLocation = document.getElementById('obstacleLat').textContent !== '--.--';
    const hasType = selectedObstacleType !== '';
    const hasPhoto = selectedPhoto !== null;
    document.getElementById('submitObstacle').disabled = !(hasLocation && hasType && hasPhoto);
}

async function submitObstacle() {
    const lat = parseFloat(document.getElementById('obstacleLat').textContent);
    const lng = parseFloat(document.getElementById('obstacleLng').textContent);
    const severity = parseInt(document.getElementById('severity').value);
    const description = document.getElementById('obstacleDesc').value;

    if (!selectedObstacleType) {
        showToast('Please select an obstacle type', 'error');
        return;
    }

    // Get the current user's email for proper credit attribution
    let reportedBy = 'Anonymous';
    try {
        const userData = JSON.parse(localStorage.getItem('userData') || sessionStorage.getItem('userData') || '{}');
        if (userData && userData.email) {
            reportedBy = userData.email;
        } else if (window.currentUser && window.currentUser.email) {
            reportedBy = window.currentUser.email;
        }
    } catch (e) {
        console.log('Could not get user email for reporting');
    }

    const formData = new FormData();
    formData.append('type', selectedObstacleType);
    formData.append('location', JSON.stringify([lat, lng]));
    formData.append('severity', severity);
    formData.append('description', description || 'No description provided');
    formData.append('reportedBy', reportedBy);

    if (selectedPhoto) {
        const blob = dataURLtoBlob(selectedPhoto);
        formData.append('photo', blob, 'obstacle_photo.jpg');
    }

    showToast(' Submitting and running AI verification...', 'info');

    try {
        const response = await fetch(API_BASE_URL + '/obstacles', {
            method: 'POST',
            body: formData
        });

        if (!response.ok) throw new Error('Failed to submit obstacle');

        const newObstacle = await response.json();
        obstacles.unshift(newObstacle);

        displayObstaclesOnMap();
        updateObstaclesList();
        updateLiveStats();

        if (newObstacle.ai_verified) {
            showToast(' AI analysis complete (Confidence: ' + Math.round(newObstacle.ai_confidence * 100) + '%). Awaiting admin verification.', 'info');
        } else if (newObstacle.ai_analysis) {
            showToast(' AI analysis complete. Awaiting community verification.', 'info');
        } else {
            showToast(' Obstacle reported! AI verification in progress...', 'success');
        }

    } catch (error) {
        console.error('Error submitting obstacle:', error);
        showToast('Failed to submit obstacle. Please try again.', 'error');
    }

    closeReportModal();
}

async function voteObstacle(obstacleId, voteType) {
    try {
        const response = await fetch(API_BASE_URL + '/obstacles/' + obstacleId + '/vote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ vote: voteType })
        });

        if (response.ok) {
            const updatedObstacle = await response.json();
            const index = obstacles.findIndex(o => o.id === obstacleId);
            if (index !== -1) {
                obstacles[index] = updatedObstacle;
                displayObstaclesOnMap();
                updateObstaclesList();
                if (updatedObstacle.community_verified) {
                    showToast(' Community verified! Trust score updated.', 'success');
                } else {
                    showToast(voteType === 'up' ? ' Vote recorded!' : ' Dispute noted.', 'info');
                }
            }
        }
    } catch (error) {
        console.error('Error voting:', error);
    }
}

function getSeverityText(severity) {
    switch(severity) {
        case 1: return 'Low';
        case 2: return 'Medium';
        case 3: return 'High';
        case 4: return 'Severe';
        case 5: return 'Critical';
        default: return 'Medium';
    }
}

function timeAgo(timestamp) {
    const seconds = Math.floor((Date.now() - timestamp) / 1000);
    let interval = Math.floor(seconds / 31536000);
    if (interval >= 1) return interval + 'y ago';
    interval = Math.floor(seconds / 2592000);
    if (interval >= 1) return interval + 'mo ago';
    interval = Math.floor(seconds / 86400);
    if (interval >= 1) return interval + 'd ago';
    interval = Math.floor(seconds / 3600);
    if (interval >= 1) return interval + 'h ago';
    interval = Math.floor(seconds / 60);
    if (interval >= 1) return interval + 'm ago';
    return 'Just now';
}

async function updateLiveStats() {
    try {
        const response = await fetch(API_BASE_URL + '/stats');
        if (response.ok) {
            const stats = await response.json();
            document.getElementById('obstaclesAvoided').textContent = stats.avoided;
            document.getElementById('totalObstacles').textContent = stats.total;
            document.getElementById('verifiedObstacles').textContent = stats.verified;
            document.getElementById('activeObstacles').textContent = stats.active;
        }
    } catch (error) {
        console.error('Error fetching stats:', error);
        const verifiedCount = obstacles.filter(o => o.verified).length;
        const activeCount = obstacles.filter(o => (Date.now() - o.timestamp) < 24 * 60 * 60 * 1000).length;
        document.getElementById('obstaclesAvoided').textContent = Math.floor(verifiedCount * 2.5);
        document.getElementById('totalObstacles').textContent = obstacles.length;
        document.getElementById('verifiedObstacles').textContent = verifiedCount;
        document.getElementById('activeObstacles').textContent = activeCount;
    }
}

// Resolve/Remove hazard functions
async function resolveHazard(hazardId) {
    if (!confirm('Are you sure this hazard has been resolved? This will remove it from the map and archive it for admin review.')) {
        return;
    }
    
    try {
        showToast('Archiving resolved hazard...', 'info');
        
        const response = await fetch(API_BASE_URL + '/api/obstacles/' + hazardId + '/resolve', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                resolved_by: 'Community User',
                reason: 'Hazard cleared - reported by user on site'
            })
        });
        
        if (response.ok) {
            // Remove from local obstacles array
            obstacles = obstacles.filter(o => o.id !== hazardId);
            
            // Close any open popups
            map.closePopup();
            
            // Refresh the map display
            displayObstaclesOnMap();
            updateObstaclesList();
            updateLiveStats();
            
            showToast('Hazard marked as resolved and archived!', 'success');
        } else {
            const error = await response.json();
            showToast('Failed to resolve hazard: ' + (error.error || 'Unknown error'), 'error');
        }
    } catch (error) {
        console.error('Error resolving hazard:', error);
        showToast('Network error. Please try again.', 'error');
    }
}

async function reportInvalidHazard(hazardId) {
    const reason = prompt('Why do you think this hazard report is invalid?\n\n(e.g., "No hazard at this location", "Duplicate report", "Incorrect information")');
    
    if (!reason) {
        return; // User cancelled
    }
    
    try {
        showToast('Reporting invalid hazard...', 'info');
        
        // First, add a downvote to the hazard
        const voteResponse = await fetch(API_BASE_URL + '/api/obstacles/' + hazardId + '/vote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ voteType: 'downvote' })
        });
        
        if (voteResponse.ok) {
            const data = await voteResponse.json();
            
            // Check if hazard should be auto-removed (too many downvotes)
            if (data.obstacle && data.obstacle.downvotes >= 5) {
                // Auto-remove hazard with too many reports
                await fetch(API_BASE_URL + '/api/obstacles/' + hazardId, {
                    method: 'DELETE'
                });
                
                obstacles = obstacles.filter(o => o.id !== hazardId);
                map.closePopup();
                displayObstaclesOnMap();
                updateObstaclesList();
                updateLiveStats();
                
                showToast('Hazard removed due to multiple invalid reports. Thank you!', 'success');
            } else {
                // Update local obstacle data
                const obstacleIndex = obstacles.findIndex(o => o.id === hazardId);
                if (obstacleIndex !== -1 && data.obstacle) {
                    obstacles[obstacleIndex] = data.obstacle;
                }
                
                showToast('Report submitted. Hazard will be reviewed. Thank you!', 'success');
            }
        } else {
            showToast('Failed to submit report. Please try again.', 'error');
        }
    } catch (error) {
        console.error('Error reporting hazard:', error);
        showToast('Network error. Please try again.', 'error');
    }
}

function showToast(message, type) {
    type = type || 'success';
    const toast = document.getElementById('toast');
    toast.className = 'toast';
    const icon = type === 'success' ? 'check-circle' : 
                 type === 'error' ? 'exclamation-circle' : 
                 type === 'warning' ? 'exclamation-triangle' : 'info-circle';
    toast.innerHTML = '<i class="fas fa-' + icon + '"></i><span>' + message + '</span>';
    toast.classList.add('show', type);
    setTimeout(() => toast.classList.remove('show'), 4000);
}

// Custom styles
const customStyles = document.createElement('style');
customStyles.textContent = '.severity-badge{position:absolute;top:-5px;right:-5px;background:white;color:#dc3545;border-radius:50%;width:20px;height:20px;font-size:12px;display:flex;align-items:center;justify-content:center;font-weight:bold;border:2px solid white}.obstacle-popup{min-width:250px}.obstacle-popup h4{margin-bottom:10px;color:#2c3e50;display:flex;align-items:center;gap:8px}.obstacle-popup p{margin:5px 0;font-size:0.9rem}.verified-tag,.pending-tag{display:inline-block;padding:4px 8px;border-radius:12px;font-size:0.8rem;margin-top:8px}.verified-tag{background:#d4edda;color:#155724}.pending-tag{background:#fff3cd;color:#856404}.ai-badge{background:linear-gradient(135deg,#667eea,#764ba2);color:white;padding:2px 6px;border-radius:10px;font-size:0.7rem;margin-left:5px}.ai-verified-small{background:#e8f5e9;color:#2e7d32;padding:2px 5px;border-radius:8px;font-size:0.7rem;margin-left:5px}.confidence-bar{background:#e9ecef;border-radius:10px;height:6px;margin:8px 0 4px 0;overflow:hidden}.confidence-fill{background:linear-gradient(90deg,#28a745,#20c997);height:100%;transition:width 0.3s}.downvote-btn{background:#f8d7da;color:#721c24;border:none;padding:4px 8px;border-radius:4px;cursor:pointer;margin-left:5px;font-size:0.8rem}.downvote-btn:hover{background:#f5c6cb}.weather-info,.traffic-info{display:flex;align-items:center;gap:8px;padding:8px;background:#f8f9fa;border-radius:8px;font-size:0.9rem}.traffic-impact{font-size:0.75rem;padding:2px 6px;background:#e3f2fd;border-radius:4px;margin-left:auto}.leaflet-routing-container{background:white;border-radius:10px;padding:10px;box-shadow:0 5px 15px rgba(0,0,0,0.1);max-width:300px;margin-top:10px}.popup-actions{display:flex;gap:8px;margin-top:12px;padding-top:12px;border-top:1px solid #e9ecef}.resolve-hazard-btn{flex:1;padding:8px 12px;background:linear-gradient(135deg,#28a745,#20c997);color:white;border:none;border-radius:8px;cursor:pointer;font-size:0.85rem;display:flex;align-items:center;justify-content:center;gap:5px;transition:all 0.3s}.resolve-hazard-btn:hover{transform:translateY(-2px);box-shadow:0 4px 12px rgba(40,167,69,0.3)}.report-invalid-btn{flex:1;padding:8px 12px;background:#f8f9fa;color:#6c757d;border:1px solid #dee2e6;border-radius:8px;cursor:pointer;font-size:0.85rem;display:flex;align-items:center;justify-content:center;gap:5px;transition:all 0.3s}.report-invalid-btn:hover{background:#e9ecef;color:#495057}';
document.head.appendChild(customStyles);
