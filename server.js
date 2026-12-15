// CES — Zero-dependency Node.js server
// Uses only built-in Node modules — no npm install needed
// Run:  node server.js
// Open: http://localhost:3000

const http = require('http');
const fs   = require('fs');
const path = require('path');
const zlib = require('zlib');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const ROOT = __dirname;
const PAGES = new Set(['index.html', 'admin.html', 'student.html', 'paper-preview.html', 'examination-policy.html', 'logo.png', 'logo 2.png', 'robots.txt']);

const apiOrigin = process.env.PORTAL_API_ORIGIN ? new URL(process.env.PORTAL_API_ORIGIN) : null;
if (apiOrigin && (!['http:', 'https:'].includes(apiOrigin.protocol) || apiOrigin.origin !== process.env.PORTAL_API_ORIGIN)) {
  throw new Error('PORTAL_API_ORIGIN must be an HTTP or HTTPS origin');
}
const portalConnections = apiOrigin ? ` ${apiOrigin.origin} ${apiOrigin.origin.replace(/^http/, 'ws')}` : '';
const developmentConnections = process.env.NODE_ENV === 'production' ? ''
  : ' http://127.0.0.1:4000 http://localhost:4000 ws://127.0.0.1:4000 ws://localhost:4000';
const pagePolicy = [
  "default-src 'self'", "base-uri 'self'", "object-src 'none'",
  "form-action 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob:", "media-src 'self' data: blob:",
  `connect-src 'self'${portalConnections}${developmentConnections}`
].join('; ');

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

function publicFile(requestUrl) {
  if (!requestUrl.startsWith('/')) return null;
  let file;
  try {
    file = decodeURIComponent(requestUrl.split('?')[0]).slice(1) || 'index.html';
  } catch {
    return null;
  }
  if (PAGES.has(file) || /^(?:css\/(?:[\w-]+\/)*[\w-]+\.css|js\/(?:[\w-]+\/)*[\w-][\w.-]*\.js)$/.test(file)) return file;
  return null;
}

const server = http.createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end();
  }
  const file = publicFile(req.url);
  const filePath = file && path.join(ROOT, file);
  if (!filePath || await fs.promises.realpath(filePath).catch(() => null) !== filePath) {
    res.writeHead(404);
    return res.end('Not found');
  }
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500);
      return res.end(err.code === 'ENOENT' ? 'Not found' : 'Server error');
    }

    const headers = {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': ext === '.html' ? 'no-cache' : (req.url.includes('?v=') ? 'public, max-age=31536000, immutable' : 'no-cache'),
      'Vary': 'Accept-Encoding',
    };
    if (ext === '.html') {
      const isPreview = file === 'paper-preview.html';
      const portalFrameSource = file === 'admin.html' ? " 'self'" : '';
      const policy = `${pagePolicy}; frame-ancestors ${isPreview ? "'self'" : "'none'"}; frame-src${portalFrameSource} https://drive.google.com https://www.youtube.com https://player.vimeo.com`;
      headers['Content-Security-Policy'] = policy;
      headers['Content-Security-Policy-Report-Only'] = policy.replace("script-src 'self' 'unsafe-inline'", "script-src 'self'");
      headers['X-Frame-Options'] = isPreview ? 'SAMEORIGIN' : 'DENY';
      headers['Referrer-Policy'] = 'strict-origin-when-cross-origin';
      headers['Permissions-Policy'] = 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()';
    }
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

module.exports = { publicFile };

if (require.main === module) server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  ╔══════════════════════════════════════╗');
  console.log('  ║   CES — College Examination System   ║');
  console.log('  ╠══════════════════════════════════════╣');
  console.log(`  ║   Running at: http://${HOST}:${PORT}   ║`);
  console.log('  ║                                      ║');
  console.log('  ║   Student  → select "Student"        ║');
  console.log('  ║   Admin    → select "Examiner/Admin" ║');
  console.log('  ║   Backend → run backend on :4000     ║');
  console.log('  ╚══════════════════════════════════════╝');
  console.log('');
  console.log('  Press Ctrl+C to stop the server.');
  console.log('');
});
