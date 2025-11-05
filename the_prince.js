// --- Import Required Packages (ES Module Syntax) ---
import express from 'express';
import bcrypt from 'bcrypt';
import pool from './config/db.js';
import { engine } from 'express-handlebars'; // <-- Handles the UI
import axios from 'axios';                   // <-- Lets our server call its own API
import path from 'path';
import { fileURLToPath } from 'url';

// --- Configuration ---
const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const PORT = 3000;
const SALT_ROUNDS = 10;

// --- Get __dirname in ES Modules ---
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// --- Handlebars Setup ---
app.engine('handlebars', engine({
    defaultLayout: 'main',
    helpers: {
        // Simple 'eq' helper for comparisons
        eq: (a, b) => a === b,
    }
}));
app.set('view engine', 'handlebars');
app.set('views', path.join(__dirname, 'views'));

// --- Serve Static Files ---
app.use(express.static(path.join(__dirname, 'public')));

// --- Utility Function to get Today's Date ---
const getTodayDate = () => {
    return new Date().toISOString().split('T')[0]; // Gets YYYY-MM-DD
}

// ------------------------------------
// --- WEB PAGE ROUTES (CHUNK 4) ---
// ------------------------------------

/**
 * @route   GET /
 * @desc    Redirect to the dashboard
 */
app.get('/', (req, res) => {
    res.redirect('/dashboard');
});

/**
 * @route   GET /dashboard
 * @desc    Show the main dashboard UI
 */
app.get('/dashboard', async (req, res) => {
    try {
        const today = getTodayDate();
        const userId = 1; // For now, we hard-code user 1

        // 1. Set up the API URLs
        const habitsApiUrl = `http://localhost:${PORT}/api/dashboard/${userId}/${today}`;
        const statsApiUrl = `http://localhost:${PORT}/api/stats/${userId}`;

        // 2. Call both APIs in parallel (this is fast)
        const [habitsResponse, statsResponse] = await Promise.all([
            axios.get(habitsApiUrl),
            axios.get(statsApiUrl)
        ]);
        
        const habits = habitsResponse.data;
        const stats = statsResponse.data;

        // 3. Render the page with ALL the data
        res.render('dashboard', {
            habits: habits,
            stats: stats, // <-- Pass the new stats object
            today: today
        });

    } catch (err) {
        console.error("Error loading dashboard:", err);
        res.status(500).send("Error loading dashboard.");
    }
});

// ------------------------------------
// --- API ENDPOINTS (CHUNKS 1-3) ---
// ------------------------------------

/**
 * @route   POST /api/users
 * @desc    Create a new user
 */
