const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'pulse_db',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  // Connection timeout
  connectionTimeoutMillis: 5000,
});

let isConnected = false;

// Retries database connection on startup to withstand initial K8s orchestration delays
async function initDb(retries = 5, delay = 3000) {
  for (let i = 0; i < retries; i++) {
    try {
      const client = await pool.connect();
      isConnected = true;
      console.log('Successfully connected to PostgreSQL database!');
      
      // Initialize schema
      await client.query(`
        CREATE TABLE IF NOT EXISTS metrics_logs (
          id SERIAL PRIMARY KEY,
          title VARCHAR(100) NOT NULL,
          description TEXT NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
      `);

      // Seed table if empty
      const res = await client.query('SELECT COUNT(*) FROM metrics_logs');
      if (parseInt(res.rows[0].count, 10) === 0) {
        await client.query(`
          INSERT INTO metrics_logs (title, description) VALUES
          ('K8s Initial Deploy', 'PulseBoard deployed successfully to cluster.'),
          ('HPA Scale Up Test', 'Simulated system load triggered HPA scaling metrics.'),
          ('Liveness Probe Set', 'Liveness and Readiness configured on port 3000.');
        `);
        console.log('Seeded database with initial records.');
      }
      
      client.release();
      return true;
    } catch (err) {
      isConnected = false;
      console.error(`Database connection attempt ${i + 1} failed. Retrying in ${delay}ms...`, err.message);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  console.error('Could not connect to PostgreSQL. Running in offline/degraded mode.');
  return false;
}

module.exports = {
  pool,
  initDb,
  getIsConnected: () => isConnected,
  query: (text, params) => pool.query(text, params),
};
