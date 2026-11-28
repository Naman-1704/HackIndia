'use strict';
const cfg = require('./config');
const R = require('./certificate');
const { verifyUrl } = require('./spec');
const { dateText } = require('./spec');

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsonScript = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const mb = (n) => (n / 1048576).toFixed(2) + ' MB';

const FONT_FACES = `
@font-face{font-family:Sora;font-weight:400;src:url(/fonts/Sora_400Regular.ttf) format('truetype');font-display:swap}
@font-face{font-family:Sora;font-weight:500;src:url(/fonts/Sora_500Medium.ttf) format('truetype');font-display:swap}
@font-face{font-family:Sora;font-weight:600;src:url(/fonts/Sora_600SemiBold.ttf) format('truetype');font-display:swap}
@font-face{font-family:Sora;font-weight:700;src:url(/fonts/Sora_700Bold.ttf) format('truetype');font-display:swap}
@font-face{font-family:'Playfair Display';font-weight:400;font-style:italic;src:url(/fonts/PlayfairDisplay_400Regular_Italic.ttf) format('truetype');font-display:swap}
@font-face{font-family:'Playfair Display';font-weight:400;src:url(/fonts/PlayfairDisplay_400Regular.ttf) format('truetype');font-display:swap}
@font-face{font-family:'Playfair Display';font-weight:700;src:url(/fonts/PlayfairDisplay_700Bold.ttf) format('truetype');font-display:swap}
@font-face{font-family:'Playfair Display';font-weight:900;src:url(/fonts/PlayfairDisplay_900Black.ttf) format('truetype');font-display:swap}
@font-face{font-family:'Noto Sans Devanagari';font-weight:400;src:url(/fonts/NotoSansDevanagari_400Regular.ttf) format('truetype');font-display:swap}
@font-face{font-family:'Noto Sans Devanagari';font-weight:700;src:url(/fonts/NotoSansDevanagari_700Bold.ttf) format('truetype');font-display:swap}`;

