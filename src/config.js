'use strict';
const path = require('path');
const fs = require('fs');
// tiny .env loader (no dotenv dependency)
(function loadEnv() {
  const file = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(file)) return;
  fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (!m || line.trim().startsWith('#')) return;
    let v = m[2]; if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  });
})();

const ROOT = path.join(__dirname, '..');
const DATA = path.resolve(ROOT, process.env.DATA_DIR || 'data');
fs.mkdirSync(path.join(DATA, 'media'), { recursive: true });
fs.mkdirSync(path.join(DATA, 'outbox'), { recursive: true });

module.exports = {
  ROOT, DATA,
  MEDIA: path.join(DATA, 'media'),
  FONTS: path.join(ROOT, 'assets', 'fonts'),
  PORT: Number(process.env.PORT || 3000),
  BASE_URL: (process.env.BASE_URL || ('http://localhost:' + (process.env.PORT || 3000))).replace(/\/+$/, ''),
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'admin123',
  CERT_SECRET: process.env.CERT_SECRET || 'dev-only-secret-change-me',
  OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',
  OPENAI_MODEL: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  OPENAI_BASE_URL: process.env.OPENAI_BASE_URL || undefined,
  SMTP_URL: process.env.SMTP_URL || '',
  MAIL_FROM: process.env.MAIL_FROM || 'HackIndia <certificates@example.com>',
  ORG_NAME: process.env.ORG_NAME || 'HackIndia',
  LINKEDIN_ORG_ID: process.env.LINKEDIN_ORG_ID || '',
  // video budget: everything we hand to a participant must stay under 3 MB
  SIZE_LIMIT: 3 * 1024 * 1024,
  SIZE_BUDGET: Math.round(2.6 * 1024 * 1024),
  VIDEO_WIDTH: Number(process.env.VIDEO_WIDTH || 720),
  VIDEO_FPS: Number(process.env.VIDEO_FPS || 30),
  RENDER_WORKERS: Number(process.env.RENDER_WORKERS || Math.max(1, Math.min(6, require('os').cpus().length - 1))),
};
