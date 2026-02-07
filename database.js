/**
 * SQLite Database for SmartPath AI
 * Stores hazard reports for admin review and verification
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcrypt');
const fs = require('fs');

// Use persistent storage path for production (Render.com)
const DATA_DIR = process.env.DATA_PATH || __dirname;
const DB_PATH = path.join(DATA_DIR, 'smartpath.db');

// Ensure data directory exists
if (DATA_DIR !== __dirname && !fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Create database connection
const db = new sqlite3.Database(DB_PATH, (err) => {
    if (err) {
        console.error('Error opening database:', err);
    } else {
        console.log('📦 Connected to SQLite database');
        initializeDatabase();
    }
});

// Initialize database tables
function initializeDatabase() {
    db.serialize(() => {
        // Hazard Reports Table - stores ALL user submissions
        db.run(`
            CREATE TABLE IF NOT EXISTS hazard_reports (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                type TEXT NOT NULL,
                latitude REAL NOT NULL,
                longitude REAL NOT NULL,
                severity INTEGER DEFAULT 3,
                description TEXT,
                photo_path TEXT,
                reported_by TEXT DEFAULT 'Anonymous',
                
                -- Verification Status
                status TEXT DEFAULT 'pending',  -- pending, verified, rejected, expired
                verified_by TEXT,
                verified_at TEXT,
                rejection_reason TEXT,
                
                -- AI Analysis
                ai_verified INTEGER DEFAULT 0,
                ai_confidence REAL DEFAULT 0,
                ai_predicted_type TEXT,
                ai_analysis TEXT,
                
                -- Community Verification
                upvotes INTEGER DEFAULT 0,
                downvotes INTEGER DEFAULT 0,
                community_verified INTEGER DEFAULT 0,
                
                -- Timestamps
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                expires_at TEXT,
                
                -- Display on map
                show_on_map INTEGER DEFAULT 0
            )
        `);

        // Admin Users Table
        db.run(`
            CREATE TABLE IF NOT EXISTS admin_users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                email TEXT,
                role TEXT DEFAULT 'moderator',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Add email column to admin_users if it doesn't exist
        db.run(`ALTER TABLE admin_users ADD COLUMN email TEXT`, (err) => {
            // Column may already exist, ignore error
        });

        // Verification History Table
        db.run(`
            CREATE TABLE IF NOT EXISTS verification_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                hazard_id INTEGER,
                action TEXT NOT NULL,
                performed_by TEXT,
                notes TEXT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (hazard_id) REFERENCES hazard_reports(id)
            )
        `);

        // User Trust Scores Table
        db.run(`
            CREATE TABLE IF NOT EXISTS user_trust (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT UNIQUE NOT NULL,
                total_reports INTEGER DEFAULT 0,
                verified_reports INTEGER DEFAULT 0,
                rejected_reports INTEGER DEFAULT 0,
                trust_score REAL DEFAULT 0.5,
                alpha REAL DEFAULT 1.0,
                beta REAL DEFAULT 1.0,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // App Users Table - for login/signup
        db.run(`
            CREATE TABLE IF NOT EXISTS app_users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                first_name TEXT NOT NULL,
                last_name TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                phone TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                phone_verified INTEGER DEFAULT 0,
                is_active INTEGER DEFAULT 1,
                is_admin INTEGER DEFAULT 0,
                credit_points INTEGER DEFAULT 0,
                total_earned_points INTEGER DEFAULT 0,
                total_redeemed_points INTEGER DEFAULT 0,
                verified_hazards_count INTEGER DEFAULT 0,
                last_login TEXT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Add is_admin column if it doesn't exist (for existing databases)
        db.run(`ALTER TABLE app_users ADD COLUMN is_admin INTEGER DEFAULT 0`, (err) => {
            // Ignore error if column already exists
        });

        // Add profile_photo column if it doesn't exist
        db.run(`ALTER TABLE app_users ADD COLUMN profile_photo TEXT`, (err) => {
            // Ignore error if column already exists
        });

        // Gift Cards Table - available rewards
        db.run(`
            CREATE TABLE IF NOT EXISTS gift_cards (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                description TEXT,
                brand TEXT NOT NULL,
                value REAL NOT NULL,
                points_required INTEGER NOT NULL,
                image_url TEXT,
                category TEXT DEFAULT 'general',
                is_active INTEGER DEFAULT 1,
                stock INTEGER DEFAULT -1,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Redemption History Table - track user redemptions
        db.run(`
            CREATE TABLE IF NOT EXISTS redemption_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                gift_card_id INTEGER NOT NULL,
                points_spent INTEGER NOT NULL,
                redemption_code TEXT NOT NULL,
                status TEXT DEFAULT 'pending',
                redeemed_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES app_users(id),
                FOREIGN KEY (gift_card_id) REFERENCES gift_cards(id)
            )
        `);

        // Credit History Table - track point earnings
        db.run(`
            CREATE TABLE IF NOT EXISTS credit_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                points INTEGER NOT NULL,
                type TEXT NOT NULL,
                description TEXT,
                reference_id INTEGER,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES app_users(id)
            )
        `);

        // Insert sample gift cards with brand logos
        db.run(`INSERT OR IGNORE INTO gift_cards (id, name, description, brand, value, points_required, category, image_url) VALUES 
            (1, 'Amazon ₹100 Voucher', 'Redeemable on Amazon India for any purchase', 'Amazon', 100, 200, 'shopping', 'https://upload.wikimedia.org/wikipedia/commons/a/a9/Amazon_logo.svg'),
            (2, 'Amazon ₹250 Voucher', 'Redeemable on Amazon India for any purchase', 'Amazon', 250, 450, 'shopping', 'https://upload.wikimedia.org/wikipedia/commons/a/a9/Amazon_logo.svg'),
            (3, 'Swiggy ₹100 Voucher', 'Order your favorite food on Swiggy', 'Swiggy', 100, 200, 'food', 'https://upload.wikimedia.org/wikipedia/en/1/12/Swiggy_logo.svg'),
            (4, 'Zomato ₹150 Voucher', 'Delicious meals await on Zomato', 'Zomato', 150, 280, 'food', 'https://upload.wikimedia.org/wikipedia/commons/7/75/Zomato_logo.png'),
            (5, 'BookMyShow ₹100', 'Watch latest movies at a discount', 'BookMyShow', 100, 200, 'entertainment', 'https://upload.wikimedia.org/wikipedia/commons/b/b4/Bookmyshow.svg'),
            (6, 'Flipkart ₹200 Voucher', 'Shop on Flipkart with this voucher', 'Flipkart', 200, 380, 'shopping', 'https://upload.wikimedia.org/wikipedia/en/7/7a/Flipkart_logo.svg'),
            (7, 'Paytm ₹50 Cashback', 'Get cashback on your Paytm wallet', 'Paytm', 50, 100, 'wallet', 'https://upload.wikimedia.org/wikipedia/commons/2/24/Paytm_Logo_%28standalone%29.svg'),
            (8, 'Google Play ₹100', 'Buy apps, games, and more', 'Google Play', 100, 200, 'digital', 'https://upload.wikimedia.org/wikipedia/commons/7/78/Google_Play_Store_badge_EN.svg')
        `);

        // OTP Table - for phone verification
        db.run(`
            CREATE TABLE IF NOT EXISTS otp_codes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                phone TEXT NOT NULL,
                otp_code TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                used INTEGER DEFAULT 0,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Password Reset Tokens Table - for forgot password functionality
        db.run(`
            CREATE TABLE IF NOT EXISTS password_reset_tokens (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                user_type TEXT NOT NULL DEFAULT 'user',
                email TEXT NOT NULL,
                token TEXT UNIQUE NOT NULL,
                expires_at TEXT NOT NULL,
                used INTEGER DEFAULT 0,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES app_users(id)
            )
        `);

        // Resolved Hazards Archive Table - stores hazards after they are resolved
        db.run(`
            CREATE TABLE IF NOT EXISTS resolved_hazards (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                original_id INTEGER,
                type TEXT NOT NULL,
                latitude REAL NOT NULL,
                longitude REAL NOT NULL,
                severity INTEGER DEFAULT 3,
                description TEXT,
                photo_path TEXT,
                reported_by TEXT DEFAULT 'Anonymous',
                
                -- Original verification info
                ai_verified INTEGER DEFAULT 0,
                ai_confidence REAL DEFAULT 0,
                upvotes INTEGER DEFAULT 0,
                downvotes INTEGER DEFAULT 0,
                
                -- Resolution info
                resolved_by TEXT,
                resolution_reason TEXT,
                resolution_notes TEXT,
                
                -- Timestamps
                original_created_at TEXT,
                resolved_at TEXT DEFAULT CURRENT_TIMESTAMP,
                
                -- Duration on map (in hours)
                active_duration REAL
            )
        `);

        // Create default admin user (password: admin123)
        db.run(`
            INSERT OR IGNORE INTO admin_users (username, password_hash, role)
            VALUES ('admin', 'admin123', 'admin')
        `);

        console.log('✅ Database tables initialized');
    });
}

// ==================== HAZARD REPORT FUNCTIONS ====================

// Create new hazard report
function createHazardReport(data) {
    return new Promise((resolve, reject) => {
        // Use provided ID if available, otherwise auto-increment
        const useCustomId = data.id !== undefined && data.id !== null;
        
        const sql = useCustomId ? `
            INSERT OR REPLACE INTO hazard_reports (
                id, type, latitude, longitude, severity, description,
                photo_path, reported_by, ai_verified, ai_confidence,
                ai_predicted_type, ai_analysis, status, show_on_map
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ` : `
            INSERT INTO hazard_reports (
                type, latitude, longitude, severity, description,
                photo_path, reported_by, ai_verified, ai_confidence,
                ai_predicted_type, ai_analysis, status, show_on_map
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const baseParams = [
            data.type,
            data.latitude,
            data.longitude,
            data.severity || 3,
            data.description || '',
            data.photo_path || null,
            data.reported_by || 'Anonymous',
            data.ai_verified ? 1 : 0,
            data.ai_confidence || 0,
            data.ai_predicted_type || null,
            JSON.stringify(data.ai_analysis) || null,
            data.status || 'pending',
            data.show_on_map ? 1 : 0
        ];

        const params = useCustomId ? [data.id, ...baseParams] : baseParams;

        db.run(sql, params, function(err) {
            if (err) {
                reject(err);
            } else {
                // Update user stats
                updateUserStats(data.reported_by, 'report');
                resolve({ id: useCustomId ? data.id : this.lastID, ...data });
            }
        });
    });
}


// Get all hazard reports (for admin)
function getAllHazardReports(filters = {}) {
    return new Promise((resolve, reject) => {
        let sql = 'SELECT * FROM hazard_reports WHERE 1=1';
        const params = [];

        if (filters.status) {
            sql += ' AND status = ?';
            params.push(filters.status);
        }

        if (filters.type) {
            sql += ' AND type = ?';
            params.push(filters.type);
        }

        if (filters.from_date) {
            sql += ' AND created_at >= ?';
            params.push(filters.from_date);
        }

        if (filters.to_date) {
            sql += ' AND created_at <= ?';
            params.push(filters.to_date);
        }

        sql += ' ORDER BY created_at DESC';

        if (filters.limit) {
            sql += ' LIMIT ?';
            params.push(filters.limit);
        }

        db.all(sql, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

// Get verified hazards for map display
function getVerifiedHazards() {
    return new Promise((resolve, reject) => {
        const sql = `
            SELECT * FROM hazard_reports 
            WHERE show_on_map = 1 AND status = 'verified'
            ORDER BY created_at DESC
        `;
        db.all(sql, [], (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

// Get pending hazards for review
function getPendingHazards() {
    return new Promise((resolve, reject) => {
        const sql = `
            SELECT * FROM hazard_reports 
            WHERE status = 'pending'
            ORDER BY created_at DESC
        `;
        db.all(sql, [], (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

// Get single hazard report
function getHazardById(id) {
    return new Promise((resolve, reject) => {
        db.get('SELECT * FROM hazard_reports WHERE id = ?', [id], (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

// Verify hazard (admin action)
function verifyHazard(id, adminUser, notes = '') {
    return new Promise((resolve, reject) => {
        console.log(`🔍 Verifying hazard #${id} by admin: ${adminUser}`);
        
        const sql = `
            UPDATE hazard_reports 
            SET status = 'verified', 
                verified_by = ?, 
                verified_at = CURRENT_TIMESTAMP,
                show_on_map = 1,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `;
        
        db.run(sql, [adminUser, id], function(err) {
            if (err) {
                console.error('❌ Error updating hazard status:', err);
                reject(err);
            } else {
                console.log(`✅ Hazard #${id} status updated to verified`);
                
                // Log verification history
                logVerificationAction(id, 'verified', adminUser, notes);
                
                // Update reporter's trust score and credit points
                db.get('SELECT reported_by FROM hazard_reports WHERE id = ?', [id], (err, row) => {
                    if (err) {
                        console.error('❌ Error getting reporter info:', err);
                    } else if (row && row.reported_by) {
                        console.log(`👤 Found reporter: ${row.reported_by}`);
                        updateUserStats(row.reported_by, 'verified');
                        // Credit 60 points to the user who reported this hazard
                        creditPointsToUser(row.reported_by, 60, 'hazard_verified', `Hazard #${id} verified`, id)
                            .then(result => {
                                if (result.success) {
                                    console.log(`💰 Successfully credited 60 points to ${row.reported_by}`);
                                } else {
                                    console.log(`⚠️ Could not credit points: ${result.message}`);
                                }
                            })
                            .catch(creditErr => {
                                console.error('❌ Error crediting points:', creditErr);
                            });
                    } else {
                        console.log(`⚠️ No reporter found for hazard #${id}`);
                    }
                });
                
                resolve({ success: true, changes: this.changes });
            }
        });
    });
}

// Reject hazard (admin action)
function rejectHazard(id, adminUser, reason = '') {
    return new Promise((resolve, reject) => {
        const sql = `
            UPDATE hazard_reports 
            SET status = 'rejected', 
                verified_by = ?, 
                verified_at = CURRENT_TIMESTAMP,
                rejection_reason = ?,
                show_on_map = 0,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `;
        
        db.run(sql, [adminUser, reason, id], function(err) {
            if (err) {
                reject(err);
            } else {
                logVerificationAction(id, 'rejected', adminUser, reason);
                
                // Update reporter's trust score
                db.get('SELECT reported_by FROM hazard_reports WHERE id = ?', [id], (err, row) => {
                    if (row) updateUserStats(row.reported_by, 'rejected');
                });
                
                resolve({ success: true, changes: this.changes });
            }
        });
    });
}

// Update hazard votes
function updateHazardVotes(id, voteType) {
    return new Promise((resolve, reject) => {
        const field = voteType === 'up' ? 'upvotes' : 'downvotes';
        const sql = `
            UPDATE hazard_reports 
            SET ${field} = ${field} + 1,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `;
        
        db.run(sql, [id], function(err) {
            if (err) {
                reject(err);
            } else {
                // Check for community verification
                checkCommunityVerification(id);
                resolve({ success: true });
            }
        });
    });
}

// Check if hazard qualifies for community verification
function checkCommunityVerification(id) {
    db.get('SELECT upvotes, downvotes FROM hazard_reports WHERE id = ?', [id], (err, row) => {
        if (row && row.upvotes >= 5) {
            const ratio = row.upvotes / (row.upvotes + row.downvotes);
            if (ratio >= 0.7) {
                db.run(`
                    UPDATE hazard_reports 
                    SET community_verified = 1, show_on_map = 1 
                    WHERE id = ?
                `, [id]);
            }
        }
    });
}

// Delete hazard
function deleteHazard(id) {
    return new Promise((resolve, reject) => {
        db.run('DELETE FROM hazard_reports WHERE id = ?', [id], function(err) {
            if (err) reject(err);
            else resolve({ success: true, changes: this.changes });
        });
    });
}

// Resolve hazard - archives it before deletion
function resolveHazard(id, resolvedBy, reason = '', notes = '') {
    return new Promise((resolve, reject) => {
        // First, get the hazard details
        db.get('SELECT * FROM hazard_reports WHERE id = ?', [id], (err, hazard) => {
            if (err) {
                reject(err);
                return;
            }
            if (!hazard) {
                reject(new Error('Hazard not found'));
                return;
            }

            // Calculate how long the hazard was active
            const createdAt = new Date(hazard.created_at);
            const resolvedAt = new Date();
            const activeDuration = (resolvedAt - createdAt) / (1000 * 60 * 60); // in hours

            // Archive the hazard
            const archiveSql = `
                INSERT INTO resolved_hazards (
                    original_id, type, latitude, longitude, severity, description,
                    photo_path, reported_by, ai_verified, ai_confidence,
                    upvotes, downvotes, resolved_by, resolution_reason,
                    resolution_notes, original_created_at, active_duration
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `;

            db.run(archiveSql, [
                hazard.id,
                hazard.type,
                hazard.latitude,
                hazard.longitude,
                hazard.severity,
                hazard.description,
                hazard.photo_path,
                hazard.reported_by,
                hazard.ai_verified,
                hazard.ai_confidence,
                hazard.upvotes,
                hazard.downvotes,
                resolvedBy,
                reason,
                notes,
                hazard.created_at,
                activeDuration
            ], function(archiveErr) {
                if (archiveErr) {
                    reject(archiveErr);
                    return;
                }

                // Log the resolution action
                logVerificationAction(id, 'resolved', resolvedBy, reason + (notes ? ' - ' + notes : ''));

                // Delete from active hazards
                db.run('DELETE FROM hazard_reports WHERE id = ?', [id], function(deleteErr) {
                    if (deleteErr) {
                        reject(deleteErr);
                    } else {
                        resolve({ 
                            success: true, 
                            archived_id: this.lastID,
                            active_duration: activeDuration.toFixed(2) + ' hours'
                        });
                    }
                });
            });
        });
    });
}

// Get all resolved hazards
function getResolvedHazards(filters = {}) {
    return new Promise((resolve, reject) => {
        let sql = 'SELECT * FROM resolved_hazards WHERE 1=1';
        const params = [];

        if (filters.type) {
            sql += ' AND type = ?';
            params.push(filters.type);
        }

        if (filters.from_date) {
            sql += ' AND resolved_at >= ?';
            params.push(filters.from_date);
        }

        if (filters.to_date) {
            sql += ' AND resolved_at <= ?';
            params.push(filters.to_date);
        }

        sql += ' ORDER BY resolved_at DESC';

        if (filters.limit) {
            sql += ' LIMIT ?';
            params.push(filters.limit);
        }

        db.all(sql, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

// Get resolved hazard by ID
function getResolvedHazardById(id) {
    return new Promise((resolve, reject) => {
        db.get('SELECT * FROM resolved_hazards WHERE id = ?', [id], (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

// Delete resolved hazard permanently (admin only)
function deleteResolvedHazard(id) {
    return new Promise((resolve, reject) => {
        db.run('DELETE FROM resolved_hazards WHERE id = ?', [id], function(err) {
            if (err) reject(err);
            else resolve({ success: true, changes: this.changes });
        });
    });
}

// Restore a resolved hazard back to active
function restoreHazard(resolvedId, adminUser) {
    return new Promise((resolve, reject) => {
        db.get('SELECT * FROM resolved_hazards WHERE id = ?', [resolvedId], (err, resolved) => {
            if (err) {
                reject(err);
                return;
            }
            if (!resolved) {
                reject(new Error('Resolved hazard not found'));
                return;
            }

            // Re-insert into hazard_reports
            const restoreSql = `
                INSERT INTO hazard_reports (
                    type, latitude, longitude, severity, description,
                    photo_path, reported_by, ai_verified, ai_confidence,
                    upvotes, downvotes, status, show_on_map
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', 1)
            `;

            db.run(restoreSql, [
                resolved.type,
                resolved.latitude,
                resolved.longitude,
                resolved.severity,
                resolved.description,
                resolved.photo_path,
                resolved.reported_by,
                resolved.ai_verified,
                resolved.ai_confidence,
                resolved.upvotes,
                resolved.downvotes
            ], function(restoreErr) {
                if (restoreErr) {
                    reject(restoreErr);
                    return;
                }

                const newId = this.lastID;

                // Delete from resolved_hazards
                db.run('DELETE FROM resolved_hazards WHERE id = ?', [resolvedId], (deleteErr) => {
                    if (deleteErr) {
                        reject(deleteErr);
                    } else {
                        logVerificationAction(newId, 'restored', adminUser, 'Restored from resolved hazards');
                        resolve({ success: true, new_id: newId });
                    }
                });
            });
        });
    });
}

// ==================== USER TRUST FUNCTIONS ====================

function updateUserStats(userId, action) {
    if (!userId || userId === 'Anonymous') return;

    db.get('SELECT * FROM user_trust WHERE user_id = ?', [userId], (err, row) => {
        if (!row) {
            // Create new user
            db.run(`
                INSERT INTO user_trust (user_id, total_reports, verified_reports, rejected_reports, alpha, beta)
                VALUES (?, 1, 0, 0, 1, 1)
            `, [userId]);
        } else {
            let updates = { total_reports: row.total_reports };
            
            if (action === 'report') {
                updates.total_reports++;
            } else if (action === 'verified') {
                updates.verified_reports = row.verified_reports + 1;
                updates.alpha = row.alpha + 1;
            } else if (action === 'rejected') {
                updates.rejected_reports = row.rejected_reports + 1;
                updates.beta = row.beta + 1;
            }

            // Calculate trust score using Beta distribution
            const alpha = updates.alpha || row.alpha;
            const beta = updates.beta || row.beta;
            updates.trust_score = alpha / (alpha + beta);

            db.run(`
                UPDATE user_trust 
                SET total_reports = ?, verified_reports = ?, rejected_reports = ?,
                    alpha = ?, beta = ?, trust_score = ?, updated_at = CURRENT_TIMESTAMP
                WHERE user_id = ?
            `, [
                updates.total_reports || row.total_reports,
                updates.verified_reports || row.verified_reports,
                updates.rejected_reports || row.rejected_reports,
                updates.alpha || row.alpha,
                updates.beta || row.beta,
                updates.trust_score,
                userId
            ]);
        }
    });
}

function getUserTrust(userId) {
    return new Promise((resolve, reject) => {
        db.get('SELECT * FROM user_trust WHERE user_id = ?', [userId], (err, row) => {
            if (err) reject(err);
            else resolve(row || { trust_score: 0.5, total_reports: 0 });
        });
    });
}

// ==================== VERIFICATION HISTORY ====================

function logVerificationAction(hazardId, action, performedBy, notes) {
    db.run(`
        INSERT INTO verification_history (hazard_id, action, performed_by, notes)
        VALUES (?, ?, ?, ?)
    `, [hazardId, action, performedBy, notes]);
}

function getVerificationHistory(hazardId) {
    return new Promise((resolve, reject) => {
        db.all(`
            SELECT * FROM verification_history 
            WHERE hazard_id = ? 
            ORDER BY created_at DESC
        `, [hazardId], (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

// ==================== STATISTICS ====================

function getStatistics() {
    return new Promise((resolve, reject) => {
        // Use a single query to get all stats efficiently
        const query = `
            SELECT 
                (SELECT COUNT(*) FROM hazard_reports) as total,
                (SELECT COUNT(*) FROM hazard_reports WHERE status = 'pending') as pending,
                (SELECT COUNT(*) FROM hazard_reports WHERE status = 'verified') as verified,
                (SELECT COUNT(*) FROM hazard_reports WHERE status = 'rejected') as rejected,
                (SELECT COUNT(*) FROM hazard_reports WHERE ai_verified = 1) as ai_verified,
                (SELECT COUNT(*) FROM hazard_reports WHERE show_on_map = 1) as on_map,
                (SELECT COUNT(*) FROM resolved_hazards) as resolved
        `;
        
        db.get(query, [], (err, row) => {
            if (err) {
                console.error('Error getting statistics:', err);
                reject(err);
            } else {
                resolve({
                    total: row ? row.total : 0,
                    pending: row ? row.pending : 0,
                    verified: row ? row.verified : 0,
                    rejected: row ? row.rejected : 0,
                    ai_verified: row ? row.ai_verified : 0,
                    on_map: row ? row.on_map : 0,
                    resolved: row ? row.resolved : 0
                });
            }
        });
    });
}

// ==================== ADMIN AUTHENTICATION ====================

function authenticateAdmin(username, password) {
    return new Promise((resolve, reject) => {
        db.get(
            'SELECT * FROM admin_users WHERE username = ? AND password_hash = ?',
            [username, password],
            (err, row) => {
                if (err) reject(err);
                else resolve(row);
            }
        );
    });
}

// Get admin by username or email (for bcrypt password verification)
function getAdminByUsername(usernameOrEmail) {
    return new Promise((resolve, reject) => {
        db.get(
            'SELECT * FROM admin_users WHERE username = ? OR email = ?',
            [usernameOrEmail, usernameOrEmail],
            (err, row) => {
                if (err) reject(err);
                else resolve(row);
            }
        );
    });
}

// ==================== APP USER FUNCTIONS ====================

// Create new app user (signup)
function createAppUser(userData) {
    return new Promise((resolve, reject) => {
        const sql = `
            INSERT INTO app_users (first_name, last_name, email, phone, password_hash, phone_verified)
            VALUES (?, ?, ?, ?, ?, 1)
        `;
        
        db.run(sql, [
            userData.firstName,
            userData.lastName,
            userData.email.toLowerCase(),
            userData.phone,
            userData.password
        ], function(err) {
            if (err) {
                if (err.message.includes('UNIQUE constraint failed')) {
                    if (err.message.includes('email')) {
                        reject(new Error('Email already registered'));
                    } else if (err.message.includes('phone')) {
                        reject(new Error('Phone number already registered'));
                    } else {
                        reject(new Error('User already exists'));
                    }
                } else {
                    reject(err);
                }
            } else {
                resolve({ id: this.lastID, ...userData });
            }
        });
    });
}

// Authenticate app user (login)
function authenticateAppUser(email, password) {
    return new Promise((resolve, reject) => {
        const sql = `
            SELECT id, first_name, last_name, email, phone, phone_verified, is_active, created_at
            FROM app_users 
            WHERE email = ? AND password_hash = ? AND is_active = 1
        `;
        
        db.get(sql, [email.toLowerCase(), password], (err, row) => {
            if (err) reject(err);
            else if (row) {
                // Update last login
                db.run('UPDATE app_users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [row.id]);
                resolve(row);
            } else {
                resolve(null);
            }
        });
    });
}

// Get app user by email
function getAppUserByEmail(email) {
    return new Promise((resolve, reject) => {
        db.get('SELECT * FROM app_users WHERE email = ?', [email.toLowerCase()], (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

// Get app user by phone
function getAppUserByPhone(phone) {
    return new Promise((resolve, reject) => {
        db.get('SELECT * FROM app_users WHERE phone = ?', [phone], (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

// Get all app users (for admin)
function getAllAppUsers(filters = {}) {
    return new Promise((resolve, reject) => {
        let sql = 'SELECT id, first_name, last_name, email, phone, phone_verified, is_active, last_login, created_at FROM app_users WHERE 1=1';
        const params = [];

        if (filters.is_active !== undefined) {
            sql += ' AND is_active = ?';
            params.push(filters.is_active);
        }

        if (filters.search) {
            sql += ' AND (first_name LIKE ? OR last_name LIKE ? OR email LIKE ? OR phone LIKE ?)';
            const searchTerm = '%' + filters.search + '%';
            params.push(searchTerm, searchTerm, searchTerm, searchTerm);
        }

        sql += ' ORDER BY created_at DESC';

        if (filters.limit) {
            sql += ' LIMIT ?';
            params.push(filters.limit);
        }

        db.all(sql, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

// Update app user status
function updateAppUserStatus(userId, isActive) {
    return new Promise((resolve, reject) => {
        db.run('UPDATE app_users SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', 
            [isActive ? 1 : 0, userId], function(err) {
            if (err) reject(err);
            else resolve({ success: true, changes: this.changes });
        });
    });
}

// Delete app user
function deleteAppUser(userId) {
    return new Promise((resolve, reject) => {
        db.run('DELETE FROM app_users WHERE id = ?', [userId], function(err) {
            if (err) reject(err);
            else resolve({ success: true, changes: this.changes });
        });
    });
}

// Set user admin status
function setUserAdmin(userId, isAdmin) {
    return new Promise((resolve, reject) => {
        db.run(
            'UPDATE app_users SET is_admin = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            [isAdmin ? 1 : 0, userId],
            function(err) {
                if (err) reject(err);
                else resolve({ success: true, changes: this.changes });
            }
        );
    });
}

// Get app users count
function getAppUsersCount() {
    return new Promise((resolve, reject) => {
        const sql = `
            SELECT 
                COUNT(*) as total,
                SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as active,
                SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) as inactive,
                SUM(CASE WHEN date(created_at) = date('now') THEN 1 ELSE 0 END) as today
            FROM app_users
        `;
        db.get(sql, [], (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

// ==================== OTP FUNCTIONS ====================

// Generate and store OTP
function generateOTP(phone) {
    return new Promise((resolve, reject) => {
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 minutes
        
        // Mark previous OTPs as used
        db.run('UPDATE otp_codes SET used = 1 WHERE phone = ? AND used = 0', [phone]);
        
        const sql = 'INSERT INTO otp_codes (phone, otp_code, expires_at) VALUES (?, ?, ?)';
        db.run(sql, [phone, otp, expiresAt], function(err) {
            if (err) reject(err);
            else resolve({ otp, expiresAt });
        });
    });
}

// Verify OTP
function verifyOTP(phone, otp) {
    return new Promise((resolve, reject) => {
        const sql = `
            SELECT * FROM otp_codes 
            WHERE phone = ? AND otp_code = ? AND used = 0 AND expires_at > datetime('now')
            ORDER BY created_at DESC LIMIT 1
        `;
        
        db.get(sql, [phone, otp], (err, row) => {
            if (err) reject(err);
            else if (row) {
                // Mark OTP as used
                db.run('UPDATE otp_codes SET used = 1 WHERE id = ?', [row.id]);
                resolve({ success: true });
            } else {
                resolve({ success: false, error: 'Invalid or expired OTP' });
            }
        });
    });
}

// ==================== CREDIT POINTS FUNCTIONS ====================

// Credit points to user (by email, phone, or user ID)
function creditPointsToUser(userIdentifier, points, type, description, referenceId = null) {
    return new Promise((resolve, reject) => {
        if (!userIdentifier || userIdentifier === 'Anonymous' || userIdentifier === 'Current_User') {
            console.log(`Cannot credit points to: ${userIdentifier}`);
            resolve({ success: false, message: 'Invalid user identifier' });
            return;
        }

        // Try to find user by email, phone, or ID
        const findSql = `SELECT id, credit_points, total_earned_points, verified_hazards_count, email 
                         FROM app_users 
                         WHERE email = ? OR phone = ? OR id = ? OR CAST(id AS TEXT) = ?`;
        db.get(findSql, [userIdentifier, userIdentifier, userIdentifier, userIdentifier], (err, user) => {
            if (err) {
                console.error('Error finding user for credit:', err);
                reject(err);
                return;
            }
            if (!user) {
                console.log(`User not found for credit points: ${userIdentifier}`);
                resolve({ success: false, message: 'User not found' });
                return;
            }

            // Update user's credit points
            const updateSql = `
                UPDATE app_users 
                SET credit_points = credit_points + ?,
                    total_earned_points = total_earned_points + ?,
                    verified_hazards_count = verified_hazards_count + ?,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `;
            const hazardIncrement = type === 'hazard_verified' ? 1 : 0;
            
            db.run(updateSql, [points, points, hazardIncrement, user.id], function(updateErr) {
                if (updateErr) {
                    console.error('Error updating user credits:', updateErr);
                    reject(updateErr);
                    return;
                }

                // Log the credit history
                const historySql = `INSERT INTO credit_history (user_id, points, type, description, reference_id) VALUES (?, ?, ?, ?, ?)`;
                db.run(historySql, [user.id, points, type, description, referenceId], (historyErr) => {
                    if (historyErr) {
                        console.error('Error logging credit history:', historyErr);
                    }
                });

                console.log(`✅ Credited ${points} points to user ${user.email || userIdentifier} (ID: ${user.id}) for ${type}`);
                resolve({ 
                    success: true, 
                    userId: user.id, 
                    pointsCredited: points,
                    newBalance: user.credit_points + points
                });
            });
        });
    });
}

// Get user's credit balance and stats
function getUserCredits(userId) {
    return new Promise((resolve, reject) => {
        const sql = `SELECT id, first_name, last_name, email, credit_points, total_earned_points, total_redeemed_points, verified_hazards_count FROM app_users WHERE id = ?`;
        db.get(sql, [userId], (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

// Get user's credit history
function getCreditHistory(userId, limit = 20) {
    return new Promise((resolve, reject) => {
        const sql = `SELECT * FROM credit_history WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`;
        db.all(sql, [userId, limit], (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

// ==================== PROFILE PHOTO FUNCTIONS ====================

// Update user profile photo
function updateUserProfilePhoto(userId, photoUrl) {
    return new Promise((resolve, reject) => {
        const sql = 'UPDATE app_users SET profile_photo = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?';
        db.run(sql, [photoUrl, userId], function(err) {
            if (err) reject(err);
            else resolve({ success: true, changes: this.changes });
        });
    });
}

// Update user profile details
function updateUserProfile(userId, data) {
    return new Promise((resolve, reject) => {
        const updates = [];
        const params = [];

        if (data.first_name) {
            updates.push('first_name = ?');
            params.push(data.first_name);
        }
        if (data.last_name) {
            updates.push('last_name = ?');
            params.push(data.last_name);
        }
        if (data.email) {
            updates.push('email = ?');
            params.push(data.email);
        }
        if (data.phone) {
            updates.push('phone = ?');
            params.push(data.phone);
        }

        if (updates.length === 0) {
            return resolve({ success: false, error: 'No fields to update' });
        }

        updates.push('updated_at = CURRENT_TIMESTAMP');
        params.push(userId);

        const sql = `UPDATE app_users SET ${updates.join(', ')} WHERE id = ?`;
        
        db.run(sql, params, function(err) {
            if (err) {
                if (err.message.includes('UNIQUE constraint failed')) {
                    reject({ code: 'DUPLICATE', message: 'Email or phone already exists' });
                } else {
                    reject(err);
                }
            } else {
                resolve({ success: true, changes: this.changes });
            }
        });
    });
}

// Update user password
function updateUserPassword(userId, newPasswordHash) {
    return new Promise((resolve, reject) => {
        const sql = 'UPDATE app_users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?';
        db.run(sql, [newPasswordHash, userId], function(err) {
            if (err) reject(err);
            else resolve({ success: true, changes: this.changes });
        });
    });
}

// Verify user current password
function verifyUserPassword(userId, passwordHash) {
    return new Promise((resolve, reject) => {
        const sql = 'SELECT id FROM app_users WHERE id = ? AND password_hash = ?';
        db.get(sql, [userId, passwordHash], (err, row) => {
            if (err) reject(err);
            else resolve(!!row);
        });
    });
}

// Verify admin current password
function verifyAdminPassword(adminId, password) {
    return new Promise((resolve, reject) => {
        const sql = 'SELECT id FROM admin_users WHERE id = ? AND password_hash = ?';
        db.get(sql, [adminId, password], (err, row) => {
            if (err) reject(err);
            else resolve(!!row);
        });
    });
}

// Update admin password
function updateAdminPassword(adminId, newPassword) {
    return new Promise((resolve, reject) => {
        const sql = 'UPDATE admin_users SET password_hash = ? WHERE id = ?';
        db.run(sql, [newPassword, adminId], function(err) {
            if (err) reject(err);
            else resolve({ success: true, changes: this.changes });
        });
    });
}

// Get user by ID (for profile photo lookup)
function getAppUserById(userId) {
    return new Promise((resolve, reject) => {
        const sql = 'SELECT * FROM app_users WHERE id = ?';
        db.get(sql, [userId], (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

// Get admin by ID
function getAdminById(adminId) {
    return new Promise((resolve, reject) => {
        const sql = 'SELECT * FROM admin_users WHERE id = ?';
        db.get(sql, [adminId], (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

// ==================== GIFT CARD FUNCTIONS ====================

// Get all available gift cards
function getGiftCards(filters = {}) {
    return new Promise((resolve, reject) => {
        let sql = 'SELECT * FROM gift_cards WHERE is_active = 1';
        const params = [];

        if (filters.category) {
            sql += ' AND category = ?';
            params.push(filters.category);
        }

        if (filters.maxPoints) {
            sql += ' AND points_required <= ?';
            params.push(filters.maxPoints);
        }

        sql += ' ORDER BY points_required ASC';

        db.all(sql, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

// Get single gift card
function getGiftCardById(id) {
    return new Promise((resolve, reject) => {
        db.get('SELECT * FROM gift_cards WHERE id = ?', [id], (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

// Redeem gift card
function redeemGiftCard(userId, giftCardId) {
    return new Promise((resolve, reject) => {
        // Get user and gift card info
        const getUserSql = 'SELECT id, credit_points, first_name, email FROM app_users WHERE id = ?';
        const getCardSql = 'SELECT * FROM gift_cards WHERE id = ? AND is_active = 1';

        db.get(getUserSql, [userId], (userErr, user) => {
            if (userErr) {
                reject(userErr);
                return;
            }
            if (!user) {
                resolve({ success: false, error: 'User not found' });
                return;
            }

            db.get(getCardSql, [giftCardId], (cardErr, card) => {
                if (cardErr) {
                    reject(cardErr);
                    return;
                }
                if (!card) {
                    resolve({ success: false, error: 'Gift card not found or unavailable' });
                    return;
                }

                // Check if user has enough points
                if (user.credit_points < card.points_required) {
                    resolve({ 
                        success: false, 
                        error: 'Insufficient points',
                        required: card.points_required,
                        available: user.credit_points
                    });
                    return;
                }

                // Check stock
                if (card.stock === 0) {
                    resolve({ success: false, error: 'Out of stock' });
                    return;
                }

                // Generate redemption code
                const redemptionCode = generateRedemptionCode(card.brand);

                // Deduct points
                const deductSql = `
                    UPDATE app_users 
                    SET credit_points = credit_points - ?,
                        total_redeemed_points = total_redeemed_points + ?,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                `;

                db.run(deductSql, [card.points_required, card.points_required, userId], function(deductErr) {
                    if (deductErr) {
                        reject(deductErr);
                        return;
                    }

                    // Create redemption record
                    const redeemSql = `INSERT INTO redemption_history (user_id, gift_card_id, points_spent, redemption_code, status) VALUES (?, ?, ?, ?, 'completed')`;
                    db.run(redeemSql, [userId, giftCardId, card.points_required, redemptionCode], function(redeemErr) {
                        if (redeemErr) {
                            reject(redeemErr);
                            return;
                        }

                        // Update stock if not unlimited
                        if (card.stock > 0) {
                            db.run('UPDATE gift_cards SET stock = stock - 1 WHERE id = ?', [giftCardId]);
                        }

                        // Log in credit history as negative
                        const historySql = `INSERT INTO credit_history (user_id, points, type, description, reference_id) VALUES (?, ?, 'redemption', ?, ?)`;
                        db.run(historySql, [userId, -card.points_required, `Redeemed ${card.name}`, this.lastID]);

                        console.log(`✅ User ${user.email} redeemed ${card.name} for ${card.points_required} points`);
                        resolve({
                            success: true,
                            redemptionCode,
                            giftCard: card,
                            pointsSpent: card.points_required,
                            remainingPoints: user.credit_points - card.points_required
                        });
                    });
                });
            });
        });
    });
}

// Generate unique redemption code
function generateRedemptionCode(brand) {
    const prefix = brand.substring(0, 3).toUpperCase();
    const randomPart = Math.random().toString(36).substring(2, 10).toUpperCase();
    const timestamp = Date.now().toString(36).toUpperCase().slice(-4);
    return `${prefix}-${randomPart}-${timestamp}`;
}

// Get user's redemption history
function getRedemptionHistory(userId) {
    return new Promise((resolve, reject) => {
        const sql = `
            SELECT rh.*, gc.name as gift_card_name, gc.brand, gc.value, gc.image_url
            FROM redemption_history rh
            JOIN gift_cards gc ON rh.gift_card_id = gc.id
            WHERE rh.user_id = ?
            ORDER BY rh.redeemed_at DESC
        `;
        db.all(sql, [userId], (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

// ==================== PASSWORD RESET FUNCTIONS ====================

// Create password reset token
function createPasswordResetToken(userId, userType, email, token, expiresAt) {
    return new Promise((resolve, reject) => {
        // First, invalidate any existing tokens for this user
        const invalidateSql = 'UPDATE password_reset_tokens SET used = 1 WHERE user_id = ? AND user_type = ? AND used = 0';
        db.run(invalidateSql, [userId, userType], (invalidateErr) => {
            if (invalidateErr) {
                console.error('Error invalidating old tokens:', invalidateErr);
            }
            
            // Create new token
            const sql = `
                INSERT INTO password_reset_tokens (user_id, user_type, email, token, expires_at)
                VALUES (?, ?, ?, ?, ?)
            `;
            db.run(sql, [userId, userType, email, token, expiresAt], function(err) {
                if (err) reject(err);
                else resolve({ id: this.lastID, token });
            });
        });
    });
}

// Validate password reset token
function validatePasswordResetToken(token) {
    return new Promise((resolve, reject) => {
        const sql = `
            SELECT * FROM password_reset_tokens 
            WHERE token = ? AND used = 0 AND datetime(expires_at) > datetime('now')
        `;
        db.get(sql, [token], (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

// Mark password reset token as used
function markPasswordResetTokenUsed(token) {
    return new Promise((resolve, reject) => {
        const sql = 'UPDATE password_reset_tokens SET used = 1 WHERE token = ?';
        db.run(sql, [token], function(err) {
            if (err) reject(err);
            else resolve({ success: true, changes: this.changes });
        });
    });
}

// Get user by email for password reset (includes password for verification)
function getUserForPasswordReset(email) {
    return new Promise((resolve, reject) => {
        const sql = 'SELECT id, first_name, last_name, email FROM app_users WHERE email = ? AND is_active = 1';
        db.get(sql, [email.toLowerCase()], (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

// Get admin by email/username for password reset
function getAdminForPasswordReset(emailOrUsername) {
    return new Promise((resolve, reject) => {
        const sql = `SELECT id, username as first_name, COALESCE(email, username) as email 
                     FROM admin_users 
                     WHERE username = ? OR email = ?`;
        db.get(sql, [emailOrUsername, emailOrUsername], (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

// Get legacy admin profile by username
function getLegacyAdminProfile(username) {
    return new Promise((resolve, reject) => {
        const sql = `SELECT id, username, email, role, created_at FROM admin_users WHERE username = ?`;
        db.get(sql, [username], (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

// Update legacy admin profile
function updateLegacyAdminProfile(username, updates) {
    return new Promise((resolve, reject) => {
        const { newUsername, email } = updates;
        
        // Build dynamic update query
        const fields = [];
        const values = [];
        
        if (newUsername && newUsername !== username) {
            fields.push('username = ?');
            values.push(newUsername);
        }
        if (email !== undefined) {
            fields.push('email = ?');
            values.push(email);
        }
        
        if (fields.length === 0) {
            return resolve({ success: true, message: 'No changes to update' });
        }
        
        values.push(username); // WHERE clause value
        
        const sql = `UPDATE admin_users SET ${fields.join(', ')} WHERE username = ?`;
        db.run(sql, values, function(err) {
            if (err) {
                if (err.message.includes('UNIQUE constraint failed')) {
                    reject(new Error('Username already exists'));
                } else {
                    reject(err);
                }
            } else {
                resolve({ 
                    success: true, 
                    changes: this.changes,
                    newUsername: newUsername || username
                });
            }
        });
    });
}

// Export all functions
module.exports = {
    db,
    createHazardReport,
    getAllHazardReports,
    getVerifiedHazards,
    getPendingHazards,
    getHazardById,
    verifyHazard,
    rejectHazard,
    updateHazardVotes,
    deleteHazard,
    resolveHazard,
    getResolvedHazards,
    getResolvedHazardById,
    deleteResolvedHazard,
    restoreHazard,
    getUserTrust,
    getVerificationHistory,
    getStatistics,
    authenticateAdmin,
    getAdminByUsername,
    // App User functions
    createAppUser,
    authenticateAppUser,
    getAppUserByEmail,
    getAppUserByPhone,
    getAppUserById,
    getAllAppUsers,
    updateAppUserStatus,
    deleteAppUser,
    setUserAdmin,
    getAppUsersCount,
    updateUserProfilePhoto,
    updateUserProfile,
    updateUserPassword,
    verifyUserPassword,
    verifyAdminPassword,
    updateAdminPassword,
    getAdminById,
    // OTP functions
    generateOTP,
    verifyOTP,
    // Credit Points functions
    creditPointsToUser,
    getUserCredits,
    getCreditHistory,
    // Gift Card functions
    getGiftCards,
    getGiftCardById,
    redeemGiftCard,
    getRedemptionHistory,
    // Password Reset functions
    createPasswordResetToken,
    validatePasswordResetToken,
    markPasswordResetTokenUsed,
    getUserForPasswordReset,
    getAdminForPasswordReset,
    // Admin Profile functions
    getLegacyAdminProfile,
    updateLegacyAdminProfile
};

