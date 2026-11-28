'use strict';
// SMTP when SMTP_URL is set; otherwise every email is written to data/outbox/*.eml so demos work offline.
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const cfg = require('./config');

const live = !!cfg.SMTP_URL;
const transport = live ? nodemailer.createTransport(cfg.SMTP_URL) : nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const TIER = { winner: 'Winner', runner_up: 'First runner-up', second_runner_up: 'Second runner-up', finalist: 'Finalist', participant: 'Participant', special: 'Special award' };

async function sendCertificateEmail(cert, ev, url, dir) {
  const tier = cert.tier === 'special' && cert.award ? cert.award : TIER[cert.tier], thumb = path.join(dir, 'thumb.png'), attachments = [];
  if (fs.existsSync(thumb)) attachments.push({ filename: 'certificate.png', path: thumb, cid: 'thumb@cert' });
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#14213D">
  <h2 style="margin:0 0 4px;color:#E4600A">Congratulations, ${esc(cert.name.split(' ')[0])}!</h2>
  <p style="margin:0 0 16px">Your <b>${esc(tier)}</b> certificate for <b>${esc(ev.name)}</b> is ready.</p>
  ${attachments.length ? '<img src="cid:thumb@cert" width="260" style="border-radius:12px;display:block;margin-bottom:16px" alt="Your certificate">' : ''}
  <p><a href="${esc(url)}" style="background:#12A150;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Open your animated certificate</a></p>
  <p style="font-size:13px;color:#59627A">From that page you can download it, share it on LinkedIn, or add it to your profile.<br>Verification ID: ${esc(cert.verificationId)}</p></div>`;
  const msg = { from: cfg.MAIL_FROM, to: cert.email, subject: `Your ${tier} certificate: ${ev.name}`, html, text: `Congratulations ${cert.name}! Your ${tier} certificate for ${ev.name}: ${url}`, attachments };
  const info = await transport.sendMail(msg);
  if (!live) { const f = path.join(cfg.DATA, 'outbox', cert.verificationId + '.eml'); fs.writeFileSync(f, info.message); return { mode: 'outbox' }; }
  return { mode: 'smtp' };
}
module.exports = { sendCertificateEmail, live };
