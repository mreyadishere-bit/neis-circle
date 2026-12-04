import assert from 'node:assert/strict';
import fs from 'node:fs';

const social = fs.readFileSync('scripts/05-social.js', 'utf8');
const deploy = fs.readFileSync('scripts/ops/ovh-deploy-home-whatsapp-cta.py', 'utf8');

assert.ok(social.includes('hero-whatsapp-cta'), 'The active Home renderer must include the WhatsApp CTA.');
assert.ok(social.includes('href="https://chat.whatsapp.com/D1ElFXDnNebKCjVu640DTb"'), 'The CTA must use the supplied Community invite link.');
assert.match(social,/aria-label="\$\{t\('Join our WhatsApp Community','انضم لمجتمع واتساب'\)\}"/, 'The CTA must have a localized accessible name.');
assert.match(social,/<span>\$\{t\('Join our WhatsApp Community','انضم لمجتمع واتساب'\)\}<\/span>/, 'The CTA must show the localized primary label.');
assert.ok(social.includes('src="/assets/whatsapp-mark.png"'), 'The WhatsApp CTA must use the self-hosted PNG logo asset.');
assert.ok(social.includes('https://appy.neiscircle.site/') && social.includes('class="primary neis-home-appy-link"'), 'APPY must remain a visible Home action.');
assert.ok(!social.includes('<svg width="20" height="20" viewBox="0 0 24 24"'), 'The handmade WhatsApp SVG must be removed.');
assert.ok(social.includes('home-hero-actions') && social.includes('grid-template-columns:minmax(0,1fr) minmax(0,1fr)'), 'Mobile Home actions must use a balanced two-column layout.');
assert.ok(social.includes('.hero-explore-cta{grid-column:1;grid-row:1') && social.includes('.neis-home-appy-link{grid-column:2;grid-row:1'), 'Explore Circles and APPY must share the first mobile row.');
assert.ok(social.includes('.hero-whatsapp-cta{grid-column:1 / -1;grid-row:2'), 'WhatsApp must use the full second mobile row.');
assert.ok(!social.includes('\\${t('), 'Explore Circles must not render a literal template expression.');
assert.ok(deploy.includes('HOME_WHATSAPP_CTA_PREFLIGHT=PASS'), 'The isolated OVH deploy must preflight the existing release.');
assert.ok(deploy.includes('HOME_WHATSAPP_DEPLOY=ROLLED_BACK'), 'The isolated OVH deploy must roll back on failed verification.');
assert.ok(deploy.includes("ASSET = 'assets/whatsapp-mark.png'") && deploy.includes('verify_transparent_png'), 'The deploy must validate and ship the transparent PNG.');
assert.ok(deploy.includes('HOME_WHATSAPP_PNG_TRANSPARENT=PASS'), 'The deploy must report PNG transparency verification.');
assert.ok(deploy.includes('HOME_WHATSAPP_APPY=RESTORED'), 'The deploy must verify APPY is restored.');
assert.ok(deploy.includes('HOME_WHATSAPP_DATABASE_EDGE=UNCHANGED'), 'The CTA release must leave database and Edge services untouched.');
const workflow = fs.readFileSync('.github/workflows/ovh-home-whatsapp-cta.yml', 'utf8');
assert.ok(workflow.includes('/6/6b/WhatsApp.svg') && workflow.includes('rsvg-convert') && workflow.includes('/tmp/whatsapp-mark.png'), 'The workflow must rasterize the original logo SVG to a transparent PNG.');
console.log('HOME_WHATSAPP_CTA=PASS');
