const express = require('express');
const { Pool } = require('pg');
const redis = require('redis');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const rateLimit = require('express-rate-limit');

// OpenTelemetry setup
const { NodeSDK } = require('@opentelemetry/sdk-node');
const { getNodeAutoInstrumentations } = require('@opentelemetry/auto-instrumentations-node');
const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-http');

const sdk = new NodeSDK({
  traceExporter: new OTLPTraceExporter({
    url: process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://alloy:4318/v1/traces',
  }),
  instrumentations: [getNodeAutoInstrumentations()],
});

if (process.env.ENABLE_TRACING === 'true') {
  sdk.start();
}

const app = express();
const PORT = process.env.PORT || 8080;

// Security middleware
app.use(helmet());
app.use(cors());
app.use(compression());
app.use(express.json());

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', limiter);

// Database connection pool with optimized settings
const pool = new Pool({
  host: process.env.DB_HOST || 'postgres',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'shopmicro',
  port: Number(process.env.DB_PORT || 5432),
  max: 20, // maximum number of clients in pool
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

// Redis client with retry strategy
const cache = redis.createClient({
  url: process.env.REDIS_URL || 'redis://redis:6379',
  socket: {
    reconnectStrategy: (retries) => Math.min(retries * 50, 1000),
  },
});

cache.connect().catch(console.error);

// Health check endpoint
app.get('/health', async (req, res) => {
  const health = {
    status: 'healthy',
    service: 'backend',
    timestamp: new Date().toISOString(),
    checks: {}
  };

  try {
    // Check database
    const dbStart = Date.now();
    await pool.query('SELECT 1');
    health.checks.database = {
      status: 'up',
      latency: Date.now() - dbStart
    };
  } catch (err) {
    health.checks.database = {
      status: 'down',
      error: err.message
    };
    health.status = 'degraded';
  }

  try {
    // Check Redis
    const redisStart = Date.now();
    await cache.ping();
    health.checks.redis = {
      status: 'up',
      latency: Date.now() - redisStart
    };
  } catch (err) {
    health.checks.redis = {
      status: 'down',
      error: err.message
    };
    health.status = 'degraded';
  }

  res.status(health.status === 'healthy' ? 200 : 503).json(health);
});

// Metrics endpoint for Prometheus
app.get('/metrics', async (req, res) => {
  const metrics = {
    http_requests_total: 0,
    database_queries_total: 0,
    cache_hits_total: 0,
    cache_misses_total: 0,
    active_connections: pool.totalCount,
    idle_connections: pool.idleCount,
    waiting_requests: pool.waitingCount
  };
  res.set('Content-Type', 'text/plain');
  res.send(Object.entries(metrics).map(([k, v]) => `${k} ${v}`).join('\n'));
});

// Products endpoint with caching
app.get('/api/products', async (req, res) => {
  const startTime = Date.now();
  
  try {
    // Try cache first
    const cached = await cache.get('products');
    if (cached) {
      metrics.cache_hits_total++;
      res.set('X-Cache', 'HIT');
      return res.json(JSON.parse(cached));
    }
    metrics.cache_misses_total++;

    // Query database
    const result = await pool.query(
      'SELECT id, name, price, description, category, stock FROM products ORDER BY id'
    );
    
    // Cache for 30 seconds
    await cache.setEx('products', 30, JSON.stringify(result.rows));
    
    res.set('X-Cache', 'MISS');
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching products:', err);
    res.status(500).json({ 
      error: 'database_error',
      message: 'Unable to fetch products'
    });
  }
});

// Product by ID endpoint
app.get('/api/products/:id', async (req, res) => {
  const { id } = req.params;
  
  try {
    const result = await pool.query(
      'SELECT id, name, price, description, category, stock FROM products WHERE id = $1',
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'not_found' });
    }
    
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error fetching product:', err);
    res.status(500).json({ error: 'database_error' });
  }
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received, shutting down gracefully');
  await pool.end();
  await cache.quit();
  if (process.env.ENABLE_TRACING === 'true') {
    await sdk.shutdown();
  }
  process.exit(0);
});

app.listen(PORT, () => {
  console.log(`Backend service listening on port ${PORT}`);
});