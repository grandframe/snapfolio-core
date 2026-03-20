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
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const cron = require('node-cron');
const archiver = require('archiver');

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




const COLLECTION_ID = "picfolio-guests";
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

// 1. THE STORAGE PROVIDER (Currently Local, easily swappable to S3)
const localStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        const eventId = req.params.id;
        // Create a unique folder for every event: /uploads/events/uuid/
        const dir = path.join(__dirname, 'uploads', 'events', eventId);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        cb(null, dir);
    },
    filename: (req, file, cb) => {
        // Generate a clean, secure file name
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({
    storage: localStorage,
    limits: { fileSize: 50 * 1024 * 1024 } // Hard limit: 50MB per single photo
});

// 2. EXPOSE THE FOLDER TO THE INTERNET
// This allows your React app to display the photos using standard URLs
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// GET Smart Storage Limits & Usage
app.get('/api/events/:id/storage', verifyToken, async (req, res) => {
    try {
        // 1. Fetch storage_limit_gb from the database
        const [eventRows] = await db.promise().query(
            'SELECT e.project_type, e.storage_limit_gb, s.tier, s.id as studio_id FROM events e JOIN studios s ON e.studio_id = s.id WHERE e.id = ?',
            [req.params.id]
        );

        if (eventRows.length === 0) return res.status(404).json({ error: 'Project not found' });
        const { project_type, storage_limit_gb, tier, studio_id } = eventRows[0];

        let usedBytes = 0;
        let limitBytes = 0;

        // 2. LOGIC FOR AI MATCHMAKING (Reads the Dynamic Limit!)
        if (project_type === 'ai_match') {
            // Converts the GB from the database into Bytes for the UI bar (Defaults to 30)
            limitBytes = (storage_limit_gb || 30) * 1024 * 1024 * 1024;

            const [usageRows] = await db.promise().query(
                'SELECT SUM(file_size) as total FROM photos WHERE event_id = ?',
                [req.params.id]
            );
            usedBytes = usageRows[0].total || 0;
        }

        // 3. LOGIC FOR CLIENT PROOFING (Global Subscription Limit)
        else if (project_type === 'proofing') {
            // Set limits based on Subscription Tier
            if (tier === 'vip') limitBytes = 250 * 1024 * 1024 * 1024; // 250GB for VIP
            else if (tier === 'pro') limitBytes = 100 * 1024 * 1024 * 1024; // 100GB for Pro
            else limitBytes = 0; // Starter tier gets 0GB (they shouldn't be here anyway!)

            // Calculate total storage used across ALL of this studio's Proofing galleries combined!
            const [usageRows] = await db.promise().query(
                `SELECT SUM(p.file_size) as total 
                 FROM photos p 
                 JOIN events e ON p.event_id = e.id 
                 WHERE e.studio_id = ? AND e.project_type = 'proofing'`,
                [studio_id]
            );
            usedBytes = usageRows[0].total || 0;
        }

        // Calculate the percentage to feed the UI progress bar
        const percentage = limitBytes > 0 ? Math.min(100, (usedBytes / limitBytes) * 100) : 100;

        res.json({
            usedBytes: Number(usedBytes),
            limitBytes: Number(limitBytes),
            percentage: Number(percentage.toFixed(1))
        });
    } catch (error) {
        console.error("Storage Calculation Error:", error);
        res.status(500).json({ error: 'Failed to calculate storage' });
    }
});
// --- STORAGE SHIELD HELPER ---
const getEventDirectorySize = async (dirPath) => {
    let size = 0;
    try {
        const files = await fs.promises.readdir(dirPath);
        for (const file of files) {
            const stats = await fs.promises.stat(path.join(dirPath, file));
            size += stats.size;
        }
    } catch (err) {
        // If the folder doesn't exist yet, it's 0 bytes
    }
    return size;
};

// --- UPLOAD TIME LOCK MIDDLEWARE ---
const enforceTimeLock = async (req, res, next) => {
    try {
        const [rows] = await db.promise().query('SELECT ai_started_at FROM events WHERE id = ?', [req.params.id]);
        const event = rows[0];

        if (event && event.ai_started_at) {
            const startedAt = new Date(event.ai_started_at).getTime();
            const now = Date.now();
            const hoursPassed = (now - startedAt) / (1000 * 60 * 60);

            if (hoursPassed >= 24) {
                return res.status(403).json({
                    error: 'Uploads are locked. This event is in full delivery mode.'
                });
            }
        }
        next();
    } catch (err) {
        res.status(500).json({ error: 'Server error checking event lock status.' });
    }
};
// --- THE UPLOAD ENDPOINT (ASYNCHRONOUS BACKGROUND PROCESSING) ---
app.post('/api/events/:id/upload', verifyToken, enforceTimeLock, upload.array('photos', 500), async (req, res) => {
    // --- ADD THIS BLOCK AT THE START OF YOUR UPLOAD ROUTE ---
    // Verify Storage Limits before uploading
    const [eventCheck] = await db.promise().query(
        'SELECT e.project_type, e.storage_limit_gb, s.tier, s.id as studio_id FROM events e JOIN studios s ON e.studio_id = s.id WHERE e.id = ?',
        [req.params.id]
    );
    const { project_type, storage_limit_gb, tier, studio_id } = eventCheck[0];

    let limitBytes = 0;
    let currentUsage = 0;

    if (project_type === 'ai_match') {
        // Now checks the specific event's upgraded capacity!
        limitBytes = (storage_limit_gb || 30) * 1024 * 1024 * 1024;
        const [usage] = await db.promise().query('SELECT SUM(file_size) as total FROM photos WHERE event_id = ?', [req.params.id]);
        currentUsage = usage[0].total || 0;
    } else {
        if (tier === 'vip') limitBytes = 250 * 1024 * 1024 * 1024;
        else if (tier === 'pro') limitBytes = 100 * 1024 * 1024 * 1024;

        const [usage] = await db.promise().query(
            `SELECT SUM(p.file_size) as total FROM photos p JOIN events e ON p.event_id = e.id WHERE e.studio_id = ? AND e.project_type = 'proofing'`,
            [studio_id]
        );
        currentUsage = usage[0].total || 0;
    }

    if (currentUsage >= limitBytes) {
        return res.status(403).json({ error: 'Storage limit reached. Please upgrade your plan or delete older projects.' });
    }
    // --- END ADDITION ---
    const eventId = req.params.id;
    const files = req.files;

    if (!files || files.length === 0) {
        return res.status(400).json({ error: 'No files uploaded.' });
    }

    // 1. INSTANT RESPONSE: Tell the frontend the network transfer is done!
    res.json({
        message: `Upload complete! Processing ${files.length} photos in the background...`,
        count: files.length
    });

    // 2. BACKGROUND WORKER: Run the heavy CPU tasks without making the user wait
    const baseUrl = `${req.protocol}://${req.get('host')}`;

    // We do NOT use 'await' here. This tells Node.js to run this function in the background.
    setImmediate(async () => {
        try {
            console.log(`[BACKGROUND] Starting thumbnail generation for ${files.length} photos...`);

            for (const file of files) {
                const webFilename = `web-${file.filename}.webp`;
                const webPath = path.join(file.destination, webFilename);

                // 1. Fix the Orientation & Generate Thumbnail
                await sharp(file.path)
                    .rotate() // <-- THE CRITICAL FIX: This reads EXIF orientation and rotates the image!
                    .resize({ width: 800, withoutEnlargement: true })
                    .webp({ quality: 80 })
                    .toFile(webPath);

                // 2. Fix the Original File (Optional but Recommended)
                // If you want the 'View Full' high-res version to also be correctly oriented:
                const tempOriginalPath = `${file.path}_temp`;
                await sharp(file.path)
                    .rotate()
                    .toFile(tempOriginalPath);

                // Replace the unrotated original with the fixed version
                fs.renameSync(tempOriginalPath, file.path);

                const fileUrl = `${baseUrl}/uploads/events/${eventId}/${file.filename}`;

                // Save to database WITH original filename AND file size!
                await db.promise().query(
                    `INSERT INTO photos (event_id, drive_file_id, drive_url, original_filename, is_processed, file_size) VALUES (?, ?, ?, ?, 0, ?)`,
                    [eventId, file.filename, fileUrl, file.originalname, file.size]
                );
            }

            // Update the total photo count only after they are all in the database
            await db.promise().query('UPDATE events SET photo_count = photo_count + ? WHERE id = ?', [files.length, eventId]);
            console.log(`[BACKGROUND] Successfully processed all photos for event ${eventId}!`);

        } catch (error) {
            console.error("[BACKGROUND] Error processing photos:", error);
        }
    });
});

// --- FETCH EVENT PHOTOS (PAGINATED & WEB-OPTIMIZED) ---
app.get('/api/events/:id/photos', verifyToken, async (req, res) => {
    try {
        const eventId = req.params.id;
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 50;
        const offset = (page - 1) * limit;

        const [photos] = await db.promise().query(
            // ADDED: original_filename, is_proof_selected
            'SELECT id, drive_file_id, drive_url, original_filename, is_proof_selected FROM photos WHERE event_id = ? ORDER BY id DESC LIMIT ? OFFSET ?',
            [eventId, limit, offset]
        );

        // Dynamically calculate the thumbnail URL without needing a database column!
        const optimizedPhotos = photos.map(photo => ({
            ...photo,
            web_url: `${process.env.VITE_API_URL || 'http://localhost:5000'}/uploads/events/${eventId}/web-${photo.drive_file_id}.webp`
        }));

        const [totalCountRow] = await db.promise().query('SELECT COUNT(*) as count FROM photos WHERE event_id = ?', [eventId]);
        const totalPhotos = totalCountRow[0].count;
        const hasMore = (offset + photos.length) < totalPhotos;

        res.json({ photos: optimizedPhotos, hasMore: hasMore, total: totalPhotos });
    } catch (error) {
        console.error("Fetch photos error:", error);
        res.status(500).json({ error: 'Failed to fetch photos' });
    }
});

// --- DELETE SELECTED PHOTOS ---
app.post('/api/events/:id/photos/delete', verifyToken, async (req, res) => {
    const { photoIds } = req.body;
    if (!photoIds || !photoIds.length) return res.status(400).json({ error: 'No photos selected' });

    try {
        // 1. Get the filenames so we can delete them from the hard drive
        const [photos] = await db.promise().query(
            'SELECT drive_file_id FROM photos WHERE id IN (?) AND event_id = ?',
            [photoIds, req.params.id]
        );

        // 2. Delete from Hostinger hard drive (Original AND Thumbnail)
        for (const photo of photos) {
            // Delete Original High-Res File
            const originalPath = path.join(__dirname, 'uploads', 'events', req.params.id, photo.drive_file_id);
            if (fs.existsSync(originalPath)) fs.unlinkSync(originalPath);

            // Delete Lightweight WebP Thumbnail
            const thumbnailPath = path.join(__dirname, 'uploads', 'events', req.params.id, `web-${photo.drive_file_id}.webp`);
            if (fs.existsSync(thumbnailPath)) fs.unlinkSync(thumbnailPath);
        }

        // 3. Delete from Database
        await db.promise().query('DELETE FROM photos WHERE id IN (?)', [photoIds]);

        // 4. Update the Event's photo count
        await db.promise().query(
            'UPDATE events SET photo_count = GREATEST(0, photo_count - ?) WHERE id = ?',
            [photoIds.length, req.params.id]
        );

        res.json({ message: `Successfully deleted ${photoIds.length} photos.` });
    } catch (error) {
        console.error("Delete error:", error);
        res.status(500).json({ error: 'Failed to delete photos' });
    }
});
// --- 2. PICFOLIO SAAS ROUTES ---

// Create a New Event or Proofing Project
app.post('/api/events', verifyToken, async (req, res) => {
    const { name, date, project_type } = req.body;
    const studioId = req.studio.id;
    const type = project_type || 'ai_match'; // Default for safety

    if (!name || !date) return res.status(400).json({ error: 'Please provide both a project name and a date.' });

    try {
        // 1. Fetch Studio Data (to check credits and tier)
        const [studioData] = await db.promise().query('SELECT event_credits, tier FROM studios WHERE id = ?', [studioId]);
        const studio = studioData[0];

        // 2. Logic for AI Matchmaking Events (Costs 1 Credit)
        if (type === 'ai_match') {
            if (studio.event_credits < 1) {
                return res.status(403).json({ error: 'Insufficient credits. Please top up your wallet.' });
            }

            // Deduct the credit!
            await db.promise().query('UPDATE studios SET event_credits = event_credits - 1 WHERE id = ?', [studioId]);
            await db.promise().query(
                'INSERT INTO credit_transactions (studio_id, amount, transaction_type, description) VALUES (?, ?, ?, ?)',
                [studioId, -1, 'EVENT_CREATION', `Created AI Event: ${name}`]
            );
        }

        // 3. Logic for Client Proofing Galleries (Requires Subscription)
        else if (type === 'proofing') {
            // Block access if they are on the free 'starter' tier
            if (studio.tier === 'starter') {
                return res.status(403).json({ error: 'Premium feature. Proofing requires a Studio Pro or Agency VIP subscription.' });
            }
            // Notice: We do NOT deduct an event credit here!
        }

        // 4. Generate IDs and Save to Database
        const eventId = crypto.randomUUID();
        const eventCode = Math.floor(100000 + Math.random() * 900000).toString();

        await db.promise().query(
            'INSERT INTO events (id, studio_id, name, event_code, event_date, photo_limit, photo_count, project_type) VALUES (?, ?, ?, ?, ?, 1000, 0, ?)',
            [eventId, studioId, name, eventCode, date, type]
        );

        res.status(201).json({ message: 'Project created successfully!', eventId: eventId });
    } catch (error) {
        console.error('Create Project Error:', error);
        res.status(500).json({ error: 'Failed to create project.' });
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
        // NEW: Added a subquery to count live selections!
        const sql = `
            SELECT id, event_code, name, photo_count, ai_started_at, proofing_status, proofing_notes, project_type,
            (SELECT COUNT(*) FROM photos WHERE event_id = events.id AND is_proof_selected = 1) AS selected_count
            FROM events WHERE id = ?
        `;
        const [results] = await db.promise().query(sql, [req.params.id]);

        if (results.length === 0) return res.status(404).json({ error: 'Event not found.' });
        res.status(200).json(results[0]);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch event details.' });
    }
});
// ==========================================
// 📸 CLIENT PROOFING API ROUTES
// ==========================================

// 1. Get the Proofing Gallery (For the Client)
// 1. Get the Proofing Gallery (For the Client)
app.get('/api/proofing/:id', async (req, res) => {
    try {
        const [eventRows] = await db.promise().query(
            `SELECT e.id, e.name, e.proofing_status, e.proofing_notes, 
                    s.studio_name, s.brand_color, s.watermark_text, s.tier 
             FROM events e 
             JOIN studios s ON e.studio_id = s.id 
             WHERE e.id = ?`,
            [req.params.id]
        );

        if (eventRows.length === 0) return res.status(404).json({ error: 'Event not found' });

        const event = eventRows[0];

        // SECURITY CHECK 1: Is the Subscription Expired?
        if (event.tier === 'starter') {
            return res.status(403).json({ error: 'This gallery is temporarily unavailable.' });
        }

        // SECURITY CHECK 2: Has the photographer disabled it?
        if (event.proofing_status === 'disabled' || !event.proofing_status) {
            return res.status(403).json({ error: 'Proofing is not enabled for this event.' });
        }

        // Fetch all photos and their selection status
        const [photos] = await db.promise().query(
            'SELECT id, drive_url, is_proof_selected FROM photos WHERE event_id = ?',
            [req.params.id]
        );

        res.json({ event, photos });
    } catch (error) {
        console.error("Proofing Fetch Error:", error);
        res.status(500).json({ error: 'Failed to load proofing gallery' });
    }
});

// 2. Toggle a Photo Selection (Heart Click)
app.post('/api/proofing/:id/toggle', async (req, res) => {
    const { photoId } = req.body;
    try {
        // Security check: Is the gallery locked?
        const [eventRows] = await db.promise().query('SELECT proofing_status FROM events WHERE id = ?', [req.params.id]);
        if (eventRows[0].proofing_status === 'submitted') {
            return res.status(403).json({ error: 'Selection is locked. You must request an unlock.' });
        }

        // Toggle the boolean value (from true to false, or false to true)
        await db.promise().query(
            'UPDATE photos SET is_proof_selected = NOT is_proof_selected WHERE id = ? AND event_id = ?',
            [photoId, req.params.id]
        );
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed to toggle selection' });
    }
});

// 3. Submit Final Selection
app.post('/api/proofing/:id/submit', async (req, res) => {
    try {
        await db.promise().query(
            "UPDATE events SET proofing_status = 'submitted' WHERE id = ?",
            [req.params.id]
        );
        res.json({ success: true, message: 'Selection submitted successfully!' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to submit selection' });
    }
});

// 4. Client Requests an Unlock (Changed their mind)
app.post('/api/proofing/:id/unlock', async (req, res) => {
    const { reason } = req.body;
    try {
        await db.promise().query(
            "UPDATE events SET proofing_status = 'unlock_requested', proofing_notes = ? WHERE id = ?",
            [reason, req.params.id]
        );
        res.json({ success: true, message: 'Unlock request sent to the photographer.' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to request unlock' });
    }
});

// 5. Photographer Exports the Selected Lightroom Filenames
// 5. Photographer Exports the Selected Lightroom Filenames
app.get('/api/events/:id/export-selections', verifyToken, async (req, res) => {
    try {
        // Fetch the original camera filenames from the database!
        const [photos] = await db.promise().query(
            'SELECT original_filename, drive_file_id FROM photos WHERE event_id = ? AND is_proof_selected = true',
            [req.params.id]
        );

        if (photos.length === 0) return res.json({ filenames: '', count: 0 });

        // Prefer the original camera filename. If for some reason it's missing (e.g. old uploads), fallback to the drive ID.
        const filenames = photos.map(p => {
            let cleanName = p.original_filename || p.drive_file_id;
            // Optional: If you want to strip off the extension for Lightroom matching (e.g., 'DSC001' instead of 'DSC001.JPG')
            // cleanName = cleanName.split('.')[0]; 
            return cleanName;
        }).filter(Boolean);

        // Join them with commas for easy pasting into Adobe Lightroom!
        const lightroomString = filenames.join(', ');
        res.json({ filenames: lightroomString, count: filenames.length });
    } catch (error) {
        console.error("Export Error:", error);
        res.status(500).json({ error: 'Failed to export filenames' });
    }
});

// 6. Download ZIP Archive of Selected Photos
app.get('/api/events/:id/download-zip', verifyToken, async (req, res) => {
    const archiver = require('archiver');
    const archive = archiver('zip', { zlib: { level: 5 } }); // Level 5 is a good mix of speed & compression
    try {
        // Fetch the selected photos from the database
        const [photos] = await db.promise().query(
            'SELECT drive_url, original_filename FROM photos WHERE event_id = ? AND is_proof_selected = true',
            [req.params.id]
        );

        if (photos.length === 0) return res.status(404).json({ error: 'No photos selected' });

        // Initialize Archiver


        // Tell the browser to expect a ZIP file download
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename=Selected_Photos_${req.params.id}.zip`);

        archive.on('error', (err) => { throw err; });
        archive.pipe(res); // Stream the zip directly to the user

        // Loop through the selected photos and add them to the zip
        for (const photo of photos) {
            let filename = photo.original_filename || `photo_${Date.now()}.jpg`;
            if (!filename.includes('.')) filename += '.jpg'; // Ensure it has an extension

            const fileUrl = photo.drive_url;
            if (!fileUrl) continue;

            try {
                // If the file is stored locally on your Hostinger server
                if (fileUrl.includes('/uploads/events/')) {
                    const relativePath = fileUrl.split('/uploads/')[1];
                    const localPath = path.join(__dirname, 'uploads', relativePath);
                    if (fs.existsSync(localPath)) {
                        archive.file(localPath, { name: filename });
                        continue;
                    }
                }

                // If the file is on Google Drive (or external), fetch it and add it
                const response = await axios({ method: 'GET', url: fileUrl, responseType: 'stream' });
                archive.append(response.data, { name: filename });

            } catch (err) {
                console.error(`Could not zip file ${filename}:`, err.message);
            }
        }

        await archive.finalize(); // Complete the zip file

    } catch (error) {
        console.error("ZIP Generation Error:", error);
        if (!res.headersSent) res.status(500).json({ error: 'Failed to generate ZIP file' });
    }
});
// 7. Photographer Enables or Re-opens Proofing
app.post('/api/events/:id/proofing/enable', verifyToken, async (req, res) => {
    try {
        await db.promise().query(
            "UPDATE events SET proofing_status = 'open', proofing_notes = NULL WHERE id = ?",
            [req.params.id]
        );
        res.json({ success: true, message: 'Proofing enabled! Event is now open.' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to enable proofing' });
    }
});
// 8. Photographer Disables Proofing & Revokes Access
app.post('/api/events/:id/proofing/disable', verifyToken, async (req, res) => {
    try {
        await db.promise().query(
            "UPDATE events SET proofing_status = 'disabled', proofing_notes = NULL WHERE id = ?",
            [req.params.id]
        );
        res.json({ success: true, message: 'Proofing has been disabled.' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to disable proofing' });
    }
});

// 9. Photographer Denies an Unlock Request
app.post('/api/events/:id/proofing/deny', verifyToken, async (req, res) => {
    try {
        await db.promise().query(
            "UPDATE events SET proofing_status = 'submitted', proofing_notes = 'Request denied by studio' WHERE id = ?",
            [req.params.id]
        );
        res.json({ success: true, message: 'Unlock request denied.' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to deny request' });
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

        const values = allFiles.map(file => [eventId, file.id, file.webViewLink, file.name]);

        // Clear old photos and insert the new batch
        await db.promise().query('DELETE FROM photos WHERE event_id = ?', [eventId]);
        const [insertResult] = await db.promise().query(
            'INSERT INTO photos (event_id, drive_file_id, drive_url, original_filename) VALUES ?',
            [values]
        );

        await db.promise().query('UPDATE events SET photo_count = ? WHERE id = ?', [insertResult.affectedRows, eventId]);

        res.status(200).json({ message: 'Sync complete!', count: insertResult.affectedRows });
    } catch (error) {
        console.error('Sync Error:', error);
        res.status(500).json({ error: 'Drive sync failed.' });
    }
});

// Upgrade Event Storage Capacity (+30GB, Costs 1 Credit)
app.post('/api/events/:id/upgrade', verifyToken, async (req, res) => {
    const eventId = req.params.id;
    const studioId = req.studio.id;

    try {
        const [studioData] = await db.promise().query('SELECT event_credits FROM studios WHERE id = ?', [studioId]);
        if (studioData[0].event_credits < 1) return res.status(403).json({ error: 'Insufficient credits to upgrade.' });

        await db.promise().query('UPDATE studios SET event_credits = event_credits - 1 WHERE id = ?', [studioId]);

        // Add 30 GB to the event's specific storage limit!
        await db.promise().query('UPDATE events SET storage_limit_gb = storage_limit_gb + 30 WHERE id = ?', [eventId]);

        await db.promise().query(
            'INSERT INTO credit_transactions (studio_id, amount, transaction_type, description) VALUES (?, ?, ?, ?)',
            [studioId, -1, 'LIMIT_UPGRADE', `Added 30GB storage capacity to Event #${eventId}`]
        );

        res.status(200).json({ message: 'Storage capacity increased by 30GB!' });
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
            'SELECT id, studio_name, email, whatsapp_number, brand_color, watermark_text, event_credits, password_hash, role, tier, subscription_expires_at FROM studios WHERE email = ?',
            [email]
        );
        if (studios.length === 0) return res.status(401).json({ error: 'Invalid email or password.' });


        const studio = studios[0];

        const isMatch = await bcrypt.compare(password, studio.password_hash);
        if (!isMatch) return res.status(401).json({ error: 'Invalid email or password.' });
        // --- NEW: DYNAMIC SUBSCRIPTION EXPIRATION CHECK ---
        if (studio.tier !== 'starter' && studio.subscription_expires_at && new Date(studio.subscription_expires_at) < new Date()) {
            console.log(`[AUTH] Studio ${studio.email} subscription expired. Demoting to Starter.`);
            studio.tier = 'starter';
            studio.subscription_expires_at = null;
            await db.promise().query("UPDATE studios SET tier = 'starter', subscription_expires_at = NULL WHERE id = ?", [studio.id]);
        }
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
            secure: process.env.SMTP_PORT == 465,
            auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
            tls: {
                rejectUnauthorized: false
            }
        });

        await transporter.sendMail({
            from: `"Picfolio Support" <${process.env.SMTP_USER}>`,
            to: email,
            subject: 'Password Reset Request',
            html: `
                <h3>Hello from Picfolio!</h3>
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
        const [studioData] = await db.promise().query('SELECT event_credits, tier, subscription_expires_at FROM studios WHERE id = ?', [secureStudioId]);
        if (studioData.length === 0) return res.status(404).json({ error: 'Studio not found.' });

        const [transactions] = await db.promise().query(
            'SELECT amount, transaction_type, description, created_at FROM credit_transactions WHERE studio_id = ? ORDER BY created_at DESC',
            [secureStudioId]
        );

        res.status(200).json({
            credits: studioData[0].event_credits,
            tier: studioData[0].tier,
            expiresAt: studioData[0].subscription_expires_at, // <-- NEW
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
// Get active subscription plans for the Wallet page
app.get('/api/store/subscriptions', verifyToken, async (req, res) => {
    try {
        const [plans] = await db.promise().query(
            'SELECT * FROM subscription_plans WHERE is_active = TRUE ORDER BY price_in_inr ASC'
        );
        res.status(200).json(plans);
    } catch (err) {
        res.status(500).json({ error: 'Failed to load subscription plans.' });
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
// 1. Create the Order (SECURE HYBRID STOREFRONT ENGINE)
app.post('/api/studios/create-order', verifyToken, async (req, res) => {
    const { packId, planId, couponCode } = req.body;
    const secureStudioId = req.studio.id;

    try {
        const [studioData] = await db.promise().query('SELECT tier FROM studios WHERE id = ?', [secureStudioId]);
        const tier = studioData[0].tier;

        let finalPriceInINR = 0;
        let itemName = "";
        let isSubscription = false;

        // --- PATH A: BUYING A CREDIT PACK ---
        if (packId) {
            const [packs] = await db.promise().query('SELECT * FROM credit_packs WHERE id = ? AND is_active = TRUE', [packId]);
            if (packs.length === 0) return res.status(400).json({ error: 'Invalid credit pack.' });

            itemName = packs[0].name;
            finalPriceInINR = packs[0].price_in_inr;

            // VIP Pricing Logic
            if (tier === 'vip' && packs[0].vip_price_in_inr !== null) {
                finalPriceInINR = packs[0].vip_price_in_inr;
            }

            // Coupon Logic (Only applying to Credit Packs for V1)
            if (couponCode) {
                const [coupons] = await db.promise().query('SELECT * FROM coupons WHERE code = ? AND is_active = TRUE', [couponCode]);
                if (coupons.length > 0) {
                    const coupon = coupons[0];
                    if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) return res.status(400).json({ error: 'Coupon expired.' });
                    if (coupon.max_uses !== null && coupon.current_uses >= coupon.max_uses) return res.status(400).json({ error: 'Usage limit reached.' });
                    if (coupon.allowed_studio_id !== null && coupon.allowed_studio_id !== secureStudioId) return res.status(403).json({ error: 'Not valid for your account.' });
                    if (coupon.allowed_pack_id !== null && coupon.allowed_pack_id !== packId) return res.status(403).json({ error: 'Not valid for this package.' });

                    const discountApplied = (finalPriceInINR * coupon.discount_percent) / 100;
                    finalPriceInINR = Math.max(0, finalPriceInINR - discountApplied);
                }
            }
        }
        // --- PATH B: BUYING A SUBSCRIPTION PLAN ---
        else if (planId) {
            isSubscription = true;
            const [plans] = await db.promise().query('SELECT * FROM subscription_plans WHERE id = ? AND is_active = TRUE', [planId]);
            if (plans.length === 0) return res.status(400).json({ error: 'Invalid subscription plan.' });

            itemName = plans[0].name;
            finalPriceInINR = plans[0].price_in_inr;
        } else {
            return res.status(400).json({ error: 'No item selected.' });
        }

        // Create Razorpay Order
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
            // SECURE PAYLOAD: Tell Razorpay exactly what we are buying so the verify route knows!
            notes: { packId: packId || '', planId: planId || '', couponCode: couponCode || '' }
        };
        const order = await instance.orders.create(options);

        res.json({
            ...order,
            finalPrice: finalPriceInINR,
            itemName: itemName
        });

    } catch (error) {
        console.error("Secure Order Error:", error);
        res.status(500).json({ error: 'Failed to process cart.' });
    }
});

// 2. Verify the Payment (SECURE HYBRID ENGINE + FINANCIAL TRACKING)
// 2. Verify the Payment (SECURE HYBRID ENGINE + FINANCIAL TRACKING + RECEIPTS)
app.post('/api/studios/verify-payment', verifyToken, async (req, res) => {
    const secureStudioId = req.studio.id;

    try {
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

        // 1. Verify Signature
        const sign = razorpay_order_id + "|" + razorpay_payment_id;
        const expectedSign = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET).update(sign.toString()).digest("hex");

        if (razorpay_signature !== expectedSign) return res.status(400).json({ error: "Invalid payment signature!" });

        // 2. Fetch True Order Data
        const instance = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
        const razorpayOrder = await instance.orders.fetch(razorpay_order_id);

        const { packId, planId, couponCode } = razorpayOrder.notes;
        const amountPaidInINR = razorpayOrder.amount / 100;

        let itemName = "Picfolio Purchase";
        let responsePayload = {};

        // --- PATH A: FULFILL CREDIT PACK ---
        if (packId) {
            const [packs] = await db.promise().query('SELECT credits, name FROM credit_packs WHERE id = ?', [packId]);
            if (packs.length === 0) return res.status(400).json({ error: 'Pack not found.' });

            itemName = packs[0].name;

            await db.promise().query('UPDATE studios SET event_credits = event_credits + ? WHERE id = ?', [packs[0].credits, secureStudioId]);

            await db.promise().query(
                'INSERT INTO credit_transactions (studio_id, amount, transaction_type, description, amount_inr) VALUES (?, ?, ?, ?, ?)',
                [secureStudioId, packs[0].credits, 'PURCHASE', `Purchased [${itemName}] (ID: ${razorpay_payment_id})`, amountPaidInINR]
            );

            if (couponCode) await db.promise().query('UPDATE coupons SET current_uses = current_uses + 1 WHERE code = ?', [couponCode]);

            responsePayload = { message: "Credits added successfully!", creditsAdded: packs[0].credits };
        }

        // --- PATH B: FULFILL SUBSCRIPTION PLAN ---
        else if (planId) {
            const [plans] = await db.promise().query('SELECT name, tier, duration_months FROM subscription_plans WHERE id = ?', [planId]);
            if (plans.length === 0) return res.status(400).json({ error: 'Plan not found.' });

            const plan = plans[0];
            itemName = plan.name;

            await db.promise().query(
                `UPDATE studios SET 
                    tier = ?, 
                    subscription_expires_at = DATE_ADD(NOW(), INTERVAL ? MONTH) 
                 WHERE id = ?`,
                [plan.tier, plan.duration_months, secureStudioId]
            );

            await db.promise().query(
                'INSERT INTO credit_transactions (studio_id, amount, transaction_type, description, amount_inr) VALUES (?, 0, ?, ?, ?)',
                [secureStudioId, 'SUBSCRIPTION', `Subscribed to [${itemName}] (ID: ${razorpay_payment_id})`, amountPaidInINR]
            );

            responsePayload = { message: "Subscription activated successfully!", newTier: plan.tier };
        }

        // --- 3. SEND AUTOMATED EMAIL RECEIPT (BACKGROUND WORKER) ---
        setImmediate(async () => {
            try {
                // Fetch the studio's email and name
                const [studioRows] = await db.promise().query('SELECT email, studio_name FROM studios WHERE id = ?', [secureStudioId]);

                if (studioRows.length > 0) {
                    const { email, studio_name } = studioRows[0];

                    const transporter = nodemailer.createTransport({
                        host: process.env.SMTP_HOST,
                        port: process.env.SMTP_PORT,
                        secure: false, // true for 465, false for other ports
                        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
                        tls: {
                            rejectUnauthorized: false
                        }

                    });

                    // Build the sleek HTML receipt
                    const receiptHtml = `
                        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
                            <h2 style="color: #0f172a; text-align: center;">Payment Receipt</h2>
                            <p>Hi <strong>${studio_name}</strong>,</p>
                            <p>Thank you for your purchase! Your account has been updated successfully. Here are your transaction details:</p>
                            
                            <table style="width: 100%; border-collapse: collapse; margin-top: 20px;">
                                <tr style="background-color: #f8f9fa;">
                                    <td style="padding: 12px; border-bottom: 1px solid #ddd;"><strong>Item:</strong></td>
                                    <td style="padding: 12px; border-bottom: 1px solid #ddd; text-align: right;">${itemName}</td>
                                </tr>
                                <tr>
                                    <td style="padding: 12px; border-bottom: 1px solid #ddd;"><strong>Amount Paid:</strong></td>
                                    <td style="padding: 12px; border-bottom: 1px solid #ddd; text-align: right; color: #16a34a; font-weight: bold;">₹${amountPaidInINR.toLocaleString('en-IN')}</td>
                                </tr>
                                <tr style="background-color: #f8f9fa;">
                                    <td style="padding: 12px; border-bottom: 1px solid #ddd;"><strong>Transaction ID:</strong></td>
                                    <td style="padding: 12px; border-bottom: 1px solid #ddd; text-align: right; font-family: monospace;">${razorpay_payment_id}</td>
                                </tr>
                                <tr>
                                    <td style="padding: 12px; border-bottom: 1px solid #ddd;"><strong>Date:</strong></td>
                                    <td style="padding: 12px; border-bottom: 1px solid #ddd; text-align: right;">${new Date().toLocaleString('en-IN')}</td>
                                </tr>
                            </table>
                            
                            <p style="margin-top: 30px; font-size: 14px; color: #666; text-align: center;">
                                If you have any questions regarding this transaction, please reply to this email to contact support.
                            </p>
                        </div>
                    `;

                    await transporter.sendMail({
                        from: '"Picfolio Billing" <' + process.env.SMTP_USER + '>',
                        to: email,
                        subject: `Receipt for your purchase: ${itemName}`,
                        html: receiptHtml
                    });

                    console.log(`[BILLING] Emailed receipt to ${email} for ₹${amountPaidInINR}`);
                }
            } catch (emailErr) {
                console.error('[BILLING] Failed to send receipt email:', emailErr);
            }
        });

        // 4. Respond instantly to the Frontend
        return res.status(200).json(responsePayload);

    } catch (error) {
        console.error("Verification Error:", error);
        res.status(500).json({ error: "Internal Server Error during verification" });
    }
});


// --- 3. WHATSAPP & AI REKOGNITION ROUTES ---

const VERIFY_TOKEN = 'picfolio_secret_token_2026';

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
// Run AI Matchmaker (BACKGROUND WORKER PATTERN)
app.post('/api/events/:id/match', verifyToken, async (req, res) => {
    const eventId = req.params.id;

    try {
        // Use promises instead of callbacks to prevent crashes!
        const [photos] = await db.promise().query('SELECT id, drive_file_id FROM photos WHERE event_id = ? AND is_processed = FALSE', [eventId]);

        if (photos.length === 0) return res.status(404).json({ error: 'No photos found to process.' });

        // 1. Immediately respond to React
        res.status(202).json({
            message: 'AI Processing started in the background!',
            totalToProcess: photos.length
        });

        // 2. Start heavy lifting (Fire and forget)
        setImmediate(async () => {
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

                // EVENT LOOP YIELD
                await new Promise(resolve => setTimeout(resolve, 600));
            }

            // Mark event as started
            await db.promise().query(
                'UPDATE events SET ai_started_at = NOW() WHERE id = ? AND ai_started_at IS NULL',
                [eventId]
            );

            console.log(`✅ BACKGROUND WORKER FINISHED: Event #${eventId} analysis complete.`);
        });

    } catch (error) {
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
            fields: 'files(id, name, webViewLink, size)',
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
                // A. Save to Database first WITH original filename
                const [insertResult] = await db.promise().query(
                    'INSERT INTO photos (event_id, drive_file_id, drive_url, original_filename) VALUES (?, ?, ?, ?)',
                    [eventId, file.id, file.webViewLink, file.name]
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

// --- ADMIN: Financial Overview & Metrics ---
app.get('/api/admin/finances', verifyAdmin, async (req, res) => {
    try {
        // 1. Total All-Time Revenue (Sum of all INR collected)
        const [revResult] = await db.promise().query('SELECT SUM(amount_inr) as total FROM credit_transactions');
        const totalRevenue = revResult[0].total || 0;

        // 2. Estimated Monthly Recurring Revenue (MRR)
        // (Calculated loosely by summing subscription revenue from the last 30 days)
        const [mrrResult] = await db.promise().query(`
            SELECT SUM(amount_inr) as mrr 
            FROM credit_transactions 
            WHERE transaction_type = 'SUBSCRIPTION' AND created_at >= NOW() - INTERVAL 30 DAY
        `);
        const estimatedMRR = mrrResult[0].mrr || 0;

        // 3. User Base Tier Breakdown
        const [tierResult] = await db.promise().query('SELECT tier, COUNT(*) as count FROM studios GROUP BY tier');
        const tierBreakdown = { starter: 0, pro: 0, vip: 0 };
        tierResult.forEach(row => {
            if (row.tier) tierBreakdown[row.tier] = row.count;
        });

        // 4. Recent Revenue Ledger (Top 10 latest payments)
        const [recentTransactions] = await db.promise().query(`
            SELECT t.amount_inr, t.transaction_type, t.description, t.created_at, s.studio_name 
            FROM credit_transactions t
            JOIN studios s ON t.studio_id = s.id
            WHERE t.amount_inr > 0
            ORDER BY t.created_at DESC 
            LIMIT 10
        `);

        res.status(200).json({
            totalRevenue,
            estimatedMRR,
            tierBreakdown,
            recentTransactions
        });
    } catch (error) {
        console.error("Finance Fetch Error:", error);
        res.status(500).json({ error: 'Failed to load financial metrics.' });
    }
});
// 1. Get All Studios (CRM)
app.get('/api/admin/studios', verifyAdmin, async (req, res) => {
    try {
        const [studios] = await db.promise().query(
            // ADDED 'tier' right after event_credits
            'SELECT id, studio_name, email, whatsapp_number, event_credits, tier, created_at FROM studios ORDER BY created_at DESC'
        );
        res.status(200).json(studios);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch studios.' });
    }
});
// --- ADMIN CONTROL: UPGRADE/DOWNGRADE STUDIO TIER ---
app.put('/api/admin/studios/:id/tier', verifyToken, async (req, res) => {
    // Note: Ensure you have an admin check here! (e.g., if req.studio.is_admin)
    const { tier } = req.body;

    // Security check to ensure only valid tiers are saved
    if (!['starter', 'pro', 'vip'].includes(tier)) {
        return res.status(400).json({ error: 'Invalid subscription tier.' });
    }

    try {
        await db.promise().query(
            'UPDATE studios SET tier = ? WHERE id = ?',
            [tier, req.params.id]
        );
        res.json({ success: true, message: `Studio successfully moved to ${tier.toUpperCase()} tier.` });
    } catch (error) {
        console.error("Tier Update Error:", error);
        res.status(500).json({ error: 'Failed to update studio tier.' });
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
// --- ADMIN: Get All Subscription Plans ---
app.get('/api/admin/subscriptions', verifyAdmin, async (req, res) => {
    try {
        const [plans] = await db.promise().query('SELECT * FROM subscription_plans ORDER BY tier ASC, duration_months ASC');
        res.status(200).json(plans);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch subscription plans.' });
    }
});

// --- ADMIN: Create or Edit a Subscription Plan ---
app.post('/api/admin/subscriptions', verifyAdmin, async (req, res) => {
    const { id, name, tier, duration_months, price_in_inr, badge_text, is_active } = req.body;
    try {
        if (id) {
            await db.promise().query(
                'UPDATE subscription_plans SET name=?, tier=?, duration_months=?, price_in_inr=?, badge_text=?, is_active=? WHERE id=?',
                [name, tier, duration_months, price_in_inr, badge_text || null, is_active, id]
            );
        } else {
            await db.promise().query(
                'INSERT INTO subscription_plans (id, name, tier, duration_months, price_in_inr, badge_text, is_active) VALUES (UUID(), ?, ?, ?, ?, ?, ?)',
                [name, tier, duration_months, price_in_inr, badge_text || null, is_active]
            );
        }
        res.status(200).json({ message: 'Subscription Plan saved successfully!' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to save subscription plan.' });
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
// ==========================================
// 📉 SUBSCRIPTION EXPIRATION WORKER (Runs daily at Midnight)
// ==========================================
cron.schedule('0 0 * * *', async () => {
    console.log('=== [CRON] Scanning for expired SaaS subscriptions ===');
    try {
        // Demote anyone whose expiration date has passed
        const [result] = await db.promise().query(
            `UPDATE studios 
             SET tier = 'starter', subscription_expires_at = NULL 
             WHERE tier != 'starter' AND subscription_expires_at < NOW()`
        );

        if (result.affectedRows > 0) {
            console.log(`[CRON] Successfully demoted ${result.affectedRows} expired studios to 'Starter' tier.`);
        } else {
            console.log('[CRON] All active subscriptions are up to date.');
        }
    } catch (error) {
        console.error('[CRON] Fatal error during subscription sweep:', error);
    }
});
// ==========================================
// 🧹 30-DAY AUTO-PURGE WORKER (Runs at 3:00 AM daily)
// ==========================================
cron.schedule('0 3 * * *', async () => {
    console.log('=== [CRON] Starting 30-Day Auto-Purge Scan ===');

    try {
        // 1. Find all events where the AI was started more than 30 days ago AND they are still 'active'
        const [expiredEvents] = await db.promise().query(
            `SELECT id FROM events 
             WHERE ai_started_at < NOW() - INTERVAL 30 DAY 
             AND status = 'active'`
        );

        if (expiredEvents.length === 0) {
            return console.log('[CRON] No events are ready to be purged today.');
        }

        console.log(`[CRON] Found ${expiredEvents.length} expired events. Beginning purge...`);

        for (const event of expiredEvents) {
            const eventId = event.id.toString();
            console.log(`[CRON] Purging Event ID: ${eventId}...`);

            // 2. Delete ALL physical files from the Hostinger hard drive to save massive space!
            const dirPath = path.join(__dirname, 'uploads', 'events', eventId);
            if (fs.existsSync(dirPath)) {
                // This deletes the folder and everything inside it instantly
                fs.rmSync(dirPath, { recursive: true, force: true });
            }

            // 3. Mark the event as 'expired' in the database so the gallery locks down
            await db.promise().query(`UPDATE events SET status = 'expired' WHERE id = ?`, [eventId]);

            // 4. (Optional but recommended) Delete the photo rows from the database to keep it lightning fast
            await db.promise().query(`DELETE FROM photos WHERE event_id = ?`, [eventId]);
        }

        console.log('=== [CRON] Auto-Purge Complete! Hostinger Storage Cleaned. ===');

    } catch (error) {
        console.error('[CRON] Fatal error during auto-purge:', error);
    }
});
// --- 4. START SERVER ---
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});