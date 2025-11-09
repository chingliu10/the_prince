// --- Import Required Packages (ES Module Syntax) ---
import express from 'express';
import bcrypt from 'bcrypt';
import pool from './config/db.js';
import { engine } from 'express-handlebars';
import axios from 'axios';
import path from 'path';
import { fileURLToPath } from 'url';
import session from 'express-session'; // <-- NEW
import flash from 'connect-flash';   // <-- NEW

// --- Configuration ---
const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true })); // For parsing form data

const PORT = 3000;
const SALT_ROUNDS = 10;

// --- Get __dirname in ES Modules ---
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// --- Handlebars Setup ---
app.engine('handlebars', engine({
    defaultLayout: 'main',
    helpers: {
        eq: (a, b) => a === b,
        formatDate: (date) => {
            if (!date) return 'N/A';
            return new Date(date).toLocaleDateString('en-US', { 
                month: 'short', 
                day: 'numeric' 
            });
        }
    }
}));
app.set('view engine', 'handlebars');
app.set('views', path.join(__dirname, 'views'));

// --- Serve Static Files ---
app.use(express.static(path.join(__dirname, 'public')));

// --- NEW: Session & Flash Middleware ---
app.use(session({
    secret: 'a_very_secret_key_for_the_prince', // Change this to a random string
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 24 * 60 * 60 * 1000 } // 1 day
}));
app.use(flash());

// Middleware to make flash messages & user available to all templates
app.use((req, res, next) => {
    res.locals.flash = {
        success: req.flash('success'),
        error: req.flash('error')
    };
    // res.locals.user will be available in your main.handlebars
    res.locals.user = req.session.user || null;
    next();
});

// --- NEW: Auth Middleware (to protect routes) ---
const isAuthenticated = (req, res, next) => {
    if (req.session.user) {
        return next(); // User is logged in, continue
    }
    // User is not logged in
    req.flash('error', 'You must be logged in to view that page.');
    res.redirect('/login');
};

// --- Utility Function to get Today's Date ---
const getTodayDate = () => {
    const today = new Date();
    const offset = today.getTimezoneOffset();
    const localToday = new Date(today.getTime() - (offset*60*1000));
    return localToday.toISOString().split('T')[0];
}

// ------------------------------------
// --- NEW: AUTHENTICATION ROUTES ---
// ------------------------------------

/**
 * @route   GET /login
 * @desc    Show the login page
 */
app.get('/login', (req, res) => {
    if (req.session.user) {
        return res.redirect('/dashboard'); // Already logged in
    }
    // Render without the main layout
    res.render('login', { layout: false }); 
});

/**
 * @route   POST /auth/login
 * @desc    Handle login form submission
 */
app.post('/auth/login', async (req, res) => {
    let conn;
    try {
        const { email, password } = req.body;

        // 1. Find user by email
        conn = await pool.getConnection();
        const sql = 'SELECT * FROM Users WHERE email = ?';
        const users = await conn.query(sql, [email]);

        if (users.length === 0) {
            req.flash('error', 'Invalid email or password.');
            return res.redirect('/login');
        }

        const user = users[0];

        // 2. Compare password with hashed password
        const isMatch = await bcrypt.compare(password, user.password_hash);

        if (!isMatch) {
            req.flash('error', 'Invalid email or password.');
            return res.redirect('/login');
        }

        // 3. Set up the user session
        req.session.user = {
            id: user.user_id,
            username: user.username,
            email: user.email
        };

        // Redirect to the dashboard on successful login
        res.redirect('/dashboard');

    } catch (error) {
        console.error('Login error:', error);
        req.flash('error', 'An error occurred. Please try again.');
        res.redirect('/login');
    } finally {
        if (conn) conn.release();
    }
});

/**
 * @route   GET /logout
 * @desc    Log the user out
 */
app.get('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            console.error('Logout error:', err);
        }
        res.clearCookie('connect.sid'); // Clear the session cookie
        res.redirect('/login');
    });
});


