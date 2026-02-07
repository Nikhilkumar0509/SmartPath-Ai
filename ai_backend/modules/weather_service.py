"""
Weather Service Integration
Fetches weather data and calculates traffic impact
"""

import os
import requests
from datetime import datetime, timedelta
from typing import Dict, Optional, Tuple
import json

import sys
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from config import Config


class WeatherService:
    """
    Weather data integration for traffic impact assessment
    Uses OpenWeatherMap API
    """

    def __init__(self, api_key: str = None):
        self.api_key = api_key or Config.WEATHER_API_KEY
        self.base_url = "https://api.openweathermap.org/data/2.5"
        self.cache = {}
        self.cache_duration = timedelta(minutes=30)

    def get_current_weather(self, lat: float, lng: float) -> Dict:
        """
        Get current weather for a location

        Args:
            lat: Latitude
            lng: Longitude

        Returns:
            Weather data dictionary
        """
        # Ensure lat/lng are floats (fix for string input from URL params)
        lat = float(lat)
        lng = float(lng)
        
        cache_key = f"{round(lat, 2)}_{round(lng, 2)}_current"

        # Check cache
        if cache_key in self.cache:
            cached_data, timestamp = self.cache[cache_key]
            if datetime.utcnow() - timestamp < self.cache_duration:
                return cached_data

        try:
            if self.api_key and self.api_key != 'your_weather_api_key':
                # Real API call
                response = requests.get(
                    f"{self.base_url}/weather",
                    params={
                        'lat': lat,
                        'lon': lng,
                        'appid': self.api_key,
                        'units': 'metric'
                    },
                    timeout=10
                )

                if response.status_code == 200:
                    data = response.json()
                    result = self._parse_weather_data(data)
                else:
                    result = self._get_demo_weather(lat, lng)
            else:
                # Demo mode
                result = self._get_demo_weather(lat, lng)

            # Cache result
            self.cache[cache_key] = (result, datetime.utcnow())

            return result

        except Exception as e:
            print(f"⚠️ Weather API error: {e}")
            return self._get_demo_weather(lat, lng)

    def get_forecast(self, lat: float, lng: float, hours: int = 3) -> Dict:
        """
        Get weather forecast for upcoming hours

        Args:
            lat: Latitude
            lng: Longitude
            hours: Hours ahead to forecast

        Returns:
            Forecast data dictionary
        """
        # Ensure lat/lng are floats (fix for string input from URL params)
        lat = float(lat)
        lng = float(lng)
        
        cache_key = f"{round(lat, 2)}_{round(lng, 2)}_forecast_{hours}"

        # Check cache
        if cache_key in self.cache:
            cached_data, timestamp = self.cache[cache_key]
            if datetime.utcnow() - timestamp < self.cache_duration:
                return cached_data

        try:
            if self.api_key and self.api_key != 'your_weather_api_key':
                response = requests.get(
                    f"{self.base_url}/forecast",
                    params={
                        'lat': lat,
                        'lon': lng,
                        'appid': self.api_key,
                        'units': 'metric',
                        'cnt': max(1, hours // 3)
                    },
                    timeout=10
                )

                if response.status_code == 200:
                    data = response.json()
                    result = self._parse_forecast_data(data)
                else:
                    result = self._get_demo_forecast(lat, lng, hours)
            else:
                result = self._get_demo_forecast(lat, lng, hours)

            # Cache result
            self.cache[cache_key] = (result, datetime.utcnow())

            return result

        except Exception as e:
            print(f"⚠️ Forecast API error: {e}")
            return self._get_demo_forecast(lat, lng, hours)

    def _parse_weather_data(self, data: Dict) -> Dict:
        """Parse OpenWeatherMap current weather response"""
        main_weather = data.get('weather', [{}])[0]

        condition = main_weather.get('main', 'Clear').lower()

        return {
            'condition': condition,
            'description': main_weather.get('description', ''),
            'temperature': data.get('main', {}).get('temp', 20),
            'feels_like': data.get('main', {}).get('feels_like', 20),
            'humidity': data.get('main', {}).get('humidity', 50),
            'wind_speed': data.get('wind', {}).get('speed', 0),
            'visibility': data.get('visibility', 10000) / 1000,  # Convert to km
            'clouds': data.get('clouds', {}).get('all', 0),
            'traffic_impact': self.calculate_traffic_impact(condition),
            'timestamp': datetime.utcnow().isoformat(),
            'source': 'openweathermap'
        }

    def _parse_forecast_data(self, data: Dict) -> Dict:
        """Parse OpenWeatherMap forecast response"""
        forecasts = []

        for item in data.get('list', []):
            weather = item.get('weather', [{}])[0]
            condition = weather.get('main', 'Clear').lower()

            forecasts.append({
                'datetime': item.get('dt_txt', ''),
                'condition': condition,
                'description': weather.get('description', ''),
                'temperature': item.get('main', {}).get('temp', 20),
                'humidity': item.get('main', {}).get('humidity', 50),
                'wind_speed': item.get('wind', {}).get('speed', 0),
                'traffic_impact': self.calculate_traffic_impact(condition)
            })

        return {
            'location': {
                'name': data.get('city', {}).get('name', 'Unknown'),
                'country': data.get('city', {}).get('country', '')
            },
            'forecasts': forecasts,
            'timestamp': datetime.utcnow().isoformat()
        }

    def _get_demo_weather(self, lat: float, lng: float) -> Dict:
        """Generate demo weather data"""
        import random

        conditions = list(Config.WEATHER_IMPACT.keys())
        weights = [0.4, 0.2, 0.15, 0.1, 0.05, 0.03, 0.04, 0.03]  # Probabilities

        condition = random.choices(conditions, weights=weights)[0]

        base_temp = 20
        if lat > 40:
            base_temp -= (lat - 40) * 0.5
        elif lat < 30:
            base_temp += (30 - lat) * 0.5

        return {
            'condition': condition,
            'description': f"{condition} conditions",
            'temperature': round(base_temp + random.uniform(-5, 5), 1),
            'feels_like': round(base_temp + random.uniform(-7, 3), 1),
            'humidity': random.randint(30, 90),
            'wind_speed': round(random.uniform(0, 15), 1),
            'visibility': round(random.uniform(5, 10), 1),
            'clouds': random.randint(0, 100),
            'traffic_impact': self.calculate_traffic_impact(condition),
            'timestamp': datetime.utcnow().isoformat(),
            'source': 'demo'
        }

    def _get_demo_forecast(self, lat: float, lng: float, hours: int) -> Dict:
        """Generate demo forecast data"""
        import random

        forecasts = []
        current_time = datetime.utcnow()

        for i in range(max(1, hours // 3)):
            forecast_time = current_time + timedelta(hours=(i + 1) * 3)

            conditions = list(Config.WEATHER_IMPACT.keys())
            condition = random.choice(conditions[:4])  # More likely clear/clouds/rain

            forecasts.append({
                'datetime': forecast_time.strftime('%Y-%m-%d %H:%M:%S'),
                'condition': condition,
                'description': f"{condition} expected",
                'temperature': round(20 + random.uniform(-5, 5), 1),
                'humidity': random.randint(30, 90),
                'wind_speed': round(random.uniform(0, 15), 1),
                'traffic_impact': self.calculate_traffic_impact(condition)
            })

        return {
            'location': {
                'name': 'Demo Location',
                'country': 'XX'
            },
            'forecasts': forecasts,
            'timestamp': datetime.utcnow().isoformat()
        }

    def calculate_traffic_impact(self, condition: str) -> Dict:
        """
        Calculate how weather affects traffic

        Args:
            condition: Weather condition string

        Returns:
            Traffic impact dictionary
        """
        condition = condition.lower()

        # Get base impact factor
        impact_factor = Config.WEATHER_IMPACT.get(condition, 1.0)

        # Calculate additional metrics
        speed_reduction = (impact_factor - 1) * 50  # % reduction
        visibility_impact = 'normal'
        safety_warning = None

        if condition in ['fog', 'mist']:
            visibility_impact = 'reduced'
            safety_warning = 'Reduced visibility - drive with caution'
        elif condition in ['rain', 'drizzle']:
            visibility_impact = 'slightly_reduced'
            safety_warning = 'Wet roads - increase following distance'
        elif condition in ['thunderstorm']:
            visibility_impact = 'severely_reduced'
            safety_warning = 'Severe weather - consider delaying travel'
        elif condition in ['snow']:
            visibility_impact = 'severely_reduced'
            safety_warning = 'Hazardous conditions - drive with extreme caution'

        return {
            'condition': condition,
            'impact_factor': impact_factor,
            'travel_time_multiplier': impact_factor,
            'speed_reduction_percent': round(speed_reduction, 1),
            'visibility_impact': visibility_impact,
            'safety_warning': safety_warning,
            'road_conditions': self._get_road_conditions(condition),
            'recommendation': self._get_recommendation(condition, impact_factor)
        }

    def _get_road_conditions(self, condition: str) -> str:
        """Get expected road conditions"""
        conditions_map = {
            'clear': 'dry',
            'clouds': 'dry',
            'rain': 'wet',
            'drizzle': 'wet',
            'thunderstorm': 'wet_hazardous',
            'snow': 'icy_hazardous',
            'fog': 'dry_low_visibility',
            'mist': 'dry_low_visibility'
        }
        return conditions_map.get(condition.lower(), 'unknown')

    def _get_recommendation(self, condition: str, impact: float) -> str:
        """Get travel recommendation based on weather"""
        if impact >= 1.5:
            return "Consider postponing non-essential travel"
        elif impact >= 1.3:
            return "Allow extra travel time and drive cautiously"
        elif impact >= 1.1:
            return "Slightly longer travel times expected"
        return "Normal driving conditions"

    def get_weather_for_route(
        self,
        waypoints: list,
        include_forecast: bool = True
    ) -> Dict:
        """
        Get weather along a route

        Args:
            waypoints: List of (lat, lng) coordinates
            include_forecast: Whether to include forecast data

        Returns:
            Weather data for the route
        """
        if not waypoints:
            return {'error': 'No waypoints provided'}

        route_weather = {
            'start': None,
            'end': None,
            'segments': [],
            'overall_impact': 1.0,
            'worst_conditions': None,
            'timestamp': datetime.utcnow().isoformat()
        }

        impacts = []

        # Sample weather at key points
        sample_points = [waypoints[0], waypoints[-1]]
        if len(waypoints) > 2:
            mid_idx = len(waypoints) // 2
            sample_points.insert(1, waypoints[mid_idx])

        for i, point in enumerate(sample_points):
            weather = self.get_current_weather(point[0], point[1])

            if i == 0:
                route_weather['start'] = weather
            elif i == len(sample_points) - 1:
                route_weather['end'] = weather

            route_weather['segments'].append({
                'location': point,
                'weather': weather
            })

            impacts.append(weather['traffic_impact']['impact_factor'])

        # Calculate overall impact (use maximum for safety)
        route_weather['overall_impact'] = max(impacts)

        # Find worst conditions
        worst_idx = impacts.index(max(impacts))
        route_weather['worst_conditions'] = route_weather['segments'][worst_idx]['weather']

        # Include forecast if requested
        if include_forecast:
            route_weather['forecast'] = self.get_forecast(
                waypoints[0][0], waypoints[0][1], hours=3
            )

        return route_weather


# Singleton instance
_weather_service_instance = None

def get_weather_service():
    """Get singleton weather service instance"""
    global _weather_service_instance
    if _weather_service_instance is None:
        _weather_service_instance = WeatherService()
    return _weather_service_instance


def get_weather(lat: float, lng: float) -> Dict:
    """Convenience function to get current weather"""
    # Ensure float conversion
    lat = float(lat)
    lng = float(lng)
    return get_weather_service().get_current_weather(lat, lng)


def get_traffic_impact(lat: float, lng: float) -> Dict:
    """Convenience function to get traffic impact from weather"""
    # Ensure float conversion
    lat = float(lat)
    lng = float(lng)
    weather = get_weather(lat, lng)
    return weather['traffic_impact']


if __name__ == '__main__':
    print("Testing Weather Service...")

    service = WeatherService()

    # Test location (NYC)
    lat, lng = 40.7128, -74.0060

    print(f"\nCurrent Weather for ({lat}, {lng}):")
    weather = service.get_current_weather(lat, lng)
    print(json.dumps(weather, indent=2))

    print("\nForecast:")
    forecast = service.get_forecast(lat, lng, hours=6)
    print(json.dumps(forecast, indent=2))

    print("\nRoute Weather:")
    waypoints = [(40.7128, -74.0060), (40.7580, -73.9855)]
    route_weather = service.get_weather_for_route(waypoints)
    print(f"Overall Impact: {route_weather['overall_impact']}")
