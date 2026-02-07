const express = require('express');
const cors = require('cors');
const fs = require('fs').promises;
const path = require('path');
const multer = require('multer');
const bcrypt = require('bcrypt');

const BCRYPT_SALT_ROUNDS = 10;

// Import database module
let db;
try {
  db = require('./database');
  console.log('✅ Database module loaded');
} catch (err) {
  console.log('⚠️ Database module not loaded, using file-based storage');
  db = null;
}

// Import SMS configuration
let smsConfig;
try {
  smsConfig = require('./sms-config');
  console.log('✅ SMS config loaded - Provider:', smsConfig.provider);
} catch (err) {
  console.log('⚠️ SMS config not found, using demo mode');
  smsConfig = { provider: 'demo' };
}

// Import Email configuration
let emailConfig;
try {
  emailConfig = require('./email-config');
  console.log('✅ Email config loaded');
} catch (err) {
  console.log('⚠️ Email config not found, password reset emails disabled');
  emailConfig = null;
}

// Crypto for generating secure tokens
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const AI_BACKEND_URL = process.env.AI_BACKEND_URL || 'http://localhost:5000';
const OBSTACLES_FILE = 'obstacles.json';
const USERS_FILE = 'users.json';

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, 'uploads/');
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

// Create directories if they don't exist
const createDirectories = async () => {
  try {
    await fs.mkdir('uploads', { recursive: true });
  } catch (err) {
    console.error('Error creating directories:', err);
  }
};

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Prevent caching of HTML pages for proper auth flow
app.use((req, res, next) => {
  if (req.path.endsWith('.html') || req.path === '/') {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
  }
  next();
});

app.use(express.static('.'));
app.use('/uploads', express.static('uploads'));

// ==================== HELPER FUNCTIONS ====================

