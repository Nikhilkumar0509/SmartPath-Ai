"""
Database models for SmartPath AI
"""

from sqlalchemy import create_engine, Column, Integer, String, Float, Boolean, DateTime, JSON, ForeignKey
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, relationship
from datetime import datetime
from config import Config

Base = declarative_base()
engine = create_engine(Config.DATABASE_URL, echo=Config.DEBUG)
Session = sessionmaker(bind=engine)


class User(Base):
    """User model with trust scoring"""
    __tablename__ = 'users'
    
    id = Column(Integer, primary_key=True)
    username = Column(String(100), unique=True, nullable=False)
    email = Column(String(255), unique=True)
    role = Column(String(50), default='driver')  # driver, official, admin
    
    # Beta distribution parameters for trust scoring
    alpha = Column(Float, default=Config.INITIAL_ALPHA)  # Successful reports
    beta = Column(Float, default=Config.INITIAL_BETA)   # Failed/fake reports
    
    # Statistics
    total_reports = Column(Integer, default=0)
    verified_reports = Column(Integer, default=0)
    fake_reports = Column(Integer, default=0)
    
    created_at = Column(DateTime, default=datetime.utcnow)
    last_active = Column(DateTime, default=datetime.utcnow)
    
    # Relationships
    hazard_reports = relationship("HazardReport", back_populates="reporter")
    
    @property
    def trust_score(self):
        """Calculate trust score using Beta distribution mean"""
        return self.alpha / (self.alpha + self.beta)
    
    @property
    def trust_level(self):
        """Get trust level category"""
        score = self.trust_score
        if score >= Config.TRUST_THRESHOLD_HIGH:
            return 'high'
        elif score >= Config.TRUST_THRESHOLD_MEDIUM:
            return 'medium'
        return 'low'
    
    def update_trust(self, is_verified: bool):
        """Update trust score based on report verification"""
        if is_verified:
            self.alpha += 1
            self.verified_reports += 1
        else:
            self.beta += 1
            self.fake_reports += 1
        self.total_reports += 1


class HazardReport(Base):
    """Hazard/Obstacle report model"""
    __tablename__ = 'hazard_reports'
    
    id = Column(Integer, primary_key=True)
    reporter_id = Column(Integer, ForeignKey('users.id'))
    
    # Location
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    address = Column(String(500))
    
    # Hazard details
    hazard_type = Column(String(50), nullable=False)
    severity = Column(Integer, default=3)  # 1-5
    description = Column(String(1000))
    
    # Photo evidence
    photo_path = Column(String(500))
    photo_url = Column(String(500))
    
    # AI Verification
    ai_verified = Column(Boolean, default=False)
    ai_confidence = Column(Float, default=0.0)
    ai_predicted_type = Column(String(50))
    ai_analysis = Column(JSON)  # Detailed AI analysis results
    
    # Community verification
    community_verified = Column(Boolean, default=False)
    upvotes = Column(Integer, default=0)
    downvotes = Column(Integer, default=0)
    
    # Status
    is_active = Column(Boolean, default=True)
    verified_at = Column(DateTime)
    expires_at = Column(DateTime)
    
    # Timestamps
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationships
    reporter = relationship("User", back_populates="hazard_reports")
    
    @property
    def verification_status(self):
        """Get overall verification status"""
        if self.ai_verified and self.community_verified:
            return 'fully_verified'
        elif self.ai_verified:
            return 'ai_verified'
        elif self.community_verified:
            return 'community_verified'
        return 'pending'
    
    @property
    def credibility_score(self):
        """Calculate report credibility"""
        score = 0.0
        
        # AI verification weight
        if self.ai_verified:
            score += self.ai_confidence * 0.5
        
        # Reporter trust weight
        if self.reporter:
            score += self.reporter.trust_score * 0.3
        
        # Community votes weight
        total_votes = self.upvotes + self.downvotes
        if total_votes > 0:
            score += (self.upvotes / total_votes) * 0.2
        
        return min(score, 1.0)


class TrafficData(Base):
    """Historical traffic data for LSTM predictions"""
    __tablename__ = 'traffic_data'
    
    id = Column(Integer, primary_key=True)
    
    # Location (road segment)
    segment_id = Column(String(100), nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    
    # Traffic metrics
    speed = Column(Float)  # Average speed km/h
    congestion_level = Column(Integer)  # 0-5
    vehicle_count = Column(Integer)
    travel_time = Column(Float)  # Minutes
    
    # Conditions
    weather_condition = Column(String(50))
    is_weekend = Column(Boolean)
    is_holiday = Column(Boolean)
    hour_of_day = Column(Integer)
    day_of_week = Column(Integer)
    
    # Timestamp
    recorded_at = Column(DateTime, default=datetime.utcnow)


class TrafficPrediction(Base):
    """Traffic predictions from LSTM model"""
    __tablename__ = 'traffic_predictions'
    
    id = Column(Integer, primary_key=True)
    segment_id = Column(String(100), nullable=False)
    
    # Predictions
    predicted_congestion = Column(Integer)
    predicted_speed = Column(Float)
    predicted_travel_time = Column(Float)
    confidence = Column(Float)
    
    # Prediction horizon
    prediction_horizon = Column(Integer)  # Minutes ahead
    predicted_for = Column(DateTime)
    
    created_at = Column(DateTime, default=datetime.utcnow)


class RouteHistory(Base):
    """Route calculation history"""
    __tablename__ = 'route_history'
    
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey('users.id'))
    
    # Route details
    start_lat = Column(Float, nullable=False)
    start_lng = Column(Float, nullable=False)
    end_lat = Column(Float, nullable=False)
    end_lng = Column(Float, nullable=False)
    
    # Route metrics
    distance = Column(Float)  # km
    estimated_time = Column(Float)  # minutes
    actual_time = Column(Float)  # minutes (if completed)
    
    # Optimization details
    hazards_avoided = Column(Integer, default=0)
    time_saved = Column(Float, default=0)
    route_type = Column(String(50))  # fastest, shortest, eco
    
    # Route data
    waypoints = Column(JSON)
    avoided_hazards = Column(JSON)
    
    created_at = Column(DateTime, default=datetime.utcnow)
    completed_at = Column(DateTime)


# Create all tables
def init_db():
    """Initialize database tables"""
    Base.metadata.create_all(engine)
    print("✅ Database initialized successfully!")


if __name__ == '__main__':
    init_db()
