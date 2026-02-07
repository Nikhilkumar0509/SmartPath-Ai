"""
Beta Scoring Trust System
Bayesian trust management for user reputation
"""

import math
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple
from datetime import datetime, timedelta
import json

import sys
import os
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from config import Config


@dataclass
class TrustProfile:
    """User trust profile using Beta distribution"""
    user_id: str
    alpha: float  # Successful/verified reports
    beta: float   # Failed/fake reports
    total_reports: int = 0
    verified_reports: int = 0
    fake_reports: int = 0
    last_activity: datetime = None
    created_at: datetime = None
    
    def __post_init__(self):
        if self.last_activity is None:
            self.last_activity = datetime.utcnow()
        if self.created_at is None:
            self.created_at = datetime.utcnow()
    
    @property
    def trust_score(self) -> float:
        """Calculate trust score (Beta distribution mean)"""
        return self.alpha / (self.alpha + self.beta)
    
    @property
    def trust_variance(self) -> float:
        """Calculate trust variance (uncertainty measure)"""
        ab = self.alpha + self.beta
        return (self.alpha * self.beta) / (ab * ab * (ab + 1))
    
    @property
    def confidence_interval(self) -> Tuple[float, float]:
        """95% confidence interval for trust score"""
        # Using normal approximation for large samples
        mean = self.trust_score
        std = math.sqrt(self.trust_variance)
        z = 1.96  # 95% CI
        return (
            max(0, mean - z * std),
            min(1, mean + z * std)
        )
    
    @property
    def trust_level(self) -> str:
        """Get trust level category"""
        score = self.trust_score
        if score >= Config.TRUST_THRESHOLD_HIGH:
            return 'high'
        elif score >= Config.TRUST_THRESHOLD_MEDIUM:
            return 'medium'
        return 'low'
    
    @property
    def priority_weight(self) -> float:
        """Weight for prioritizing reports from this user"""
        base_weight = self.trust_score
        
        # Bonus for consistent reporters
        if self.total_reports >= 10 and self.trust_score >= 0.8:
            base_weight *= 1.2
        
        # Penalty for new users
        if self.total_reports < 3:
            base_weight *= 0.8
        
        return min(1.5, base_weight)


