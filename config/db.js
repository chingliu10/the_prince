import mariadb from 'mariadb';

// Create the connection pool
const pool = mariadb.createPool({
    host: 'localhost',
    user: 'root',
    password: '12345',      // Using your password
    database: 'the_prince', // Using our new database
    port: 3330,             // Using your custom port
    connectionLimit: 5,
    bigIntAsNumber: true
});

// Export the pool to be used in other files
export default pool;