const CSS = FONT_FACES + `
:root{--ink:#14213D;--muted:#59627A;--line:#E3E7EE;--paper:#F7F8FA;--card:#FFFFFF;--orange:#FF7A1A;--orange-d:#C94F00;--green:#12A150;--green-d:#0B7A3B;--red:#B42318;--amber:#9A6700;--focus:#1D4ED8}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font-family:Sora,'Noto Sans Devanagari',system-ui,sans-serif;font-size:16px;line-height:1.55}
a{color:var(--green-d)}a:hover{color:var(--orange-d)}
:focus-visible{outline:3px solid var(--focus);outline-offset:2px;border-radius:6px}
.tri{height:5px;background:linear-gradient(90deg,var(--orange) 0 33.3%,#fff 33.3% 66.6%,var(--green) 66.6%)}
header.top{display:flex;align-items:center;justify-content:space-between;gap:12px 16px;flex-wrap:wrap;max-width:1120px;margin:0 auto;padding:18px 20px}
.brand{font-weight:700;font-size:22px;letter-spacing:-.3px;background:linear-gradient(90deg,var(--orange),var(--green));-webkit-background-clip:text;background-clip:text;color:transparent;text-decoration:none}
.brand small{display:block;font-size:12px;font-weight:500;color:var(--muted);-webkit-text-fill-color:var(--muted);letter-spacing:0}
form.find{display:flex;gap:8px;flex:1 1 240px;max-width:380px;min-width:0}form.find input{flex:1;min-width:0;width:100%}
input,button,select,textarea{font:inherit}
input[type=text],input[type=password],input[type=search],input[type=email],input[type=date],select,textarea{border:1.5px solid #C5CBD6;border-radius:10px;padding:10px 12px;background:#fff;color:var(--ink);min-width:0}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:10px;padding:11px 18px;font-weight:600;cursor:pointer;text-decoration:none;background:var(--ink);color:#fff;min-height:44px}
.btn:hover{filter:brightness(1.12);color:#fff}
.btn.green{background:var(--green-d)}.btn.orange{background:var(--orange-d)}
.btn.ghost{background:#fff;color:var(--ink);border:1.5px solid #C5CBD6}.btn.ghost:hover{background:#F0F3F7;color:var(--ink)}
.btn[disabled],.btn[aria-disabled=true]{opacity:.5;pointer-events:none}
main{max-width:1120px;margin:0 auto;padding:8px 20px 56px}
.status{display:flex;gap:14px;align-items:center;border-radius:14px;padding:14px 18px;margin:6px 0 22px;border:1.5px solid}
.status svg{flex:none}.status b{display:block;font-size:18px}.status span{font-size:14px;color:var(--muted)}
.status.valid{background:#E9F7EF;border-color:#9AD7B3}.status.valid b{color:var(--green-d)}
.status.revoked,.status.tampered{background:#FDEDEB;border-color:#F2B4AD}.status.revoked b,.status.tampered b{color:var(--red)}
.status.missing{background:#F1F3F6;border-color:#C5CBD6}
.grid{display:grid;grid-template-columns:minmax(0,520px) minmax(0,1fr);gap:36px;align-items:start}
.stage-wrap{position:relative}
.stage{aspect-ratio:1080/1350;width:100%;border-radius:22px;overflow:hidden;box-shadow:0 18px 50px rgba(20,33,61,.18);background:#FFF8F0}
.stage svg{display:block;width:100%;height:100%}
.stage.revoked{filter:grayscale(1) opacity(.55)}
.stamp{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none}
.stamp span{transform:rotate(-18deg);border:6px solid var(--red);color:var(--red);font-weight:700;font-size:clamp(34px,9vw,64px);padding:6px 24px;border-radius:12px;background:rgba(255,255,255,.75);letter-spacing:4px}
.tools{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}
h1{font-family:'Playfair Display','Noto Sans Devanagari',serif;font-size:clamp(30px,5vw,46px);line-height:1.1;margin:0 0 6px;font-weight:700;overflow-wrap:anywhere}
.tier{font-weight:700;letter-spacing:.04em;color:var(--orange-d);margin:0 0 4px}
.cite{font-family:'Playfair Display',serif;font-style:italic;font-size:19px;line-height:1.5;color:#2B3A5E;margin:14px 0 20px;max-width:56ch}
dl.facts{display:grid;grid-template-columns:max-content 1fr;gap:8px 22px;margin:0 0 22px;padding:16px 0;border-top:1.5px solid var(--line);border-bottom:1.5px solid var(--line)}
dl.facts dt{color:var(--muted);font-size:14px}dl.facts dd{margin:0;font-weight:500;overflow-wrap:anywhere}
.mono{font-variant-numeric:tabular-nums;letter-spacing:.04em;font-weight:600}
.actions{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.dl-list{margin:14px 0 0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.dl-list a{display:flex;flex-direction:column;border:1.5px solid var(--line);border-radius:12px;padding:10px 12px;text-decoration:none;color:var(--ink);background:#fff;min-height:44px}
.dl-list a:hover{border-color:var(--green)}.dl-list b{font-size:14px}.dl-list span{font-size:12.5px;color:var(--muted)}
.dl-list a[aria-disabled=true]{opacity:.5;pointer-events:none}
.how{margin-top:28px;font-size:14px;color:var(--muted);max-width:62ch}.how h2{font-size:16px;color:var(--ink);margin:0 0 6px}
.how code{background:#EDF0F4;border-radius:6px;padding:1px 6px;font-size:13px}
dialog{border:0;border-radius:18px;padding:0;width:min(560px,calc(100vw - 28px));box-shadow:0 30px 80px rgba(20,33,61,.35)}
dialog::backdrop{background:rgba(20,33,61,.55)}
.dlg{padding:22px}.dlg h2{margin:0 0 4px;font-size:21px}.dlg p.sub{margin:0 0 14px;color:var(--muted);font-size:14px}
.tabs{display:flex;gap:6px;margin:10px 0}.tabs button{border:1.5px solid #C5CBD6;background:#fff;border-radius:999px;padding:7px 14px;cursor:pointer;font-weight:600;color:var(--ink);min-height:40px}
.tabs button[aria-pressed=true]{background:var(--ink);color:#fff;border-color:var(--ink)}
textarea.cap{width:100%;min-height:150px;resize:vertical;line-height:1.5}
.steps{margin:14px 0 0;padding-left:20px;font-size:14px;color:#2B3A5E}.steps li{margin:4px 0}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:var(--ink);color:#fff;padding:11px 18px;border-radius:10px;font-weight:600;z-index:50;box-shadow:0 10px 30px rgba(0,0,0,.3)}
.center{max-width:560px;margin:64px auto;text-align:center}.center h1{font-size:34px}
.hero{max-width:760px;margin:40px auto 0;text-align:center;padding:0 4px}
.hero h1{font-size:clamp(34px,6vw,56px)}.hero p{color:var(--muted);font-size:18px;max-width:52ch;margin:10px auto 26px}
.hero form{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}.hero input{min-width:min(360px,100%);font-size:18px;letter-spacing:.04em}
.err{color:var(--red);font-weight:600}
footer{max-width:1120px;margin:0 auto;padding:0 20px 36px;color:var(--muted);font-size:13px}
@media(max-width:860px){.grid{grid-template-columns:1fr;gap:22px}.stage-wrap{max-width:520px;margin:0 auto;width:100%}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
`;

