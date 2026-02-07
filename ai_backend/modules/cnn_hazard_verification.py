"""
CNN-based Hazard Image Verification Module
Uses Convolutional Neural Network to verify hazard images
"""

import os
import numpy as np
from PIL import Image
import io
import base64
from datetime import datetime

# TensorFlow imports with fallback for demo mode
try:
    import tensorflow as tf
    from tensorflow import keras
    from tensorflow.keras.models import Sequential, load_model
    from tensorflow.keras.layers import Conv2D, MaxPooling2D, Flatten, Dense, Dropout, BatchNormalization
    from tensorflow.keras.preprocessing.image import img_to_array
    from tensorflow.keras.applications import MobileNetV2
    from tensorflow.keras.applications.mobilenet_v2 import preprocess_input
    TF_AVAILABLE = True
except ImportError:
    TF_AVAILABLE = False
    print("⚠️ TensorFlow not available. Running in demo mode.")

import sys
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from config import Config


class HazardImageClassifier:
    """
    CNN-based classifier for road hazard images
    Uses MobileNetV2 as base model for transfer learning
    """
    
    def __init__(self):
        self.model = None
        self.image_size = Config.CNN_IMAGE_SIZE
        self.categories = Config.HAZARD_CATEGORIES
        self.confidence_threshold = Config.CNN_CONFIDENCE_THRESHOLD
        self.model_path = Config.CNN_MODEL_PATH
        
        # Load or create model
        self._initialize_model()
    
    def _initialize_model(self):
        """Initialize the CNN model"""
        if not TF_AVAILABLE:
            print("⚠️ Running CNN in demo mode (no TensorFlow)")
            return
            
        if os.path.exists(self.model_path):
            try:
                self.model = load_model(self.model_path)
                print(f"✅ Loaded hazard classifier from {self.model_path}")
            except Exception as e:
                print(f"⚠️ Could not load model: {e}. Creating new model...")
                self._build_model()
        else:
            self._build_model()
    
    def _build_model(self):
        """Build CNN model using MobileNetV2 transfer learning"""
        if not TF_AVAILABLE:
            return
            
        # Use MobileNetV2 as base (lightweight and efficient)
        base_model = MobileNetV2(
            weights='imagenet',
            include_top=False,
            input_shape=(*self.image_size, 3)
        )
        
        # Freeze base model layers
        base_model.trainable = False
        
        # Build classification head
        self.model = Sequential([
            base_model,
            tf.keras.layers.GlobalAveragePooling2D(),
            Dense(256, activation='relu'),
            BatchNormalization(),
            Dropout(0.5),
            Dense(128, activation='relu'),
            Dropout(0.3),
            Dense(len(self.categories), activation='softmax')
        ])
        
        self.model.compile(
            optimizer='adam',
            loss='categorical_crossentropy',
            metrics=['accuracy']
        )
        
        print("✅ Built new hazard classifier model")
    
    def preprocess_image(self, image_data):
        """
        Preprocess image for model input
        
        Args:
            image_data: Can be file path, bytes, base64 string, or PIL Image
            
        Returns:
            Preprocessed numpy array ready for model
        """
        try:
            # Handle different input types
            if isinstance(image_data, str):
                if os.path.exists(image_data):
                    # File path
                    img = Image.open(image_data)
                elif image_data.startswith('data:image'):
                    # Base64 with header
                    base64_data = image_data.split(',')[1]
                    img = Image.open(io.BytesIO(base64.b64decode(base64_data)))
                else:
                    # Plain base64
                    img = Image.open(io.BytesIO(base64.b64decode(image_data)))
            elif isinstance(image_data, bytes):
                img = Image.open(io.BytesIO(image_data))
            elif isinstance(image_data, Image.Image):
                img = image_data
            else:
                raise ValueError(f"Unsupported image data type: {type(image_data)}")
            
            # Convert to RGB if necessary
            if img.mode != 'RGB':
                img = img.convert('RGB')
            
            # Resize to model input size
            img = img.resize(self.image_size, Image.Resampling.LANCZOS)
            
            # Convert to array and preprocess
            img_array = img_to_array(img) if TF_AVAILABLE else np.array(img)
            img_array = np.expand_dims(img_array, axis=0)
            
            if TF_AVAILABLE:
                img_array = preprocess_input(img_array)
            else:
                img_array = img_array / 255.0
            
            return img_array
            
        except Exception as e:
            raise ValueError(f"Error preprocessing image: {str(e)}")
    
    def verify_hazard(self, image_data, reported_type=None):
        """
        Verify if image contains a real road hazard
        
        Args:
            image_data: Image to verify
            reported_type: The hazard type reported by user
            
        Returns:
            dict with verification results
        """
        result = {
            'is_valid': False,
            'is_hazard': False,
            'predicted_type': None,
            'confidence': 0.0,
            'matches_reported': False,
            'analysis': {},
            'timestamp': datetime.utcnow().isoformat()
        }
        
        try:
            # Preprocess image
            processed_image = self.preprocess_image(image_data)
            
            if TF_AVAILABLE and self.model is not None:
                # Run model prediction
                predictions = self.model.predict(processed_image, verbose=0)[0]
                
                # Get top prediction
                top_idx = np.argmax(predictions)
                confidence = float(predictions[top_idx])
                predicted_type = self.categories[top_idx]
                
                # Check if it's a hazard (not normal_road or fake_image)
                hazard_types = [c for c in self.categories if c not in ['normal_road', 'fake_image']]
                hazard_confidences = {
                    self.categories[i]: float(predictions[i]) 
                    for i in range(len(self.categories))
                    if self.categories[i] in hazard_types
                }
                
                is_hazard = predicted_type in hazard_types and confidence >= self.confidence_threshold
                is_fake = predicted_type == 'fake_image' and confidence >= 0.6
                
            else:
                # Demo mode - simulate AI verification
                predicted_type, confidence, is_hazard, is_fake, hazard_confidences = self._demo_verification(reported_type)
            
            # Build result
            result['is_valid'] = not is_fake
            result['is_hazard'] = is_hazard
            result['predicted_type'] = predicted_type
            result['confidence'] = round(confidence, 4)
            result['matches_reported'] = (predicted_type == reported_type) if reported_type else True
            
            result['analysis'] = {
                'hazard_probabilities': hazard_confidences if TF_AVAILABLE else self._demo_probabilities(reported_type),
                'is_fake_probability': 1 - confidence if is_fake else 0.0,
                'quality_score': self._assess_image_quality(processed_image),
                'recommendation': self._get_recommendation(result)
            }
            
        except Exception as e:
            result['error'] = str(e)
            result['analysis']['error_details'] = str(e)
        
        return result
    
    def _demo_verification(self, reported_type):
        """Demo mode verification (when TensorFlow is not available)"""
        import random
        
        # Simulate realistic AI behavior
        if reported_type and reported_type in self.categories:
            # 80% chance of matching reported type
            if random.random() < 0.8:
                predicted_type = reported_type
                confidence = random.uniform(0.75, 0.95)
            else:
                predicted_type = random.choice([c for c in self.categories if c not in ['fake_image']])
                confidence = random.uniform(0.5, 0.75)
        else:
            predicted_type = random.choice(self.categories[:-2])  # Exclude normal_road and fake_image
            confidence = random.uniform(0.6, 0.9)
        
        is_hazard = predicted_type not in ['normal_road', 'fake_image']
        is_fake = random.random() < 0.1  # 10% fake detection rate
        
        hazard_confidences = {cat: random.uniform(0.1, 0.3) for cat in self.categories[:-2]}
        hazard_confidences[predicted_type] = confidence
        
        return predicted_type, confidence, is_hazard, is_fake, hazard_confidences
    
    def _demo_probabilities(self, reported_type):
        """Generate demo probabilities"""
        import random
        probs = {}
        remaining = 1.0
        
        for i, cat in enumerate(self.categories[:-2]):
            if cat == reported_type:
                probs[cat] = random.uniform(0.6, 0.85)
            else:
                probs[cat] = random.uniform(0.02, 0.15)
        
        # Normalize
        total = sum(probs.values())
        return {k: round(v/total, 4) for k, v in probs.items()}
    
    def _assess_image_quality(self, image_array):
        """Assess image quality for verification reliability"""
        try:
            # Simple quality metrics
            if len(image_array.shape) == 4:
                image_array = image_array[0]
            
            # Check brightness
            brightness = np.mean(image_array)
            
            # Check contrast
            contrast = np.std(image_array)
            
            # Quality score (0-1)
            quality = 0.5
            
            if 0.2 < brightness < 0.8:
                quality += 0.25
            if contrast > 0.1:
                quality += 0.25
                
            return round(quality, 2)
            
        except:
            return 0.5
    
    def _get_recommendation(self, result):
        """Get recommendation based on verification results"""
        if not result['is_valid']:
            return "Image appears to be fake or manipulated. Report rejected."
        
        if result['is_hazard'] and result['confidence'] >= 0.8:
            return "High confidence hazard detection. Recommend immediate verification."
        elif result['is_hazard'] and result['confidence'] >= 0.6:
            return "Moderate confidence. Recommend community verification."
        elif result['is_hazard']:
            return "Low confidence. Manual review recommended."
        else:
            return "No hazard detected in image."
    
    def train(self, training_data, epochs=10, batch_size=32):
        """
        Train or fine-tune the model
        
        Args:
            training_data: Tuple of (images, labels)
            epochs: Number of training epochs
            batch_size: Training batch size
        """
        if not TF_AVAILABLE or self.model is None:
            print("⚠️ Cannot train - TensorFlow not available")
            return
        
        X, y = training_data
        
        # One-hot encode labels
        y_encoded = tf.keras.utils.to_categorical(y, len(self.categories))
        
        # Train model
        history = self.model.fit(
            X, y_encoded,
            epochs=epochs,
            batch_size=batch_size,
            validation_split=0.2,
            callbacks=[
                tf.keras.callbacks.EarlyStopping(patience=3, restore_best_weights=True),
                tf.keras.callbacks.ReduceLROnPlateau(factor=0.5, patience=2)
            ]
        )
        
        # Save model
        self.model.save(self.model_path)
        print(f"✅ Model trained and saved to {self.model_path}")
        
        return history