const readObstacles = async () => {
  try {
    const data = await fs.readFile(OBSTACLES_FILE, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    console.log('Creating new obstacles file...');
    const sampleData = [
      {
        "id": 1,
        "type": "accident",
        "location": [40.7580, -73.9855],
        "severity": 4,
        "description": "Two-car collision, emergency services on site",
        "verified": true,
        "ai_verified": true,
        "ai_confidence": 0.89,
        "timestamp": Date.now() - 1800000,
        "reportedBy": "User_123",
        "upvotes": 8,
        "downvotes": 1,
        "photo": "https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?w=400&h=300&fit=crop"
      }
    ];
    await fs.writeFile(OBSTACLES_FILE, JSON.stringify(sampleData, null, 2));
    return sampleData;
  }
};

const writeObstacles = async (obstacles) => {
  await fs.writeFile(OBSTACLES_FILE, JSON.stringify(obstacles, null, 2));
};

// AI Backend communication helper
const callAIBackend = async (endpoint, method = 'GET', body = null) => {
  try {
    const options = {
      method,
      headers: { 'Content-Type': 'application/json' }
    };

    if (body) {
      options.body = JSON.stringify(body);
    }

    const response = await fetch(AI_BACKEND_URL + endpoint, options);
    return await response.json();
  } catch (error) {
    console.error('AI Backend call failed (' + endpoint + '):', error.message);
    return { success: false, error: 'AI Backend unavailable' };
  }
};

// Calculate distance using Haversine formula
const calculateDistance = (lat1, lon1, lat2, lon2) => {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
};

// ==================== OBSTACLE/HAZARD ROUTES ====================

// GET all obstacles
app.get('/api/obstacles', async (req, res) => {
  try {
    const obstacles = await readObstacles();
    res.json(obstacles);
  } catch (err) {
    console.error('Error reading obstacles:', err);
    res.status(500).json({ error: 'Failed to load obstacles' });
  }
});

// GET obstacles near location
app.get('/api/obstacles/nearby', async (req, res) => {
  try {
    const { lat, lng, radius = 10 } = req.query;
    const obstacles = await readObstacles();

    const nearbyObstacles = obstacles.filter(obstacle => {
      if (!lat || !lng) return true;
      const distance = calculateDistance(
        parseFloat(lat),
        parseFloat(lng),
        obstacle.location[0],
        obstacle.location[1]
      );
      return distance <= parseFloat(radius);
    });

    res.json(nearbyObstacles);
  } catch (err) {
    console.error('Error finding nearby obstacles:', err);
    res.status(500).json({ error: 'Failed to find nearby obstacles' });
  }
});

// POST new obstacle with AI verification
app.post('/api/obstacles', upload.single('photo'), async (req, res) => {
  try {
    const obstacles = await readObstacles();
    const location = JSON.parse(req.body.location);

    const newObstacle = {
      id: obstacles.length > 0 ? Math.max(...obstacles.map(o => o.id)) + 1 : 1,
      type: req.body.type,
      location: location,
      severity: parseInt(req.body.severity),
      description: req.body.description || 'No description provided',
      verified: false,
      ai_verified: false,
      ai_confidence: 0,
      ai_analysis: null,
      community_verified: false,
      timestamp: Date.now(),
      reportedBy: req.body.reportedBy || 'Anonymous_User',
      upvotes: 0,
      downvotes: 0,
      photo: req.file ? '/uploads/' + req.file.filename : null
    };

    // Call AI Backend for complete hazard analysis
    if (req.file) {
      try {
        const imageBuffer = await fs.readFile(req.file.path);
        const base64Image = imageBuffer.toString('base64');
        
        const aiAnalysis = await callAIBackend('/api/analyze-hazard', 'POST', {
          image: base64Image,
          hazard_type: req.body.type,
          lat: location[0],
          lng: location[1],
          user_id: newObstacle.reportedBy,
          severity: newObstacle.severity
        });

        if (aiAnalysis.success && aiAnalysis.data) {
          const data = aiAnalysis.data;

          if (data.hazard_verification) {
            newObstacle.ai_verified = data.hazard_verification.is_hazard;
            newObstacle.ai_confidence = data.hazard_verification.confidence;
            newObstacle.ai_predicted_type = data.hazard_verification.predicted_type;
          }

          newObstacle.ai_analysis = data;

          // AI analysis stored but NOT auto-verified - admin must verify manually
        }
      } catch (aiError) {
        console.error('AI verification failed:', aiError);
      }
    }

    obstacles.push(newObstacle);
    await writeObstacles(obstacles);

    // Also save to database if available
    if (db) {
      try {
        await db.createHazardReport({
          id: newObstacle.id,  // Sync ID with obstacles.json
          type: newObstacle.type,
          latitude: location[0],
          longitude: location[1],
          severity: newObstacle.severity,
          description: newObstacle.description,
          photo_path: newObstacle.photo,
          reported_by: newObstacle.reportedBy,
          ai_verified: newObstacle.ai_verified,
          ai_confidence: newObstacle.ai_confidence,
          ai_predicted_type: newObstacle.ai_predicted_type,
          ai_analysis: newObstacle.ai_analysis,
          status: 'pending',
          show_on_map: false  // Only admin verification shows on map
        });
        console.log('? Hazard saved to database');
      } catch (dbError) {
        console.error('Database save failed:', dbError);
      }
    }

    res.status(201).json(newObstacle);
  } catch (err) {
    console.error('Error creating obstacle:', err);
    res.status(500).json({ error: 'Failed to create obstacle' });
  }
});

// PUT update obstacle
app.put('/api/obstacles/:id', async (req, res) => {
  try {
    const obstacles = await readObstacles();
    const id = parseInt(req.params.id);
    const obstacleIndex = obstacles.findIndex(o => o.id === id);

    if (obstacleIndex === -1) {
      return res.status(404).json({ error: 'Obstacle not found' });
    }

    const oldObstacle = obstacles[obstacleIndex];

    obstacles[obstacleIndex] = {
      ...oldObstacle,
      ...req.body,
      id: oldObstacle.id
    };

    if (req.body.verified !== undefined && oldObstacle.verified !== req.body.verified) {
      try {
        await callAIBackend('/api/trust/' + oldObstacle.reportedBy + '/update', 'POST', {
          is_verified: req.body.verified
        });
      } catch (trustError) {
        console.error('Trust update failed:', trustError);
      }
    }

    await writeObstacles(obstacles);
    res.json(obstacles[obstacleIndex]);
  } catch (err) {
    console.error('Error updating obstacle:', err);
    res.status(500).json({ error: 'Failed to update obstacle' });
  }
});

// Upvote/Downvote obstacle
app.post('/api/obstacles/:id/vote', async (req, res) => {
  try {
    const obstacles = await readObstacles();
    const id = parseInt(req.params.id);
    const { vote } = req.body;

    const obstacleIndex = obstacles.findIndex(o => o.id === id);
    if (obstacleIndex === -1) {
      return res.status(404).json({ error: 'Obstacle not found' });
    }

    if (vote === 'up') {
      obstacles[obstacleIndex].upvotes = (obstacles[obstacleIndex].upvotes || 0) + 1;
    } else if (vote === 'down') {
      obstacles[obstacleIndex].downvotes = (obstacles[obstacleIndex].downvotes || 0) + 1;
    }

    const upvotes = obstacles[obstacleIndex].upvotes || 0;
    const downvotes = obstacles[obstacleIndex].downvotes || 0;
    if (upvotes >= 5 && upvotes / (upvotes + downvotes) >= 0.7) {
      obstacles[obstacleIndex].community_verified = true;
      obstacles[obstacleIndex].verified = true;
    }

    await writeObstacles(obstacles);
    res.json(obstacles[obstacleIndex]);
  } catch (err) {
    console.error('Error voting on obstacle:', err);
    res.status(500).json({ error: 'Failed to vote' });
  }
});

// DELETE obstacle
app.delete('/api/obstacles/:id', async (req, res) => {
  try {
    const obstacles = await readObstacles();
    const id = parseInt(req.params.id);
    const filteredObstacles = obstacles.filter(o => o.id !== id);

    if (filteredObstacles.length === obstacles.length) {
      return res.status(404).json({ error: 'Obstacle not found' });
    }

    await writeObstacles(filteredObstacles);
    res.json({ message: 'Obstacle deleted successfully' });
  } catch (err) {
    console.error('Error deleting obstacle:', err);
    res.status(500).json({ error: 'Failed to delete obstacle' });
  }
});

// ==================== AI INTEGRATION ROUTES ====================

// Verify hazard image
app.post('/api/ai/verify-hazard', upload.single('photo'), async (req, res) => {
  try {
    let imageData;

    if (req.file) {
      const imageBuffer = await fs.readFile(req.file.path);
      imageData = imageBuffer.toString('base64');
    } else if (req.body.image) {
      imageData = req.body.image;
    } else {
      return res.status(400).json({ error: 'No image provided' });
    }

    const result = await callAIBackend('/api/verify-hazard', 'POST', {
      image: imageData,
      hazard_type: req.body.hazard_type || req.body.type
    });

    res.json(result);
  } catch (err) {
    console.error('Error verifying hazard:', err);
    res.status(500).json({ error: 'Verification failed' });
  }
});

// Get traffic prediction
app.get('/api/ai/traffic', async (req, res) => {
  try {
    const { lat, lng, weather } = req.query;

    if (!lat || !lng) {
      return res.status(400).json({ error: 'Latitude and longitude required' });
    }

    const result = await callAIBackend('/api/predict-traffic', 'POST', {
      lat: parseFloat(lat),
      lng: parseFloat(lng),
      weather: weather || 'clear'
    });

    res.json(result);
  } catch (err) {
    console.error('Error getting traffic prediction:', err);
    res.status(500).json({ error: 'Traffic prediction failed' });
  }
});

// Get optimized route
app.post('/api/ai/optimize-route', async (req, res) => {
  try {
    const { start, end, route_type, weather } = req.body;

    if (!start || !end) {
      return res.status(400).json({ error: 'Start and end coordinates required' });
    }

    const obstacles = await readObstacles();
    const hazards = obstacles
      .filter(o => o.verified)
      .map(o => ({
        id: o.id,
        latitude: o.location[0],
        longitude: o.location[1],
        severity: o.severity,
        ai_verified: o.ai_verified,
        community_verified: o.community_verified
      }));

    const result = await callAIBackend('/api/optimize-route', 'POST', {
      start,
      end,
      hazards,
      weather: weather || 'clear',
      route_type: route_type || 'fastest'
    });

    res.json(result);
  } catch (err) {
    console.error('Error optimizing route:', err);
    res.status(500).json({ error: 'Route optimization failed' });
  }
});

// Get smart route (combined analysis)
app.post('/api/ai/smart-route', async (req, res) => {
  try {
    const { start, end, route_type } = req.body;

    if (!start || !end) {
      return res.status(400).json({ error: 'Start and end coordinates required' });
    }

    const obstacles = await readObstacles();
    const hazards = obstacles
      .filter(o => o.verified)
      .map(o => ({
        id: o.id,
        latitude: o.location[0],
        longitude: o.location[1],
        severity: o.severity,
        type: o.type,
        ai_verified: o.ai_verified
      }));

    const result = await callAIBackend('/api/smart-route', 'POST', {
      start,
      end,
      hazards,
      route_type: route_type || 'fastest'
    });

    res.json(result);
  } catch (err) {
    console.error('Error getting smart route:', err);
    res.status(500).json({ error: 'Smart routing failed' });
  }
});

// ==================== TRUST SYSTEM ROUTES ====================

app.get('/api/trust/:userId', async (req, res) => {
  try {
    const result = await callAIBackend('/api/trust/' + req.params.userId);
    res.json(result);
  } catch (err) {
    console.error('Error getting trust score:', err);
    res.status(500).json({ error: 'Failed to get trust score' });
  }
});

app.get('/api/trust-leaderboard', async (req, res) => {
  try {
    const limit = req.query.limit || 10;
    const result = await callAIBackend('/api/trust/leaderboard?limit=' + limit);
    res.json(result);
  } catch (err) {
    console.error('Error getting leaderboard:', err);
    res.status(500).json({ error: 'Failed to get leaderboard' });
  }
});

// ==================== WEATHER ROUTES ====================

app.get('/api/weather', async (req, res) => {
  try {
    const { lat, lng } = req.query;

    if (!lat || !lng) {
      return res.status(400).json({ error: 'Latitude and longitude required' });
    }

    const result = await callAIBackend('/api/weather?lat=' + lat + '&lng=' + lng);
    res.json(result);
  } catch (err) {
    console.error('Error getting weather:', err);
    res.status(500).json({ error: 'Failed to get weather' });
  }
});

app.get('/api/weather/traffic-impact', async (req, res) => {
  try {
    const { lat, lng } = req.query;

    if (!lat || !lng) {
      return res.status(400).json({ error: 'Latitude and longitude required' });
    }

    const result = await callAIBackend('/api/weather/traffic-impact?lat=' + lat + '&lng=' + lng);
    res.json(result);
  } catch (err) {
    console.error('Error getting traffic impact:', err);
    res.status(500).json({ error: 'Failed to get traffic impact' });
  }
});

// ==================== ADMIN ROUTES ====================

// Admin Login
app.post('/api/admin/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    
    if (db) {
      // Get admin by username or email
      const admin = await db.getAdminByUsername ? await db.getAdminByUsername(username) : await db.authenticateAdmin(username, password);
      
      if (admin) {
        // Check if password verification is needed (for getAdminByUsername)
        let isValid = true;
        if (db.getAdminByUsername) {
          if (admin.password_hash && admin.password_hash.startsWith('$2')) {
            isValid = await bcrypt.compare(password, admin.password_hash);
          } else {
            isValid = admin.password_hash === password;
          }
        }
        
        if (isValid) {
          res.json({ success: true, user: { id: admin.id, username: admin.username, role: admin.role, email: admin.email, isLegacyAdmin: true } });
        } else {
          res.status(401).json({ success: false, error: 'Invalid credentials' });
        }
      } else {
        res.status(401).json({ success: false, error: 'Invalid credentials' });
      }
    } else {
      // Fallback authentication
      if (username === 'admin' && password === 'admin123') {
        res.json({ success: true, user: { username: 'admin', role: 'admin' } });
      } else {
        res.status(401).json({ success: false, error: 'Invalid credentials' });
      }
    }
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ success: false, error: 'Login failed' });
  }
});