function shell(title, body, extraHead, scripts) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>${extraHead || ''}<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%2312A150'/%3E%3Cpath d='M9 17l5 5 9-11' stroke='white' stroke-width='3.5' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E">
<style>${CSS}</style></head><body><div class="tri"></div>
<header class="top"><a class="brand" href="/">${esc(cfg.ORG_NAME)}<small>Certificate verification</small></a>
<form class="find" action="/verify" method="get" role="search"><label for="vid" style="position:absolute;left:-9999px">Verification ID</label><input id="vid" type="search" name="id" placeholder="Enter a verification ID" autocomplete="off" spellcheck="false"><button class="btn ghost" type="submit">Verify</button></form></header>
${body}<footer>Each certificate carries a signed ID. Status is checked live, so revoked certificates cannot pass as valid.</footer>${scripts || ''}</body></html>`;
}

function homePage() {
  return shell('Verify a certificate · ' + cfg.ORG_NAME, `<main><section class="hero"><h1>Is this certificate real?</h1><p>Type the verification ID printed on the certificate, or scan its QR code. You will see who earned it, for what, and whether it is still valid.</p>
<form action="/verify" method="get"><input type="search" name="id" placeholder="HI26-WIN-XXXX-XXXX-X" aria-label="Verification ID" autocomplete="off" spellcheck="false"><button class="btn green" type="submit">Verify certificate</button></form></section></main>`);
}

const ICON = {
  valid: '<svg width="38" height="38" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#12A150"/><path d="M6.5 12.5l3.5 3.5 7.5-8" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bad: '<svg width="38" height="38" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#B42318"/><path d="M8 8l8 8M16 8l-8 8" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
  none: '<svg width="38" height="38" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#59627A"/><path d="M12 7v6M12 16.5v.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
};

function verifyPage(p, ev) {
  if (!p.cert) {
    const bad = p.state === 'bad_format';
    return shell('Certificate not found', `<main><div class="center"><div class="status missing" role="status" style="text-align:left">${ICON.none}<div><b>${bad ? 'That ID has a typo' : 'No certificate with this ID'}</b><span>${bad ? 'The last character of every ID is a check character, and this one does not match. Compare each character with the certificate and try again.' : 'The format is right, but we have no certificate with this ID. It may have been mistyped, or it was never issued by us.'}</span></div></div>
