"""
Configuration settings for the AI Backend
SmartPath AI - Intelligent Navigation System
"""

import os
from dotenv import load_dotenv

load_dotenv()

class Config:
    """Application configuration"""
    
    # Server settings
    HOST = os.getenv('AI_HOST', '0.0.0.0')
    PORT = int(os.getenv('AI_PORT', 5000))
    DEBUG = os.getenv('DEBUG', 'True').lower() == 'true'
    
    # API Keys
    WEATHER_API_KEY = os.getenv('WEATHER_API_KEY', 'your_weather_api_key')
    
    # Database
    DATABASE_URL = os.getenv('DATABASE_URL', 'sqlite:///smartpath.db')
    
    # Model paths
    MODEL_DIR = os.path.join(os.path.dirname(__file__), 'models')
    CNN_MODEL_PATH = os.path.join(MODEL_DIR, 'hazard_classifier.h5')
    LSTM_MODEL_PATH = os.path.join(MODEL_DIR, 'traffic_predictor.h5')
    
    # Upload settings
    UPLOAD_FOLDER = os.path.join(os.path.dirname(__file__), 'uploads')
    MAX_CONTENT_LENGTH = 5 * 1024 * 1024  # 5MB
    ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'gif'}
    
    # CNN Model settings
    CNN_IMAGE_SIZE = (224, 224)
    CNN_CONFIDENCE_THRESHOLD = 0.7
    
    # Hazard categories for CNN
    HAZARD_CATEGORIES = [
        'accident',
        'construction', 
        'pothole',
        'flooding',
        'debris',
        'congestion',
        'normal_road',
        'fake_image'
    ]
    
    # LSTM settings
    LSTM_SEQUENCE_LENGTH = 24  # 24 hours of historical data
    LSTM_PREDICTION_HORIZONS = [15, 30, 60]  # Minutes ahead
    
    # Trust/Beta Scoring settings
    INITIAL_ALPHA = 1  # Prior success count
    INITIAL_BETA = 1   # Prior failure count
    TRUST_THRESHOLD_HIGH = 0.8
    TRUST_THRESHOLD_MEDIUM = 0.5
    
    # Route optimization settings
    DEFAULT_HAZARD_PENALTY = 10  # Minutes added for unverified hazards
    VERIFIED_HAZARD_PENALTY = 20  # Minutes added for verified hazards
    CONGESTION_PENALTY_PER_LEVEL = 5  # Minutes per congestion level
    
    # Weather impact factors
    WEATHER_IMPACT = {
        'clear': 1.0,
        'clouds': 1.05,
        'rain': 1.3,
        'drizzle': 1.15,
        'thunderstorm': 1.5,
        'snow': 1.6,
        'fog': 1.4,
        'mist': 1.2
    }

# Create necessary directories
os.makedirs(Config.MODEL_DIR, exist_ok=True)
os.makedirs(Config.UPLOAD_FOLDER, exist_ok=True)