// Get legacy admin profile
app.get('/api/admin/profile/:username', async (req, res) => {
  try {
    const { username } = req.params;
    
    if (!db || !db.getLegacyAdminProfile) {
      return res.status(500).json({ error: 'Database not available' });
    }
    
    const admin = await db.getLegacyAdminProfile(username);
    
    if (!admin) {
      return res.status(404).json({ error: 'Admin not found' });
    }
    
    res.json({
      id: admin.id,
      username: admin.username,
      email: admin.email || '',
      role: admin.role,
      created_at: admin.created_at
    });
  } catch (err) {
    console.error('Error getting admin profile:', err);
    res.status(500).json({ error: 'Failed to get admin profile' });
  }
});

// Update legacy admin profile
app.put('/api/admin/profile/:username', async (req, res) => {
  try {
    const { username } = req.params;
    const { newUsername, email } = req.body;
    
    if (!db || !db.updateLegacyAdminProfile) {
      return res.status(500).json({ error: 'Database not available' });
    }
    
    // Validate inputs
    if (newUsername && newUsername.length < 3) {
      return res.status(400).json({ error: 'Username must be at least 3 characters' });
    }
    
    if (email) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return res.status(400).json({ error: 'Invalid email format' });
      }
    }
    
    const result = await db.updateLegacyAdminProfile(username, { newUsername, email });
    
    if (result.success) {
      // Get updated profile
      const updatedAdmin = await db.getLegacyAdminProfile(result.newUsername);
      res.json({ 
        success: true, 
        message: 'Profile updated successfully',
        admin: updatedAdmin
      });
    } else {
      res.status(400).json({ error: 'Failed to update profile' });
    }
  } catch (err) {
    console.error('Error updating admin profile:', err);
    if (err.message.includes('Username already exists')) {
      res.status(400).json({ error: 'Username already exists' });
    } else {
      res.status(500).json({ error: 'Failed to update admin profile' });
    }
  }
});

// Get all hazards for admin
app.get('/api/admin/hazards', async (req, res) => {
  try {
    if (db) {
      const filters = {
        status: req.query.status,
        type: req.query.type,
        from_date: req.query.from_date,
        to_date: req.query.to_date,
        limit: req.query.limit
      };
      const hazards = await db.getAllHazardReports(filters);
      res.json(hazards);
    } else {
      // Fallback to file-based
      const obstacles = await readObstacles();
      const hazards = obstacles.map(o => ({
        id: o.id,
        type: o.type,
        latitude: o.location[0],
        longitude: o.location[1],
        severity: o.severity,
        description: o.description,
        photo_path: o.photo,
        reported_by: o.reportedBy,
        status: o.rejected ? 'rejected' : (o.verified ? 'verified' : 'pending'),
        ai_verified: o.ai_verified ? 1 : 0,
        ai_confidence: o.ai_confidence || 0,
        created_at: new Date(o.timestamp).toISOString(),
        show_on_map: o.verified ? 1 : 0
      }));
      res.json(hazards);
    }
  } catch (err) {
    console.error('Error getting hazards:', err);
    res.status(500).json({ error: 'Failed to get hazards' });
  }
});

// Get pending hazards
app.get('/api/admin/hazards/pending', async (req, res) => {
  try {
    if (db) {
      const hazards = await db.getPendingHazards();
      res.json(hazards);
    } else {
      const obstacles = await readObstacles();
      const pending = obstacles
        .filter(o => !o.verified && !o.rejected)
        .map(o => ({
          id: o.id,
          type: o.type,
          latitude: o.location[0],
          longitude: o.location[1],
          severity: o.severity,
          description: o.description,
          photo_path: o.photo,
          reported_by: o.reportedBy,
          status: 'pending',
          ai_verified: 0,
          ai_confidence: o.ai_confidence || 0,
          created_at: new Date(o.timestamp).toISOString()
        }));
      res.json(pending);
    }
  } catch (err) {
    console.error('Error getting pending hazards:', err);
    res.status(500).json({ error: 'Failed to get pending hazards' });
  }
});

// Get verified hazards for map
app.get('/api/admin/hazards/verified', async (req, res) => {
  try {
    if (db) {
      const hazards = await db.getVerifiedHazards();
      res.json(hazards);
    } else {
      const obstacles = await readObstacles();
      const verified = obstacles
        .filter(o => o.verified)
        .map(o => ({
          id: o.id,
          type: o.type,
          latitude: o.location[0],
          longitude: o.location[1],
          severity: o.severity,
          description: o.description,
          photo_path: o.photo,
          reported_by: o.reportedBy,
          status: 'verified',
          created_at: new Date(o.timestamp).toISOString()
        }));
      res.json(verified);
    }
  } catch (err) {
    console.error('Error getting verified hazards:', err);
    res.status(500).json({ error: 'Failed to get verified hazards' });
  }
});

