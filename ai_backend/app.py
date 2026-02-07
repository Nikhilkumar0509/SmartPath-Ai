"""
SmartPath AI - Flask Backend Application
Main API server integrating all AI modules
"""

from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from werkzeug.utils import secure_filename
import os
import json
from datetime import datetime
import traceback

from config import Config
from modules import (
    verify_hazard_image,
    predict_traffic,
    optimize_route,
    get_user_trust,
    update_user_trust,
    get_trust_system,
    get_weather,
    get_traffic_impact,
    get_weather_service
)

# Initialize Flask app
app = Flask(__name__)
CORS(app)

# Configuration
app.config['MAX_CONTENT_LENGTH'] = Config.MAX_CONTENT_LENGTH
app.config['UPLOAD_FOLDER'] = Config.UPLOAD_FOLDER

# Ensure upload folder exists
os.makedirs(Config.UPLOAD_FOLDER, exist_ok=True)


# ==================== UTILITY FUNCTIONS ====================

def allowed_file(filename):
    """Check if file extension is allowed"""
    return '.' in filename and \
           filename.rsplit('.', 1)[1].lower() in Config.ALLOWED_EXTENSIONS


def success_response(data, message="Success"):
    """Standard success response format"""
    return jsonify({
        'success': True,
        'message': message,
        'data': data,
        'timestamp': datetime.utcnow().isoformat()
    })


def error_response(message, status_code=400):
    """Standard error response format"""
    return jsonify({
        'success': False,
        'error': message,
        'timestamp': datetime.utcnow().isoformat()
    }), status_code


# ==================== HEALTH CHECK ====================

@app.route('/api/health', methods=['GET'])
def health_check():
    """Health check endpoint"""
    return success_response({
        'status': 'healthy',
        'version': '1.0.0',
        'modules': {
            'cnn_verification': True,
            'lstm_prediction': True,
            'astar_routing': True,
            'trust_system': True,
            'weather_service': True
        }
    }, "AI Backend is running")


# ==================== CNN HAZARD VERIFICATION ====================

@app.route('/api/verify-hazard', methods=['POST'])
def verify_hazard():
    """
    Verify hazard image using CNN
    
    Accepts:
        - Form data with 'photo' file
        - JSON with 'image' base64 string
        - JSON with 'image_url' URL string
    
    Optional:
        - 'hazard_type': Reported hazard type
        - 'user_id': Reporter's user ID
    """
    try:
        image_data = None
        hazard_type = request.form.get('hazard_type') or request.json.get('hazard_type') if request.json else None
        user_id = request.form.get('user_id') or request.json.get('user_id') if request.json else None
        
        # Handle file upload
        if 'photo' in request.files:
            file = request.files['photo']
            if file and allowed_file(file.filename):
                image_data = file.read()
        
        # Handle JSON body
        elif request.json:
            if 'image' in request.json:
                image_data = request.json['image']
            elif 'image_url' in request.json:
                import requests
                response = requests.get(request.json['image_url'], timeout=10)
                image_data = response.content
        
        if not image_data:
            return error_response("No image provided. Send 'photo' file or 'image' base64 string.")
        
        # Verify with CNN
        result = verify_hazard_image(image_data, hazard_type)
        
        # Update user trust if verification completed
        if user_id and result.get('is_valid'):
            # Trust will be updated when community/AI fully verifies
            pass
        
        return success_response(result, "Hazard verification complete")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Verification failed: {str(e)}", 500)


# ==================== LSTM TRAFFIC PREDICTION ====================

@app.route('/api/predict-traffic', methods=['POST'])
def predict_traffic_endpoint():
    """
    Predict traffic congestion using LSTM
    
    Body:
        - lat: Latitude
        - lng: Longitude
        - weather: (optional) Weather condition
    """
    try:
        data = request.json or {}
        
        lat = data.get('lat') or data.get('latitude')
        lng = data.get('lng') or data.get('longitude')
        weather = data.get('weather', 'clear')
        
        if not lat or not lng:
            return error_response("Latitude and longitude required")
        
        result = predict_traffic((float(lat), float(lng)), weather=weather)
        
        return success_response(result, "Traffic prediction complete")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Prediction failed: {str(e)}", 500)


