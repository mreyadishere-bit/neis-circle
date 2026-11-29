import assert from 'node:assert/strict';
import fs from 'node:fs';

const social = fs.readFileSync('scripts/05-social.js', 'utf8');
const deploy = fs.readFileSync('scripts/ops/ovh-deploy-home-whatsapp-cta.py', 'utf8');

assert.ok(social.includes('hero-whatsapp-cta'), 'The active Home renderer must include the WhatsApp CTA.');
assert.ok(social.includes('href="https://chat.whatsapp.com/D1ElFXDnNebKCjVu640DTb"'), 'The CTA must use the supplied Community invite link.');
assert.ok(social.includes('aria-label="Join our WhatsApp Community"'), 'The CTA must have an accessible name.');
assert.ok(social.includes('>Join our WhatsApp Community</span>'), 'The CTA must show only the requested primary label.');
assert.ok(social.includes('fill="#25D366"') && social.includes('fill="#ffffff"'), 'The WhatsApp mark must use a green/white logo.');
assert.ok(social.includes('flex-wrap:wrap'), 'The Home hero actions must wrap on narrow screens.');
assert.ok(deploy.includes('HOME_WHATSAPP_CTA_PREFLIGHT=PASS'), 'The isolated OVH deploy must preflight the existing release.');
assert.ok(deploy.includes('HOME_WHATSAPP_DEPLOY=ROLLED_BACK'), 'The isolated OVH deploy must roll back on failed verification.');
assert.ok(deploy.includes('HOME_WHATSAPP_DATABASE_EDGE=UNCHANGED'), 'The CTA release must leave database and Edge services untouched.');
console.log('HOME_WHATSAPP_CTA=PASS');