// Get single hazard by ID
app.get('/api/admin/hazards/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    
    if (db) {
      const hazard = await db.getHazardById(id);
      if (hazard) {
        res.json(hazard);
      } else {
        res.status(404).json({ error: 'Hazard not found' });
      }
    } else {
      const obstacles = await readObstacles();
      const obstacle = obstacles.find(o => o.id === id);
      if (obstacle) {
        res.json({
          id: obstacle.id,
          type: obstacle.type,
          latitude: obstacle.location[0],
          longitude: obstacle.location[1],
          severity: obstacle.severity,
          description: obstacle.description,
          photo_path: obstacle.photo,
          reported_by: obstacle.reportedBy,
          status: obstacle.rejected ? 'rejected' : (obstacle.verified ? 'verified' : 'pending'),
          ai_verified: obstacle.ai_verified ? 1 : 0,
          ai_confidence: obstacle.ai_confidence || 0,
          ai_predicted_type: obstacle.ai_predicted_type,
          rejection_reason: obstacle.rejectionReason,
          created_at: new Date(obstacle.timestamp).toISOString()
        });
      } else {
        res.status(404).json({ error: 'Hazard not found' });
      }
    }
  } catch (err) {
    console.error('Error getting hazard:', err);
    res.status(500).json({ error: 'Failed to get hazard' });
  }
});

// Verify hazard (admin)
app.post('/api/admin/hazards/:id/verify', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { admin, notes } = req.body;
    
    if (db) {
      const result = await db.verifyHazard(id, admin || 'admin', notes || '');
      
      // Also update obstacles.json for consistency
      const obstacles = await readObstacles();
      const idx = obstacles.findIndex(o => o.id === id);
      if (idx !== -1) {
        obstacles[idx].verified = true;
        obstacles[idx].verifiedBy = admin;
        obstacles[idx].verifiedAt = new Date().toISOString();
        await writeObstacles(obstacles);
      }
      
      res.json({ success: true, ...result });
    } else {
      const obstacles = await readObstacles();
      const idx = obstacles.findIndex(o => o.id === id);
      if (idx === -1) {
        return res.status(404).json({ error: 'Hazard not found' });
      }
      obstacles[idx].verified = true;
      obstacles[idx].verifiedBy = admin;
      obstacles[idx].verifiedAt = new Date().toISOString();
      await writeObstacles(obstacles);
      res.json({ success: true });
    }
  } catch (err) {
    console.error('Error verifying hazard:', err);
    res.status(500).json({ error: 'Failed to verify hazard' });
  }
});

// Reject hazard (admin)
app.post('/api/admin/hazards/:id/reject', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { admin, reason } = req.body;
    
    if (db) {
      const result = await db.rejectHazard(id, admin || 'admin', reason || '');
      
      // Also update obstacles.json
      const obstacles = await readObstacles();
      const idx = obstacles.findIndex(o => o.id === id);
      if (idx !== -1) {
        obstacles[idx].rejected = true;
        obstacles[idx].verified = false;
        obstacles[idx].rejectedBy = admin;
        obstacles[idx].rejectionReason = reason;
        await writeObstacles(obstacles);
      }
      
      res.json({ success: true, ...result });
    } else {
      const obstacles = await readObstacles();
      const idx = obstacles.findIndex(o => o.id === id);
      if (idx === -1) {
        return res.status(404).json({ error: 'Hazard not found' });
      }
      obstacles[idx].rejected = true;
      obstacles[idx].verified = false;
      obstacles[idx].rejectedBy = admin;
      obstacles[idx].rejectionReason = reason;
      await writeObstacles(obstacles);
      res.json({ success: true });
    }
  } catch (err) {
    console.error('Error rejecting hazard:', err);
    res.status(500).json({ error: 'Failed to reject hazard' });
  }
});

// Delete hazard (admin)
app.delete('/api/admin/hazards/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    
    if (db) {
      await db.deleteHazard(id);
    }
    
    // Also delete from obstacles.json
    const obstacles = await readObstacles();
    const filtered = obstacles.filter(o => o.id !== id);
    await writeObstacles(filtered);
    
    res.json({ success: true });
  } catch (err) {
    console.error('Error deleting hazard:', err);
    res.status(500).json({ error: 'Failed to delete hazard' });
  }
});

// Resolve hazard (archives it and removes from active)
app.post('/api/admin/hazards/:id/resolve', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { resolved_by, reason, notes } = req.body;
    
    if (db) {
      const result = await db.resolveHazard(id, resolved_by || 'Admin', reason || 'Hazard cleared', notes || '');
      
      // Also remove from obstacles.json
      const obstacles = await readObstacles();
      const filtered = obstacles.filter(o => o.id !== id);
      await writeObstacles(filtered);
      
      res.json({ success: true, ...result });
    } else {
      // Fallback: just delete from obstacles.json
      const obstacles = await readObstacles();
      const filtered = obstacles.filter(o => o.id !== id);
      await writeObstacles(filtered);
      res.json({ success: true, message: 'Hazard resolved (no database archive)' });
    }
  } catch (err) {
    console.error('Error resolving hazard:', err);
    res.status(500).json({ error: 'Failed to resolve hazard' });
  }
});

// Resolve hazard from main API (for users)
app.post('/api/obstacles/:id/resolve', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { resolved_by, reason } = req.body;
    
    if (db) {
      const result = await db.resolveHazard(id, resolved_by || 'Community User', reason || 'Hazard cleared by community', '');
      
      // Also remove from obstacles.json
      const obstacles = await readObstacles();
      const filtered = obstacles.filter(o => o.id !== id);
      await writeObstacles(filtered);
      
      res.json({ success: true, ...result });
    } else {
      // Fallback: just delete from obstacles.json
      const obstacles = await readObstacles();
      const filtered = obstacles.filter(o => o.id !== id);
      await writeObstacles(filtered);
      res.json({ success: true });
    }
  } catch (err) {
    console.error('Error resolving hazard:', err);
    res.status(500).json({ error: 'Failed to resolve hazard' });
  }
});

// Get all resolved hazards (admin)
app.get('/api/admin/resolved-hazards', async (req, res) => {
  try {
    if (db) {
      const filters = {
        type: req.query.type,
        from_date: req.query.from_date,
        to_date: req.query.to_date,
        limit: req.query.limit ? parseInt(req.query.limit) : null
      };
      const resolved = await db.getResolvedHazards(filters);
      res.json(resolved);
    } else {
      res.json([]);
    }
  } catch (err) {
    console.error('Error getting resolved hazards:', err);
    res.status(500).json({ error: 'Failed to get resolved hazards' });
  }
});

// Get single resolved hazard
app.get('/api/admin/resolved-hazards/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (db) {
      const resolved = await db.getResolvedHazardById(id);
      if (resolved) {
        res.json(resolved);
      } else {
        res.status(404).json({ error: 'Resolved hazard not found' });
      }
    } else {
      res.status(404).json({ error: 'Database not available' });
    }
  } catch (err) {
    console.error('Error getting resolved hazard:', err);
    res.status(500).json({ error: 'Failed to get resolved hazard' });
  }
});

