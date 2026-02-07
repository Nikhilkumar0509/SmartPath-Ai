/**
 * SMS Configuration for SmartPath AI
 * 
 * RECOMMENDED: Twilio (Free $15 trial credits - no payment needed!)
 *   1. Go to https://www.twilio.com/try-twilio
 *   2. Sign up and verify your phone
 *   3. Get Account SID & Auth Token from Console
 *   4. Get a free phone number from: Console → Phone Numbers → Buy a number
 *   5. Update the twilio section below
 * 
 * Other Options:
 * - Fast2SMS: Requires ₹100 minimum recharge
 * - MSG91: Has free tier but requires DLT registration
 */

module.exports = {
    // Set your preferred provider: 'twilio', 'fast2sms', 'msg91', or 'demo'
    // Change to 'twilio' after adding your credentials below
    provider: 'twilio',
    
    // Twilio Configuration (FREE $15 trial credits!)
    // Get credentials from: https://console.twilio.com/
    twilio: {
        accountSid: process.env.TWILIO_ACCOUNT_SID || 'YOUR_TWILIO_ACCOUNT_SID',    // Starts with 'AC...'
        authToken: process.env.TWILIO_AUTH_TOKEN || 'YOUR_TWILIO_AUTH_TOKEN',       // From Console Dashboard
        fromNumber: process.env.TWILIO_FROM_NUMBER || '+1234567890'                 // Your Twilio phone number
    },
    
    // Fast2SMS Configuration (India - Requires ₹100 recharge)
    fast2sms: {
        apiKey: 'YOUR_FAST2SMS_API_KEY',
        senderId: 'FSTSMS'
    },
    
    // MSG91 Configuration (India)
    msg91: {
        apiKey: 'YOUR_MSG91_API_KEY',
        senderId: 'SMPATH',
        templateId: 'YOUR_TEMPLATE_ID'
    },
    
    // TextLocal Configuration (India/International)
    textlocal: {
        apiKey: 'YOUR_TEXTLOCAL_API_KEY',
        sender: 'SMPATH'
    }
};
