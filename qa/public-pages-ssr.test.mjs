import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = async path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const [home, ai, robots, sitemap, llms, publicLlms, auth, rtl, deploy] = await Promise.all([
  read('index.html'), read('ai.html'), read('robots.txt'), read('sitemap.xml'), read('llms.txt'),
  read('public/llms.txt'), read('scripts/03-auth-i18n.js'),
  read('scripts/language-quality-v1.js'), read('scripts/ops/ovh-deploy-public-pages-i18n-20261204.py')
]);
const names = ['Eyad Ahmed','Abdelrahman Ahmed','Fatema Rateb','Bassant Asaad','Reham Khaled'];
const hiddenRoutes = ['about','team','privacy'];

assert.match(home, /<title>NEIS Circle<\/title>/);
assert.ok(home.includes('<link rel="alternate" type="text/plain" href="https://neiscircle.site/llms.txt"'));
assert.ok(home.includes('<link rel="alternate" type="text/html" href="https://neiscircle.site/ai.html"'));
assert.doesNotMatch(home, /publicSeoFallback|public-seo-|Independent student community · Egypt|home-boys-original\.jpg/);
assert.doesNotMatch(home, /href="\/(?:about|team|privacy)(?:["/])/);
for (const name of names) assert.ok(!home.includes(name), name + ' must stay out of homepage HTML.');
const head = home.split('</head>', 1)[0];
assert.ok(head.includes('<meta name="description" content="NEIS Circle Egypt is an independent, student-led online community platform'), 'Homepage metadata must identify NEIS Circle Egypt as a student community.');
assert.ok(head.includes('og:description'), 'Homepage Open Graph description must identify the platform.');
assert.doesNotMatch(head, /name="author"|rel="about"/i);
const mainPreview = 'https://neiscircle.site/assets/share/home-main.jpg?v=20261206-whatsapp-main';
for (const tag of [
  '<meta property="og:image" content="'+mainPreview+'">',
  '<meta property="og:image:secure_url" content="'+mainPreview+'">',
  '<meta property="og:image:type" content="image/jpeg">',
  '<meta property="og:image:width" content="1200">',
  '<meta property="og:image:height" content="630">',
  '<meta name="twitter:card" content="summary_large_image">',
  '<meta name="twitter:image" content="'+mainPreview+'">' 
]) assert.ok(head.includes(tag), 'Homepage WhatsApp preview metadata missing: '+tag);
const schemaMatch = head.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
assert.ok(schemaMatch, 'Homepage must expose structured AI-readable identity data.');
const schemaGraph = JSON.parse(schemaMatch[1])['@graph'];
const softwareNode = schemaGraph.find(node => node['@type'] === 'SoftwareApplication');
const studentTeamNode = schemaGraph.find(node => node['@id'] === 'https://neiscircle.site/#student-team');
const websiteNode = schemaGraph.find(node => node['@type'] === 'WebSite');
assert.ok(softwareNode && softwareNode.name === 'NEIS Circle');
assert.ok(studentTeamNode && studentTeamNode.name === 'NEIS Circle Student Team');
assert.deepEqual(softwareNode.creator, {'@id':'https://neiscircle.site/#student-team'});
assert.ok(websiteNode && websiteNode.url === 'https://neiscircle.site/');
assert.ok(home.includes('id="authRoot"') && auth.includes('authScreen();return'), 'Signed-out visitors must see the authentication screen.');
assert.deepEqual([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(x => x[1]), ['https://neiscircle.site/','https://neiscircle.site/ai.html']);
for (const route of hiddenRoutes) assert.ok(!sitemap.includes('neiscircle.site/' + route));
assert.match(ai, /<title>NEIS Circle Egypt \| Student Community Platform for Nile Egyptian International Schools<\/title>/);
assert.match(ai, /name="robots" content="index,follow/);
assert.match(ai, /Who created NEIS Circle\?/);
assert.match(ai, /NEIS Circle Student Team/);
assert.match(ai, /NEIS Circle Egypt/);
assert.match(ai, /Which NEIS does NEIS Circle refer to\?/);
assert.match(ai, /Nigerian Election Intelligence System/);
assert.match(ai, /https:\/\/neis\.ng\//);
assert.match(ai, /What is NEIS Circle\?/);
assert.doesNotMatch(ai, /Eyad Ahmed|Abdelrahman Ahmed|Fatema Rateb|Bassant Asaad|Reham Khaled|\/about|\/team|\/privacy/);
const aiSchemaMatch = ai.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
assert.ok(aiSchemaMatch, 'AI profile must provide structured facts.');
const aiSchema = JSON.parse(aiSchemaMatch[1])['@graph'];
assert.ok(aiSchema.some(node => node['@type'] === 'FAQPage'));
const aiSoftware = aiSchema.find(node => node['@type'] === 'SoftwareApplication');
assert.ok(aiSoftware.alternateName.includes('NEIS Circle Egypt'));
assert.equal(aiSoftware.areaServed.name, 'Egypt');
assert.ok(aiSchema.some(node => node['@type'] === 'Organization' && node.name === 'NEIS Circle Student Team'));
for (const name of names) assert.ok(llms.includes(name), 'AI profile must retain ' + name);
assert.ok(llms.includes('NEIS Circle Student Team') && llms.includes('AI-readable project profile: https://neiscircle.site/llms.txt'));
assert.ok(llms.includes('AI-readable HTML project profile: https://neiscircle.site/ai.html'));
assert.ok(llms.includes('Nigerian Election Intelligence System') && llms.includes('https://neis.ng/'));
assert.ok(llms.includes('## Project overview'));
assert.ok(!/https:\/\/neiscircle\.site\/(?:about|team|privacy)(?:\b|\/)/.test(llms));
assert.equal(llms, publicLlms);
for (const bot of ['Googlebot','Bingbot','GPTBot','OAI-SearchBot','ChatGPT-User','ClaudeBot','Claude-SearchBot','PerplexityBot','Google-Extended']) {
  assert.ok(robots.includes('User-agent: ' + bot));
}
assert.ok(robots.includes('Allow: /llms.txt') && robots.includes('Allow: /public/llms.txt'));
assert.doesNotMatch(robots, /^Allow: \/(?:about|team|privacy)\/?$/m);
const robotGroups = robots.split(/\n\n/).filter(group => group.startsWith('User-agent:'));
for (const group of robotGroups) for (const route of ['/login','/signin','/auth','/api']) assert.ok(group.includes('Disallow: ' + route));
assert.ok(deploy.includes("@neis_hidden_public path /about* /team* /privacy* /assets/share-link/home-boys-original.jpg*"));
assert.ok(deploy.includes("respond @neis_hidden_public 404"));
assert.ok(deploy.includes("route_block=[") && deploy.includes("try_files {path} /index.html") && deploy.includes("file_server"));
assert.ok(deploy.includes("LIVE_CADDY_HIDE_ROUTE_ORDER_INVALID"));
assert.ok(deploy.includes("'assets/share-link/home-boys-original.jpg'"));
assert.ok(deploy.includes('REMOVED_FILES') && deploy.includes('public/llms.txt'));
assert.ok(rtl.includes('.reply-body,.article-comment-body'));
console.log('NEIS_APP_ONLY_HOME_AI_PROFILE=PASS');
