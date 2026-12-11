'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', 'dist');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

function createServer(role = 'public') {
  const base = path.join(ROOT, role);
  return http.createServer((req, res) => {
    const urlPath = req.url === '/' ? '/index.html' : req.url.split('?')[0];
    const file = path.normalize(path.join(base, urlPath));
    if (!file.startsWith(base)) {
      res.writeHead(403);
      res.end('forbidden');
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  });
}

if (require.main === module) {
  const role = process.argv[2] || 'public';
  const port = Number(process.env.PORT || 8080);
  createServer(role).listen(port, () => {
    process.stdout.write(`[serve] ${role} 产物已在 http://127.0.0.1:${port}/ 提供（Ctrl+C 退出）\n`);
  });
}

module.exports = { createServer };
