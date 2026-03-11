// /server/index.js
const jwt = require('jsonwebtoken'); // <-- NEW
const sharp = require('sharp');
const axios = require('axios');
const bcrypt = require('bcrypt')
const crypto = require('crypto');
require('dotenv').config();
const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const { google } = require('googleapis');
const { RekognitionClient, IndexFacesCommand, CreateCollectionCommand, SearchFacesByImageCommand } = require("@aws-sdk/client-rekognition");
const Razorpay = require('razorpay');
const nodemailer = require('nodemailer');

const app = express();

// --- 1. MIDDLEWARE & SETUP ---
// --- 1. MIDDLEWARE & SETUP ---
app.use(cors());
// FIX: Increase JSON limit to 50mb to handle high-res mobile selfies!
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

const db = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 15, // Bumped up slightly to handle simultaneous gallery loads
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,

    // --- NEW: Bulletproof Timeout Settings ---
    connectTimeout: 60000, // Wait 60 seconds before giving up on connecting
    acquireTimeout: 60000, // Wait 60 seconds to get a connection from the pool
    timeout: 60000,        // Wait 60 seconds for a query to finish
});

db.getConnection((err, connection) => {
    if (err) {
        console.error('Database connection failed: ', err.message);
    } else {
        console.log('Successfully connected to Hostinger MySQL Database!');
        connection.release();
    }
});

const auth = new google.auth.GoogleAuth({
    keyFile: './google-credentials.json',
    scopes: ['https://www.googleapis.com/auth/drive.readonly'],
});
const drive = google.drive({ version: 'v3', auth });

const rekognitionClient = new RekognitionClient({
    region: process.env.AWS_REGION,
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
});
const COLLECTION_ID = "snapfolio-guests";
// --- THE JWT BOUNCER (MIDDLEWARE) ---
const verifyToken = (req, res, next) => {
    // 1. Look for the "Authorization" header
    const bearerHeader = req.headers['authorization'];
    if (!bearerHeader) return res.status(403).json({ error: 'Access Denied. No token provided.' });

    // 2. Extract the token (Format is usually "Bearer eyJhbGciOi...")
    const token = bearerHeader.split(' ')[1];
    if (!token) return res.status(403).json({ error: 'Access Denied. Invalid token format.' });

    try {
        // 3. Verify the cryptographic signature using your secret key
        const verified = jwt.verify(token, process.env.JWT_SECRET);

        // 4. If valid, attach the decrypted studio info directly to the request!
        req.studio = verified;

        next(); // Let them pass to the route!
    } catch (err) {
        res.status(401).json({ error: 'Invalid or Expired Token.' });
    }
};

// --- THE ADMIN BOUNCER (Strict Role Checking) ---
const verifyAdmin = (req, res, next) => {
    // 1. First, check if they even have a valid token (using the logic from verifyToken)
    const bearerHeader = req.headers['authorization'];
    if (!bearerHeader) return res.status(403).json({ error: 'Access Denied.' });

    const token = bearerHeader.split(' ')[1];
    if (!token) return res.status(403).json({ error: 'Access Denied.' });

    try {
        const verified = jwt.verify(token, process.env.JWT_SECRET);

        // 2. THE VIP CHECK: Are they an Admin?
        if (verified.role !== 'ADMIN') {
            return res.status(403).json({ error: 'Forbidden. Admin access required.' });
        }

        req.admin = verified; // Attach admin details to the request
        next(); // Let them into the Admin Area!
    } catch (err) {
        res.status(401).json({ error: 'Invalid or Expired Token.' });
    }
};

app.get('/api/health', (req, res) => {
    res.status(200).json({ message: 'Server is running and healthy!' });
});


// --- 2. SNAPFOLIO SAAS ROUTES ---

// Create a New Event (Costs 1 Credit)
app.post('/api/events', verifyToken, async (req, res) => {
    const { name, date } = req.body;
    const studioId = req.studio.id;

    if (!name || !date) return res.status(400).json({ error: 'Please provide both an event name and a date.' });

    try {
        const [studioData] = await db.promise().query('SELECT event_credits FROM studios WHERE id = ?', [studioId]);
        if (studioData[0].event_credits < 1) {
            return res.status(403).json({ error: 'Insufficient credits. Please top up your wallet.' });
        }

        await db.promise().query('UPDATE studios SET event_credits = event_credits - 1 WHERE id = ?', [studioId]);
        await db.promise().query(
            'INSERT INTO credit_transactions (studio_id, amount, transaction_type, description) VALUES (?, ?, ?, ?)',
            [studioId, -1, 'EVENT_CREATION', `Created Event: ${name}`]
        );

        // --- NEW: Generate UUID and Random 6-Digit PIN ---
        const eventId = crypto.randomUUID();
        const eventCode = Math.floor(100000 + Math.random() * 900000).toString();

        await db.promise().query(
            'INSERT INTO events (id, studio_id, name, event_code, event_date, photo_limit, photo_count) VALUES (?, ?, ?, ?, ?, 1000, 0)',
            [eventId, studioId, name, eventCode, date]
        );

        res.status(201).json({ message: 'Event created successfully!', eventId: eventId });
    } catch (error) {
        console.error('Create Event Error:', error);
        res.status(500).json({ error: 'Failed to create event.' });
    }
});

// Get All Events for Dashboard (Hiding Deleted Ones)
app.get('/api/events', verifyToken, async (req, res) => {
    const studioId = req.studio.id;
    try {
        // --- FIX: Added 'is_deleted = FALSE' so archived events don't show up! ---
        const [results] = await db.promise().query(
            'SELECT * FROM events WHERE studio_id = ? AND is_deleted = FALSE ORDER BY created_at DESC',
            [studioId]
        );
        res.status(200).json(results);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch events.' });
    }
});

// Soft Delete Event (Hides from dashboard, deletes photos, keeps leads)
app.delete('/api/events/:id', verifyToken, async (req, res) => {
    const eventId = req.params.id;
    const studioId = req.studio.id;

    try {
        // 1. Verify the studio owns this event
        const [event] = await db.promise().query('SELECT id FROM events WHERE id = ? AND studio_id = ?', [eventId, studioId]);
        if (event.length === 0) return res.status(403).json({ error: 'Unauthorized.' });

        // 2. Soft delete the event (This hides it, but keeps the name intact for the CRM Leads join)
        await db.promise().query('UPDATE events SET is_deleted = TRUE WHERE id = ?', [eventId]);

        // 3. Hard delete the photos to save database space! (photo_matches will delete automatically)
        await db.promise().query('DELETE FROM photos WHERE event_id = ?', [eventId]);

        // 4. Reset the photo count
        await db.promise().query('UPDATE events SET photo_count = 0 WHERE id = ?', [eventId]);

        res.status(200).json({ message: 'Event deleted successfully.' });
    } catch (error) {
        console.error("Delete Event Error:", error);
        res.status(500).json({ error: 'Failed to delete event.' });
    }
});