// Restore a resolved hazard back to active
app.post('/api/admin/resolved-hazards/:id/restore', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { admin_user } = req.body;
    
    if (db) {
      const result = await db.restoreHazard(id, admin_user || 'Admin');
      
      // Get the restored hazard and add to obstacles.json
      const hazard = await db.getHazardById(result.new_id);
      if (hazard) {
        const obstacles = await readObstacles();
        obstacles.push({
          id: hazard.id,
          type: hazard.type,
          location: [hazard.latitude, hazard.longitude],
          severity: hazard.severity,
          description: hazard.description,
          verified: true,
          ai_verified: hazard.ai_verified === 1,
          ai_confidence: hazard.ai_confidence,
          timestamp: Date.now(),
          reportedBy: hazard.reported_by,
          upvotes: hazard.upvotes,
          downvotes: hazard.downvotes,
          photo: hazard.photo_path
        });
        await writeObstacles(obstacles);
      }
      
      res.json({ success: true, ...result });
    } else {
      res.status(400).json({ error: 'Database not available' });
    }
  } catch (err) {
    console.error('Error restoring hazard:', err);
    res.status(500).json({ error: 'Failed to restore hazard' });
  }
});

// Delete resolved hazard permanently
app.delete('/api/admin/resolved-hazards/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (db) {
      await db.deleteResolvedHazard(id);
      res.json({ success: true });
    } else {
      res.status(400).json({ error: 'Database not available' });
    }
  } catch (err) {
    console.error('Error deleting resolved hazard:', err);
    res.status(500).json({ error: 'Failed to delete resolved hazard' });
  }
});

// Get admin statistics
app.get('/api/admin/stats', async (req, res) => {
  try {
    if (db) {
      const stats = await db.getStatistics();
      res.json(stats);
    } else {
      const obstacles = await readObstacles();
      res.json({
        total: obstacles.length,
        pending: obstacles.filter(o => !o.verified && !o.rejected).length,
        verified: obstacles.filter(o => o.verified).length,
        rejected: obstacles.filter(o => o.rejected).length,
        ai_verified: obstacles.filter(o => o.ai_verified).length,
        on_map: obstacles.filter(o => o.verified).length,
        resolved: 0
      });
    }
  } catch (err) {
    console.error('Error getting stats:', err);
    res.status(500).json({ error: 'Failed to get stats' });
  }
});

// ==================== STATS ROUTES ====================

app.get('/api/stats', async (req, res) => {
  try {
    const obstacles = await readObstacles();
    const verifiedCount = obstacles.filter(o => o.verified).length;
    const aiVerifiedCount = obstacles.filter(o => o.ai_verified).length;
    const communityVerifiedCount = obstacles.filter(o => o.community_verified).length;
    const activeCount = obstacles.filter(o =>
      (Date.now() - o.timestamp) < 24 * 60 * 60 * 1000
    ).length;

    res.json({
      total: obstacles.length,
      verified: verifiedCount,
      ai_verified: aiVerifiedCount,
      community_verified: communityVerifiedCount,
      active: activeCount,
      avoided: Math.floor(verifiedCount * 2.5)
    });
  } catch (err) {
    console.error('Error getting stats:', err);
    res.status(500).json({ error: 'Failed to get stats' });
  }
});

// Health check
app.get('/api/health', async (req, res) => {
  let aiStatus = 'unavailable';
  let dbStatus = db ? 'connected' : 'not configured';

  try {
    const aiHealth = await callAIBackend('/api/health');
    if (aiHealth.success) {
      aiStatus = 'healthy';
    }
  } catch (e) {
    aiStatus = 'unavailable';
  }

  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    services: {
      main_server: 'healthy',
      ai_backend: aiStatus,
      database: dbStatus
    }
  });
});

// ==================== USER AUTHENTICATION ROUTES ====================

// Generate simple token (in production, use JWT)
const generateToken = (userId) => {
  return Buffer.from(`${userId}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`).toString('base64');
};

// Send SMS function using configured provider
async function sendSMS(phone, otp) {
  const provider = smsConfig.provider;
  const message = `Your SmartPath AI verification code is: ${otp}. Valid for 5 minutes.`;
  
  console.log(`📱 Sending OTP ${otp} to ${phone} via ${provider}`);
  
  // Check if provider is configured
  if (provider === 'demo') {
    console.log(`📱 [DEMO MODE] SMS to ${phone}: ${message}`);
    return { success: true, demo: true };
  }
  
  // Fast2SMS (India - Free)
  if (provider === 'fast2sms') {
    const apiKey = smsConfig.fast2sms?.apiKey;
    
    if (!apiKey || apiKey === 'PASTE_YOUR_FAST2SMS_API_KEY_HERE') {
      console.log('⚠️ Fast2SMS API key not configured');
      return { success: true, demo: true };
    }
    
    try {
      // Use Quick SMS route (works without DLT verification)
      const response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          'authorization': apiKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          route: 'q',  // Quick SMS route - no DLT required
          message: `Your SmartPath AI verification code is: ${otp}. Valid for 5 minutes.`,
          language: 'english',
          flash: 0,
          numbers: phone
        })
      });
      
      const data = await response.json();
      console.log('📱 Fast2SMS Response:', data);
      
      if (data.return === true) {
        return { success: true, sent: true };
      } else {
        console.error('Fast2SMS Error:', data.message);
        return { success: false, error: data.message || 'SMS sending failed' };
      }
    } catch (error) {
      console.error('Fast2SMS Error:', error);
      return { success: false, error: error.message };
    }
  }
  
  // Twilio (International)
  if (provider === 'twilio') {
    const { accountSid, authToken, fromNumber } = smsConfig.twilio || {};
    
    if (!accountSid || accountSid === 'YOUR_TWILIO_ACCOUNT_SID') {
      console.log('⚠️ Twilio credentials not configured');
      return { success: true, demo: true };
    }
    
    try {
      const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
      const auth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
      
      const response = await fetch(twilioUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({
          To: `+91${phone}`,
          From: fromNumber,
          Body: message
        })
      });
      
      const data = await response.json();
      console.log('📱 Twilio Response:', data);
      
      if (data.sid) {
        return { success: true, sent: true };
      } else {
        console.error('Twilio Error:', data.message);
        return { success: false, error: data.message || 'SMS sending failed' };
      }
    } catch (error) {
      console.error('Twilio Error:', error);
      return { success: false, error: error.message };
    }
  }
  
  // MSG91 (India)
  if (provider === 'msg91') {
    const { apiKey, templateId } = smsConfig.msg91 || {};
    
    if (!apiKey || apiKey === 'YOUR_MSG91_API_KEY') {
      console.log('⚠️ MSG91 API key not configured');
      return { success: true, demo: true };
    }
    
    try {
      const response = await fetch('https://control.msg91.com/api/v5/otp', {
        method: 'POST',
        headers: {
          'authkey': apiKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          template_id: templateId,
          mobile: `91${phone}`,
          otp: otp
        })
      });
      
      const data = await response.json();
      console.log('📱 MSG91 Response:', data);
      
      if (data.type === 'success') {
        return { success: true, sent: true };
      } else {
        console.error('MSG91 Error:', data.message);
        return { success: false, error: data.message || 'SMS sending failed' };
      }
    } catch (error) {
      console.error('MSG91 Error:', error);
      return { success: false, error: error.message };
    }
  }
  
  // TextLocal
  if (provider === 'textlocal') {
    const { apiKey, sender } = smsConfig.textlocal || {};
    
    if (!apiKey || apiKey === 'YOUR_TEXTLOCAL_API_KEY') {
      console.log('⚠️ TextLocal API key not configured');
      return { success: true, demo: true };
    }
    
    try {
      const params = new URLSearchParams({
        apikey: apiKey,
        numbers: `91${phone}`,
        message: message,
        sender: sender || 'TXTLCL'
      });
      
      const response = await fetch(`https://api.textlocal.in/send/?${params}`);
      const data = await response.json();
      console.log('📱 TextLocal Response:', data);
      
      if (data.status === 'success') {
        return { success: true, sent: true };
      } else {
        console.error('TextLocal Error:', data.errors);
        return { success: false, error: data.errors?.[0]?.message || 'SMS sending failed' };
      }
    } catch (error) {
      console.error('TextLocal Error:', error);
      return { success: false, error: error.message };
    }
  }
  
  return { success: true, demo: true };
}