app.post('/api/users', async (req, res) => {
    let conn; 
    try {
        const { username, email, password } = req.body;
        if (!username || !email || !password) {
            return res.status(400).json({ message: 'Username, email, and password are required' });
        }
        const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
        conn = await pool.getConnection();
        const sql = 'INSERT INTO Users (username, email, password_hash) VALUES (?, ?, ?)';
        const result = await conn.query(sql, [username, email, passwordHash]);
        
        // ======== REPAIR 1 OF 2 ========
        res.status(201).json({
            message: 'User created successfully',
            userId: String(result.insertId) // Convert BigInt to String
        });
        // ===============================

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'Username or email already exists' });
        }
        console.error('Error creating user:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

/**
 * @route   POST /api/setup
 * @desc    One-time setup to create all 7 default habits for a user
 */
app.post('/api/setup', async (req, res) => {
    // ... (This endpoint has no BigInt error, no changes needed)
    const { user_id } = req.body;
    if (!user_id) {
        return res.status(400).json({ message: 'user_id is required' });
    }
    const habitsToCreate = [
        { name: "Coding", type: "value", unit: "hours", daily_goal_value: 2 },
        { name: "Exercise", type: "boolean", days_per_week_goal: 5 },
        { name: "Read Book", type: "boolean" },
        { name: "Brush Teeth (After Meals)", type: "boolean" },
        { name: "Eat Mindfully", type: "boolean" },
        { name: "No Social Media (Before 1 PM)", type: "boolean" },
        { name: "Sleep Schedule", type: "boolean" }
    ];
    let conn;
    try {
        conn = await pool.getConnection();
        await conn.beginTransaction();
        const sql = `
            INSERT INTO Habits (user_id, name, type, unit, daily_goal_value, days_per_week_goal) 
            VALUES (?, ?, ?, ?, ?, ?)
        `;
        for (const habit of habitsToCreate) {
            await conn.query(sql, [
                user_id,
                habit.name,
                habit.type,
                habit.unit || null,
                habit.daily_goal_value || null,
                habit.days_per_week_goal || null
            ]);
        }
        await conn.commit();
        res.status(201).json({ message: `Successfully created ${habitsToCreate.length} habits for user ${user_id}` });
    } catch (error) {
        if (conn) await conn.rollback();
        console.error('Error in bulk habit setup:', error);
        res.status(500).json({ message: 'Internal server error during setup' });
    } finally {
        if (conn) conn.release();
    }
});

/**
 * @route   GET /api/habits/:user_id
 * @desc    Get all habits for a specific user
 */
app.get('/api/habits/:user_id', async (req, res) => {
    // ... (This endpoint has no BigInt error, no changes needed)
    let conn;
    try {
        const { user_id } = req.params;
        conn = await pool.getConnection();
        const sql = 'SELECT * FROM Habits WHERE user_id = ?';
        const habits = await conn.query(sql, [user_id]);
        res.status(200).json(habits);
    } catch (error) {
        console.error('Error fetching habits:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

/**
 * @route   POST /api/logs
 * @desc    Log progress for a habit (Creates or Updates)
 */
app.post('/api/logs', async (req, res) => {
    let conn;
    try {
        const { user_id, habit_id, log_date, completed, logged_value } = req.body;
        if (!user_id || !habit_id || !log_date) {
            return res.status(400).json({ message: 'user_id, habit_id, and log_date are required' });
        }
        conn = await pool.getConnection();
        const sql = `
            INSERT INTO Habit_Logs (user_id, habit_id, log_date, completed, logged_value)
            VALUES (?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                completed = VALUES(completed),
                logged_value = VALUES(logged_value)
        `;
        const result = await conn.query(sql, [
            user_id,
            habit_id,
            log_date,
            completed,
            logged_value || null
        ]);
        
        // ======== REPAIR 2 OF 2 ========
        res.status(201).json({
            message: 'Log saved successfully',
            logId: String(result.insertId), // Convert BigInt to String
            affectedRows: result.affectedRows
        });
        // ===============================

    } catch (error) {
        console.error('Error logging habit:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

/**
 * @route   GET /api/dashboard/:user_id/:date
 * @desc    Get all habits and their log status for a specific date
 */
app.get('/api/dashboard/:user_id/:date', async (req, res) => {
    // ... (This endpoint has no BigInt error, no changes needed)
    let conn;
    try {
        const { user_id, date } = req.params;
        conn = await pool.getConnection();
        const sql = `
            SELECT
                h.habit_id, h.name, h.type, h.unit, 
                h.daily_goal_value, h.days_per_week_goal,
                hl.log_id, hl.log_date, hl.completed, hl.logged_value
            FROM Habits h
            LEFT JOIN Habit_Logs hl ON h.habit_id = hl.habit_id
                                   AND hl.user_id = h.user_id
                                   AND hl.log_date = ?
            WHERE h.user_id = ?
            ORDER BY h.habit_id;
        `;
        const dashboardData = await conn.query(sql, [date, user_id]);
        res.status(200).json(dashboardData);
    } catch (error) {
        console.error('Error fetching dashboard data:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});


/**
 * @route   GET /api/stats/:user_id
 * @desc    Get the main "War Report" stats for a user
 */
app.get('/api/stats/:user_id', async (req, res) => {
    // ... (This endpoint has no BigInt error, no changes needed)
    let conn;
    try {
        const { user_id } = req.params;

        conn = await pool.getConnection();

        // 1. Get the user's total number of "core" habits
        const habitCountSql = 'SELECT COUNT(habit_id) AS total_habits FROM Habits WHERE user_id = ?';
        const [habitCountRows] = await conn.query(habitCountSql, [user_id]);
        const totalHabits = habitCountRows.total_habits;

        // If user has no habits, can't calculate stats
        if (totalHabits === 0) {
            return res.status(200).json({
                days_remaining: 1000,
                compliance_30_day: 0,
                current_streak: 0
            });
        }

        // 2. Get all completed logs for the last 30 days
        const logsSql = `
            SELECT
                log_date,
                COUNT(log_id) AS completed_count
            FROM Habit_Logs
            WHERE
                user_id = ?
                AND completed = 1
                AND log_date >= CURDATE() - INTERVAL 29 DAY 
            GROUP BY log_date
            ORDER BY log_date DESC;
        `;
        const logs = await conn.query(logsSql, [user_id]);

        // 3. Process the logs in Node.js to calculate stats
        
        const logMap = {};
        for (const log of logs) {
            const dateString = log.log_date.toISOString().split('T')[0];
            logMap[dateString] = log.completed_count;
        }

        let successDays = 0;
        let currentStreak = 0;
        let streakBroken = false;
        const today = new Date();

        for (let i = 0; i < 30; i++) {
            const dateToCheck = new Date(today);
            dateToCheck.setDate(today.getDate() - i);
            const dateString = dateToCheck.toISOString().split('T')[0];
            
            const completedCount = logMap[dateString] || 0;
            const isSuccessDay = (completedCount >= totalHabits);

            if (isSuccessDay) {
                successDays++;
                
                if (!streakBroken) {
                    currentStreak++;
                }
            } else {
                streakBroken = true;
            }
        }
        
        const compliance_30_day = Math.round((successDays / 30) * 100);

        // 4. Send the final report
        res.status(200).json({
            days_remaining: 1000, // As you commanded
            compliance_30_day: compliance_30_day,
            current_streak: currentStreak
        });

    } catch (error) {
        console.error('Error fetching stats:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) {
            conn.release();
        }
    }
});

// --- Start the Server ---
app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
    pool.getConnection()
        .then(conn => {
            console.log('Database connected successfully!');
            conn.release();
        })
        .catch(err => {
            console.error('Error connecting to database:', err);
        });
});