@app.route('/api/predict-route-traffic', methods=['POST'])
def predict_route_traffic():
    """
    Predict traffic along a route
    
    Body:
        - waypoints: List of [lat, lng] coordinates
        - weather: (optional) Weather condition
    """
    try:
        data = request.json or {}
        
        waypoints = data.get('waypoints', [])
        weather = data.get('weather', 'clear')
        
        if len(waypoints) < 2:
            return error_response("At least 2 waypoints required")
        
        # Convert to tuples
        waypoints = [(w[0], w[1]) for w in waypoints]
        
        from modules import get_predictor
        predictor = get_predictor()
        result = predictor.predict_route_traffic(waypoints, weather=weather)
        
        return success_response(result, "Route traffic prediction complete")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Route prediction failed: {str(e)}", 500)


# ==================== A* ROUTE OPTIMIZATION ====================

@app.route('/api/optimize-route', methods=['POST'])
def optimize_route_endpoint():
    """
    Find optimal route using A* algorithm
    
    Body:
        - start: [lat, lng] starting point
        - end: [lat, lng] destination
        - hazards: (optional) List of hazard objects
        - weather: (optional) Weather condition
        - route_type: (optional) 'fastest', 'shortest', 'eco'
    """
    try:
        data = request.json or {}
        
        start = data.get('start')
        end = data.get('end')
        
        if not start or not end:
            return error_response("Start and end coordinates required")
        
        start = tuple(start)
        end = tuple(end)
        hazards = data.get('hazards', [])
        weather = data.get('weather', 'clear')
        route_type = data.get('route_type', 'fastest')
        
        result = optimize_route(
            start, end,
            hazards=hazards,
            weather=weather,
            route_type=route_type
        )
        
        return success_response(result, "Route optimization complete")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Route optimization failed: {str(e)}", 500)


@app.route('/api/route-alternatives', methods=['POST'])
def get_route_alternatives():
    """
    Get multiple route alternatives
    
    Body:
        - start: [lat, lng] starting point
        - end: [lat, lng] destination
        - hazards: (optional) List of hazard objects
        - weather: (optional) Weather condition
    """
    try:
        data = request.json or {}
        
        start = data.get('start')
        end = data.get('end')
        
        if not start or not end:
            return error_response("Start and end coordinates required")
        
        from modules import get_optimizer
        optimizer = get_optimizer()
        
        result = optimizer.optimize_with_alternatives(
            tuple(start),
            tuple(end),
            hazards=data.get('hazards', []),
            weather=data.get('weather', 'clear')
        )
        
        return success_response(result, "Route alternatives generated")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Failed to get alternatives: {str(e)}", 500)


# ==================== TRUST SYSTEM ====================

@app.route('/api/trust/<user_id>', methods=['GET'])
def get_trust(user_id):
    """Get user trust score and metrics"""
    try:
        result = get_user_trust(user_id)
        return success_response(result, f"Trust score for {user_id}")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Failed to get trust: {str(e)}", 500)


@app.route('/api/trust/<user_id>/update', methods=['POST'])
def update_trust(user_id):
    """
    Update user trust based on report verification
    
    Body:
        - is_verified: Boolean indicating if report was accurate
        - weight: (optional) Update weight
    """
    try:
        data = request.json or {}
        
        is_verified = data.get('is_verified', False)
        weight = data.get('weight', 1.0)
        
        trust_system = get_trust_system()
        trust_system.update_trust(user_id, is_verified, weight)
        
        result = get_user_trust(user_id)
        return success_response(result, "Trust updated successfully")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Failed to update trust: {str(e)}", 500)


@app.route('/api/trust/credibility', methods=['POST'])
def calculate_credibility():
    """
    Calculate report credibility score
    
    Body:
        - user_id: Reporter's user ID
        - ai_confidence: AI verification confidence
        - ai_verified: AI verification status
        - upvotes: Number of upvotes
        - downvotes: Number of downvotes
    """
    try:
        data = request.json or {}
        
        trust_system = get_trust_system()
        result = trust_system.calculate_report_credibility(
            user_id=data.get('user_id', 'anonymous'),
            ai_confidence=data.get('ai_confidence', 0),
            ai_verified=data.get('ai_verified', False),
            upvotes=data.get('upvotes', 0),
            downvotes=data.get('downvotes', 0)
        )
        
        return success_response(result, "Credibility calculated")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Credibility calculation failed: {str(e)}", 500)


@app.route('/api/trust/prioritize', methods=['POST'])
def prioritize_reports():
    """
    Prioritize reports by credibility
    
    Body:
        - reports: List of report objects
    """
    try:
        data = request.json or {}
        reports = data.get('reports', [])
        
        if not reports:
            return error_response("No reports provided")
        
        trust_system = get_trust_system()
        result = trust_system.prioritize_reports(reports)
        
        return success_response({
            'prioritized_reports': result,
            'total': len(result)
        }, "Reports prioritized")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Prioritization failed: {str(e)}", 500)


