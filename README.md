# SmartPath AI - Intelligent Navigation System

## Project Overview
An AI-driven navigation framework for dynamic traffic congestion mitigation and travel efficiency optimization. This system combines real-time hazard reporting with machine learning for intelligent route optimization.

## Features
- **CNN-based Hazard Verification**: MobileNetV2 transfer learning for image-based hazard detection
- **LSTM Traffic Prediction**: Bidirectional LSTM for traffic congestion forecasting (15-60 min ahead)
- **A* Route Optimization**: Smart pathfinding avoiding hazards with weather consideration
- **Beta Distribution Trust System**: Bayesian trust scoring for user credibility
- **Weather Integration**: OpenWeatherMap API for traffic impact analysis
- **Real-time Hazard Reporting**: Community-driven obstacle reporting with photo verification

## Project Structure
```
Smart-Navigation/
 index.html              # Main frontend interface
 style.css               # Styling
 script.js               # Frontend JavaScript with AI features
 server.js               # Node.js Express backend
 package.json            # Node.js dependencies
 obstacles.json          # Data storage
 uploads/                # Uploaded images
 ai_backend/             # Python AI Backend
     app.py              # Flask API server
     config.py           # Configuration
     requirements.txt    # Python dependencies
     modules/
         __init__.py
         cnn_hazard_verification.py    # CNN image classifier
         lstm_traffic_prediction.py    # Traffic predictor
         astar_route_optimization.py   # Route optimizer
         beta_trust_system.py          # Trust scoring
         weather_service.py            # Weather API
```

## Installation

### 1. Node.js Backend Setup
```bash
cd Smart-Navigation
npm install
```

### 2. Python AI Backend Setup
```bash
cd ai_backend
python -m venv venv
venv\Scripts\activate  # Windows
pip install -r requirements.txt
```

### 3. Environment Variables (Optional)
Create a .env file in ai_backend/:
```
OPENWEATHERMAP_API_KEY=your_api_key_here
```

## Running the Application

### Start both servers:

**Terminal 1 - Node.js Server (Port 3000):**
```bash
cd Smart-Navigation
node server.js
```

**Terminal 2 - Python AI Backend (Port 5000):**
```bash
cd Smart-Navigation/ai_backend
python app.py
```

### Access the Application
Open http://localhost:3000 in your browser

## API Endpoints

### Node.js Server (Port 3000)
| Endpoint | Method | Description |
|----------|--------|-------------|
| /api/obstacles | GET | List all obstacles |
| /api/obstacles | POST | Report new obstacle |
| /api/obstacles/:id/vote | POST | Vote on obstacle |
| /api/ai/verify-hazard | POST | AI image verification |
| /api/ai/traffic | GET | Traffic prediction |
| /api/ai/optimize-route | POST | Route optimization |
| /api/ai/smart-route | POST | Full AI routing |
| /api/weather | GET | Weather data |
| /api/trust/:userId | GET | User trust score |

### Python AI Backend (Port 5000)
| Endpoint | Method | Description |
|----------|--------|-------------|
| /api/verify-hazard | POST | CNN hazard verification |
| /api/predict-traffic | POST | LSTM traffic prediction |
| /api/optimize-route | POST | A* route optimization |
| /api/analyze-hazard | POST | Complete hazard analysis |
| /api/trust/:user_id | GET | Beta trust score |
| /api/weather | GET | Weather with traffic impact |

## AI Components

### 1. CNN Hazard Verification
- MobileNetV2-based transfer learning
- 8 hazard categories: accident, construction, pothole, flooding, debris, police, congestion, other
- Demo mode available when TensorFlow not installed

### 2. LSTM Traffic Prediction
- Bidirectional LSTM architecture
- Features: hour, day_of_week, is_weekend, is_rush_hour, weather, road_type, events, seasonal, historical
- Predictions for 15, 30, 45, 60 minutes ahead

### 3. A* Route Optimization
- Hazard-weighted pathfinding
- Weather condition consideration
- Route types: fastest, shortest, eco

### 4. Beta Trust System
- Bayesian trust scoring using Beta distribution
- Time decay for older reports
- Report credibility calculation

## Technology Stack
- **Frontend**: HTML5, CSS3, JavaScript, Leaflet.js, OpenStreetMap
- **Node.js Backend**: Express.js, Multer, CORS
- **Python AI Backend**: Flask, TensorFlow/Keras, NumPy, Pandas, scikit-learn
- **Database**: SQLite (via SQLAlchemy)
- **External APIs**: OpenWeatherMap

## Demo Mode
All AI modules include demo mode with simulated responses when:
- TensorFlow is not installed
- Models haven't been trained yet
- For testing purposes

## License
MIT License