// Send OTP
app.post('/api/users/send-otp', async (req, res) => {
  try {
    const { phone } = req.body;
    
    if (!phone || phone.length !== 10) {
      return res.status(400).json({ error: 'Invalid phone number. Must be 10 digits.' });
    }
    
    // Validate phone number (only digits)
    if (!/^\d{10}$/.test(phone)) {
      return res.status(400).json({ error: 'Phone number must contain only digits' });
    }

    let otp;
    if (db) {
      const result = await db.generateOTP(phone);
      otp = result.otp;
    } else {
      otp = Math.floor(100000 + Math.random() * 900000).toString();
    }
    
    // Send SMS
    const smsResult = await sendSMS(phone, otp);
    
    console.log(`📱 OTP for ${phone}: ${otp} | SMS Result:`, smsResult);
    
    if (smsResult.sent) {
      // SMS was actually sent to the phone
      res.json({ 
        success: true, 
        message: 'OTP sent to your mobile number!'
      });
    } else if (smsResult.demo) {
      // Demo mode - show OTP to user
      res.json({ 
        success: true, 
        message: 'Demo Mode - OTP shown below (configure SMS provider for real SMS)',
        otp: otp,
        demo: true
      });
    } else {
      // SMS failed
      res.json({ 
        success: true, 
        message: 'SMS service error. Use this OTP for testing.',
        otp: otp,
        demo: true,
        error: smsResult.error
      });
    }
  } catch (err) {
    console.error('Error sending OTP:', err);
    res.status(500).json({ error: 'Failed to send OTP' });
  }
});

// Verify OTP
app.post('/api/users/verify-otp', async (req, res) => {
  try {
    const { phone, otp } = req.body;
    
    if (!phone || !otp) {
      return res.status(400).json({ error: 'Phone and OTP are required' });
    }

    if (db) {
      const result = await db.verifyOTP(phone, otp);
      res.json(result);
    } else {
      // Demo mode - accept any 6-digit OTP
      if (otp.length === 6) {
        res.json({ success: true });
      } else {
        res.json({ success: false, error: 'Invalid OTP' });
      }
    }
  } catch (err) {
    console.error('Error verifying OTP:', err);
    res.status(500).json({ error: 'Failed to verify OTP' });
  }
});

// User Signup
app.post('/api/users/signup', async (req, res) => {
  try {
    const { firstName, lastName, email, phone, password } = req.body;
    
    // Validation
    if (!firstName || !lastName || !email || !phone || !password) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }

    if (db) {
      // Check if user already exists
      const existingEmail = await db.getAppUserByEmail(email);
      if (existingEmail) {
        return res.status(400).json({ error: 'Email already registered' });
      }

      const existingPhone = await db.getAppUserByPhone(phone);
      if (existingPhone) {
        return res.status(400).json({ error: 'Phone number already registered' });
      }

      // Hash password securely with bcrypt
      const hashedPassword = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
      
      const user = await db.createAppUser({
        firstName,
        lastName,
        email,
        phone,
        password: hashedPassword
      });

      res.json({ 
        success: true, 
        message: 'Account created successfully',
        userId: user.id
      });
    } else {
      // Demo mode without database
      res.json({ 
        success: true, 
        message: 'Account created successfully (demo mode)'
      });
    }
  } catch (err) {
    console.error('Error during signup:', err);
    res.status(500).json({ error: err.message || 'Signup failed' });
  }
});

// User Login
app.post('/api/users/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    if (db) {
      // Get user by email first
      const user = await db.getAppUserByEmail(email);
      
      if (!user || !user.is_active) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }
      
      // Verify password (supports both bcrypt hash and plain text for backward compatibility)
      let isValid = false;
      if (user.password_hash && user.password_hash.startsWith('$2')) {
        // Password is bcrypt hashed
        isValid = await bcrypt.compare(password, user.password_hash);
      } else {
        // Plain text password (legacy)
        isValid = user.password_hash === password;
      }
      
      if (isValid) {
        // Update last login
        db.updateLastLogin && db.updateLastLogin(user.id);
        
        const token = generateToken(user.id);
        res.json({
          success: true,
          token,
          user: {
            id: user.id,
            firstName: user.first_name,
            lastName: user.last_name,
            email: user.email,
            phone: user.phone,
            isAdmin: user.is_admin === 1
          }
        });
      } else {
        res.status(401).json({ error: 'Invalid email or password' });
      }
    } else {
      // Demo mode - accept any login
      const token = generateToken('demo');
      res.json({
        success: true,
        token,
        user: {
          id: 1,
          firstName: 'Demo',
          lastName: 'User',
          email: email,
          phone: '0000000000',
          isAdmin: false
        }
      });
    }
  } catch (err) {
    console.error('Error during login:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

// ==================== FORGOT PASSWORD API ====================

// Request password reset (sends email)
app.post('/api/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    
    if (!email) {
      return res.status(400).json({ error: 'Email is required' });
    }
    
    if (!db) {
      return res.status(500).json({ error: 'Database not available' });
    }
    
    // Check if user exists
    const user = await db.getUserForPasswordReset(email);
    
    // Also check admin users
    const admin = await db.getAdminForPasswordReset(email);
    
    const targetUser = user || admin;
    const userType = user ? 'user' : (admin ? 'admin' : null);
    
    if (!targetUser) {
      // Don't reveal if email exists - security best practice
      return res.json({ 
        success: true, 
        message: 'If an account exists with this email, a password reset link has been sent.' 
      });
    }
    
    // Generate secure token
    const resetToken = crypto.randomBytes(32).toString('hex');
    
    // Token expires in 1 hour
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    
    // Save token to database
    const recipientEmail = targetUser.email || email;
    await db.createPasswordResetToken(
      targetUser.id, 
      userType, 
      recipientEmail,
      resetToken, 
      expiresAt
    );
    
    // Check if we have a valid email to send to
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const isValidEmail = emailRegex.test(recipientEmail);
    
    // Send email if email config is available and email is valid
    if (emailConfig && emailConfig.sendPasswordResetEmail && isValidEmail) {
      const emailSent = await emailConfig.sendPasswordResetEmail(
        recipientEmail,
        resetToken,
        targetUser.first_name || 'User'
      );
      
      if (!emailSent) {
        console.log('⚠️ Email sending failed, but token was created');
      }
    } else if (!isValidEmail) {
      console.log('⚠️ No valid email for user. They may need to add an email to reset password.');
    } else {
      console.log('⚠️ Email config not available. Reset token:', resetToken);
    }
    
    res.json({ 
      success: true, 
      message: 'If an account exists with this email, a password reset link has been sent.',
      // Only include token in development for testing
      ...(process.env.NODE_ENV !== 'production' && { debugToken: resetToken })
    });
    
  } catch (err) {
    console.error('Error in forgot password:', err);
    res.status(500).json({ error: 'Failed to process request' });
  }
});