@app.route('/api/trust/leaderboard', methods=['GET'])
def trust_leaderboard():
    """Get trust leaderboard"""
    try:
        limit = request.args.get('limit', 10, type=int)
        
        trust_system = get_trust_system()
        result = trust_system.get_leaderboard(limit)
        
        return success_response({
            'leaderboard': result,
            'total_users': len(trust_system.users)
        }, "Trust leaderboard")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Failed to get leaderboard: {str(e)}", 500)


# ==================== WEATHER SERVICE ====================

@app.route('/api/weather', methods=['GET'])
def get_weather_endpoint():
    """
    Get current weather for location
    
    Query params:
        - lat: Latitude
        - lng: Longitude
    """
    try:
        lat = request.args.get('lat', type=float)
        lng = request.args.get('lng', type=float)
        
        if not lat or not lng:
            return error_response("Latitude and longitude required")
        
        result = get_weather(lat, lng)
        return success_response(result, "Weather data retrieved")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Weather fetch failed: {str(e)}", 500)


@app.route('/api/weather/forecast', methods=['GET'])
def get_forecast():
    """
    Get weather forecast
    
    Query params:
        - lat: Latitude
        - lng: Longitude
        - hours: (optional) Hours to forecast (default 3)
    """
    try:
        lat = request.args.get('lat', type=float)
        lng = request.args.get('lng', type=float)
        hours = request.args.get('hours', 3, type=int)
        
        if not lat or not lng:
            return error_response("Latitude and longitude required")
        
        weather_service = get_weather_service()
        result = weather_service.get_forecast(lat, lng, hours)
        
        return success_response(result, "Forecast retrieved")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Forecast fetch failed: {str(e)}", 500)


@app.route('/api/weather/traffic-impact', methods=['GET'])
def get_weather_traffic_impact():
    """
    Get weather impact on traffic
    
    Query params:
        - lat: Latitude
        - lng: Longitude
    """
    try:
        lat = request.args.get('lat', type=float)
        lng = request.args.get('lng', type=float)
        
        if not lat or not lng:
            return error_response("Latitude and longitude required")
        
        result = get_traffic_impact(lat, lng)
        return success_response(result, "Traffic impact calculated")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Impact calculation failed: {str(e)}", 500)


@app.route('/api/weather/route', methods=['POST'])
def get_route_weather():
    """
    Get weather along a route
    
    Body:
        - waypoints: List of [lat, lng] coordinates
    """
    try:
        data = request.json or {}
        waypoints = data.get('waypoints', [])
        
        if len(waypoints) < 2:
            return error_response("At least 2 waypoints required")
        
        waypoints = [(w[0], w[1]) for w in waypoints]
        
        weather_service = get_weather_service()
        result = weather_service.get_weather_for_route(waypoints)
        
        return success_response(result, "Route weather retrieved")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Route weather failed: {str(e)}", 500)


# ==================== COMBINED ANALYSIS ====================

@app.route('/api/analyze-hazard', methods=['POST'])
def full_hazard_analysis():
    """
    Complete hazard analysis combining all AI modules
    
    Body/Form:
        - photo: Image file or base64
        - hazard_type: Reported hazard type
        - lat: Latitude
        - lng: Longitude
        - user_id: Reporter ID
        - severity: Reported severity (1-5)
    """
    try:
        # Extract data
        if request.content_type and 'multipart/form-data' in request.content_type:
            data = request.form.to_dict()
            photo = request.files.get('photo')
            if photo:
                image_data = photo.read()
            else:
                image_data = None
        else:
            data = request.json or {}
            image_data = data.get('image')
        
        lat = float(data.get('lat', 0))
        lng = float(data.get('lng', 0))
        hazard_type = data.get('hazard_type', 'other')
        user_id = data.get('user_id', 'anonymous')
        severity = int(data.get('severity', 3))
        
        analysis_result = {
            'hazard_verification': None,
            'user_trust': None,
            'weather_conditions': None,
            'traffic_prediction': None,
            'overall_credibility': None,
            'recommendation': None
        }
        
        # 1. CNN Hazard Verification
        if image_data:
            analysis_result['hazard_verification'] = verify_hazard_image(image_data, hazard_type)
        
        # 2. User Trust Score
        analysis_result['user_trust'] = get_user_trust(user_id)
        
        # 3. Weather Conditions
        if lat and lng:
            analysis_result['weather_conditions'] = get_weather(lat, lng)
            
            # 4. Traffic Prediction
            analysis_result['traffic_prediction'] = predict_traffic((lat, lng))
        
        # 5. Calculate Overall Credibility
        ai_verified = analysis_result['hazard_verification'].get('is_hazard', False) if analysis_result['hazard_verification'] else False
        ai_confidence = analysis_result['hazard_verification'].get('confidence', 0) if analysis_result['hazard_verification'] else 0
        
        trust_system = get_trust_system()
        analysis_result['overall_credibility'] = trust_system.calculate_report_credibility(
            user_id=user_id,
            ai_confidence=ai_confidence,
            ai_verified=ai_verified,
            upvotes=0,
            downvotes=0
        )
        
        # 6. Generate Recommendation
        credibility = analysis_result['overall_credibility']['credibility_score']
        if credibility >= 0.7 and ai_verified:
            analysis_result['recommendation'] = {
                'action': 'approve',
                'priority': 'high',
                'message': 'Hazard verified. Update navigation immediately.',
                'should_broadcast': True
            }
        elif credibility >= 0.4:
            analysis_result['recommendation'] = {
                'action': 'pending',
                'priority': 'medium',
                'message': 'Requires community verification.',
                'should_broadcast': False
            }
        else:
            analysis_result['recommendation'] = {
                'action': 'review',
                'priority': 'low',
                'message': 'Low credibility. Manual review needed.',
                'should_broadcast': False
            }
        
        return success_response(analysis_result, "Complete hazard analysis")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Analysis failed: {str(e)}", 500)