// Get Single Event Details (For Workspace)
app.get('/api/events/:id', verifyToken, async (req, res) => {
    try {
        const sql = 'SELECT name, event_code, drive_folder_id, photo_count, photo_limit FROM events WHERE id = ?';
        const [results] = await db.promise().query(sql, [req.params.id]);

        if (results.length === 0) return res.status(404).json({ error: 'Event not found.' });
        res.status(200).json(results[0]);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch event details.' });
    }
});
// Get all registered guests for an event (For Lead Generation)
app.get('/api/events/:id/guests', verifyToken, async (req, res) => {
    try {
        const [guests] = await db.promise().query(
            'SELECT guest_name, whatsapp_number, created_at FROM guests WHERE event_id = ? ORDER BY created_at DESC',
            [req.params.id]
        );
        res.status(200).json(guests);
    } catch (error) {
        console.error("Guest Fetch Error:", error);
        res.status(500).json({ error: 'Failed to fetch guest list.' });
    }
});

// Link Google Drive Folder
app.put('/api/events/:id/drive', verifyToken, (req, res) => {
    const eventId = req.params.id;
    const { driveFolderId } = req.body;

    if (!driveFolderId) return res.status(400).json({ error: 'Drive Folder ID is missing.' });

    db.query('UPDATE events SET drive_folder_id = ? WHERE id = ?', [driveFolderId, eventId], (err, result) => {
        if (err) return res.status(500).json({ error: 'Failed to link Drive folder.' });
        res.status(200).json({ message: 'Drive folder linked successfully!' });
    });
});


// Sync Photos from Google Drive (With Pagination & FUP Limit Check)
app.post('/api/events/:id/sync', verifyToken, async (req, res) => {
    const eventId = req.params.id;

    try {
        const [eventData] = await db.promise().query('SELECT drive_folder_id, photo_count, photo_limit FROM events WHERE id = ?', [eventId]);
        if (eventData.length === 0 || !eventData[0].drive_folder_id) return res.status(400).json({ error: 'No folder linked.' });

        const { drive_folder_id, photo_limit } = eventData[0];

        let allFiles = [];
        let pageToken = null;

        // NEW: Loop through Google Drive pages until we have all the photos
        do {
            const response = await drive.files.list({
                q: `'${drive_folder_id}' in parents and mimeType contains 'image/' and trashed = false`,
                fields: 'nextPageToken, files(id, name, webViewLink)',
                pageSize: 1000, // Google's absolute maximum per request
                pageToken: pageToken
            });

            const files = response.data.files || [];
            allFiles = allFiles.concat(files);
            pageToken = response.data.nextPageToken;

            // Optional optimization: Stop asking Google for more if we already broke the FUP limit
            if (allFiles.length > photo_limit) break;

        } while (pageToken); // Keep going if Google says there is another page

        if (allFiles.length === 0) return res.status(200).json({ message: 'No photos found.', count: 0 });

        // **THE FUP TOLLBOOTH**
        if (allFiles.length > photo_limit) {
            return res.status(403).json({
                error: `Limit Exceeded! You are trying to sync ${allFiles.length} photos, but the limit for this event is ${photo_limit}. Please apply an Event Credit to expand your capacity.`
            });
        }

        const values = allFiles.map(file => [eventId, file.id, file.webViewLink]);

        // Clear old photos and insert the new batch
        await db.promise().query('DELETE FROM photos WHERE event_id = ?', [eventId]);
        const [insertResult] = await db.promise().query('INSERT INTO photos (event_id, drive_file_id, drive_url) VALUES ?', [values]);

        await db.promise().query('UPDATE events SET photo_count = ? WHERE id = ?', [insertResult.affectedRows, eventId]);

        res.status(200).json({ message: 'Sync complete!', count: insertResult.affectedRows });
    } catch (error) {
        console.error('Sync Error:', error);
        res.status(500).json({ error: 'Drive sync failed.' });
    }
});

