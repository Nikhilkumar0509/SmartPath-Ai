"""
A* Route Optimization Algorithm
Dynamic route optimization with hazard avoidance
"""

import heapq
import math
from dataclasses import dataclass, field
from typing import List, Dict, Tuple, Optional
from datetime import datetime
import json

import sys
import os
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from config import Config


@dataclass(order=True)
class Node:
    """A* search node"""
    f_score: float
    g_score: float = field(compare=False)
    position: Tuple[float, float] = field(compare=False)
    parent: Optional['Node'] = field(default=None, compare=False)
    
    def __hash__(self):
        return hash(self.position)
    
    def __eq__(self, other):
        if isinstance(other, Node):
            return self.position == other.position
        return False


class RouteOptimizer:
    """
    A* based route optimization with hazard avoidance
    Considers traffic, hazards, weather, and user preferences
    """
    
    def __init__(self):
        self.grid_resolution = 0.001  # Approximately 111 meters
        self.max_iterations = 10000
        self.hazards = []
        self.traffic_data = {}
        self.weather_condition = 'clear'
    
    def haversine_distance(self, pos1: Tuple[float, float], pos2: Tuple[float, float]) -> float:
        """
        Calculate distance between two coordinates in kilometers
        
        Args:
            pos1: (lat, lng) tuple
            pos2: (lat, lng) tuple
            
        Returns:
            Distance in kilometers
        """
        R = 6371  # Earth's radius in km
        
        lat1, lon1 = math.radians(pos1[0]), math.radians(pos1[1])
        lat2, lon2 = math.radians(pos2[0]), math.radians(pos2[1])
        
        dlat = lat2 - lat1
        dlon = lon2 - lon1
        
        a = math.sin(dlat/2)**2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon/2)**2
        c = 2 * math.asin(math.sqrt(a))
        
        return R * c
    
    def estimate_travel_time(self, distance: float, congestion_level: int = 0) -> float:
        """
        Estimate travel time based on distance and conditions
        
        Args:
            distance: Distance in km
            congestion_level: 0-5 congestion level
            
        Returns:
            Estimated time in minutes
        """
        # Base speed assumptions (km/h)
        base_speed = 50  # Urban average
        
        # Adjust for congestion (reduces speed by 10% per level)
        congestion_factor = 1 - (congestion_level * 0.1)
        
        # Weather impact
        weather_factor = Config.WEATHER_IMPACT.get(self.weather_condition, 1.0)
        
        effective_speed = base_speed * congestion_factor / weather_factor
        effective_speed = max(5, effective_speed)  # Minimum 5 km/h
        
        return (distance / effective_speed) * 60  # Convert to minutes
    
    def calculate_hazard_penalty(self, position: Tuple[float, float]) -> float:
        """
        Calculate penalty for hazards near a position
        
        Args:
            position: (lat, lng) coordinate
            
        Returns:
            Time penalty in minutes
        """
        total_penalty = 0
        hazard_radius = 0.5  # 500 meters influence radius
        
        for hazard in self.hazards:
            hazard_pos = (hazard['latitude'], hazard['longitude'])
            distance = self.haversine_distance(position, hazard_pos)
            
            if distance <= hazard_radius:
                # Closer hazards have higher penalty
                proximity_factor = 1 - (distance / hazard_radius)
                
                # Severity multiplier
                severity = hazard.get('severity', 3)
                severity_factor = severity / 3
                
                # Verified hazards have higher penalty
                if hazard.get('ai_verified') or hazard.get('community_verified'):
                    verification_factor = Config.VERIFIED_HAZARD_PENALTY
                else:
                    verification_factor = Config.DEFAULT_HAZARD_PENALTY
                
                penalty = verification_factor * proximity_factor * severity_factor
                total_penalty += penalty
        
        return total_penalty
    
    def get_traffic_penalty(self, position: Tuple[float, float]) -> float:
        """Get traffic-based time penalty"""
        # Round position to grid
        grid_pos = (
            round(position[0], 3),
            round(position[1], 3)
        )
        
        congestion = self.traffic_data.get(str(grid_pos), 2)  # Default moderate
        return congestion * Config.CONGESTION_PENALTY_PER_LEVEL
    
    def heuristic(self, pos: Tuple[float, float], goal: Tuple[float, float]) -> float:
        """
        A* heuristic function (estimated cost to goal)
        Uses straight-line distance converted to time
        """
        distance = self.haversine_distance(pos, goal)
        return self.estimate_travel_time(distance)
    
    def get_neighbors(self, position: Tuple[float, float]) -> List[Tuple[float, float]]:
        """
        Get valid neighboring positions
        8-directional movement on grid
        """
        lat, lng = position
        step = self.grid_resolution
        
        neighbors = [
            (lat + step, lng),           # N
            (lat - step, lng),           # S
            (lat, lng + step),           # E
            (lat, lng - step),           # W
            (lat + step, lng + step),    # NE
            (lat + step, lng - step),    # NW
            (lat - step, lng + step),    # SE
            (lat - step, lng - step),    # SW
        ]
        
        return neighbors
    
    def is_blocked(self, position: Tuple[float, float]) -> bool:
        """Check if position is blocked by severe hazard"""
        for hazard in self.hazards:
            if hazard.get('severity', 0) >= 5:  # Critical hazard
                hazard_pos = (hazard['latitude'], hazard['longitude'])
                if self.haversine_distance(position, hazard_pos) < 0.1:  # 100m block radius
                    return True
        return False
    
    def find_optimal_route(
        self,
        start: Tuple[float, float],
        end: Tuple[float, float],
        hazards: List[Dict] = None,
        traffic_data: Dict = None,
        weather: str = 'clear',
        route_type: str = 'fastest'
    ) -> Dict:
        """
        Find optimal route using A* algorithm
        
        Args:
            start: Starting coordinates (lat, lng)
            end: Destination coordinates (lat, lng)
            hazards: List of hazard dictionaries
            traffic_data: Traffic congestion data
            weather: Current weather condition
            route_type: 'fastest', 'shortest', or 'eco'
            
        Returns:
            Route result dictionary
        """
        # Initialize
        self.hazards = hazards or []
        self.traffic_data = traffic_data or {}
        self.weather_condition = weather
        
        result = {
            'success': False,
            'start': start,
            'end': end,
            'route_type': route_type,
            'path': [],
            'waypoints': [],
            'total_distance': 0,
            'estimated_time': 0,
            'hazards_avoided': 0,
            'time_saved': 0,
            'weather_impact': Config.WEATHER_IMPACT.get(weather, 1.0),
            'algorithm': 'A*',
            'timestamp': datetime.utcnow().isoformat()
        }
        
        # Calculate direct route metrics for comparison
        direct_distance = self.haversine_distance(start, end)
        direct_time = self.estimate_travel_time(direct_distance)
        
        # Grid-based search
        start_node = Node(
            f_score=self.heuristic(start, end),
            g_score=0,
            position=start
        )
        
        open_set = [start_node]
        closed_set = set()
        g_scores = {start: 0}
        
        iterations = 0
        
        while open_set and iterations < self.max_iterations:
            iterations += 1
            
            # Get node with lowest f_score
            current = heapq.heappop(open_set)
            
            # Check if reached goal (within tolerance)
            if self.haversine_distance(current.position, end) < self.grid_resolution * 2:
                # Reconstruct path
                path = []
                node = current
                while node:
                    path.append(node.position)
                    node = node.parent
                path.reverse()
                
                # Calculate final metrics
                total_distance = sum(
                    self.haversine_distance(path[i], path[i+1])
                    for i in range(len(path) - 1)
                )
                
                # Count avoided hazards
                hazards_in_direct_path = self._count_hazards_on_line(start, end)
                hazards_on_route = self._count_hazards_near_path(path)
                hazards_avoided = max(0, hazards_in_direct_path - hazards_on_route)
                
                result['success'] = True
                result['path'] = path
                result['waypoints'] = self._simplify_path(path)
                result['total_distance'] = round(total_distance, 2)
                result['estimated_time'] = round(current.g_score, 1)
                result['hazards_avoided'] = hazards_avoided
                result['time_saved'] = round(max(0, direct_time - current.g_score), 1)
                result['iterations'] = iterations
                
                return result
            
            if current.position in closed_set:
                continue
            
            closed_set.add(current.position)
            
            # Explore neighbors
            for neighbor_pos in self.get_neighbors(current.position):
                if neighbor_pos in closed_set:
                    continue
                
                if self.is_blocked(neighbor_pos):
                    continue
                
                # Calculate costs
                move_distance = self.haversine_distance(current.position, neighbor_pos)
                move_time = self.estimate_travel_time(move_distance)
                
                # Add penalties
                if route_type == 'fastest':
                    hazard_penalty = self.calculate_hazard_penalty(neighbor_pos)
                    traffic_penalty = self.get_traffic_penalty(neighbor_pos)
                    move_cost = move_time + hazard_penalty + traffic_penalty
                elif route_type == 'shortest':
                    # Minimize distance, still avoid hazards
                    move_cost = move_distance * 10 + self.calculate_hazard_penalty(neighbor_pos) * 0.5
                else:  # eco
                    # Balance distance and time, heavily penalize traffic
                    traffic_penalty = self.get_traffic_penalty(neighbor_pos) * 2
                    move_cost = move_time + traffic_penalty
                
                tentative_g = current.g_score + move_cost
                
                if neighbor_pos not in g_scores or tentative_g < g_scores[neighbor_pos]:
                    g_scores[neighbor_pos] = tentative_g
                    f_score = tentative_g + self.heuristic(neighbor_pos, end)
                    
                    neighbor_node = Node(
                        f_score=f_score,
                        g_score=tentative_g,
                        position=neighbor_pos,
                        parent=current
                    )
                    
                    heapq.heappush(open_set, neighbor_node)
        
        # No path found - return direct route
        result['success'] = True
        result['path'] = [start, end]
        result['waypoints'] = [start, end]
        result['total_distance'] = round(direct_distance, 2)
        result['estimated_time'] = round(direct_time, 1)
        result['note'] = 'Using direct route (A* timeout or no better path)'
        
        return result
    
    def _count_hazards_on_line(self, start: Tuple[float, float], end: Tuple[float, float]) -> int:
        """Count hazards that would be encountered on direct path"""
        count = 0
        influence_radius = 0.3  # 300m
        
        for hazard in self.hazards:
            hazard_pos = (hazard['latitude'], hazard['longitude'])
            
            # Check if hazard is near the line segment
            dist_to_line = self._point_to_line_distance(hazard_pos, start, end)
            if dist_to_line <= influence_radius:
                count += 1
        
        return count
    
    def _count_hazards_near_path(self, path: List[Tuple[float, float]]) -> int:
        """Count hazards near the calculated path"""
        count = 0
        counted_hazards = set()
        influence_radius = 0.2  # 200m
        
        for hazard in self.hazards:
            hazard_pos = (hazard['latitude'], hazard['longitude'])
            hazard_id = hazard.get('id', str(hazard_pos))
            
            if hazard_id in counted_hazards:
                continue
            
            for point in path:
                if self.haversine_distance(point, hazard_pos) <= influence_radius:
                    count += 1
                    counted_hazards.add(hazard_id)
                    break
        
        return count
    
    def _point_to_line_distance(
        self,
        point: Tuple[float, float],
        line_start: Tuple[float, float],
        line_end: Tuple[float, float]
    ) -> float:
        """Calculate perpendicular distance from point to line segment"""
        # Simplified calculation using cross product
        x0, y0 = point
        x1, y1 = line_start
        x2, y2 = line_end
        
        num = abs((y2-y1)*x0 - (x2-x1)*y0 + x2*y1 - y2*x1)
        den = math.sqrt((y2-y1)**2 + (x2-x1)**2)
        
        if den == 0:
            return self.haversine_distance(point, line_start)
        
        # Convert to approximate km
        return num * 111  # Rough degree to km conversion
    
    def _simplify_path(self, path: List[Tuple[float, float]], tolerance: float = 0.0005) -> List[Tuple[float, float]]:
        """
        Simplify path by removing redundant points (Douglas-Peucker algorithm)
        """
        if len(path) <= 2:
            return path
        
        # Find point with maximum distance
        max_dist = 0
        max_idx = 0
        
        start, end = path[0], path[-1]
        
        for i in range(1, len(path) - 1):
            dist = self._point_to_line_distance(path[i], start, end) / 111  # Convert to degrees
            if dist > max_dist:
                max_dist = dist
                max_idx = i
        
        # If max distance is greater than tolerance, recursively simplify
        if max_dist > tolerance:
            left = self._simplify_path(path[:max_idx + 1], tolerance)
            right = self._simplify_path(path[max_idx:], tolerance)
            return left[:-1] + right
        else:
            return [start, end]
    
    def optimize_with_alternatives(
        self,
        start: Tuple[float, float],
        end: Tuple[float, float],
        hazards: List[Dict] = None,
        weather: str = 'clear'
    ) -> Dict:
        """
        Generate multiple route alternatives
        
        Returns main route plus alternatives for comparison
        """
        results = {
            'recommended': None,
            'alternatives': [],
            'timestamp': datetime.utcnow().isoformat()
        }
        
        # Calculate routes for each type
        for route_type in ['fastest', 'shortest', 'eco']:
            route = self.find_optimal_route(
                start, end, hazards,
                weather=weather,
                route_type=route_type
            )
            
            if route_type == 'fastest':
                results['recommended'] = route
            else:
                results['alternatives'].append(route)
        
        return results