@app.route('/api/smart-route', methods=['POST'])
def smart_route():
    """
    Intelligent route planning with all factors
    
    Body:
        - start: [lat, lng]
        - end: [lat, lng]
        - hazards: List of hazard objects
        - route_type: 'fastest', 'shortest', 'eco'
    """
    try:
        data = request.json or {}
        
        start = data.get('start')
        end = data.get('end')
        
        if not start or not end:
            return error_response("Start and end required")
        
        start = tuple(start)
        end = tuple(end)
        hazards = data.get('hazards', [])
        route_type = data.get('route_type', 'fastest')
        
        # Get current weather at start location
        weather_data = get_weather(start[0], start[1])
        weather = weather_data.get('condition', 'clear')
        
        # Get traffic prediction
        traffic = predict_traffic(start, weather=weather)
        
        # Optimize route
        route = optimize_route(
            start, end,
            hazards=hazards,
            weather=weather,
            route_type=route_type
        )
        
        # Combine results
        result = {
            'route': route,
            'weather': weather_data,
            'traffic_prediction': traffic,
            'summary': {
                'distance_km': route.get('total_distance', 0),
                'estimated_time_min': route.get('estimated_time', 0),
                'hazards_avoided': route.get('hazards_avoided', 0),
                'time_saved_min': route.get('time_saved', 0),
                'weather_impact': weather_data.get('traffic_impact', {}).get('impact_factor', 1.0),
                'current_congestion': traffic.get('current_congestion', {}).get('label', 'unknown')
            }
        }
        
        return success_response(result, "Smart route calculated")
        
    except Exception as e:
        traceback.print_exc()
        return error_response(f"Smart routing failed: {str(e)}", 500)


# ==================== STATIC FILES ====================

@app.route('/uploads/<filename>')
def uploaded_file(filename):
    """Serve uploaded files"""
    return send_from_directory(Config.UPLOAD_FOLDER, filename)


# ==================== ERROR HANDLERS ====================

@app.errorhandler(404)
def not_found(e):
    return error_response("Endpoint not found", 404)


@app.errorhandler(500)
def server_error(e):
    return error_response("Internal server error", 500)


@app.errorhandler(413)
def file_too_large(e):
    return error_response(f"File too large. Maximum size is {Config.MAX_CONTENT_LENGTH / 1024 / 1024}MB", 413)


# ==================== MAIN ====================

if __name__ == '__main__':
    print("""
    ╔═══════════════════════════════════════════════════════════╗
    ║     🚗 SmartPath AI - Intelligent Navigation Backend 🚗    ║
    ║                                                           ║
    ║  Modules:                                                 ║
    ║  ✅ CNN Hazard Verification                               ║
    ║  ✅ LSTM Traffic Prediction                               ║
    ║  ✅ A* Route Optimization                                 ║
    ║  ✅ Beta Trust System                                     ║
    ║  ✅ Weather Service Integration                           ║
    ╚═══════════════════════════════════════════════════════════╝
    """)
    
    app.run(
        host=Config.HOST,
        port=Config.PORT,
        debug=Config.DEBUG
    )
