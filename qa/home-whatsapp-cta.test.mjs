import assert from 'node:assert/strict';
import fs from 'node:fs';

const social = fs.readFileSync('scripts/05-social.js', 'utf8');
const deploy = fs.readFileSync('scripts/ops/ovh-deploy-social-fast-v1.py', 'utf8');

assert.ok(social.includes('hero-whatsapp-cta'), 'The active Home renderer must include the WhatsApp CTA.');
assert.ok(social.includes('href="https://chat.whatsapp.com/D1ElFXDnNebKCjVu640DTb"'), 'The CTA must use the supplied Community invite link.');
assert.ok(social.includes('aria-label="Join our WhatsApp Community"'), 'The CTA must have an accessible name.');
assert.ok(social.includes('>Join our WhatsApp Community</span>'), 'The CTA must show only the requested primary label.');
assert.ok(social.includes('fill="#25D366"') && social.includes('fill="#ffffff"'), 'The WhatsApp mark must use a green/white logo.');
assert.ok(social.includes('flex-wrap:wrap'), 'The Home hero actions must wrap on narrow screens.');
assert.ok(deploy.includes('HOME_WHATSAPP_CTA_PATCH_FAILED'), 'The OVH release must apply and verify the CTA in the preserved live social bundle.');
console.log('HOME_WHATSAPP_CTA=PASS');