<p class="mono" style="font-size:18px">${esc(p.id || '')}</p><p><a class="btn green" href="/">Try another ID</a></p></div></main>`);
  }
  const c = p.cert, tier = R.TIERS[c.tier], tierLabel = c.tier === 'special' && c.award ? c.award : tier.label, url = verifyUrl(c.verificationId), date = new Date(c.issuedAt);
  const sizes = (c.media && c.media.sizes) || {}, ready = c.media && c.media.video === 'ready', valid = p.state === 'valid';
  const st = p.state === 'valid' ? { cls: 'valid', icon: ICON.valid, h: 'Verified: this certificate is authentic', s: `Checked just now against the ${esc(ev.orgName)} registry.` }
    : p.state === 'revoked' ? { cls: 'revoked', icon: ICON.bad, h: 'Revoked: this certificate is no longer valid', s: `The organiser withdrew it${c.revokedAt ? ' on ' + esc(dateText(c.revokedAt)) : ''}${c.revokeReason ? '. Reason: ' + esc(c.revokeReason) : '.'}` }
      : { cls: 'tampered', icon: ICON.bad, h: 'Warning: the stored record failed its integrity check', s: 'Do not rely on this certificate. Contact the organiser.' };
  const ogTitle = `${c.name} · ${tierLabel} at ${ev.name}`, ogDesc = c.citation || `${tierLabel} at ${ev.name}. Verified digital certificate.`;
  const head = `<meta name="description" content="${esc(ogDesc)}"><link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(ev.orgName)}"><meta property="og:title" content="${esc(ogTitle)}"><meta property="og:description" content="${esc(ogDesc)}"><meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(cfg.BASE_URL)}/m/${esc(c.verificationId)}/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(ogTitle)}"><meta name="twitter:image" content="${esc(cfg.BASE_URL)}/m/${esc(c.verificationId)}/og.png">
<script type="application/ld+json">${jsonScript({ '@context': 'https://schema.org', '@type': 'EducationalOccupationalCredential', name: `${ev.name} - ${tierLabel}`, credentialCategory: 'Hackathon achievement', url, identifier: c.verificationId, dateCreated: c.issuedAt, recognizedBy: { '@type': 'Organization', name: ev.orgName }, about: c.track || undefined })}</script>`;
  const li = new URL('https://www.linkedin.com/profile/add'); const q = { startTask: 'CERTIFICATION_NAME', name: `${ev.name} - ${tierLabel}`, organizationName: ev.orgName, issueYear: date.getUTCFullYear(), issueMonth: date.getUTCMonth() + 1, certUrl: url, certId: c.verificationId };
  if (cfg.LINKEDIN_ORG_ID) { q.organizationId = cfg.LINKEDIN_ORG_ID; delete q.organizationName; } Object.keys(q).forEach((k) => li.searchParams.set(k, q[k]));
  const boot = { id: c.verificationId, valid, url, tier: c.tier, theme: c.theme || 'light', linkedinProfile: li.toString(), linkedinShare: 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(url), eventName: ev.name, ready, mp4Bytes: sizes.mp4 || 0 };
  const dl = (f, label, note) => valid ? `<li><a href="/m/${esc(c.verificationId)}/cert.${f}?dl=1" data-dl="${f}" ${(f === 'mp4' && !ready) || ((f === 'png' || f === 'pdf') && !(c.media && c.media.stills)) ? 'aria-disabled="true"' : ''}><b>${label}</b><span>${sizes[f] ? mb(sizes[f]) : note}</span></a></li>` : '';
  const body = `<main>