// ------------------------------------
// --- SECURED WEB PAGE ROUTES ---
// ------------------------------------

/**
 * @route   GET /
 * @desc    Redirect to dashboard or login
 */
app.get('/', (req, res) => {
    if (req.session.user) {
        res.redirect('/dashboard');
    } else {
        res.redirect('/login');
    }
});

/**
 * @route   GET /dashboard
 * @desc    Show the main dashboard UI (NOW SECURED)
 */
app.get('/dashboard', isAuthenticated, async (req, res) => { // <-- 'isAuthenticated' added
    try {
        const dateToView = req.query.date || getTodayDate();
        const userId = req.session.user.id; // <-- Use ID from session

        const habitsApiUrl = `http://localhost:${PORT}/api/dashboard/${userId}/${dateToView}`;
        const statsApiUrl = `http://localhost:${PORT}/api/stats/${userId}`;
        const weeklyApiUrl = `http://localhost:${PORT}/api/progress/weekly/${userId}`;

        const [habitsResponse, statsResponse, weeklyResponse] = await Promise.all([
            axios.get(habitsApiUrl),
            axios.get(statsApiUrl),
            axios.get(weeklyApiUrl)
        ]);
        
        const habits = habitsResponse.data;
        const stats = statsResponse.data;
        const weeklyProgress = weeklyResponse.data; 

        res.render('dashboard', {
            habits: habits,
            stats: stats,
            weeklyProgress: weeklyProgress, 
            viewingDate: dateToView
        });

    } catch (err) {
        console.error("Error loading dashboard:", err);
        if (err.response) console.error("API Error:", err.response.data);
        res.status(500).send("Error loading dashboard. Check server console.");
    }
});

/**
 * @route   GET /mission
 * @desc    Show the 1000-day mission heatmap (NOW SECURED)
 */
app.get('/mission', isAuthenticated, async (req, res) => { // <-- 'isAuthenticated' added
    try {
        const userId = req.session.user.id; // <-- Use ID from session

        const apiUrl = `http://localhost:${PORT}/api/mission/${userId}`;
        const response = await axios.get(apiUrl);
        const missionData = response.data;

        res.render('mission', {
            missionData: missionData
        });

    } catch (err) {
        console.error("Error loading mission page:", err);
        res.status(500).send("Error loading mission page.");
    }
});

/**
 * @route   GET /arsenal
 * @desc    Show the Arsenal page (NOW SECURED)
 */
app.get('/arsenal', isAuthenticated, async (req, res) => { // <-- 'isAuthenticated' added
    try {
        const userId = req.session.user.id; // <-- Use ID from session

        // Define API URLs
        const projectsApiUrl = `http://localhost:${PORT}/api/projects/${userId}`;
        const booksApiUrl = `http://localhost:${PORT}/api/books/${userId}`;
        const fitnessApiUrl = `http://localhost:${PORT}/api/fitness/${userId}`;
        const goalsApiUrl = `http://localhost:${PORT}/api/goals/${userId}`;

        // Fetch data in parallel
        const [
            projectsResponse, 
            booksResponse, 
            fitnessResponse, 
            goalsResponse
        ] = await Promise.all([
            axios.get(projectsApiUrl),
            axios.get(booksApiUrl),
            axios.get(fitnessApiUrl),
            axios.get(goalsApiUrl)
        ]);

        // Process data
        const { projects, books, fitnessGoals, goals } = {
            projects: projectsResponse.data,
            books: booksResponse.data,
            fitnessGoals: fitnessResponse.data,
            goals: goalsResponse.data
        };

        const booksRead = books.filter(book => book.status === 'read').length;
        const bookGoal = 18;
        const bookProgressPercent = Math.round((booksRead / bookGoal) * 100);

        // Render page
        res.render('arsenal', {
            projects,
            books,
            bookStats: {
                read: booksRead,
                goal: bookGoal,
                percent: bookProgressPercent
            },
            fitnessGoals,
            goals
        });

    } catch (err) {
        console.error("Error loading arsenal page:", err);
        if (err.response) console.error("API Error:", err.response.data);
        res.status(500).send("Error loading arsenal page.");
    }
});

