/**
 * Email Configuration for SmartPath AI
 * Used for sending password reset emails
 * 
 * SETUP INSTRUCTIONS FOR PRODUCTION:
 * Set these environment variables in your hosting platform:
 * - EMAIL_USER: Your Gmail address
 * - EMAIL_APP_PASSWORD: Gmail App Password (https://myaccount.google.com/apppasswords)
 * - BASE_URL: Your public URL (e.g., https://your-app.onrender.com)
 */

const nodemailer = require('nodemailer');

// Email configuration - Uses environment variables in production
const EMAIL_CONFIG = {
    // Your Gmail address
    email: process.env.EMAIL_USER || 'g.nikhilkumar900@gmail.com',
    
    // Gmail App Password (NOT your regular password)
    appPassword: process.env.EMAIL_APP_PASSWORD || 'rsfj mxmr qhhn rjrq',
    
    // App name shown in emails
    appName: 'SmartPath AI',
    
    // Base URL for password reset links
    baseUrl: process.env.BASE_URL || 'https://smartpath-ai.onrender.com'
};

// Create reusable transporter
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: EMAIL_CONFIG.email,
        pass: EMAIL_CONFIG.appPassword
    }
});

/**
 * Send password reset email
 * @param {string} toEmail - Recipient email address
 * @param {string} resetToken - Password reset token
 * @param {string} userName - User's name for personalization
 * @returns {Promise<boolean>} - Success status
 */
async function sendPasswordResetEmail(toEmail, resetToken, userName = 'User') {
    const resetLink = `${EMAIL_CONFIG.baseUrl}/reset-password.html?token=${resetToken}`;
    
    const mailOptions = {
        from: `"${EMAIL_CONFIG.appName}" <${EMAIL_CONFIG.email}>`,
        to: toEmail,
        subject: `${EMAIL_CONFIG.appName} - Password Reset Request`,
        html: `
            <!DOCTYPE html>
            <html>
            <head>
                <style>
                    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background: #f5f5f5; margin: 0; padding: 20px; }
                    .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.1); }
                    .header { background: linear-gradient(135deg, #1a1a2e, #16213e); padding: 40px 20px; text-align: center; }
                    .header h1 { color: #00d4ff; margin: 0; font-size: 28px; }
                    .header p { color: rgba(255,255,255,0.7); margin-top: 5px; }
                    .content { padding: 40px 30px; }
                    .content h2 { color: #1a1a2e; margin-bottom: 20px; }
                    .content p { color: #666; line-height: 1.6; margin-bottom: 15px; }
                    .button { display: inline-block; background: linear-gradient(135deg, #00d4ff, #0099ff); color: #ffffff; text-decoration: none; padding: 15px 40px; border-radius: 30px; font-weight: bold; margin: 20px 0; }
                    .button:hover { opacity: 0.9; }
                    .warning { background: #fff3cd; border-left: 4px solid #ffc107; padding: 15px; margin: 20px 0; border-radius: 4px; }
                    .warning p { color: #856404; margin: 0; }
                    .footer { background: #f8f9fa; padding: 20px; text-align: center; color: #666; font-size: 12px; }
                    .link-text { background: #f5f5f5; padding: 10px; border-radius: 8px; word-break: break-all; font-size: 12px; color: #666; margin: 10px 0; }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1>🗺️ SmartPath AI</h1>
                        <p>Smart Navigation System</p>
                    </div>
                    <div class="content">
                        <h2>Hello ${userName}!</h2>
                        <p>We received a request to reset your password for your SmartPath AI account.</p>
                        <p>Click the button below to create a new password:</p>
                        
                        <div style="text-align: center;">
                            <a href="${resetLink}" class="button">Reset My Password</a>
                        </div>
                        
                        <p>If the button doesn't work, copy and paste this link into your browser:</p>
                        <div class="link-text">${resetLink}</div>
                        
                        <div class="warning">
                            <p><strong>⚠️ Important:</strong> This link will expire in 1 hour for security reasons.</p>
                        </div>
                        
                        <p>If you didn't request a password reset, you can safely ignore this email. Your password will remain unchanged.</p>
                    </div>
                    <div class="footer">
                        <p>© 2026 SmartPath AI. All rights reserved.</p>
                        <p>This is an automated message, please do not reply.</p>
                    </div>
                </div>
            </body>
            </html>
        `,
        text: `
Hello ${userName}!

We received a request to reset your password for your SmartPath AI account.

Click the link below to create a new password:
${resetLink}

This link will expire in 1 hour for security reasons.

If you didn't request a password reset, you can safely ignore this email.

© 2026 SmartPath AI
        `
    };

    try {
        // Add timeout to prevent hanging
        const sendWithTimeout = new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                reject(new Error('Email sending timed out after 10 seconds'));
            }, 10000);
            
            transporter.sendMail(mailOptions)
                .then(result => {
                    clearTimeout(timeout);
                    resolve(result);
                })
                .catch(err => {
                    clearTimeout(timeout);
                    reject(err);
                });
        });
        
        await sendWithTimeout;
        console.log(`✅ Password reset email sent to ${toEmail}`);
        return true;
    } catch (error) {
        console.error('❌ Error sending password reset email:', error.message);
        return false;
    }
}

/**
 * Verify email configuration
 * @returns {Promise<boolean>} - Configuration valid
 */
async function verifyEmailConfig() {
    try {
        await transporter.verify();
        console.log('✅ Email configuration verified');
        return true;
    } catch (error) {
        console.error('❌ Email configuration error:', error.message);
        return false;
    }
}

module.exports = {
    sendPasswordResetEmail,
    verifyEmailConfig,
    EMAIL_CONFIG
};
