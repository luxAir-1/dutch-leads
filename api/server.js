/**
 * Dutch Leads API Server
 * - Supabase Auth (Google OAuth)
 * - Stripe Payments
 * - Lead Downloads
 */

require('dotenv').config();
const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const { createClient } = require('@supabase/supabase-js');
const Stripe = require('stripe');

// Initialize
const PORT = process.env.PORT || 3000;
const STRIPE_SECRET = process.env.STRIPE_SECRET_KEY || 'sk_test_placeholder';
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;

const stripe = Stripe(STRIPE_SECRET);
const supabase = SUPABASE_URL && SUPABASE_SERVICE_KEY 
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)
  : null;

// Price IDs
const PRICES = {
  starter: process.env.PRICE_STARTER || 'price_STARTER',
  professional: process.env.PRICE_PROFESSIONAL || 'price_PROFESSIONAL',
  enterprise: process.env.PRICE_ENTERPRISE || 'price_ENTERPRISE'
};

// MIME types
const MIME = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.csv': 'text/csv',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

// Helper: Parse JSON body
async function parseBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); }
      catch { resolve({}); }
    });
  });
}

// Helper: Send JSON response
function sendJson(res, data, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  });
  res.end(JSON.stringify(data));
}

// Helper: Verify Supabase auth token
async function verifyAuth(req) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  
  const token = auth.slice(7);
  if (!supabase) return { id: 'demo', email: 'demo@example.com' }; // Demo mode
  
  const { data: { user }, error } = await supabase.auth.getUser(token);
  return error ? null : user;
}

// API Routes
const routes = {
  // Health check
  'GET /api/health': async (req, res) => {
    sendJson(res, { 
      status: 'ok', 
      timestamp: new Date().toISOString(),
      supabase: !!supabase,
      stripe: !!STRIPE_SECRET && !STRIPE_SECRET.includes('placeholder')
    });
  },

  // Get config for frontend
  'GET /api/config': async (req, res) => {
    sendJson(res, {
      supabaseUrl: SUPABASE_URL,
      supabaseAnonKey: SUPABASE_ANON_KEY,
      stripeKey: process.env.STRIPE_PUBLISHABLE_KEY || 'pk_test_placeholder',
      prices: PRICES
    });
  },

  // Create Stripe checkout session
  'POST /api/checkout': async (req, res) => {
    const user = await verifyAuth(req);
    if (!user) return sendJson(res, { error: 'Unauthorized' }, 401);

    const { plan } = await parseBody(req);
    const priceId = PRICES[plan];
    
    if (!priceId || priceId.includes('placeholder')) {
      // Demo mode
      return sendJson(res, { 
        sessionId: 'cs_demo_' + Date.now(),
        url: '/success.html?plan=' + plan,
        demo: true
      });
    }

    try {
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        payment_method_types: ['card'],
        line_items: [{ price: priceId, quantity: 1 }],
        success_url: process.env.SUCCESS_URL || 'http://localhost:3000/success.html?plan=' + plan,
        cancel_url: process.env.CANCEL_URL || 'http://localhost:3000/',
        customer_email: user.email,
        metadata: { 
          user_id: user.id, 
          plan: plan 
        }
      });
      
      sendJson(res, { sessionId: session.id, url: session.url });
    } catch (err) {
      console.error('Stripe error:', err);
      sendJson(res, { error: err.message }, 500);
    }
  },

  // Stripe webhook
  'POST /api/webhook': async (req, res) => {
    const sig = req.headers['stripe-signature'];
    let body = '';
    for await (const chunk of req) body += chunk;
    
    try {
      const event = stripe.webhooks.constructEvent(body, sig, STRIPE_WEBHOOK_SECRET);
      
      if (event.type === 'checkout.session.completed') {
        const session = event.data.object;
        const { user_id, plan } = session.metadata || {};
        
        // Update user's purchase in Supabase
        if (supabase && user_id) {
          await supabase.from('purchases').insert({
            user_id,
            plan,
            amount: session.amount_total,
            stripe_session_id: session.id,
            created_at: new Date().toISOString()
          });
        }
        
        console.log('Payment successful:', { user_id, plan });
      }
      
      sendJson(res, { received: true });
    } catch (err) {
      console.error('Webhook error:', err);
      sendJson(res, { error: err.message }, 400);
    }
  },

  // Get user's purchases
  'GET /api/purchases': async (req, res) => {
    const user = await verifyAuth(req);
    if (!user) return sendJson(res, { error: 'Unauthorized' }, 401);
    
    if (!supabase) {
      return sendJson(res, { purchases: [] });
    }

    const { data, error } = await supabase
      .from('purchases')
      .select('*')
      .eq('user_id', user.id);
    
    if (error) return sendJson(res, { error: error.message }, 500);
    sendJson(res, { purchases: data });
  },

  // Download leads
  'GET /api/download/:plan': async (req, res, params) => {
    const user = await verifyAuth(req);
    if (!user) return sendJson(res, { error: 'Unauthorized' }, 401);

    const plan = params.plan;
    const file = path.join(__dirname, '..', 'data', `leads-${plan}.csv`);
    
    if (!fs.existsSync(file)) {
      return sendJson(res, { error: 'File not found' }, 404);
    }

    // Log download
    if (supabase) {
      await supabase.from('downloads').insert({
        user_id: user.id,
        plan,
        downloaded_at: new Date().toISOString()
      });
    }

    res.writeHead(200, {
      'Content-Type': 'text/csv',
      'Content-Disposition': `attachment; filename="dutch-leads-${plan}.csv"`
    });
    fs.createReadStream(file).pipe(res);
  }
};

// Static file server
function serveStatic(req, res, pathname) {
  let filePath = pathname === '/' ? '/index.html' : pathname;
  filePath = path.join(__dirname, '..', 'public', filePath);
  
  const ext = path.extname(filePath);
  const contentType = MIME[ext] || 'application/octet-stream';
  
  fs.readFile(filePath, (err, data) => {
    if (err) {
      // Try root folder for success.html
      filePath = path.join(__dirname, '..', pathname);
      fs.readFile(filePath, (err2, data2) => {
        if (err2) {
          res.writeHead(404);
          res.end('Not found');
        } else {
          res.writeHead(200, { 'Content-Type': contentType });
          res.end(data2);
        }
      });
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(data);
    }
  });
}

// Server
const server = http.createServer(async (req, res) => {
  const { pathname, query } = url.parse(req.url, true);
  const method = req.method;
  
  // CORS preflight
  if (method === 'OPTIONS') {
    res.writeHead(200, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
    });
    return res.end();
  }
  
  // API routes
  const routeKey = `${method} ${pathname}`;
  const routeHandler = routes[routeKey];
  
  if (routeHandler) {
    return routeHandler(req, res);
  }
  
  // Dynamic routes
  if (pathname.startsWith('/api/download/')) {
    const plan = pathname.split('/')[3];
    return routes['GET /api/download/:plan'](req, res, { plan });
  }
  
  // Static files
  serveStatic(req,	res, pathname);
});

server.listen(PORT, () => {
  console.log('\n' + '='.repeat(50));
  console.log('  DUTCH LEADS API');
  console.log('='.repeat(50));
  console.log(`  Server: http://localhost:${PORT}`);
  console.log(`  Supabase: ${supabase ? '✅ Connected' : '❌ Not configured'}`);
  console.log(`  Stripe: ${STRIPE_SECRET && !STRIPE_SECRET.includes('placeholder') ? '✅ Configured' : '❌ Demo mode'}`);
  console.log('='.repeat(50) + '\n');
});