class BetaTrustSystem:
    """
    Bayesian Trust Management System
    Uses Beta distribution for robust trust scoring
    """
    
    def __init__(self):
        self.users: Dict[str, TrustProfile] = {}
        self.initial_alpha = Config.INITIAL_ALPHA
        self.initial_beta = Config.INITIAL_BETA
        self.decay_rate = 0.01  # Trust decay per day of inactivity
        self.max_decay_days = 30
    
    def get_or_create_user(self, user_id: str) -> TrustProfile:
        """Get existing user or create new profile"""
        if user_id not in self.users:
            self.users[user_id] = TrustProfile(
                user_id=user_id,
                alpha=self.initial_alpha,
                beta=self.initial_beta
            )
        return self.users[user_id]
    
    def update_trust(self, user_id: str, is_verified: bool, weight: float = 1.0):
        """
        Update user trust based on report verification
        
        Args:
            user_id: User identifier
            is_verified: Whether the report was verified as accurate
            weight: Update weight (higher for more significant reports)
        """
        user = self.get_or_create_user(user_id)
        
        if is_verified:
            user.alpha += weight
            user.verified_reports += 1
        else:
            user.beta += weight
            user.fake_reports += 1
        
        user.total_reports += 1
        user.last_activity = datetime.utcnow()
    
    def get_trust_score(self, user_id: str) -> Dict:
        """
        Get comprehensive trust information for a user
        
        Returns:
            Dictionary with trust metrics
        """
        user = self.get_or_create_user(user_id)
        
        # Apply time decay if inactive
        self._apply_decay(user)
        
        ci_lower, ci_upper = user.confidence_interval
        
        return {
            'user_id': user_id,
            'trust_score': round(user.trust_score, 4),
            'trust_level': user.trust_level,
            'confidence': round(1 - user.trust_variance * 10, 4),  # Higher when more certain
            'confidence_interval': {
                'lower': round(ci_lower, 4),
                'upper': round(ci_upper, 4)
            },
            'priority_weight': round(user.priority_weight, 4),
            'statistics': {
                'total_reports': user.total_reports,
                'verified_reports': user.verified_reports,
                'fake_reports': user.fake_reports,
                'accuracy_rate': round(user.verified_reports / max(1, user.total_reports), 4)
            },
            'parameters': {
                'alpha': round(user.alpha, 2),
                'beta': round(user.beta, 2)
            },
            'last_activity': user.last_activity.isoformat() if user.last_activity else None
        }
    
    def _apply_decay(self, user: TrustProfile):
        """Apply time-based trust decay for inactive users"""
        if user.last_activity is None:
            return
        
        days_inactive = (datetime.utcnow() - user.last_activity).days
        
        if days_inactive > 0 and days_inactive <= self.max_decay_days:
            # Decay moves parameters toward initial state
            decay_factor = 1 - (self.decay_rate * days_inactive)
            
            # Shrink toward prior
            user.alpha = self.initial_alpha + (user.alpha - self.initial_alpha) * decay_factor
            user.beta = self.initial_beta + (user.beta - self.initial_beta) * decay_factor
    
    def calculate_report_credibility(
        self,
        user_id: str,
        ai_confidence: float = 0.0,
        ai_verified: bool = False,
        upvotes: int = 0,
        downvotes: int = 0
    ) -> Dict:
        """
        Calculate overall credibility score for a report
        
        Args:
            user_id: Reporter's user ID
            ai_confidence: AI verification confidence (0-1)
            ai_verified: Whether AI verified the report
            upvotes: Community upvotes
            downvotes: Community downvotes
            
        Returns:
            Credibility assessment dictionary
        """
        user = self.get_or_create_user(user_id)
        
        # Component weights
        weights = {
            'user_trust': 0.35,
            'ai_verification': 0.40,
            'community': 0.25
        }
        
        # User trust component
        user_score = user.trust_score * weights['user_trust']
        
        # AI verification component
        if ai_verified:
            ai_score = ai_confidence * weights['ai_verification']
        else:
            ai_score = 0
        
        # Community component
        total_votes = upvotes + downvotes
        if total_votes > 0:
            community_ratio = upvotes / total_votes
            # Weight by number of votes (more votes = more reliable)
            vote_confidence = min(1, total_votes / 10)  # Saturates at 10 votes
            community_score = community_ratio * vote_confidence * weights['community']
        else:
            community_score = 0.5 * weights['community']  # Neutral when no votes
        
        # Total credibility
        total_credibility = user_score + ai_score + community_score
        
        return {
            'credibility_score': round(total_credibility, 4),
            'credibility_level': self._get_credibility_level(total_credibility),
            'components': {
                'user_trust': {
                    'score': round(user_score, 4),
                    'weight': weights['user_trust'],
                    'raw_value': round(user.trust_score, 4)
                },
                'ai_verification': {
                    'score': round(ai_score, 4),
                    'weight': weights['ai_verification'],
                    'verified': ai_verified,
                    'confidence': round(ai_confidence, 4)
                },
                'community': {
                    'score': round(community_score, 4),
                    'weight': weights['community'],
                    'upvotes': upvotes,
                    'downvotes': downvotes
                }
            },
            'recommendation': self._get_recommendation(total_credibility, ai_verified)
        }
    
    def _get_credibility_level(self, score: float) -> str:
        """Convert credibility score to level"""
        if score >= 0.8:
            return 'very_high'
        elif score >= 0.6:
            return 'high'
        elif score >= 0.4:
            return 'moderate'
        elif score >= 0.2:
            return 'low'
        return 'very_low'
    
    def _get_recommendation(self, credibility: float, ai_verified: bool) -> str:
        """Get action recommendation based on credibility"""
        if credibility >= 0.7 and ai_verified:
            return "Highly credible. Auto-approve for navigation routing."
        elif credibility >= 0.5:
            return "Moderately credible. Include with caution flag."
        elif credibility >= 0.3:
            return "Low credibility. Requires additional verification."
        else:
            return "Very low credibility. Manual review required."
    
    def prioritize_reports(self, reports: List[Dict]) -> List[Dict]:
        """
        Sort reports by credibility for processing priority
        
        Args:
            reports: List of report dictionaries
            
        Returns:
            Sorted list with priority scores
        """
        prioritized = []
        
        for report in reports:
            user_id = report.get('reporter_id', report.get('reportedBy', 'anonymous'))
            
            credibility = self.calculate_report_credibility(
                user_id=user_id,
                ai_confidence=report.get('ai_confidence', 0),
                ai_verified=report.get('ai_verified', False),
                upvotes=report.get('upvotes', 0),
                downvotes=report.get('downvotes', 0)
            )
            
            # Calculate priority score
            priority = credibility['credibility_score']
            
            # Boost for severity
            severity = report.get('severity', 3)
            priority *= (1 + severity * 0.1)
            
            # Boost for recency
            if 'timestamp' in report:
                try:
                    age_hours = (datetime.utcnow().timestamp() - report['timestamp'] / 1000) / 3600
                    recency_factor = max(0.5, 1 - (age_hours / 24))
                    priority *= recency_factor
                except:
                    pass
            
            prioritized.append({
                **report,
                'priority_score': round(priority, 4),
                'credibility': credibility
            })
        
        # Sort by priority (descending)
        return sorted(prioritized, key=lambda x: x['priority_score'], reverse=True)
    
    def get_leaderboard(self, limit: int = 10) -> List[Dict]:
        """Get top trusted users"""
        users_data = []
        
        for user_id, profile in self.users.items():
            if profile.total_reports >= 3:  # Minimum activity threshold
                users_data.append({
                    'user_id': user_id,
                    'trust_score': round(profile.trust_score, 4),
                    'trust_level': profile.trust_level,
                    'total_reports': profile.total_reports,
                    'accuracy_rate': round(
                        profile.verified_reports / profile.total_reports, 4
                    )
                })
        
        return sorted(users_data, key=lambda x: x['trust_score'], reverse=True)[:limit]
    
    def to_dict(self) -> Dict:
        """Export all user data"""
        return {
            user_id: {
                'alpha': profile.alpha,
                'beta': profile.beta,
                'total_reports': profile.total_reports,
                'verified_reports': profile.verified_reports,
                'fake_reports': profile.fake_reports
            }
            for user_id, profile in self.users.items()
        }
    
    def from_dict(self, data: Dict):
        """Import user data"""
        for user_id, profile_data in data.items():
            self.users[user_id] = TrustProfile(
                user_id=user_id,
                alpha=profile_data.get('alpha', self.initial_alpha),
                beta=profile_data.get('beta', self.initial_beta),
                total_reports=profile_data.get('total_reports', 0),
                verified_reports=profile_data.get('verified_reports', 0),
                fake_reports=profile_data.get('fake_reports', 0)
            )