// Validate reset token
app.get('/api/reset-password/validate', async (req, res) => {
  try {
    const { token } = req.query;
    
    if (!token) {
      return res.status(400).json({ valid: false, error: 'Token is required' });
    }
    
    if (!db) {
      return res.status(500).json({ valid: false, error: 'Database not available' });
    }
    
    const tokenData = await db.validatePasswordResetToken(token);
    
    if (!tokenData) {
      return res.status(400).json({ valid: false, error: 'Invalid or expired token' });
    }
    
    res.json({ 
      valid: true, 
      email: tokenData.email,
      userType: tokenData.user_type
    });
    
  } catch (err) {
    console.error('Error validating reset token:', err);
    res.status(500).json({ valid: false, error: 'Failed to validate token' });
  }
});

// Reset password with token
app.post('/api/reset-password', async (req, res) => {
  try {
    const { token, newPassword } = req.body;
    
    if (!token || !newPassword) {
      return res.status(400).json({ error: 'Token and new password are required' });
    }
    
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }
    
    if (!db) {
      return res.status(500).json({ error: 'Database not available' });
    }
    
    // Validate token
    const tokenData = await db.validatePasswordResetToken(token);
    
    if (!tokenData) {
      return res.status(400).json({ error: 'Invalid or expired token' });
    }
    
    // Hash new password
    const hashedPassword = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
    
    // Update password based on user type
    let result;
    if (tokenData.user_type === 'admin') {
      result = await db.updateAdminPassword(tokenData.user_id, hashedPassword);
    } else {
      result = await db.updateUserPassword(tokenData.user_id, hashedPassword);
    }
    
    if (!result.success) {
      return res.status(500).json({ error: 'Failed to update password' });
    }
    
    // Mark token as used
    await db.markPasswordResetTokenUsed(token);
    
    res.json({ 
      success: true, 
      message: 'Password has been reset successfully. You can now login with your new password.' 
    });
    
  } catch (err) {
    console.error('Error resetting password:', err);
    res.status(500).json({ error: 'Failed to reset password' });
  }
});

// Get all users (admin)
app.get('/api/admin/users', async (req, res) => {
  try {
    if (db) {
      const filters = {
        search: req.query.search,
        is_active: req.query.status === 'active' ? 1 : req.query.status === 'inactive' ? 0 : undefined,
        limit: req.query.limit ? parseInt(req.query.limit) : null
      };
      const users = await db.getAllAppUsers(filters);
      res.json(users);
    } else {
      res.json([]);
    }
  } catch (err) {
    console.error('Error getting users:', err);
    res.status(500).json({ error: 'Failed to get users' });
  }
});

// Get users statistics (admin)
app.get('/api/admin/users/stats', async (req, res) => {
  try {
    if (db) {
      const stats = await db.getAppUsersCount();
      res.json(stats);
    } else {
      res.json({ total: 0, active: 0, inactive: 0, today: 0 });
    }
  } catch (err) {
    console.error('Error getting user stats:', err);
    res.status(500).json({ error: 'Failed to get user stats' });
  }
});

// Update user status (admin)
app.put('/api/admin/users/:id/status', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { is_active } = req.body;
    
    if (db) {
      const result = await db.updateAppUserStatus(id, is_active);
      res.json(result);
    } else {
      res.json({ success: true });
    }
  } catch (err) {
    console.error('Error updating user status:', err);
    res.status(500).json({ error: 'Failed to update user status' });
  }
});

// Delete user (admin)
app.delete('/api/admin/users/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    
    if (db) {
      const result = await db.deleteAppUser(id);
      res.json(result);
    } else {
      res.json({ success: true });
    }
  } catch (err) {
    console.error('Error deleting user:', err);
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

// Set user as admin (admin)
app.put('/api/admin/users/:id/admin', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { isAdmin } = req.body;
    
    if (db) {
      const result = await db.setUserAdmin(id, isAdmin ? 1 : 0);
      res.json(result);
    } else {
      res.json({ success: true });
    }
  } catch (err) {
    console.error('Error updating user admin status:', err);
    res.status(500).json({ error: 'Failed to update user admin status' });
  }
});

// ==================== PROFILE PHOTO API ====================

// Upload/Update user profile photo
app.post('/api/users/profile-photo', upload.single('photo'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No photo uploaded' });
    }
    
    const userId = req.body.userId;
    if (!userId) {
      // Delete uploaded file if no user ID
      await fs.unlink(req.file.path).catch(() => {});
      return res.status(400).json({ success: false, error: 'User ID required' });
    }
    
    const photoUrl = `/uploads/${req.file.filename}`;
    
    if (db) {
      // Update user's profile photo in database
      await db.updateUserProfilePhoto(parseInt(userId), photoUrl);
    }
    
    res.json({
      success: true,
      photoUrl: photoUrl,
      message: 'Profile photo updated successfully'
    });
    
  } catch (err) {
    console.error('Error uploading profile photo:', err);
    // Clean up uploaded file on error
    if (req.file) {
      await fs.unlink(req.file.path).catch(() => {});
    }
    res.status(500).json({ success: false, error: 'Failed to upload photo' });
  }
});

// Get user profile photo
app.get('/api/users/:id/profile-photo', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (db) {
      const user = await db.getAppUserById(id);
      if (user && user.profile_photo) {
        res.json({ photoUrl: user.profile_photo });
      } else {
        res.json({ photoUrl: null });
      }
    } else {
      res.json({ photoUrl: null });
    }
  } catch (err) {
    console.error('Error getting profile photo:', err);
    res.status(500).json({ error: 'Failed to get profile photo' });
  }
});

// ==================== USER PROFILE SETTINGS API ====================

// Get user profile by ID
app.get('/api/users/:id/profile', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (db) {
      const user = await db.getAppUserById(id);
      if (user) {
        // Don't send password hash
        const { password_hash, ...userWithoutPassword } = user;
        res.json(userWithoutPassword);
      } else {
        res.status(404).json({ error: 'User not found' });
      }
    } else {
      res.status(404).json({ error: 'Database not available' });
    }
  } catch (err) {
    console.error('Error getting user profile:', err);
    res.status(500).json({ error: 'Failed to get user profile' });
  }
});

