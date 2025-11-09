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
    // This correctly gets the local date and converts it to YYYY-MM-DD
    const today = new Date();
    const offset = today.getTimezoneOffset();
    const localToday = new Date(today.getTime() - (offset*60*1000));
    return localToday.toISOString().split('T')[0];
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
 * @query   ?date=YYYY-MM-DD (Optional date to view)
 */
app.get('/dashboard', async (req, res) => {
    try {
        const dateToView = req.query.date || getTodayDate();
        const userId = 1; // For now, we hard-code user 1

        // 1. Set up the API URLs
        const habitsApiUrl = `http://localhost:${PORT}/api/dashboard/${userId}/${dateToView}`;
        const statsApiUrl = `http://localhost:${PORT}/api/stats/${userId}`;
        const weeklyApiUrl = `http://localhost:${PORT}/api/progress/weekly/${userId}`; 

        // 2. Call all THREE APIs in parallel
        const [habitsResponse, statsResponse, weeklyResponse] = await Promise.all([
            axios.get(habitsApiUrl),
            axios.get(statsApiUrl),
            axios.get(weeklyApiUrl)
        ]);
        
        const habits = habitsResponse.data;
        const stats = statsResponse.data;
        const weeklyProgress = weeklyResponse.data; 

        // 3. Render the page with ALL the data
        res.render('dashboard', {
            habits: habits,
            stats: stats,
            weeklyProgress: weeklyProgress, 
            viewingDate: dateToView // Pass the date we are viewing
        });

    } catch (err) {
        console.error("Error loading dashboard:", err);
        // Check for underlying API error
        if (err.response) {
            console.error("API Error:", err.response.data);
        }
        res.status(500).send("Error loading dashboard. Check server console.");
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
        
        res.status(201).json({
            message: 'User created successfully',
            userId: String(result.insertId) // Convert BigInt to String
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

/**
 * @route   POST /api/setup
 * @desc    One-time setup to create all 7 default habits for a user
 */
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
        
        res.status(201).json({
            message: 'Log saved successfully',
            logId: String(result.insertId), // Convert BigInt to String
            affectedRows: result.affectedRows
        });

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
 * @param   user_id (e.g., /api/stats/1)
 */
app.get('/api/stats/:user_id', async (req, res) => {

    // --- 1. Calculate Days Remaining ---
    // ======== REPAIR 1 OF 2 ========
    // Use UTC date string to avoid local timezone issues
    const missionStartDate = new Date('2025-11-05T00:00:00Z'); // Day 1 at UTC midnight
    // ===============================

    const missionEndDate = new Date(missionStartDate);
    missionEndDate.setDate(missionStartDate.getDate() + 1000);
    
    // Get today's date, also normalized to UTC midnight
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0); 
    
    const diffTime = missionEndDate.getTime() - today.getTime();
    let days_remaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (days_remaining < 0) {
        days_remaining = 0;
    }

    let conn;
    try {
        const { user_id } = req.params;
        conn = await pool.getConnection();

        // 2. Get the user's total number of "core" habits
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

        // 3. Get all completed logs for the last 30 days
        const logsSql = `
            SELECT log_date, COUNT(log_id) AS completed_count
            FROM Habit_Logs
            WHERE user_id = ? AND completed = 1 AND log_date >= CURDATE() - INTERVAL 29 DAY 
            GROUP BY log_date
            ORDER BY log_date DESC;
        `;
        const logs = await conn.query(logsSql, [user_id]); 

        // 4. Process the logs in Node.js to calculate stats
        const logMap = {};
        for (const log of logs) {
            const dateString = log.log_date.toISOString().split('T')[0];
            logMap[dateString] = log.completed_count;
        }

        let successDays = 0;
        let currentStreak = 0;
        let streakBroken = false;
        const todayDate = new Date(); // Use a fresh date object for the loop

        for (let i = 0; i < 30; i++) {
            const dateToCheck = new Date(todayDate);
            dateToCheck.setDate(todayDate.getDate() - i);
            const dateString = dateToCheck.toISOString().split('T')[0];
            
            const completedCount = logMap[dateString] || 0;
            const isSuccessDay = (completedCount >= totalHabits);

            if (isSuccessDay) {
                successDays++;
                if (!streakBroken) {
                    currentStreak++;
                }
            } else {
                if (i > 0) {
                    streakBroken = true;
                }
            }
        }
        
        const compliance_30_day = Math.round((successDays / 30) * 100);

        // 5. Send the final report
        res.status(200).json({
            days_remaining: days_remaining,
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

/**
 * @route   POST /api/habits/update-goals
 * @desc    One-time script to set the weekly goals for our 7 habits.
 * @body    { "user_id": 1 }
 */
app.post('/api/habits/update-goals', async (req, res) => {
    const { user_id } = req.body;
    if (!user_id) return res.status(400).json({ message: 'user_id required' });

    const goals = {
        "Coding": 7,
        "Exercise": 5,
        "Read Book": 7,
        "Brush Teeth (After Meals)": 7,
        "Eat Mindfully": 7,
        "No Social Media (Before 1 PM)": 7,
        "Sleep Schedule": 7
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

/**
 * @route   GET /api/progress/weekly/:user_id
 * @desc    Get weekly progress for all habits (Mon-Sun)
 * @param   user_id
 */
app.get('/api/progress/weekly/:user_id', async (req, res) => {
    
    let conn;
    try {
        const { user_id } = req.params;
        conn = await pool.getConnection();

        // 1. Get all habits and their goals
        const habitsSql = 'SELECT habit_id, name, days_per_week_goal FROM Habits WHERE user_id = ?';
        const habits = await conn.query(habitsSql, [user_id]);

        // 2. Get all completed logs for the *current week*
        const logsSql = `
            SELECT habit_id, COUNT(log_id) AS actual
            FROM Habit_Logs
            WHERE 
                user_id = ? AND 
                completed = 1 AND 
                WEEK(log_date, 1) = WEEK(CURDATE(), 1) AND 
                YEAR(log_date) = YEAR(CURDATE())
            GROUP BY habit_id;
        `;
        const logs = await conn.query(logsSql, [user_id]);

        // 3. Map the logs for easy lookup
        const logMap = {};
        for (const log of logs) {
            logMap[log.habit_id] = log.actual;
        }

        // 4. Calculate progress for each habit
        const weeklyProgress = habits.map(habit => {
            const goal = habit.days_per_week_goal || 7;
            const actual = logMap[habit.habit_id] || 0;
            
            let percent = Math.round((actual / goal) * 100);
            if (percent > 100) {
                percent = 100;
            }
            
            return {
                name: habit.name,
                actual: actual,
                goal: goal,
                percent: percent
            };
        });
        
        // Calculate the "Total" (Average of all percentages)
        const totalPercent = weeklyProgress.reduce((sum, h) => sum + h.percent, 0);
        const total = weeklyProgress.length > 0 
            ? Math.round(totalPercent / weeklyProgress.length) 
            : 0;

        res.status(200).json({
            habits: weeklyProgress,
            total: total
        });

    } catch (error) {
        console.error('Error fetching weekly progress:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

/**
 * @route   GET /api/mission/:user_id
 * @desc    Get the 1000-day mission heatmap data
 * @param   user_id
 */
app.get('/api/mission/:user_id', async (req, res) => {
    
    let conn;
    try {
        const { user_id } = req.params;
        
        // ======== REPAIR 2 OF 2 ========
        // Use UTC date string to avoid local timezone issues
        const missionStartDate = new Date('2025-11-05T00:00:00Z'); // Day 1 at UTC midnight
        // ===============================

        // Get today's date, also normalized to UTC midnight
        const today = new Date();
        today.setUTCHours(0, 0, 0, 0); 

        conn = await pool.getConnection();

        // 1. Get the user's total number of "core" habits
        const habitCountSql = 'SELECT COUNT(habit_id) AS total_habits FROM Habits WHERE user_id = ?';
        const habitCountRows = await conn.query(habitCountSql, [user_id]);
        const totalHabits = habitCountRows[0].total_habits;

        if (totalHabits === 0) {
            return res.status(200).json([]); // No habits, send empty array
        }

        // 2. Get all "success" days (days where all habits were completed)
        const successSql = `
            SELECT log_date
            FROM Habit_Logs
            WHERE user_id = ? AND completed = 1
            GROUP BY log_date
            HAVING COUNT(log_id) >= ?;
        `;
        const successLogs = await conn.query(successSql, [user_id, totalHabits]);

        // 3. Create a Set for fast lookup of success dates
        const successSet = new Set(
            successLogs.map(log => log.log_date.toISOString().split('T')[0])
        );

        // 4. Generate the 1000-day data array
        const missionData = [];
        for (let i = 0; i < 1000; i++) {
            const day = new Date(missionStartDate);
            day.setDate(missionStartDate.getDate() + i);
            // No setHours needed, we are just using the date part

            const dateString = day.toISOString().split('T')[0];
            let status = '';

            // Compare UTC timestamps
            if (day.getTime() > today.getTime()) {
                status = 'future'; // Day is in the future
            } else if (successSet.has(dateString)) {
                status = 'success'; // Day was a success
            } else if (day.getTime() === today.getTime()) {
                status = 'pending'; // Day is today, but not yet a success
            } else {
                status = 'fail'; // Day is in the past and was not a success
            }

            missionData.push({
                day: i + 1,
                date: dateString,
                status: status
            });
        }

        res.status(200).json(missionData);

    } catch (error) {
        console.error('Error fetching mission data:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});


/**
 * @route   GET /mission
 * @desc    Show the 1000-day mission heatmap
 */
app.get('/mission', async (req, res) => {
    try {
        const userId = 1; // Hard-code user 1

        // 1. Call your API to get the 1000-day mission data
        const apiUrl = `http://localhost:${PORT}/api/mission/${userId}`;
        const response = await axios.get(apiUrl);
        const missionData = response.data;

        // 2. Render the mission page
        res.render('mission', {
            missionData: missionData
        });

    } catch (err) {
        console.error("Error loading mission page:", err);
        res.status(500).send("Error loading mission page.");
    }
});

/**
 * @route   POST /api/projects
 * @desc    Create a new project
 * @body    { "user_id": 1, "name": "Odin", "description": "..." }
 */
app.post('/api/projects', async (req, res) => {
    let conn;
    try {
        const { user_id, name, description } = req.body;

        if (!user_id || !name) {
            return res.status(400).json({ message: 'user_id and name are required' });
        }

        conn = await pool.getConnection();
        const sql = 'INSERT INTO Projects (user_id, name, description, status) VALUES (?, ?, ?, ?)';
        const result = await conn.query(sql, [user_id, name, description || null, 'planning']);

        res.status(201).json({
            message: 'Project created successfully',
            projectId: String(result.insertId)
        });

    } catch (error) {
        console.error('Error creating project:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

/**
 * @route   GET /api/projects/:user_id
 * @desc    Get all projects for a user
 * @param   user_id
 */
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


/**
 * @route   GET /arsenal
 * @desc    Show the Arsenal page with projects, books, etc.
 */
app.get('/arsenal', async (req, res) => {
    try {
        const userId = 1; // Hard-code user 1

        // 1. Set up the API URLs
        const projectsApiUrl = `http://localhost:${PORT}/api/projects/${userId}`;
        const booksApiUrl = `http://localhost:${PORT}/api/books/${userId}`; // <-- NEW

        // 2. Call both APIs in parallel
        const [projectsResponse, booksResponse] = await Promise.all([
            axios.get(projectsApiUrl),
            axios.get(booksApiUrl) // <-- NEW
        ]);

        const projects = projectsResponse.data;
        const books = booksResponse.data; // <-- NEW

        // 3. Calculate book progress
        const booksRead = books.filter(book => book.status === 'read').length;
        const bookGoal = 18; // Your minimum goal
        const bookProgressPercent = Math.round((booksRead / bookGoal) * 100);

        // 4. Render the arsenal page
        res.render('arsenal', {
            projects: projects,
            books: books, // <-- Pass the book list
            bookStats: { // <-- Pass the calculated stats
                read: booksRead,
                goal: bookGoal,
                percent: bookProgressPercent
            }
        });

    } catch (err) {
        console.error("Error loading arsenal page:", err);
        res.status(500).send("Error loading arsenal page.");
    }
});

/**
 * @route   PUT /api/projects/:project_id
 * @desc    Update a project's status or progress
 * @body    { "status": "active", "progress_percent": 25 }
 */
app.put('/api/projects/:project_id', async (req, res) => {
    let conn;
    try {
        const { project_id } = req.params;
        const { status, progress_percent } = req.body;

        // 1. Validation
        if (!status && progress_percent === undefined) {
            return res.status(400).json({ message: 'Must provide at least a status or progress_percent' });
        }

        // 2. Build the query dynamically
        //    This is safer and allows updating one or both fields.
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

        if (fieldsToUpdate.length === 0) {
             return res.status(400).json({ message: 'No valid fields provided to update' });
        }
        
        queryParams.push(project_id); // Add the project_id for the WHERE clause

        // 3. Get connection and run the UPDATE query
        conn = await pool.getConnection();
        const sql = `UPDATE Projects SET ${fieldsToUpdate.join(', ')} WHERE project_id = ?`;
        
        const result = await conn.query(sql, queryParams);

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Project not found' });
        }

        res.status(200).json({ message: 'Project updated successfully' });

    } catch (error) {
        console.error('Error updating project:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

/**
 * @route   POST /api/books
 * @desc    Add a new book to the reading list
 * @body    { "user_id": 1, "title": "...", "author": "...", "status": "to_read" }
 */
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

        res.status(201).json({
            message: 'Book added successfully',
            bookId: String(result.insertId)
        });

    } catch (error) {
        console.error('Error creating book:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

/**
 * @route   GET /api/books/:user_id
 * @desc    Get all books for a user
 * @param   user_id
 */
app.get('/api/books/:user_id', async (req, res) => {
    let conn;
    try {
        const { user_id } = req.params;

        conn = await pool.getConnection();
        // We'll order by status, so "Reading" is at the top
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


/**
 * @route   POST /api/books/bulk
 * @desc    Add multiple books to the reading list at once
 * @body    { "user_id": 1, "books": [ { "title": "...", "author": "..." }, ... ] }
 */
app.post('/api/books/bulk', async (req, res) => {
    let conn;
    try {
        const { user_id, books } = req.body;

        if (!user_id || !books || !Array.isArray(books) || books.length === 0) {
            return res.status(400).json({ message: 'user_id and a non-empty books array are required' });
        }

        conn = await pool.getConnection();
        
        // Start a transaction
        await conn.beginTransaction(); 
        
        const sql = 'INSERT INTO Books (user_id, title, author, status) VALUES (?, ?, ?, ?)';
        
        let addedCount = 0;
        
        // Loop over the array of books and insert each one
        for (const book of books) {
            if (!book.title) {
                // Skip if a book is missing a title
                continue; 
            }
            
            await conn.query(sql, [
                user_id,
                book.title,
                book.author || null,
                book.status || 'to_read' // Default to 'to_read'
            ]);
            addedCount++;
        }

        // Commit all changes at once
        await conn.commit(); 

        res.status(201).json({
            message: `Successfully added ${addedCount} books.`
        });

    } catch (error) {
        if (conn) await conn.rollback(); // If any book fails, undo all of them
        console.error('Error in bulk book add:', error);
        res.status(500).json({ message: 'Internal server error' });
    } finally {
        if (conn) conn.release();
    }
});

/**
 * @route   PUT /api/books/:book_id
 * @desc    Update a book's status
 * @body    { "status": "reading" }
 */
app.put('/api/books/:book_id', async (req, res) => {
    let conn;
    try {
        const { book_id } = req.params;
        const { status } = req.body;

        // 1. Validation
        if (!status) {
            return res.status(400).json({ message: 'Status is required' });
        }
        // Check for valid status
        const validStatuses = ['to_read', 'reading', 'read'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ message: 'Invalid status. Must be to_read, reading, or read.' });
        }

        // 2. Get connection and run the UPDATE query
        conn = await pool.getConnection();
        const sql = `UPDATE Books SET status = ? WHERE book_id = ?`;
        
        const result = await conn.query(sql, [status, book_id]);

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Book not found' });
        }

        res.status(200).json({ message: 'Book status updated successfully' });

    } catch (error) {
        console.error('Error updating book:', error);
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