# Singleton instance
_optimizer_instance = None

def get_optimizer():
    """Get singleton optimizer instance"""
    global _optimizer_instance
    if _optimizer_instance is None:
        _optimizer_instance = RouteOptimizer()
    return _optimizer_instance


def optimize_route(start, end, hazards=None, weather='clear', route_type='fastest'):
    """Convenience function for route optimization"""
    optimizer = get_optimizer()
    return optimizer.find_optimal_route(start, end, hazards, weather=weather, route_type=route_type)


if __name__ == '__main__':
    print("Testing A* Route Optimizer...")
    
    optimizer = RouteOptimizer()
    
    # Test coordinates (NYC area)
    start = (40.7128, -74.0060)
    end = (40.7580, -73.9855)
    
    # Sample hazards
    hazards = [
        {'latitude': 40.7350, 'longitude': -73.9950, 'severity': 4, 'ai_verified': True},
        {'latitude': 40.7400, 'longitude': -73.9900, 'severity': 3, 'ai_verified': False}
    ]
    
    # Find optimal route
    result = optimizer.find_optimal_route(start, end, hazards, weather='rain', route_type='fastest')
    
    print(f"\nRoute Optimization Result:")
    print(f"  Success: {result['success']}")
    print(f"  Distance: {result['total_distance']} km")
    print(f"  Estimated Time: {result['estimated_time']} min")
    print(f"  Hazards Avoided: {result['hazards_avoided']}")
    print(f"  Time Saved: {result['time_saved']} min")
    print(f"  Waypoints: {len(result['waypoints'])}")
    print(f"  Weather Impact: {result['weather_impact']}")