/**
 * @route   GET /finance
 * @desc    Show the main finance tracker page (NOW SECURED)
 */
app.get('/finance', isAuthenticated, async (req, res) => { // <-- 'isAuthenticated' added
    try {
        const userId = req.session.user.id; // <-- Use ID from session

        const apiUrl = `http://localhost:${PORT}/api/finance/${userId}`;
        const response = await axios.get(apiUrl);
        const financeData = response.data;

        res.render('finance', {
            finance: financeData
        });

    } catch (err) {
        console.error("Error loading finance page:", err);
        if (err.response) console.error("API Error:", err.response.data);
        res.status(500).send("Error loading finance page.");
    }
});


// ------------------------------------
// --- API ENDPOINTS ---
// (We will secure these in the next chunk)
// ------------------------------------

// --- User API ---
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
        
        res.status(201).json({
            message: 'User created successfully',
            userId: String(result.insertId)
        });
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

// --- Habits & Dashboard API ---
app.post('/api/setup', async (req, res) => {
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
                user_id, habit.name, habit.type,
                habit.unit || null, habit.daily_goal_value || null, habit.days_per_week_goal || null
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

app.get('/api/habits/:user_id', async (req, res) => {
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
            user_id, habit_id, log_date,
            completed, logged_value || null
        ]);
        
        res.status(201).json({
            message: 'Log saved successfully',
            logId: String(result.insertId),
            affectedRows: result.affectedRows
        });
    } catch (error) {
        console.error('Error logging habit:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.get('/api/dashboard/:user_id/:date', async (req, res) => {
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

app.get('/api/stats/:user_id', async (req, res) => {
    const missionStartDate = new Date('2025-11-05T00:00:00Z');
    const missionEndDate = new Date(missionStartDate);
    missionEndDate.setDate(missionStartDate.getDate() + 1000);
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0); 
    const diffTime = missionEndDate.getTime() - today.getTime();
    let days_remaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    if (days_remaining < 0) days_remaining = 0;

    let conn;
    try {
        const { user_id } = req.params;
        conn = await pool.getConnection();

        const habitCountSql = 'SELECT COUNT(habit_id) AS total_habits FROM Habits WHERE user_id = ?';
        const habitCountRows = await conn.query(habitCountSql, [user_id]);
        const totalHabits = habitCountRows[0].total_habits;

        if (totalHabits === 0) {
            return res.status(200).json({
                days_remaining: days_remaining,
                compliance_30_day: 0,
                current_streak: 0
            });
        }

        const logsSql = `
            SELECT log_date, COUNT(log_id) AS completed_count
            FROM Habit_Logs
            WHERE user_id = ? AND completed = 1 AND log_date >= CURDATE() - INTERVAL 29 DAY 
            GROUP BY log_date
            ORDER BY log_date DESC;
        `;
        const logs = await conn.query(logsSql, [user_id]); 

        const logMap = {};
        for (const log of logs) {
            const dateString = log.log_date.toISOString().split('T')[0];
            logMap[dateString] = log.completed_count;
        }

        let successDays = 0;
        let currentStreak = 0;
        let streakBroken = false;
        const todayDate = new Date();

        for (let i = 0; i < 30; i++) {
            const dateToCheck = new Date(todayDate);
            dateToCheck.setDate(todayDate.getDate() - i);
            const dateString = dateToCheck.toISOString().split('T')[0];
            
            const completedCount = logMap[dateString] || 0;
            const isSuccessDay = (completedCount >= totalHabits);

            if (isSuccessDay) {
                successDays++;
                if (!streakBroken) currentStreak++;
            } else {
                if (i > 0) streakBroken = true;
            }
        }
        
        const compliance_30_day = Math.round((successDays / 30) * 100);

        res.status(200).json({
            days_remaining: days_remaining,
            compliance_30_day: compliance_30_day,
            current_streak: currentStreak
        });
    } catch (error) {
        console.error('Error fetching stats:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.post('/api/habits/update-goals', async (req, res) => {
    const { user_id } = req.body;
    if (!user_id) return res.status(400).json({ message: 'user_id required' });
    const goals = {
        "Coding": 7, "Exercise": 5, "Read Book": 7,
        "Brush Teeth (After Meals)": 7, "Eat Mindfully": 7,
        "No Social Media (Before 1 PM)": 7, "Sleep Schedule": 7
    };
    let conn;
    try {
        conn = await pool.getConnection();
        await conn.beginTransaction();
        let updatedCount = 0;
        for (const [name, goal] of Object.entries(goals)) {
            const sql = 'UPDATE Habits SET days_per_week_goal = ? WHERE user_id = ? AND name = ?';
            const result = await conn.query(sql, [goal, user_id, name]);
            updatedCount += result.affectedRows;
        }
        await conn.commit();
        res.status(200).json({ message: `Successfully updated goals for ${updatedCount} habits.` });
    } catch (error) {
        if (conn) await conn.rollback();
        console.error('Error updating goals:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.get('/api/progress/weekly/:user_id', async (req, res) => {
    let conn;
    try {
        const { user_id } = req.params;
        conn = await pool.getConnection();

        const habitsSql = 'SELECT habit_id, name, days_per_week_goal FROM Habits WHERE user_id = ?';
        const habits = await conn.query(habitsSql, [user_id]);

        const logsSql = `
            SELECT habit_id, COUNT(log_id) AS actual
            FROM Habit_Logs
            WHERE 
                user_id = ? AND completed = 1 AND 
                WEEK(log_date, 1) = WEEK(CURDATE(), 1) AND 
                YEAR(log_date) = YEAR(CURDATE())
            GROUP BY habit_id;
        `;
        const logs = await conn.query(logsSql, [user_id]);

        const logMap = {};
        for (const log of logs) {
            logMap[log.habit_id] = log.actual;
        }

        const weeklyProgress = habits.map(habit => {
            const goal = habit.days_per_week_goal || 7;
            const actual = logMap[habit.habit_id] || 0;
            let percent = Math.round((actual / goal) * 100);
            if (percent > 100) percent = 100;
            return { name: habit.name, actual: actual, goal: goal, percent: percent };
        });
        
        const totalPercent = weeklyProgress.reduce((sum, h) => sum + h.percent, 0);
        const total = weeklyProgress.length > 0 
            ? Math.round(totalPercent / weeklyProgress.length) : 0;

        res.status(200).json({ habits: weeklyProgress, total: total });
    } catch (error) {
        console.error('Error fetching weekly progress:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.get('/api/mission/:user_id', async (req, res) => {
    let conn;
    try {
        const { user_id } = req.params;
        const missionStartDate = new Date('2025-11-05T00:00:00Z');
        const today = new Date();
        today.setUTCHours(0, 0, 0, 0); 
        conn = await pool.getConnection();

        const habitCountSql = 'SELECT COUNT(habit_id) AS total_habits FROM Habits WHERE user_id = ?';
        const habitCountRows = await conn.query(habitCountSql, [user_id]);
        const totalHabits = habitCountRows[0].total_habits;

        if (totalHabits === 0) return res.status(200).json([]);

        const successSql = `
            SELECT log_date FROM Habit_Logs
            WHERE user_id = ? AND completed = 1
            GROUP BY log_date HAVING COUNT(log_id) >= ?;
        `;
        const successLogs = await conn.query(successSql, [user_id, totalHabits]);
        const successSet = new Set(successLogs.map(log => log.log_date.toISOString().split('T')[0]));

        const missionData = [];
        for (let i = 0; i < 1000; i++) {
            const day = new Date(missionStartDate);
            day.setDate(missionStartDate.getDate() + i);
            const dateString = day.toISOString().split('T')[0];
            let status = '';

            if (day.getTime() > today.getTime()) status = 'future';
            else if (successSet.has(dateString)) status = 'success';
            else if (day.getTime() === today.getTime()) status = 'pending';
            else status = 'fail';

            missionData.push({ day: i + 1, date: dateString, status: status });
        }
        res.status(200).json(missionData);
    } catch (error) {
        console.error('Error fetching mission data:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

// --- Arsenal API: Projects ---
app.post('/api/projects', async (req, res) => {
    let conn;
    try {
        const { user_id, name, description } = req.body;
        if (!user_id || !name) return res.status(400).json({ message: 'user_id and name are required' });
        conn = await pool.getConnection();
        const sql = 'INSERT INTO Projects (user_id, name, description, status) VALUES (?, ?, ?, ?)';
        const result = await conn.query(sql, [user_id, name, description || null, 'planning']);
        res.status(201).json({ message: 'Project created', projectId: String(result.insertId) });
    } catch (error) {
        console.error('Error creating project:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.get('/api/projects/:user_id', async (req, res) => {
    let conn;
    try {
        const { user_id } = req.params;
        conn = await pool.getConnection();
        const sql = 'SELECT * FROM Projects WHERE user_id = ? ORDER BY created_at DESC';
        const projects = await conn.query(sql, [user_id]);
        res.status(200).json(projects);
    } catch (error) {
        console.error('Error fetching projects:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.put('/api/projects/:project_id', async (req, res) => {
    let conn;
    try {
        const { project_id } = req.params;
        const { status, progress_percent } = req.body;
        if (!status && progress_percent === undefined) {
            return res.status(400).json({ message: 'Must provide at least a status or progress_percent' });
        }
        let fieldsToUpdate = [];
        let queryParams = [];
        if (status) {
            fieldsToUpdate.push('status = ?');
            queryParams.push(status);
        }
        if (progress_percent !== undefined) {
            fieldsToUpdate.push('progress_percent = ?');
            queryParams.push(progress_percent);
        }
        fieldsToUpdate.push('last_updated = NOW()');
        queryParams.push(project_id); 
        conn = await pool.getConnection();
        const sql = `UPDATE Projects SET ${fieldsToUpdate.join(', ')} WHERE project_id = ?`;
        const result = await conn.query(sql, queryParams);
        if (result.affectedRows === 0) return res.status(404).json({ message: 'Project not found' });
        res.status(200).json({ message: 'Project updated successfully' });
    } catch (error) {
        console.error('Error updating project:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

// --- Arsenal API: Books ---
app.post('/api/books', async (req, res) => {
    let conn;
    try {
        const { user_id, title, author, status } = req.body;
        if (!user_id || !title || !status) {
            return res.status(400).json({ message: 'user_id, title, and status are required' });
        }
        conn = await pool.getConnection();
        const sql = 'INSERT INTO Books (user_id, title, author, status) VALUES (?, ?, ?, ?)';
        const result = await conn.query(sql, [user_id, title, author || null, status]);
        res.status(201).json({ message: 'Book added', bookId: String(result.insertId) });
    } catch (error) {
        console.error('Error creating book:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.get('/api/books/:user_id', async (req, res) => {
    let conn;
    try {
        const { user_id } = req.params;
        conn = await pool.getConnection();
        const sql = 'SELECT * FROM Books WHERE user_id = ? ORDER BY status ASC, title ASC';
        const books = await conn.query(sql, [user_id]);
        res.status(200).json(books);
    } catch (error) {
        console.error('Error fetching books:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.put('/api/books/:book_id', async (req, res) => {
    let conn;
    try {
        const { book_id } = req.params;
        const { status } = req.body;
        if (!status) return res.status(400).json({ message: 'Status is required' });
        const validStatuses = ['to_read', 'reading', 'read'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ message: 'Invalid status.' });
        }
        conn = await pool.getConnection();
        let sql, params;
        if (status === 'read') {
            const today = new Date().toISOString().split('T')[0];
            sql = `UPDATE Books SET status = ?, date_finished = ? WHERE book_id = ?`;
            params = [status, today, book_id];
        } else {
            sql = `UPDATE Books SET status = ?, date_finished = NULL WHERE book_id = ?`;
            params = [status, null, book_id];
        }
        const result = await conn.query(sql, params);
        if (result.affectedRows === 0) return res.status(404).json({ message: 'Book not found' });
        res.status(200).json({ message: 'Book status updated' });
    } catch (error) {
        console.error('Error updating book:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.post('/api/books/bulk', async (req, res) => {
    let conn;
    try {
        const { user_id, books } = req.body;
        if (!user_id || !books || !Array.isArray(books) || books.length === 0) {
            return res.status(400).json({ message: 'user_id and books array are required' });
        }
        conn = await pool.getConnection();
        await conn.beginTransaction(); 
        const sql = 'INSERT INTO Books (user_id, title, author, status) VALUES (?, ?, ?, ?)';
        let addedCount = 0;
        for (const book of books) {
            if (!book.title) continue; 
            await conn.query(sql, [
                user_id, book.title, book.author || null, book.status || 'to_read'
            ]);
            addedCount++;
        }
        await conn.commit(); 
        res.status(201).json({ message: `Successfully added ${addedCount} books.` });
    } catch (error) {
        if (conn) await conn.rollback();
        console.error('Error in bulk book add:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

// --- Arsenal API: Fitness ---
app.post('/api/exercises', async (req, res) => {
    let conn;
    try {
        const { user_id, name, track_by, goal_value, goal_unit } = req.body;
        if (!user_id || !name || !track_by) {
            return res.status(400).json({ message: 'user_id, name, and track_by are required' });
        }
        conn = await pool.getConnection();
        const sql = `
            INSERT INTO Exercises (user_id, name, track_by, goal_value, goal_unit) 
            VALUES (?, ?, ?, ?, ?)
        `;
        const result = await conn.query(sql, [
            user_id, name, track_by, goal_value || null, goal_unit || null
        ]);
        res.status(201).json({ message: 'Exercise goal created', exerciseId: String(result.insertId) });
    } catch (error) {
        console.error('Error creating exercise:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.post('/api/exercise_logs', async (req, res) => {
    let conn;
    try {
        const { exercise_id, user_id, log_date, sets, reps, distance_km, duration_min, weight_kg } = req.body;
        if (!exercise_id || !user_id || !log_date) {
            return res.status(400).json({ message: 'exercise_id, user_id, and log_date are required' });
        }
        conn = await pool.getConnection();
        const sql = `
            INSERT INTO Exercise_Logs 
                (exercise_id, user_id, log_date, sets, reps, distance_km, duration_min, weight_kg) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `;
        const result = await conn.query(sql, [
            exercise_id, user_id, log_date,
            sets || null, reps || null, distance_km || null, duration_min || null, weight_kg || null
        ]);
        res.status(201).json({ message: 'Exercise logged', logId: String(result.insertId) });
    } catch (error) {
        console.error('Error logging exercise:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.get('/api/fitness/:user_id', async (req, res) => {
    let conn;
    try {
        const { user_id } = req.params;
        conn = await pool.getConnection();
        const sql = `
            WITH RankedLogs AS (
                SELECT 
                    exercise_id, log_date, reps, weight_kg, distance_km,
                    ROW_NUMBER() OVER(
                        PARTITION BY exercise_id 
                        ORDER BY reps DESC, weight_kg DESC, distance_km DESC, log_date DESC
                    ) as rn
                FROM Exercise_Logs
                WHERE user_id = ?
            )
            SELECT 
                e.exercise_id, e.name, e.track_by, e.goal_value, e.goal_unit,
                rl.reps AS personal_best_reps,
                rl.weight_kg AS personal_best_weight,
                rl.distance_km AS personal_best_distance,
                rl.log_date AS personal_best_date
            FROM Exercises e
            LEFT JOIN RankedLogs rl ON e.exercise_id = rl.exercise_id AND rl.rn = 1
            WHERE e.user_id = ?;
        `;
        const goals = await conn.query(sql, [user_id, user_id]);
        res.status(200).json(goals);
    } catch (error) {
        console.error('Error fetching fitness goals:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

// --- Arsenal API: Goals ---
app.post('/api/goals', async (req, res) => {
    let conn;
    try {
        const { user_id, type, description, target_cost } = req.body;
        if (!user_id || !type || !description) {
            return res.status(400).json({ message: 'user_id, type, and description are required' });
        }
        conn = await pool.getConnection();
        const sql = `
            INSERT INTO Goals (user_id, type, description, target_cost, status) 
            VALUES (?, ?, ?, ?, ?)
        `;
        const result = await conn.query(sql, [
            user_id, type, description, target_cost || null, 'pending'
        ]);
        res.status(201).json({ message: 'Goal created', goalId: String(result.insertId) });
    } catch (error) {
        console.error('Error creating goal:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.get('/api/goals/:user_id', async (req, res) => {
    let conn;
    try {
        const { user_id } = req.params;
        conn = await pool.getConnection();
        const sql = 'SELECT * FROM Goals WHERE user_id = ? ORDER BY status ASC';
        const goals = await conn.query(sql, [user_id]);
        res.status(200).json(goals);
    } catch (error) {
        console.error('Error fetching goals:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.put('/api/goals/:goal_id', async (req, res) => {
    let conn;
    try {
        const { goal_id } = req.params;
        const { status } = req.body;
        if (!status) return res.status(400).json({ message: 'Status is required' });
        if (status !== 'pending' && status !== 'achieved') {
            return res.status(400).json({ message: 'Invalid status.' });
        }
        conn = await pool.getConnection();
        let sql, params;
        if (status === 'achieved') {
            const today = new Date().toISOString().split('T')[0];
            sql = `UPDATE Goals SET status = ?, date_achieved = ? WHERE goal_id = ?`;
            params = [status, today, goal_id];
        } else {
            sql = `UPDATE Goals SET status = ?, date_achieved = NULL WHERE goal_id = ?`;
            params = [status, null, goal_id];
        }
        const result = await conn.query(sql, params);
        if (result.affectedRows === 0) return res.status(404).json({ message: 'Goal not found' });
        res.status(200).json({ message: 'Goal updated' });
    } catch (error) {
        console.error('Error updating goal:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

// --- Finance API (Restructured) ---
app.get('/api/finance/:user_id', async (req, res) => {
    let conn;
    try {
        const { user_id } = req.params;
        conn = await pool.getConnection();

        const categoriesSql = 'SELECT * FROM Categories WHERE user_id = ?';
        const categories = await conn.query(categoriesSql, [user_id]);

        const transactionsSql = `
            SELECT 
                t.*, c.name AS category_name, c.type AS category_type, co.name AS contact_name
            FROM Transactions t
            JOIN Categories c ON t.category_id = c.category_id
            LEFT JOIN Contacts co ON t.contact_id = co.contact_id
            WHERE t.user_id = ? AND t.transaction_date >= CURDATE() - INTERVAL 30 DAY
            ORDER BY t.transaction_date DESC;
        `;
        const transactions = await conn.query(transactionsSql, [user_id]);

        const debtsSql = `
            SELECT d.*, c.name AS contact_name
            FROM Debts d
            JOIN Contacts c ON d.contact_id = c.contact_id
            WHERE d.user_id = ? 
            ORDER BY d.status ASC, c.name ASC
        `;
        const debts = await conn.query(debtsSql, [user_id]);

        let totalIncome = 0;
        let totalExpense = 0;
        transactions.forEach(t => {
            if (t.category_type === 'income') totalIncome += t.amount;
            else totalExpense += t.amount;
        });

        res.status(200).json({
            summary: {
                totalIncome: totalIncome,
                totalExpense: totalExpense,
                net: totalIncome - totalExpense
            },
            categories: categories,
            transactions: transactions,
            debts: debts
        });
    } catch (error) {
        console.error('Error fetching finance data:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.post('/api/finance/category', async (req, res) => {
    let conn;
    try {
        const { user_id, name, type } = req.body;
        if (!user_id || !name || !type) {
            return res.status(400).json({ message: 'user_id, name, and type are required' });
        }
        conn = await pool.getConnection();
        const sql = 'INSERT INTO Categories (user_id, name, type) VALUES (?, ?, ?)';
        const result = await conn.query(sql, [user_id, name, type]);
        res.status(201).json({ message: 'Category created', categoryId: String(result.insertId) });
    } catch (error) {
        console.error('Error creating category:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.post('/api/finance/transaction', async (req, res) => {
    let conn;
    try {
        const { user_id, category_id, contact_id, description, amount, transaction_date } = req.body;
        if (!user_id || !category_id || !amount || !transaction_date) {
            return res.status(400).json({ message: 'user_id, category_id, amount, and transaction_date are required' });
        }
        conn = await pool.getConnection();
        const sql = `
            INSERT INTO Transactions 
                (user_id, category_id, contact_id, description, amount, transaction_date) 
            VALUES (?, ?, ?, ?, ?, ?)
        `;
        const result = await conn.query(sql, [
            user_id, category_id, contact_id || null, 
            description || null, amount, transaction_date
        ]);
        res.status(201).json({ message: 'Transaction logged', transactionId: String(result.insertId) });
    } catch (error) {
        console.error('Error logging transaction:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.post('/api/finance/debt', async (req, res) => {
    let conn;
    try {
        const { user_id, contact_id, type, initial_amount } = req.body;
        if (!user_id || !type || !contact_id || !initial_amount) {
            return res.status(400).json({ message: 'user_id, type, contact_id, and initial_amount are required' });
        }
        conn = await pool.getConnection();
        const sql = 'INSERT INTO Debts (user_id, contact_id, type, initial_amount, status) VALUES (?, ?, ?, ?, ?)';
        const result = await conn.query(sql, [user_id, contact_id, type, initial_amount, 'pending']);
        res.status(201).json({ message: 'Debt created', debtId: String(result.insertId) });
    } catch (error) {
        console.error('Error creating debt:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.put('/api/finance/debt/:debt_id', async (req, res) => {
    let conn;
    try {
        const { debt_id } = req.params;
        const { status, settled_amount } = req.body;
        if (!status) return res.status(400).json({ message: 'Status is required' });
        conn = await pool.getConnection();
        let sql, params;
        if (status === 'settled') {
            sql = 'UPDATE Debts SET status = ?, settled_amount = ? WHERE debt_id = ?';
            params = [status, settled_amount || null, debt_id];
        } else {
            // Repaired bug: 'params' was incorrect here
            sql = 'UPDATE Debts SET status = ?, settled_amount = NULL WHERE debt_id = ?';
            params = [status, debt_id]; 
        }
        const result = await conn.query(sql, params);
        if (result.affectedRows === 0) return res.status(404).json({ message: 'Debt not found' });
        res.status(200).json({ message: 'Debt updated' });
    } catch (error) {
        console.error('Error updating debt:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.post('/api/finance/contact', async (req, res) => {
    let conn;
    try {
        const { user_id, name, type } = req.body;
        if (!user_id || !name) return res.status(400).json({ message: 'user_id and name are required' });
        conn = await pool.getConnection();
        const sql = 'INSERT INTO Contacts (user_id, name, type) VALUES (?, ?, ?)';
        const result = await conn.query(sql, [user_id, name, type || null]);
        res.status(201).json({ 
            message: 'Contact created', 
            contact: {
                contact_id: String(result.insertId),
                user_id: user_id,
                name: name,
                type: type || null
            } 
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'Contact with this name already exists' });
        }
        console.error('Error creating contact:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

app.get('/api/finance/contacts/:user_id', async (req, res) => {
    let conn;
    try {
        const { user_id } = req.params;
        conn = await pool.getConnection();
        const sql = 'SELECT * FROM Contacts WHERE user_id = ? ORDER BY name ASC';
        const contacts = await conn.query(sql, [user_id]);
        res.status(200).json(contacts);
    } catch (error) {
        console.error('Error fetching contacts:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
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