# Singleton instance
_classifier_instance = None

def get_classifier():
    """Get singleton classifier instance"""
    global _classifier_instance
    if _classifier_instance is None:
        _classifier_instance = HazardImageClassifier()
    return _classifier_instance


# Convenience function
def verify_hazard_image(image_data, reported_type=None):
    """
    Verify a hazard image
    
    Args:
        image_data: Image file path, bytes, or base64 string
        reported_type: The type of hazard reported by user
        
    Returns:
        Verification result dictionary
    """
    classifier = get_classifier()
    return classifier.verify_hazard(image_data, reported_type)


if __name__ == '__main__':
    # Test the classifier
    print("Testing Hazard Image Classifier...")
    
    classifier = HazardImageClassifier()
    
    # Test with a dummy image
    test_image = np.random.randint(0, 255, (224, 224, 3), dtype=np.uint8)
    test_pil = Image.fromarray(test_image)
    
    result = classifier.verify_hazard(test_pil, 'pothole')
    print("\nVerification Result:")
    print(f"  Valid: {result['is_valid']}")
    print(f"  Is Hazard: {result['is_hazard']}")
    print(f"  Predicted Type: {result['predicted_type']}")
    print(f"  Confidence: {result['confidence']:.2%}")
    print(f"  Recommendation: {result['analysis'].get('recommendation', 'N/A')}")
