const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

pool.on('error', (err) => {
    // Log only. Do not exit: on serverless this would kill in-flight requests.
    console.error('Unexpected error on idle client', err);
});

module.exports = pool;
