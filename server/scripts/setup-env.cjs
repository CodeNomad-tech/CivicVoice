// Creates server/.env with a random JWT secret if it doesn't exist yet. Works on Windows, macOS and Linux.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) { console.log('server/.env already exists — leaving it alone.'); process.exit(0); }
const example = fs.readFileSync(path.join(__dirname, '..', '.env.example'), 'utf8');
fs.writeFileSync(envPath, example.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${crypto.randomBytes(48).toString('hex')}`));
console.log('Created server/.env with a fresh random JWT secret.');
