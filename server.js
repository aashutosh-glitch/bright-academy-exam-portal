// CES — Zero-dependency Node.js server
// Uses only built-in Node modules — no npm install needed
// Run:  node server.js
// Open: http://localhost:3000

const http = require('http');
const fs   = require('fs');
const path = require('path');
const zlib = require('zlib');

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.js':   'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.txt':  'text/plain; charset=utf-8',
  '.png':  'image/png',
  '.ico':  'image/x-icon',
  '.svg':  'image/svg+xml',
};

const server = http.createServer((req, res) => {
  // Strip query strings
  let urlPath = req.url.split('?')[0];

  // Default to index.html
  if (urlPath === '/' || urlPath === '') urlPath = '/index.html';

  const filePath = path.join(ROOT, urlPath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';

  // Security: prevent path traversal
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      // If file not found, serve index.html (SPA fallback)
      if (err.code === 'ENOENT') {
        fs.readFile(path.join(ROOT, 'index.html'), (e2, d2) => {
          if (e2) { res.writeHead(500); return res.end('Server error'); }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(d2);
        });
      } else {
        res.writeHead(500);
        res.end('Server error');
      }
      return;
    }

    const headers = {
      'Content-Type': contentType,
      'Cache-Control': ext === '.html' ? 'no-cache' : (req.url.includes('?v=') ? 'public, max-age=31536000, immutable' : 'no-cache'),
      'Vary': 'Accept-Encoding',
    };
    if (/\.(html|css|js|json|svg)$/.test(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      headers['Content-Encoding'] = 'gzip';
      res.writeHead(200, headers);
      return zlib.gzip(data, (error, compressed) => {
        if (error) return res.destroy(error);
        res.end(compressed);
      });
    }
    res.writeHead(200, headers);
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log('');
  console.log('  ╔══════════════════════════════════════╗');
  console.log('  ║   CES — College Examination System   ║');
  console.log('  ╠══════════════════════════════════════╣');
  console.log(`  ║   Running at: http://localhost:${PORT}   ║`);
  console.log('  ║                                      ║');
  console.log('  ║   Student  → select "Student"        ║');
  console.log('  ║   Admin    → select "Examiner/Admin" ║');
  console.log('  ║   Backend → run backend on :4000     ║');
  console.log('  ╚══════════════════════════════════════╝');
  console.log('');
  console.log('  Press Ctrl+C to stop the server.');
  console.log('');
});
