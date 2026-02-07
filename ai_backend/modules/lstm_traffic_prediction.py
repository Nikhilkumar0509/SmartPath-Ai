"""
LSTM-based Traffic Prediction Module
Predicts traffic congestion 15-60 minutes in advance
"""

import os
import numpy as np
from datetime import datetime, timedelta
import json

# TensorFlow imports with fallback
try:
    import tensorflow as tf
    from tensorflow import keras
    from tensorflow.keras.models import Sequential, load_model
    from tensorflow.keras.layers import LSTM, Dense, Dropout, BatchNormalization, Bidirectional
    from tensorflow.keras.callbacks import EarlyStopping, ReduceLROnPlateau
    TF_AVAILABLE = True
except ImportError:
    TF_AVAILABLE = False
    print("⚠️ TensorFlow not available. Running LSTM in demo mode.")

try:
    from sklearn.preprocessing import MinMaxScaler
    import joblib
    SKLEARN_AVAILABLE = True
except ImportError:
    SKLEARN_AVAILABLE = False

import sys
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from config import Config


class TrafficPredictor:
    """
    LSTM-based traffic congestion predictor
    Uses historical data, weather, and time features to predict traffic
    """
    
    def __init__(self):
        self.model = None
        self.scaler = None
        self.sequence_length = Config.LSTM_SEQUENCE_LENGTH
        self.prediction_horizons = Config.LSTM_PREDICTION_HORIZONS
        self.model_path = Config.LSTM_MODEL_PATH
        self.scaler_path = Config.LSTM_MODEL_PATH.replace('.h5', '_scaler.pkl')
        
        # Feature columns
        self.feature_columns = [
            'hour', 'day_of_week', 'is_weekend', 'is_rush_hour',
            'congestion_level', 'avg_speed', 'weather_factor',
            'recent_incidents', 'special_event'
        ]
        
        self._initialize_model()
    
    def _initialize_model(self):
        """Initialize LSTM model"""
        if not TF_AVAILABLE:
            print("⚠️ Running LSTM in demo mode")
            return
        
        if os.path.exists(self.model_path):
            try:
                self.model = load_model(self.model_path)
                if SKLEARN_AVAILABLE and os.path.exists(self.scaler_path):
                    self.scaler = joblib.load(self.scaler_path)
                print(f"✅ Loaded traffic predictor from {self.model_path}")
            except Exception as e:
                print(f"⚠️ Could not load model: {e}. Building new...")
                self._build_model()
        else:
            self._build_model()
    
    def _build_model(self):
        """Build LSTM model for traffic prediction"""
        if not TF_AVAILABLE:
            return
        
        n_features = len(self.feature_columns)
        
        self.model = Sequential([
            # Bidirectional LSTM for better pattern recognition
            Bidirectional(LSTM(128, return_sequences=True, input_shape=(self.sequence_length, n_features))),
            Dropout(0.3),
            BatchNormalization(),
            
            # Second LSTM layer
            Bidirectional(LSTM(64, return_sequences=True)),
            Dropout(0.3),
            BatchNormalization(),
            
            # Third LSTM layer
            LSTM(32),
            Dropout(0.2),
            
            # Dense layers
            Dense(64, activation='relu'),
            Dense(32, activation='relu'),
            
            # Output layer (congestion level 0-5)
            Dense(len(self.prediction_horizons), activation='linear')
        ])
        
        self.model.compile(
            optimizer=keras.optimizers.Adam(learning_rate=0.001),
            loss='mse',
            metrics=['mae']
        )
        
        # Initialize scaler
        if SKLEARN_AVAILABLE:
            self.scaler = MinMaxScaler()
        
        print("✅ Built new traffic prediction model")
    
    def prepare_features(self, data_point):
        """
        Prepare feature vector from raw data
        
        Args:
            data_point: dict with traffic data
            
        Returns:
            Feature vector
        """
        now = datetime.now()
        
        features = {
            'hour': data_point.get('hour', now.hour),
            'day_of_week': data_point.get('day_of_week', now.weekday()),
            'is_weekend': 1 if data_point.get('day_of_week', now.weekday()) >= 5 else 0,
            'is_rush_hour': 1 if data_point.get('hour', now.hour) in [7, 8, 9, 17, 18, 19] else 0,
            'congestion_level': data_point.get('congestion_level', 2),
            'avg_speed': data_point.get('avg_speed', 40),
            'weather_factor': Config.WEATHER_IMPACT.get(
                data_point.get('weather', 'clear'), 1.0
            ),
            'recent_incidents': data_point.get('recent_incidents', 0),
            'special_event': data_point.get('special_event', 0)
        }
        
        return [features[col] for col in self.feature_columns]
    
    def predict(self, location, historical_data=None, weather='clear'):
        """
        Predict traffic congestion for a location
        
        Args:
            location: (lat, lng) tuple
            historical_data: List of historical data points (optional)
            weather: Current weather condition
            
        Returns:
            Predictions for different time horizons
        """
        result = {
            'location': location,
            'predictions': [],
            'current_congestion': None,
            'timestamp': datetime.utcnow().isoformat(),
            'weather_impact': Config.WEATHER_IMPACT.get(weather, 1.0)
        }
        
        try:
            if TF_AVAILABLE and self.model is not None and historical_data:
                # Prepare sequence data
                sequence = self._prepare_sequence(historical_data, weather)
                
                # Make prediction
                predictions = self.model.predict(sequence, verbose=0)[0]
                
                for i, horizon in enumerate(self.prediction_horizons):
                    pred_time = datetime.now() + timedelta(minutes=horizon)
                    result['predictions'].append({
                        'horizon_minutes': horizon,
                        'predicted_time': pred_time.isoformat(),
                        'congestion_level': int(np.clip(predictions[i], 0, 5)),
                        'congestion_label': self._get_congestion_label(predictions[i]),
                        'confidence': self._calculate_confidence(horizon)
                    })
            else:
                # Demo mode predictions
                result['predictions'] = self._demo_predictions(location, weather)
            
            # Current congestion estimate
            if result['predictions']:
                result['current_congestion'] = self._estimate_current(location, weather)
                
        except Exception as e:
            result['error'] = str(e)
        
        return result
    
    def _prepare_sequence(self, historical_data, weather):
        """Prepare input sequence for LSTM"""
        # Ensure we have enough data
        if len(historical_data) < self.sequence_length:
            # Pad with average values
            padding_needed = self.sequence_length - len(historical_data)
            avg_features = self.prepare_features({
                'congestion_level': 2,
                'avg_speed': 40,
                'weather': weather
            })
            historical_data = [avg_features] * padding_needed + historical_data
        
        # Take last sequence_length points
        sequence = []
        for data in historical_data[-self.sequence_length:]:
            if isinstance(data, dict):
                features = self.prepare_features({**data, 'weather': weather})
            else:
                features = data
            sequence.append(features)
        
        sequence = np.array(sequence)
        
        # Scale if scaler is available
        if self.scaler is not None:
            try:
                sequence = self.scaler.transform(sequence.reshape(-1, len(self.feature_columns)))
                sequence = sequence.reshape(1, self.sequence_length, -1)
            except:
                sequence = sequence.reshape(1, self.sequence_length, -1) / 100.0
        else:
            sequence = sequence.reshape(1, self.sequence_length, -1) / 100.0
        
        return sequence
    
    def _demo_predictions(self, location, weather):
        """Generate demo predictions"""
        import random
        
        now = datetime.now()
        weather_factor = Config.WEATHER_IMPACT.get(weather, 1.0)
        
        # Base congestion based on time of day
        hour = now.hour
        if hour in [7, 8, 9, 17, 18, 19]:
            base_congestion = random.uniform(3, 4.5)
        elif hour in [10, 11, 12, 13, 14, 15, 16]:
            base_congestion = random.uniform(2, 3)
        elif hour >= 22 or hour <= 5:
            base_congestion = random.uniform(0.5, 1.5)
        else:
            base_congestion = random.uniform(1.5, 2.5)
        
        # Apply weather impact
        base_congestion *= weather_factor
        
        predictions = []
        for horizon in self.prediction_horizons:
            # Add some variance for future predictions
            variance = random.uniform(-0.5, 0.5) * (horizon / 60)
            pred_congestion = np.clip(base_congestion + variance, 0, 5)
            
            pred_time = now + timedelta(minutes=horizon)
            
            predictions.append({
                'horizon_minutes': horizon,
                'predicted_time': pred_time.isoformat(),
                'congestion_level': int(round(pred_congestion)),
                'congestion_label': self._get_congestion_label(pred_congestion),
                'confidence': max(0.6, 0.95 - (horizon / 100))  # Confidence decreases with horizon
            })
        
        return predictions
    
    def _estimate_current(self, location, weather):
        """Estimate current congestion"""
        import random
        
        hour = datetime.now().hour
        weather_factor = Config.WEATHER_IMPACT.get(weather, 1.0)
        
        # Rush hour check
        if hour in [7, 8, 9, 17, 18, 19]:
            base = random.uniform(2.5, 4)
        else:
            base = random.uniform(1, 2.5)
        
        level = int(np.clip(base * weather_factor, 0, 5))
        
        return {
            'level': level,
            'label': self._get_congestion_label(level),
            'avg_speed': max(10, 60 - (level * 10)),
            'travel_time_factor': 1 + (level * 0.15)
        }
    
    def _get_congestion_label(self, level):
        """Convert congestion level to label"""
        if level < 1:
            return 'free_flow'
        elif level < 2:
            return 'light'
        elif level < 3:
            return 'moderate'
        elif level < 4:
            return 'heavy'
        else:
            return 'severe'
    
    def _calculate_confidence(self, horizon):
        """Calculate prediction confidence based on horizon"""
        # Confidence decreases with prediction horizon
        base_confidence = 0.95
        decay_rate = 0.005  # 0.5% per minute
        return max(0.5, base_confidence - (horizon * decay_rate))
    
    def predict_route_traffic(self, waypoints, weather='clear'):
        """
        Predict traffic along a route
        
        Args:
            waypoints: List of (lat, lng) coordinates
            weather: Weather condition
            
        Returns:
            Traffic predictions for each segment
        """
        route_predictions = {
            'total_segments': len(waypoints) - 1,
            'segments': [],
            'overall_congestion': 0,
            'estimated_delay': 0,
            'timestamp': datetime.utcnow().isoformat()
        }
        
        total_congestion = 0
        total_delay = 0
        
        for i in range(len(waypoints) - 1):
            start = waypoints[i]
            end = waypoints[i + 1]
            midpoint = ((start[0] + end[0]) / 2, (start[1] + end[1]) / 2)
            
            # Predict for segment
            prediction = self.predict(midpoint, weather=weather)
            
            if prediction['predictions']:
                segment_congestion = prediction['predictions'][0]['congestion_level']
            else:
                segment_congestion = 2
            
            # Calculate segment delay
            segment_delay = segment_congestion * Config.CONGESTION_PENALTY_PER_LEVEL / 5
            
            route_predictions['segments'].append({
                'segment_id': i,
                'start': start,
                'end': end,
                'congestion_level': segment_congestion,
                'estimated_delay_minutes': round(segment_delay, 1)
            })
            
            total_congestion += segment_congestion
            total_delay += segment_delay
        
        route_predictions['overall_congestion'] = round(
            total_congestion / max(1, len(waypoints) - 1), 1
        )
        route_predictions['estimated_delay'] = round(total_delay, 1)
        
        return route_predictions
    
    def train(self, training_data, epochs=50, batch_size=32):
        """
        Train LSTM model
        
        Args:
            training_data: Tuple of (X_sequences, y_targets)
            epochs: Training epochs
            batch_size: Batch size
        """
        if not TF_AVAILABLE or self.model is None:
            print("⚠️ Cannot train - TensorFlow not available")
            return
        
        X, y = training_data
        
        # Fit scaler
        if self.scaler is not None:
            X_flat = X.reshape(-1, X.shape[-1])
            self.scaler.fit(X_flat)
            X = self.scaler.transform(X_flat).reshape(X.shape)
        
        # Train
        history = self.model.fit(
            X, y,
            epochs=epochs,
            batch_size=batch_size,
            validation_split=0.2,
            callbacks=[
                EarlyStopping(patience=10, restore_best_weights=True),
                ReduceLROnPlateau(factor=0.5, patience=5)
            ]
        )
        
        # Save model and scaler
        self.model.save(self.model_path)
        if self.scaler is not None and SKLEARN_AVAILABLE:
            joblib.dump(self.scaler, self.scaler_path)
        
        print(f"✅ Traffic predictor saved to {self.model_path}")
        return history


# Singleton instance
_predictor_instance = None

def get_predictor():
    """Get singleton predictor instance"""
    global _predictor_instance
    if _predictor_instance is None:
        _predictor_instance = TrafficPredictor()
    return _predictor_instance


def predict_traffic(location, weather='clear'):
    """Convenience function for traffic prediction"""
    predictor = get_predictor()
    return predictor.predict(location, weather=weather)


if __name__ == '__main__':
    print("Testing Traffic Predictor...")
    
    predictor = TrafficPredictor()
    
    # Test prediction
    test_location = (40.7128, -74.0060)
    result = predictor.predict(test_location, weather='rain')
    
    print(f"\nPrediction for {test_location}:")
    print(f"  Current: {result.get('current_congestion', {}).get('label', 'N/A')}")
    print(f"  Weather Impact: {result['weather_impact']}")
    print("\n  Predictions:")
    for pred in result['predictions']:
        print(f"    {pred['horizon_minutes']}min ahead: Level {pred['congestion_level']} ({pred['congestion_label']}) - Confidence: {pred['confidence']:.1%}")