# Singleton instance
_trust_system_instance = None

def get_trust_system():
    """Get singleton trust system instance"""
    global _trust_system_instance
    if _trust_system_instance is None:
        _trust_system_instance = BetaTrustSystem()
    return _trust_system_instance


def get_user_trust(user_id: str) -> Dict:
    """Convenience function to get user trust"""
    return get_trust_system().get_trust_score(user_id)


def update_user_trust(user_id: str, is_verified: bool):
    """Convenience function to update user trust"""
    get_trust_system().update_trust(user_id, is_verified)


if __name__ == '__main__':
    print("Testing Beta Trust System...")
    
    trust_system = BetaTrustSystem()
    
    # Simulate user activity
    test_user = "user_123"
    
    # Initial trust
    print(f"\nInitial Trust for {test_user}:")
    print(json.dumps(trust_system.get_trust_score(test_user), indent=2))
    
    # Simulate some verified reports
    for _ in range(5):
        trust_system.update_trust(test_user, is_verified=True)
    
    # Simulate one fake report
    trust_system.update_trust(test_user, is_verified=False)
    
    print(f"\nAfter 5 verified + 1 fake:")
    print(json.dumps(trust_system.get_trust_score(test_user), indent=2))
    
    # Test credibility calculation
    print("\nReport Credibility Assessment:")
    credibility = trust_system.calculate_report_credibility(
        user_id=test_user,
        ai_confidence=0.85,
        ai_verified=True,
        upvotes=8,
        downvotes=2
    )
    print(json.dumps(credibility, indent=2))