// Update user profile details
app.put('/api/users/:id/profile', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { first_name, last_name, email, phone } = req.body;
    
    if (db) {
      const result = await db.updateUserProfile(id, { first_name, last_name, email, phone });
      if (result.success) {
        // Get updated user data
        const updatedUser = await db.getAppUserById(id);
        const { password_hash, ...userWithoutPassword } = updatedUser;
        res.json({ success: true, user: userWithoutPassword, message: 'Profile updated successfully' });
      } else {
        res.status(400).json(result);
      }
    } else {
      res.status(500).json({ error: 'Database not available' });
    }
  } catch (err) {
    console.error('Error updating user profile:', err);
    if (err.code === 'DUPLICATE') {
      res.status(400).json({ error: err.message });
    } else {
      res.status(500).json({ error: 'Failed to update profile' });
    }
  }
});

// Change user password
app.put('/api/users/:id/password', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { currentPassword, newPassword } = req.body;
    
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required' });
    }
    
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters long' });
    }
    
    if (db) {
      // Get user's current password hash
      const user = await db.getAppUserById(id);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }
      
      // Verify current password (supports both bcrypt hash and plain text for backward compatibility)
      let isValid = false;
      if (user.password_hash && user.password_hash.startsWith('$2')) {
        // Password is bcrypt hashed
        isValid = await bcrypt.compare(currentPassword, user.password_hash);
      } else {
        // Plain text password (legacy)
        isValid = user.password_hash === currentPassword;
      }
      
      if (!isValid) {
        return res.status(401).json({ error: 'Incorrect current password' });
      }
      
      // Hash the new password with bcrypt
      const hashedPassword = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
      
      // Update to new hashed password
      const result = await db.updateUserPassword(id, hashedPassword);
      if (result.success) {
        res.json({ success: true, message: 'Password changed successfully' });
      } else {
        res.status(400).json({ error: 'Failed to change password' });
      }
    } else {
      res.status(500).json({ error: 'Database not available' });
    }
  } catch (err) {
    console.error('Error changing password:', err);
    res.status(500).json({ error: 'Failed to change password' });
  }
});

// Change admin password
app.put('/api/admins/:id/password', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { currentPassword, newPassword } = req.body;
    
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required' });
    }
    
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters long' });
    }
    
    if (db) {
      // Get admin's current password hash
      const admin = await db.getAdminById(id);
      if (!admin) {
        return res.status(404).json({ error: 'Admin not found' });
      }
      
      // Verify current password (supports both bcrypt hash and plain text for backward compatibility)
      let isValid = false;
      if (admin.password_hash && admin.password_hash.startsWith('$2')) {
        // Password is bcrypt hashed
        isValid = await bcrypt.compare(currentPassword, admin.password_hash);
      } else {
        // Plain text password (legacy - e.g., admin123)
        isValid = admin.password_hash === currentPassword;
      }
      
      if (!isValid) {
        return res.status(401).json({ error: 'Incorrect current password' });
      }
      
      // Hash the new password with bcrypt
      const hashedPassword = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
      
      // Update to new hashed password
      const result = await db.updateAdminPassword(id, hashedPassword);
      if (result.success) {
        res.json({ success: true, message: 'Password changed successfully' });
      } else {
        res.status(400).json({ error: 'Failed to change password' });
      }
    } else {
      res.status(500).json({ error: 'Database not available' });
    }
  } catch (err) {
    console.error('Error changing admin password:', err);
    res.status(500).json({ error: 'Failed to change password' });
  }
});

// ==================== CREDIT POINTS & REWARDS API ====================

// Get user's credit balance and stats
app.get('/api/users/:id/credits', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (db) {
      const credits = await db.getUserCredits(id);
      if (credits) {
        res.json(credits);
      } else {
        res.status(404).json({ error: 'User not found' });
      }
    } else {
      res.json({ credit_points: 0, total_earned_points: 0, total_redeemed_points: 0, verified_hazards_count: 0 });
    }
  } catch (err) {
    console.error('Error getting user credits:', err);
    res.status(500).json({ error: 'Failed to get credits' });
  }
});

// Get user's credit history
app.get('/api/users/:id/credits/history', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const limit = req.query.limit ? parseInt(req.query.limit) : 20;
    if (db) {
      const history = await db.getCreditHistory(id, limit);
      res.json(history);
    } else {
      res.json([]);
    }
  } catch (err) {
    console.error('Error getting credit history:', err);
    res.status(500).json({ error: 'Failed to get credit history' });
  }
});

// Get all available gift cards
app.get('/api/gift-cards', async (req, res) => {
  try {
    if (db) {
      const filters = {
        category: req.query.category || null,
        maxPoints: req.query.maxPoints ? parseInt(req.query.maxPoints) : null
      };
      const giftCards = await db.getGiftCards(filters);
      res.json(giftCards);
    } else {
      res.json([]);
    }
  } catch (err) {
    console.error('Error getting gift cards:', err);
    res.status(500).json({ error: 'Failed to get gift cards' });
  }
});

// Get single gift card
app.get('/api/gift-cards/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (db) {
      const giftCard = await db.getGiftCardById(id);
      if (giftCard) {
        res.json(giftCard);
      } else {
        res.status(404).json({ error: 'Gift card not found' });
      }
    } else {
      res.status(404).json({ error: 'Gift card not found' });
    }
  } catch (err) {
    console.error('Error getting gift card:', err);
    res.status(500).json({ error: 'Failed to get gift card' });
  }
});

// Redeem gift card
app.post('/api/users/:id/redeem', async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    const { giftCardId } = req.body;
    
    if (!giftCardId) {
      return res.status(400).json({ error: 'Gift card ID is required' });
    }

    if (db) {
      const result = await db.redeemGiftCard(userId, giftCardId);
      if (result.success) {
        res.json(result);
      } else {
        res.status(400).json(result);
      }
    } else {
      res.status(500).json({ error: 'Database not available' });
    }
  } catch (err) {
    console.error('Error redeeming gift card:', err);
    res.status(500).json({ error: 'Failed to redeem gift card' });
  }
});

// Get user's redemption history
app.get('/api/users/:id/redemptions', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (db) {
      const history = await db.getRedemptionHistory(id);
      res.json(history);
    } else {
      res.json([]);
    }
  } catch (err) {
    console.error('Error getting redemption history:', err);
    res.status(500).json({ error: 'Failed to get redemption history' });
  }
});

// ==================== START SERVER ====================

createDirectories().then(() => {
  app.listen(PORT, '0.0.0.0', () => {
    console.log('-----------------------------------------------');
    console.log('   ?? SmartPath AI - Navigation Server Started');
    console.log('-----------------------------------------------');
    console.log('   ?? Main Server: http://10.247.122.239:' + PORT);
    console.log('   ?? AI Backend:  ' + AI_BACKEND_URL);
    console.log('   ?? Admin Panel: http://10.247.122.239:' + PORT + '/admin.html');
    console.log('   ?? Database:    ' + (db ? 'SQLite Connected' : 'File-based'));
    console.log('-----------------------------------------------');
  });
});