// Upgrade Event Photo Limit (+1000 Capacity, Costs 1 Credit)
app.post('/api/events/:id/upgrade', verifyToken, async (req, res) => {
    const eventId = req.params.id;
    const studioId = req.studio.id;

    try {
        const [studioData] = await db.promise().query('SELECT event_credits FROM studios WHERE id = ?', [studioId]);
        if (studioData[0].event_credits < 1) return res.status(403).json({ error: 'Insufficient credits to upgrade.' });

        await db.promise().query('UPDATE studios SET event_credits = event_credits - 1 WHERE id = ?', [studioId]);
        await db.promise().query('UPDATE events SET photo_limit = photo_limit + 1000 WHERE id = ?', [eventId]);
        await db.promise().query(
            'INSERT INTO credit_transactions (studio_id, amount, transaction_type, description) VALUES (?, ?, ?, ?)',
            [studioId, -1, 'LIMIT_UPGRADE', `Added 1000 photo capacity to Event #${eventId}`]
        );

        res.status(200).json({ message: 'Capacity increased by 1000 photos!' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to upgrade limit.' });
    }
});
// Get all leads (guests) across all events for a specific studio
app.get('/api/studios/leads', verifyToken, async (req, res) => {
    const secureStudioId = req.studio.id; // Unhackable ID from JWT

    try {
        const query = `
            SELECT 
                g.id, 
                g.guest_name, 
                g.whatsapp_number, 
                g.created_at, 
                e.name AS event_name 
            FROM guests g
            JOIN events e ON g.event_id = e.id
            WHERE e.studio_id = ?
            ORDER BY g.created_at DESC
        `;

        const [leads] = await db.promise().query(query, [secureStudioId]);
        res.status(200).json(leads);
    } catch (err) {
        console.error("Leads Fetch Error:", err);
        res.status(500).json({ error: 'Failed to fetch leads.' });
    }
});

// --- 2.5 STUDIO AUTH & WALLET ROUTES ---

// Register a New Studio (Gives 3 Free Credits!)
app.post('/api/studios/register', async (req, res) => {
    const { name, email, password } = req.body;
    try {
        const [existing] = await db.promise().query('SELECT * FROM studios WHERE email = ?', [email]);
        if (existing.length > 0) return res.status(400).json({ error: 'Email already in use.' });

        // --- NEW: Hash the password before saving to MySQL! ---
        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(password, saltRounds);

        const studioId = crypto.randomUUID(); // <-- NEW: Generate Secure UUID

        await db.promise().query(
            'INSERT INTO studios (id, studio_name, email, password_hash, event_credits) VALUES (?, ?, ?, ?, 3)',
            [studioId, name, email, hashedPassword]
        );
        res.status(201).json({ message: 'Studio registered!', studioId: studioId });
    } catch (err) {
        res.status(500).json({ error: 'Registration failed.' });
    }
});
// Studio Login
// Studio Login (SECURED WITH JWT)
app.post('/api/studios/login', async (req, res) => {
    const { email, password } = req.body;
    try {
        const [studios] = await db.promise().query(
            'SELECT id, studio_name, email, whatsapp_number, brand_color, watermark_text, event_credits, password_hash, role FROM studios WHERE email = ?',
            [email]
        );
        if (studios.length === 0) return res.status(401).json({ error: 'Invalid email or password.' });

        const studio = studios[0];

        const isMatch = await bcrypt.compare(password, studio.password_hash);
        if (!isMatch) return res.status(401).json({ error: 'Invalid email or password.' });

        // --- NEW: Generate the Cryptographic JWT Token ---
        const token = jwt.sign(
            { id: studio.id, email: email, role: studio.role }, // <-- Added role here!
            process.env.JWT_SECRET,
            { expiresIn: '24h' }
        );

        delete studio.password_hash;

        // Send the token AND the studio data to React
        res.status(200).json({
            message: 'Login successful!',
            studio: studio,
            token: token // <-- NEW: Handing the badge to React
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Login failed.' });
    }
});

// --- IN-APP CHANGE PASSWORD ---
app.put('/api/studios/settings/password', verifyToken, async (req, res) => {
    const { oldPassword, newPassword } = req.body;
    const secureStudioId = req.studio.id; // Unhackable ID from JWT

    try {
        // 1. Fetch their current hashed password
        const [studios] = await db.promise().query('SELECT password_hash FROM studios WHERE id = ?', [secureStudioId]);
        if (studios.length === 0) return res.status(404).json({ error: 'Studio not found.' });

        // 2. Verify the old password is correct
        const isValid = await bcrypt.compare(oldPassword, studios[0].password_hash);
        if (!isValid) return res.status(401).json({ error: 'Incorrect current password.' });

        // 3. Hash and save the new password
        const hashedNewPassword = await bcrypt.hash(newPassword, 10);
        await db.promise().query('UPDATE studios SET password_hash = ? WHERE id = ?', [hashedNewPassword, secureStudioId]);

        res.status(200).json({ message: 'Password updated securely!' });
    } catch (error) {
        console.error("Change Password Error:", error);
        res.status(500).json({ error: 'Failed to update password.' });
    }
});

// --- FORGOT PASSWORD FLOW ---

// 1. Request Password Reset
app.post('/api/studios/forgot-password', async (req, res) => {
    const { email } = req.body;

    try {
        const [studios] = await db.promise().query('SELECT id FROM studios WHERE email = ?', [email]);
        if (studios.length === 0) return res.status(404).json({ error: 'If that email exists, a reset link has been sent.' }); // Anti-enumeration security

        // Generate a secure random token
        const resetToken = crypto.randomBytes(32).toString('hex');
        const tokenExpiry = new Date(Date.now() + 3600000); // Expires in 1 hour

        // Save token to database
        await db.promise().query(
            'UPDATE studios SET reset_token = ?, reset_token_expiry = ? WHERE email = ?',
            [resetToken, tokenExpiry, email]
        );

        const resetLink = `${process.env.FRONTEND_URL}/reset-password/${resetToken}`;

        // FOR LOCAL TESTING: Print it to the console so you can click it even if email fails!
        console.log(`\n🔒 RESET LINK FOR ${email}: \n${resetLink}\n`);

        // Send the email
        const transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: process.env.SMTP_PORT,
            secure: false,
            auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        });

        await transporter.sendMail({
            from: `"Snapfolio Support" <${process.env.SMTP_USER}>`,
            to: email,
            subject: 'Password Reset Request',
            html: `
                <h3>Hello from Snapfolio!</h3>
                <p>You requested a password reset. Click the button below to choose a new password. This link expires in 1 hour.</p>
                <a href="${resetLink}" style="padding: 10px 20px; background-color: #0f172a; color: white; text-decoration: none; border-radius: 5px; display: inline-block;">Reset Password</a>
                <p>If you didn't request this, you can safely ignore this email.</p>
            `
        });

        res.status(200).json({ message: 'Reset link sent to your email.' });
    } catch (err) {
        console.error('Forgot Password Error:', err);
        res.status(500).json({ error: 'Failed to process request.' });
    }
});

// 2. Perform the Password Reset
app.post('/api/studios/reset-password', async (req, res) => {
    const { token, newPassword } = req.body;

    try {
        // Find the user with this token, ensuring it hasn't expired
        const [studios] = await db.promise().query(
            'SELECT id FROM studios WHERE reset_token = ? AND reset_token_expiry > NOW()',
            [token]
        );

        if (studios.length === 0) return res.status(400).json({ error: 'Invalid or expired reset token.' });

        const studioId = studios[0].id;
        const hashedPassword = await bcrypt.hash(newPassword, 10);

        // Update password and DESTROY the token so it can't be used again
        await db.promise().query(
            'UPDATE studios SET password_hash = ?, reset_token = NULL, reset_token_expiry = NULL WHERE id = ?',
            [hashedPassword, studioId]
        );

        res.status(200).json({ message: 'Password has been reset successfully!' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to reset password.' });
    }
});

// Get Studio Settings
app.put('/api/studios/settings', verifyToken, async (req, res) => {
    const secureStudioId = req.studio.id;
    const { studio_name, whatsapp_number, theme_color, watermark_text } = req.body;

    try {
        await db.promise().query(
            'UPDATE studios SET studio_name = ?, whatsapp_number = ?, brand_color = ?, watermark_text = ? WHERE id = ?',
            [studio_name, whatsapp_number, theme_color, watermark_text, secureStudioId]
        );

        res.status(200).json({ message: 'Settings updated successfully!' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to update settings.' });
    }
});


// Get Studio Wallet & Transaction History
app.get('/api/studios/:id/wallet', verifyToken, async (req, res) => {
    const secureStudioId = req.studio.id; // <-- Ignore req.params.id!
    try {
        const [studioData] = await db.promise().query('SELECT event_credits FROM studios WHERE id = ?', [secureStudioId]);
        if (studioData.length === 0) return res.status(404).json({ error: 'Studio not found.' });

        const [transactions] = await db.promise().query(
            'SELECT amount, transaction_type, description, created_at FROM credit_transactions WHERE studio_id = ? ORDER BY created_at DESC',
            [secureStudioId]
        );

        res.status(200).json({
            credits: studioData[0].event_credits,
            transactions
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch wallet.' });
    }
});

// --- REAL PAYMENT GATEWAY (RAZORPAY) ---
// --- STOREFRONT ROUTES ---
// Get active credit packs for the Wallet page
app.get('/api/store/packs', verifyToken, async (req, res) => {
    try {
        const [packs] = await db.promise().query(
            'SELECT id, name, credits, price_in_inr, badge_text FROM credit_packs WHERE is_active = TRUE ORDER BY price_in_inr ASC'
        );
        res.status(200).json(packs);
    } catch (err) {
        res.status(500).json({ error: 'Failed to load store packages.' });
    }
});
// 1.5 Verify Coupon & Calculate Math (For the Frontend UI)
app.post('/api/studios/verify-coupon', verifyToken, async (req, res) => {
    const { packId, couponCode } = req.body;
    const secureStudioId = req.studio.id;

    try {
        const [packs] = await db.promise().query('SELECT * FROM credit_packs WHERE id = ? AND is_active = TRUE', [packId]);
        if (packs.length === 0) return res.status(400).json({ error: 'Invalid credit pack.' });

        const pack = packs[0];
        let finalPrice = pack.price_in_inr;

        const [coupons] = await db.promise().query('SELECT * FROM coupons WHERE code = ? AND is_active = TRUE', [couponCode]);
        if (coupons.length === 0) return res.status(400).json({ error: 'Invalid coupon code.' });

        const coupon = coupons[0];

        // Security Checks
        if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) return res.status(400).json({ error: 'Coupon expired.' });
        if (coupon.max_uses !== null && coupon.current_uses >= coupon.max_uses) return res.status(400).json({ error: 'Usage limit reached.' });
        if (coupon.allowed_studio_id !== null && coupon.allowed_studio_id !== secureStudioId) return res.status(403).json({ error: 'Not valid for your account.' });
        if (coupon.allowed_pack_id !== null && coupon.allowed_pack_id !== packId) { return res.status(403).json({ error: 'This coupon is not valid for the selected package.' }); }
        // Math
        const discountAmount = (finalPrice * coupon.discount_percent) / 100;
        finalPrice = Math.max(0, finalPrice - discountAmount);

        res.status(200).json({
            originalPrice: pack.price_in_inr,
            discountAmount: discountAmount,
            finalPrice: finalPrice
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to verify coupon.' });
    }
});
// 1. Create the Order (SECURE STOREFRONT ENGINE)
app.post('/api/studios/create-order', verifyToken, async (req, res) => {
    const { packId, couponCode } = req.body;
    const secureStudioId = req.studio.id;

    try {
        // 1. Fetch the True Price from the Database
        const [packs] = await db.promise().query('SELECT * FROM credit_packs WHERE id = ? AND is_active = TRUE', [packId]);
        if (packs.length === 0) return res.status(400).json({ error: 'Invalid or inactive credit pack.' });

        const pack = packs[0];
        let finalPriceInINR = pack.price_in_inr;
        let discountApplied = 0;

        // 2. Apply Coupon Math (If they provided one)
        if (couponCode) {
            const [coupons] = await db.promise().query('SELECT * FROM coupons WHERE code = ? AND is_active = TRUE', [couponCode]);

            if (coupons.length === 0) {
                return res.status(400).json({ error: 'Invalid coupon code.' });
            }

            const coupon = coupons[0];

            // A. Security Check: Is it expired?
            if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) {
                return res.status(400).json({ error: 'This coupon has expired.' });
            }

            // B. Security Check: Is it maxed out?
            if (coupon.max_uses !== null && coupon.current_uses >= coupon.max_uses) {
                return res.status(400).json({ error: 'This coupon has reached its usage limit.' });
            }

            // C. THE VIP CHECK: Is this coupon locked to a specific studio?
            if (coupon.allowed_studio_id !== null && coupon.allowed_studio_id !== secureStudioId) {
                return res.status(403).json({ error: 'This coupon is not valid for your account.' });
            }
            // THE VIP CHECK 2: Is this coupon locked to a specific package?
            if (coupon.allowed_pack_id !== null && coupon.allowed_pack_id !== packId) {
                return res.status(403).json({ error: 'This coupon is not valid for the selected package.' });
            }
            // D. Calculate the Discount
            discountApplied = (finalPriceInINR * coupon.discount_percent) / 100;
            finalPriceInINR = Math.max(0, finalPriceInINR - discountApplied); // Prevent negative numbers!
        }

        // 3. Create the Razorpay Order
        const instance = new Razorpay({
            key_id: process.env.RAZORPAY_KEY_ID,
            key_secret: process.env.RAZORPAY_KEY_SECRET,
        });

        const amountInPaise = Math.round(finalPriceInINR * 100);


        // 4. Free Order Bypass! (If coupon makes it 100% off, skip Razorpay)
        if (amountInPaise === 0) {
            // A. Give them the credits in the DB
            await db.promise().query('UPDATE studios SET event_credits = event_credits + ? WHERE id = ?', [pack.credits, secureStudioId]);

            // B. Log the transaction
            await db.promise().query(
                'INSERT INTO credit_transactions (studio_id, amount, transaction_type, description) VALUES (?, ?, ?, ?)',
                [secureStudioId, pack.credits, 'PURCHASE', `Redeemed Free Pack: [${pack.name}] via Coupon ${couponCode}`]
            );

            // C. Increment the coupon usage
            await db.promise().query('UPDATE coupons SET current_uses = current_uses + 1 WHERE code = ?', [couponCode]);

            return res.status(200).json({
                message: 'Free Order Processed!',
                isFree: true,
                packId,
                couponCode,
                creditsToAdd: pack.credits
            });
        }

        const options = {
            amount: amountInPaise,
            currency: "INR",
            receipt: `order_${secureStudioId.substring(0, 8)}_${Date.now()}`,
            notes: { packId: packId, couponCode: couponCode || '' } // <-- NEW: SECURE PAYLOAD
        };
        const order = await instance.orders.create(options);

        // Send back the order + receipt details to React
        res.json({
            ...order,
            originalPrice: pack.price_in_inr,
            discount: discountApplied,
            finalPrice: finalPriceInINR,
            packDetails: pack
        });

    } catch (error) {
        console.error("Secure Order Error:", error);
        res.status(500).json({ error: 'Failed to process cart.' });
    }
});

// 2. Verify the Payment & Grant Custom Credits
// 2. Verify the Payment & Grant Custom Credits (SECURE)
app.post('/api/studios/verify-payment', verifyToken, async (req, res) => {
    const secureStudioId = req.studio.id;

    try {
        const {
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature
        } = req.body;

        // 1. Verify Signature (Ensures the payment actually happened)
        const sign = razorpay_order_id + "|" + razorpay_payment_id;
        const expectedSign = crypto
            .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
            .update(sign.toString())
            .digest("hex");

        if (razorpay_signature !== expectedSign) {
            return res.status(400).json({ error: "Invalid payment signature!" });
        }

        // 2. THE SECURITY FIX: Fetch the true order details straight from Razorpay's secure servers
        const instance = new Razorpay({
            key_id: process.env.RAZORPAY_KEY_ID,
            key_secret: process.env.RAZORPAY_KEY_SECRET
        });

        const razorpayOrder = await instance.orders.fetch(razorpay_order_id);

        // Extract the un-hackable IDs that we hid inside the notes during order creation
        const securePackId = razorpayOrder.notes.packId;
        const secureCouponCode = razorpayOrder.notes.couponCode;

        // 3. Look up the Pack to see how many credits to give
        const [packs] = await db.promise().query('SELECT credits, name FROM credit_packs WHERE id = ?', [securePackId]);
        if (packs.length === 0) return res.status(400).json({ error: 'Pack not found.' });

        const creditsToBuy = packs[0].credits;
        const packName = packs[0].name;

        // 4. Grant the credits!
        await db.promise().query('UPDATE studios SET event_credits = event_credits + ? WHERE id = ?', [creditsToBuy, secureStudioId]);

        // 5. Log the transaction
        await db.promise().query(
            'INSERT INTO credit_transactions (studio_id, amount, transaction_type, description) VALUES (?, ?, ?, ?)',
            [secureStudioId, creditsToBuy, 'PURCHASE', `Purchased [${packName}] (Razorpay ID: ${razorpay_payment_id})`]
        );

        // 6. If they used a coupon, tick the usage counter up by 1 using the secure code
        if (secureCouponCode && secureCouponCode.trim() !== '') {
            await db.promise().query('UPDATE coupons SET current_uses = current_uses + 1 WHERE code = ?', [secureCouponCode]);
        }

        res.status(200).json({ message: "Payment verified successfully!", creditsAdded: creditsToBuy });
    } catch (error) {
        console.error("Verification Error:", error);
        res.status(500).json({ error: "Internal Server Error during verification" });
    }
});


// --- 3. WHATSAPP & AI REKOGNITION ROUTES ---

const VERIFY_TOKEN = 'snapfolio_secret_token_2026';

app.get('/api/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (mode === 'subscribe' && token === VERIFY_TOKEN) {
        res.status(200).send(challenge);
    } else {
        res.sendStatus(403);
    }
});

app.post('/api/webhook', async (req, res) => {
    const body = req.body;

    if (body.object === 'whatsapp_business_account') {
        res.sendStatus(200);

        for (const entry of body.entry) {
            const changes = entry.changes[0].value;

            if (changes.messages && changes.messages[0]) {
                const message = changes.messages[0];
                const fromNumber = message.from;

                // Extract the guest's name right away so both text and images can use it
                const contactData = body.entry?.[0]?.changes?.[0]?.value?.contacts?.[0];
                const guestName = contactData?.profile?.name || 'Guest';

                // --- HELPER FUNCTION: To easily send WhatsApp messages ---
                const sendWhatsApp = async (textMsg) => {
                    try {
                        await axios.post(
                            `https://graph.facebook.com/v18.0/${process.env.META_PHONE_ID}/messages`,
                            { messaging_product: "whatsapp", to: fromNumber, type: "text", text: { body: textMsg } },
                            { headers: { 'Authorization': `Bearer ${process.env.META_TOKEN}`, 'Content-Type': 'application/json' } }
                        );
                    } catch (e) { console.error('❌ WhatsApp Error:', e.response?.data || e.message); }
                };

                // ==========================================
                // STEP 1: THE TEXT MESSAGE (EVENT CHECK-IN)
                // ==========================================
                // ==========================================
                // STEP 1: THE TEXT MESSAGE (EVENT CHECK-IN)
                // ==========================================
                if (message.type === 'text') {
                    const textBody = message.text.body;

                    // Strictly look for a 6-digit code (Extracts "123456" from "EV-123456")
                    const codeMatch = textBody.match(/\d{6}/);

                    if (codeMatch) {
                        const eventCode = codeMatch[0];

                        // Look up the Event using the public 6-digit PIN
                        db.query('SELECT id, name FROM events WHERE event_code = ?', [eventCode], (err, eventRes) => {
                            if (err || eventRes.length === 0) {
                                return sendWhatsApp("Oops! That event code doesn't exist. Please check your table card and try again (e.g., EV-123456).");
                            }

                            const eventId = eventRes[0].id; // We quietly grab the secure UUID!
                            const eventName = eventRes[0].name;

                            // Save their session in the database
                            db.query('SELECT id FROM guests WHERE whatsapp_number = ?', [fromNumber], (checkErr, checkRes) => {
                                if (checkRes && checkRes.length > 0) {
                                    db.query('UPDATE guests SET event_id = ?, guest_name = ? WHERE whatsapp_number = ?', [eventId, guestName, fromNumber]);
                                } else {
                                    db.query('INSERT INTO guests (event_id, whatsapp_number, guest_name) VALUES (?, ?, ?)', [eventId, fromNumber, guestName]);
                                }

                                sendWhatsApp(`Welcome to ${eventName}! 🎉\n\nPlease reply to this message with a quick, clear selfie so our AI can find all your beautiful photos.`);
                            });
                        });
                    } else {
                        sendWhatsApp("Oops! We didn't catch your event code. Please rescan the QR card on your table or reply with your 6-digit code (e.g., EV-123456).");
                    }

                    // ==========================================
                    // STEP 2: THE IMAGE MESSAGE (FACE MATCHING)
                    // ==========================================
                } else if (message.type === 'image') {

                    // FIRST: Check which event they checked into!
                    db.query('SELECT event_id FROM guests WHERE whatsapp_number = ? ORDER BY created_at DESC LIMIT 1', [fromNumber], async (err, guestRes) => {
                        if (err || guestRes.length === 0) {
                            return sendWhatsApp("Oops! We need to know which event you are at first. Please text us your Event Code (e.g., EV-00001) or scan the QR code on your table.");
                        }

                        const activeEventId = guestRes[0].event_id;
                        const imageId = message.image.id;

                        try {
                            // Fetch and process image from Meta
                            const urlResponse = await axios.get(`https://graph.facebook.com/v18.0/${imageId}`, { headers: { 'Authorization': `Bearer ${process.env.META_TOKEN}` } });
                            const mediaResponse = await axios.get(urlResponse.data.url, { headers: { 'Authorization': `Bearer ${process.env.META_TOKEN}` }, responseType: 'arraybuffer' });

                            // Send to AWS Rekognition
                            const awsResponse = await rekognitionClient.send(new IndexFacesCommand({
                                CollectionId: COLLECTION_ID,
                                Image: { Bytes: Buffer.from(mediaResponse.data, 'binary') },
                                ExternalImageId: fromNumber,
                                MaxFaces: 1,
                                QualityFilter: "AUTO"
                            }));

                            if (awsResponse.FaceRecords && awsResponse.FaceRecords.length > 0) {
                                const faceId = awsResponse.FaceRecords[0].Face.FaceId;

                                // UPDATE their existing session with their new Face ID!
                                db.query('UPDATE guests SET face_id = ? WHERE whatsapp_number = ? AND event_id = ?', [faceId, fromNumber, activeEventId], (dbErr) => {
                                    if (!dbErr) {
                                        console.log(`🎉 SUCCESS! ${guestName} registered for Event #${activeEventId}!`);
                                        sendWhatsApp(`✅ You're registered! We are scanning the event for your face.\n\nView your live AI gallery here:\n${process.env.FRONTEND_URL}/gallery/${activeEventId}/${fromNumber}`);
                                    }
                                });
                            }
                        } catch (error) {
                            console.error('❌ Failed to process selfie:', error.message);
                        }
                    });
                }
            }
        }
    } else {
        res.sendStatus(404);
    }
});
// --- WEB-BASED GUEST REGISTRATION (ZERO-STORAGE AI) ---
app.post('/api/events/register-web', async (req, res) => {
    const { eventId, guestName, whatsappNumber, imageB64 } = req.body;

    if (!eventId || !guestName || !whatsappNumber || !imageB64) {
        return res.status(400).json({ error: 'Missing required fields.' });
    }

    try {
        // 1. Verify Event Exists
        const [eventRes] = await db.promise().query('SELECT id FROM events WHERE id = ?', [eventId]);
        if (eventRes.length === 0) return res.status(404).json({ error: 'Event not found.' });

        // 2. Safely Extract the Base64 String
        const base64Data = imageB64.includes(',') ? imageB64.split(',')[1] : imageB64;

        // --- NEW: The Empty Buffer Safety Catch ---
        if (!base64Data || base64Data.trim() === '') {
            return res.status(400).json({ error: 'Image was empty. Please ensure your camera is fully loaded and try again.' });
        }

        const rawBuffer = Buffer.from(base64Data, 'base64');

        // 3. Purify and Compress with Sharp!
        const imageBuffer = await sharp(rawBuffer)
            .resize({ width: 1080, withoutEnlargement: true })
            .jpeg({ quality: 80 })
            .toBuffer();

        // 4. Send the purified buffer to AWS Rekognition
        const awsResponse = await rekognitionClient.send(new IndexFacesCommand({
            CollectionId: COLLECTION_ID,
            Image: { Bytes: imageBuffer },
            ExternalImageId: whatsappNumber.replace(/[^a-zA-Z0-9]/g, '').substring(0, 255), // Safe ID
            MaxFaces: 1,
            QualityFilter: "AUTO"
        }));

        const faceId = awsResponse.FaceRecords[0].Face.FaceId;

        // 5. Save to Database (Update if they already registered, Insert if new)
        const [existingGuest] = await db.promise().query('SELECT id FROM guests WHERE whatsapp_number = ? AND event_id = ?', [whatsappNumber, eventId]);

        if (existingGuest.length > 0) {
            await db.promise().query(
                'UPDATE guests SET guest_name = ?, face_id = ? WHERE whatsapp_number = ? AND event_id = ?',
                [guestName, faceId, whatsappNumber, eventId]
            );
        } else {
            await db.promise().query(
                'INSERT INTO guests (event_id, whatsapp_number, guest_name, face_id) VALUES (?, ?, ?, ?)',
                [eventId, whatsappNumber, guestName, faceId]
            );
        }

        res.status(200).json({ message: 'Face mapped successfully!', phone: whatsappNumber });

    } catch (error) {
        console.error("Web Registration Error:", error);
        res.status(500).json({ error: 'Failed to map face. Please try again.' });
    }
});

// Run AI Matchmaker (BACKGROUND WORKER PATTERN)
app.post('/api/events/:id/match', verifyToken, async (req, res) => {
    const eventId = req.params.id;

    try {
        db.query('SELECT id, drive_file_id FROM photos WHERE event_id = ? AND is_processed = FALSE', [eventId], async (err, photos) => {
            if (err) return res.status(500).json({ error: 'Database error.' });
            if (photos.length === 0) return res.status(404).json({ error: 'No photos found to process.' });

            // 1. THE FIX: Immediately respond to React so the browser doesn't timeout!
            res.status(202).json({
                message: 'AI Processing started in the background!',
                totalToProcess: photos.length
            });

            // 2. Start the heavy lifting in the background
            console.log(`🤖 BACKGROUND WORKER STARTED: Analyzing ${photos.length} photos for Event #${eventId}...`);

            for (const photo of photos) {
                try {
                    const driveResponse = await drive.files.get(
                        { fileId: photo.drive_file_id, alt: 'media' },
                        { responseType: 'arraybuffer' }
                    );
                    const originalBuffer = Buffer.from(driveResponse.data, 'binary');

                    const compressedBuffer = await sharp(originalBuffer)
                        .resize({ width: 1920, withoutEnlargement: true })
                        .jpeg({ quality: 80 })
                        .toBuffer();

                    const searchCommand = new SearchFacesByImageCommand({
                        CollectionId: COLLECTION_ID,
                        Image: { Bytes: compressedBuffer },
                        FaceMatchThreshold: 85,
                        MaxFaces: 10
                    });

                    const awsResult = await rekognitionClient.send(searchCommand);

                    if (awsResult.FaceMatches && awsResult.FaceMatches.length > 0) {
                        for (const match of awsResult.FaceMatches) {
                            const matchedFaceId = match.Face.FaceId;

                            // PRO FIX: Use await so the database doesn't choke!
                            const [guestResult] = await db.promise().query('SELECT id FROM guests WHERE face_id = ?', [matchedFaceId]);

                            if (guestResult && guestResult.length > 0) {
                                const guestId = guestResult[0].id;
                                await db.promise().query('INSERT IGNORE INTO photo_matches (photo_id, guest_id) VALUES (?, ?)', [photo.id, guestId]);
                            }
                        }
                    }
                    await db.promise().query('UPDATE photos SET is_processed = TRUE WHERE id = ?', [photo.id]);
                } catch (photoErr) {
                    console.error(`⚠️ Skipped Photo #${photo.id} - ${photoErr.message}`);
                }

                // 3. EVENT LOOP YIELD: Force Node.js to take a 200ms break.
                // This allows the server to answer WhatsApp messages and other HTTP requests
                // so the CPU doesn't freeze!
                await new Promise(resolve => setTimeout(resolve, 600));
            }

            console.log(`✅ BACKGROUND WORKER FINISHED: Event #${eventId} analysis complete.`);
        });
    } catch (error) {
        // Only trigger this if the initial database query fails
        if (!res.headersSent) res.status(500).json({ error: 'Failed to initialize AI matching.' });
    }
});

// --- NEW: THE LIVE EVENT ENGINE (Smart Polling) ---
// --- IN-MEMORY CACHE FOR API THROTTLING ---
const lastSyncTimes = {};

// --- THE LIVE EVENT ENGINE (Smart Polling & Throttled) ---
app.post('/api/events/:id/live-sync', verifyToken, async (req, res) => {
    const eventId = req.params.id;
    const studioId = req.studio.id; // SECURE!

    // 1. THE THROTTLE: Prevent Google API bans by enforcing a 45-second cooldown per event
    const now = Date.now();
    const lastSync = lastSyncTimes[eventId] || 0;

    if (now - lastSync < 45000) {
        // It hasn't been 45 seconds yet! Protect the Google API.
        return res.status(200).json({
            message: 'Cooldown active. Waiting before checking Google Drive again...',
            processed: 0
        });
    }

    // Update the timestamp so the cooldown resets
    lastSyncTimes[eventId] = now;

    try {
        // 2. Get Event Limits & Folder ID
        const [eventData] = await db.promise().query('SELECT drive_folder_id, photo_count, photo_limit FROM events WHERE id = ?', [eventId]);
        if (eventData.length === 0 || !eventData[0].drive_folder_id) return res.status(400).json({ error: 'No folder linked.' });

        const { drive_folder_id, photo_limit, photo_count } = eventData[0];

        // 3. See what photos we ALREADY have in the database
        const [dbPhotos] = await db.promise().query('SELECT drive_file_id FROM photos WHERE event_id = ?', [eventId]);
        const existingPhotoIds = dbPhotos.map(p => p.drive_file_id);

        // 4. Get ALL photos currently in Google Drive
        const driveResponse = await drive.files.list({
            q: `'${drive_folder_id}' in parents and mimeType contains 'image/' and trashed = false`,
            fields: 'files(id, name, webViewLink)',
            pageSize: 1000
        });

        const driveFiles = driveResponse.data.files || [];

        // 5. Filter out the ones we already processed!
        const newFiles = driveFiles.filter(file => !existingPhotoIds.includes(file.id));

        if (newFiles.length === 0) {
            return res.status(200).json({ message: 'Listening... No new photos yet.', processed: 0 });
        }

        // 6. FUP Limit Check before processing new photos
        if ((photo_count + newFiles.length) > photo_limit) {
            return res.status(403).json({ error: 'FUP Limit Hit! Pausing live sync. Please apply another credit.' });
        }

        console.log(`\n⚡ LIVE ENGINE TRIGGERED: Found ${newFiles.length} new photos! Processing...`);
        let matchesFound = 0;

        // 7. Process ONLY the new photos through the AWS Matchmaker
        for (const file of newFiles) {
            try {
                // A. Save to Database first
                const [insertResult] = await db.promise().query(
                    'INSERT INTO photos (event_id, drive_file_id, drive_url) VALUES (?, ?, ?)',
                    [eventId, file.id, file.webViewLink]
                );
                const newPhotoId = insertResult.insertId;

                // B. Download & Compress
                const fileResponse = await drive.files.get({ fileId: file.id, alt: 'media' }, { responseType: 'arraybuffer' });
                const originalBuffer = Buffer.from(fileResponse.data, 'binary');
                const compressedBuffer = await sharp(originalBuffer).resize({ width: 1920, withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();

                // C. Scan with AWS AI
                const searchCommand = new SearchFacesByImageCommand({
                    CollectionId: COLLECTION_ID,
                    Image: { Bytes: compressedBuffer },
                    FaceMatchThreshold: 85,
                    MaxFaces: 10
                });

                const awsResult = await rekognitionClient.send(searchCommand);

                // D. Link Matches
                if (awsResult.FaceMatches && awsResult.FaceMatches.length > 0) {
                    for (const match of awsResult.FaceMatches) {
                        const matchedFaceId = match.Face.FaceId;
                        const [guestResult] = await db.promise().query('SELECT id FROM guests WHERE face_id = ?', [matchedFaceId]);

                        if (guestResult.length > 0) {
                            await db.promise().query('INSERT IGNORE INTO photo_matches (photo_id, guest_id) VALUES (?, ?)', [newPhotoId, guestResult[0].id]);
                            matchesFound++;
                        }
                    }
                }

                // EVENT LOOP YIELD: Don't freeze the server!
                await new Promise(resolve => setTimeout(resolve, 600));

            } catch (err) {
                console.error(`Live process failed for photo ${file.id}:`, err.message);
            }
        }

        // 8. Update the official photo count
        await db.promise().query('UPDATE events SET photo_count = photo_count + ? WHERE id = ?', [newFiles.length, eventId]);

        res.status(200).json({
            message: `Live Sync: Processed ${newFiles.length} new photos!`,
            processed: newFiles.length,
            matches: matchesFound
        });

    } catch (error) {
        console.error('Live Sync Error:', error);
        res.status(500).json({ error: 'Live engine encountered an error.' });
    }
});

// --- PUBLIC CLIENT GALLERY (ALL PHOTOS) ---
app.get('/api/public/events/:eventId/gallery', async (req, res) => {
    try {
        const { eventId } = req.params;

        // 1. Get Event and Studio Branding
        const [eventData] = await db.promise().query(
            `SELECT e.name AS event_name, s.studio_name, s.brand_color, s.watermark_text 
             FROM events e JOIN studios s ON e.studio_id = s.id 
             WHERE e.id = ?`,
            [eventId]
        );

        if (eventData.length === 0) return res.status(404).json({ error: 'Event not found' });

        // 2. Get All Photos for this event
        const [photos] = await db.promise().query(
            'SELECT id, drive_url AS url FROM photos WHERE event_id = ? ORDER BY id DESC',
            [eventId]
        );

        res.status(200).json({
            studioName: eventData[0].studio_name,
            eventName: eventData[0].event_name,
            brandColor: eventData[0].brand_color,
            watermarkText: eventData[0].watermark_text,
            photos: photos
        });
    } catch (error) {
        console.error("Client Gallery Error:", error);
        res.status(500).json({ error: 'Failed to load client gallery.' });
    }
});
// Get Personalized Gallery for a Guest (WITH BRANDING & NAME)
app.get('/api/gallery/:eventId/:phone', async (req, res) => {
    const { eventId, phone } = req.params;

    try {
        // 1. First, fetch the Guest's Name
        const [guestData] = await db.promise().query(
            'SELECT guest_name FROM guests WHERE event_id = ? AND whatsapp_number = ?',
            [eventId, phone]
        );

        const guestName = guestData.length > 0 ? guestData[0].guest_name : 'Guest';

        // 2. Then, fetch their Photos and the Studio Branding
        const sql = `
            SELECT DISTINCT 
                p.id, p.drive_url AS url,
                e.name AS event_name, 
                s.studio_name, s.brand_color, s.watermark_text
            FROM photos p
            JOIN photo_matches pm ON p.id = pm.photo_id
            JOIN guests g ON pm.guest_id = g.id
            JOIN events e ON p.event_id = e.id
            JOIN studios s ON e.studio_id = s.id
            WHERE g.whatsapp_number = ? AND p.event_id = ?
        `;



        const [results] = await db.promise().query(sql, [phone, eventId]);

        if (results.length === 0) {
            // Empty state fallback
            const [fallback] = await db.promise().query(
                'SELECT s.studio_name, s.brand_color, s.watermark_text, e.name AS event_name FROM events e JOIN studios s ON e.studio_id = s.id WHERE e.id = ?',
                [eventId]
            );
            return res.json({
                studioName: fallback[0].studio_name,
                eventName: fallback[0].event_name,
                brandColor: fallback[0].brand_color,
                watermarkText: fallback[0].watermark_text, // <-- Fetching Watermark
                guestName: guestName,
                photos: []
            });
        }

        // --- THE CRITICAL FIX: Send the data if photos ARE found! ---
        return res.json({
            studioName: results[0].studio_name,
            eventName: results[0].event_name,
            brandColor: results[0].brand_color,
            watermarkText: results[0].watermark_text, // <-- Fetching Watermark
            guestName: guestName,
            photos: results
        });

    } catch (error) {
        console.error("Gallery Fetch Error:", error);
        res.status(500).json({ error: 'Failed to load gallery.' });
    }
});
app.get('/api/init-aws', async (req, res) => {
    try {
        const command = new CreateCollectionCommand({ CollectionId: COLLECTION_ID });
        const response = await rekognitionClient.send(command);
        res.status(200).json({ message: "AWS Collection Created Successfully!", response });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});


// ==========================================
// 👑 ADMIN DASHBOARD ROUTES
// ==========================================

// 1. Get All Studios (CRM)
app.get('/api/admin/studios', verifyAdmin, async (req, res) => {
    try {
        const [studios] = await db.promise().query(
            'SELECT id, studio_name, email, whatsapp_number, event_credits, created_at FROM studios ORDER BY created_at DESC'
        );
        res.status(200).json(studios);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch studios.' });
    }
});

// 2. Get All Credit Packs (Even inactive ones)
app.get('/api/admin/packs', verifyAdmin, async (req, res) => {
    try {
        const [packs] = await db.promise().query('SELECT * FROM credit_packs ORDER BY price_in_inr ASC');
        res.status(200).json(packs);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch credit packs.' });
    }
});

// 3. Get All Coupons
// 3. Get All Coupons
app.get('/api/admin/coupons', verifyAdmin, async (req, res) => {
    try {
        const [coupons] = await db.promise().query(
            `SELECT c.*, s.studio_name AS allowed_studio_name, p.name AS allowed_pack_name
             FROM coupons c 
             LEFT JOIN studios s ON c.allowed_studio_id = s.id 
             LEFT JOIN credit_packs p ON c.allowed_pack_id = p.id
             ORDER BY c.created_at DESC`
        );
        res.status(200).json(coupons);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch coupons.' });
    }
});

// 4. Gift Credits to a Studio
app.post('/api/admin/studios/:id/gift', verifyAdmin, async (req, res) => {
    const studioId = req.params.id;
    const { amount, reason } = req.body;

    try {
        await db.promise().query('UPDATE studios SET event_credits = event_credits + ? WHERE id = ?', [amount, studioId]);
        await db.promise().query(
            'INSERT INTO credit_transactions (studio_id, amount, transaction_type, description) VALUES (?, ?, ?, ?)',
            [studioId, amount, 'GIFT', `Admin Gift: ${reason}`]
        );
        res.status(200).json({ message: `Successfully gifted ${amount} credits!` });
    } catch (err) {
        res.status(500).json({ error: 'Failed to gift credits.' });
    }
});

// 5. Create or Edit a Credit Pack
app.post('/api/admin/packs', verifyAdmin, async (req, res) => {
    const { id, name, credits, price_in_inr, badge_text, is_active } = req.body;
    try {
        if (id) {
            await db.promise().query(
                'UPDATE credit_packs SET name=?, credits=?, price_in_inr=?, badge_text=?, is_active=? WHERE id=?',
                [name, credits, price_in_inr, badge_text || null, is_active, id]
            );
        } else {
            await db.promise().query(
                'INSERT INTO credit_packs (id, name, credits, price_in_inr, badge_text, is_active) VALUES (UUID(), ?, ?, ?, ?, ?)',
                [name, credits, price_in_inr, badge_text || null, is_active]
            );
        }
        res.status(200).json({ message: 'Package saved successfully!' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to save package.' });
    }
});

// 6. Create or Edit a Promo Code
app.post('/api/admin/coupons', verifyAdmin, async (req, res) => {
    const { id, code, discount_percent, max_uses, allowed_studio_id, allowed_pack_id, is_active } = req.body;

    // Clean up empty fields
    const limit = max_uses ? parseInt(max_uses) : null;
    const targetStudio = allowed_studio_id && allowed_studio_id.trim() !== '' ? allowed_studio_id : null;
    const targetPack = allowed_pack_id && allowed_pack_id.trim() !== '' ? allowed_pack_id : null;

    try {
        if (id) {
            await db.promise().query(
                'UPDATE coupons SET code=?, discount_percent=?, max_uses=?, allowed_studio_id=?, allowed_pack_id=?, is_active=? WHERE id=?',
                [code.toUpperCase(), discount_percent, limit, targetStudio, targetPack, is_active, id]
            );
        } else {
            await db.promise().query(
                'INSERT INTO coupons (id, code, discount_percent, max_uses, allowed_studio_id, allowed_pack_id, is_active) VALUES (UUID(), ?, ?, ?, ?, ?, ?)',
                [code.toUpperCase(), discount_percent, limit, targetStudio, targetPack, is_active]
            );
        }
        res.status(200).json({ message: 'Coupon saved successfully!' });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'That promo code already exists.' });
        res.status(500).json({ error: 'Failed to save coupon.' });
    }
});

// --- 4. START SERVER ---
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});