<div class="status ${st.cls}" role="status">${st.icon}<div><b>${st.h}</b><span>${st.s}</span></div></div>
<div class="grid">
  <div class="stage-wrap"><div class="stage ${valid ? '' : 'revoked'}" id="stage" role="img" aria-label="Animated certificate for ${esc(c.name)}, ${esc(tierLabel)}"></div>${valid ? '' : '<div class="stamp" aria-hidden="true"><span>' + (p.state === 'revoked' ? 'REVOKED' : 'INVALID') + '</span></div>'}
    <div class="tools"><button class="btn ghost" id="replay" type="button">Replay animation</button><button class="btn ghost" id="theme" type="button" aria-pressed="false">Dark version</button></div></div>
  <div>
    <p class="tier">${esc(tierLabel.toUpperCase())}${c.rank != null ? ' · RANK ' + c.rank : ''}</p>
    <h1>${esc(c.name)}</h1>
    ${c.citation ? `<p class="cite">${esc(c.citation)}</p>` : ''}
    <dl class="facts"><dt>Event</dt><dd>${esc(ev.name)}${ev.edition ? ' · ' + esc(ev.edition) : ''}</dd><dt>Date</dt><dd>${esc(dateText(ev.date))}${ev.location ? ' · ' + esc(ev.location) : ''}</dd>
    ${c.track ? `<dt>Track</dt><dd>${esc(c.track)}</dd>` : ''}${c.team ? `<dt>Team</dt><dd>${esc(c.team)}${c.project ? ' · ' + esc(c.project) : ''}</dd>` : ''}
    <dt>Issued by</dt><dd>${esc(ev.orgName)} on ${esc(dateText(c.issuedAt))}</dd><dt>Verification ID</dt><dd class="mono">${esc(c.verificationId)}</dd></dl>
    ${valid ? `<div class="actions"><button class="btn green" id="share" type="button">Share on LinkedIn</button><a class="btn ghost" href="${esc(boot.linkedinProfile)}" target="_blank" rel="noopener" data-track="share:linkedin_profile">Add to LinkedIn profile</a><button class="btn ghost" id="copy" type="button">Copy link</button></div>
    <ul class="dl-list" aria-label="Downloads">${dl('mp4', 'Video (MP4)', ready ? '' : 'rendering…')}${dl('webp', 'Animated WebP', 'made on first download')}${dl('gif', 'GIF', 'made on first download')}${dl('png', 'Image (PNG)', 'rendering…')}${dl('pdf', 'PDF', 'rendering…')}<li><a href="/c/${esc(c.verificationId)}/credential.json" target="_blank" rel="noopener"><b>Credential (JSON)</b><span>Open Badges style</span></a></li></ul>` : ''}
    <div class="how"><h2>How this was verified</h2>The ID <code>${esc(c.verificationId)}</code> ends in a check character that catches typos. The record is signed by the issuer and re-checked on every visit${p.sigOk ? ' (signature valid)' : ''}. Scanning the QR code on the certificate opens this same page.</div>
  </div>
</div></main>
<dialog id="dlg" aria-labelledby="dlgT"><div class="dlg"><h2 id="dlgT">Share your achievement</h2><p class="sub">LinkedIn cannot play animations from a link, so use all three parts for the best post.</p>
<div class="tabs" role="group" aria-label="Caption tone"><button type="button" data-tone="excited" aria-pressed="true">Excited</button><button type="button" data-tone="formal" aria-pressed="false">Formal</button><button type="button" data-tone="concise" aria-pressed="false">Concise</button></div>
<textarea class="cap" id="cap" aria-label="Post caption"></textarea>
<ol class="steps"><li><b>Copy</b> the caption above.</li><li><b>Download</b> your video (${boot.mp4Bytes ? mb(boot.mp4Bytes) : 'small'}) so the animation plays in the feed.</li><li><b>Open LinkedIn</b>, paste the caption and attach the video.</li><li>Then <b>add it to your profile</b> under Licenses &amp; certifications.</li></ol>
<div class="row"><button class="btn green" id="copycap" type="button">Copy caption</button><a class="btn ghost" id="dlvid" href="/m/${esc(c.verificationId)}/cert.mp4?dl=1" ${ready ? '' : 'aria-disabled="true"'}>Download video</a><a class="btn ghost" id="openli" href="${esc(boot.linkedinShare)}" target="_blank" rel="noopener">Open LinkedIn</a><button class="btn ghost" id="nativeshare" type="button" hidden>Share video from phone</button></div>
<div class="row"><a class="btn ghost" id="wa" target="_blank" rel="noopener">WhatsApp</a><a class="btn ghost" id="tw" target="_blank" rel="noopener">X</a><button class="btn ghost" id="closedlg" type="button" style="margin-left:auto">Close</button></div></div></dialog>`;
  const scripts = `<script type="application/json" id="boot">${jsonScript(boot)}</script><script src="/static/certificate.js"></script><script src="/static/live.js"></script><script src="/static/verify.js"></script>`;
  return shell(ogTitle, body, head, scripts);
}
module.exports = { verifyPage, homePage, CSS, FONT_FACES, esc };
