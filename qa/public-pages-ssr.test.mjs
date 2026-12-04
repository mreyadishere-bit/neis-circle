import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = async path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const [home, about, team, privacy, robots, sitemap, llms, auth, rtl] = await Promise.all([
  read('index.html'), read('about.html'), read('team.html'), read('privacy.html'),
  read('robots.txt'), read('sitemap.xml'), read('llms.txt'), read('scripts/03-auth-i18n.js'), read('scripts/language-quality-v1.js')
]);
const aliases = ['NEISCircle', 'NEIS Circle Egypt', 'Nile Egyptian International Schools Circle'];
const parseSchema = html => {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
  assert.ok(match, 'JSON-LD is present in initial HTML');
  return JSON.parse(match[1]);
};
assert.match(home, /<title>NEIS Circle — Independent Student Community Platform for Nile Egyptian International Schools<\/title>/);
for (const tag of ['<h1>', '<p', '<nav', '<footer']) assert.ok(home.includes(tag), 'homepage has static ' + tag);
assert.ok(home.includes('id="publicSeoFallback"'), 'homepage public content is present without JavaScript');
assert.ok(home.includes('home-boys-original.jpg'), 'original boys image is rendered in the no-script landing page');
assert.ok(home.includes('width="1491" height="1055"'), 'boys image keeps its original intrinsic dimensions');
assert.match(auth, /if\(!authUser\)\{if\(seo\)seo\.hidden=false;authScreen\(\);return\}/, 'signed-out visitors keep the public landing visible');
assert.ok(rtl.includes('.reply-body,.article-comment-body'), 'mixed-script replies and comments receive direction isolation');
const homeGraph = parseSchema(home)['@graph'];
assert.ok(homeGraph.some(x => x['@type'] === 'WebSite'));
assert.ok(homeGraph.some(x => x['@type'] === 'WebApplication'));
assert.ok(homeGraph.some(x => x['@type'] === 'Organization'));
for (const alias of aliases) assert.ok(home.includes(alias), 'homepage identifies alias ' + alias);
const aboutGraph = parseSchema(about)['@graph'];
assert.ok(aboutGraph.some(x => x['@type'] === 'WebApplication'), 'About includes WebApplication schema');
for (const [name, html] of [['about',about],['team',team],['privacy',privacy]]) {
  for (const tag of ['<title>', '<h1>', '<nav', '<footer']) assert.ok(html.includes(tag), name + ' has static ' + tag);
  assert.ok(html.includes('https://neiscircle.site/' + name), name + ' has canonical URL');
  assert.ok(html.includes('index,follow'), name + ' is indexable');
}
for (const name of ['Eyad Ahmed','Abdelrahman Ahmed','Fatema Rateb','Bassant Asaad','Reham Khaled']) {
  assert.ok(team.includes(name), 'team page lists administrator ' + name);
}
assert.ok(team.includes('NEIS Circle Student Team'), 'creator credit is collective');
assert.ok(team.includes('Administrator'), 'administrator role is explicit');
for (const bot of ['GPTBot','OAI-SearchBot','ClaudeBot','PerplexityBot','Google-Extended']) {
  assert.ok(robots.includes('User-agent: ' + bot), 'robots.txt names ' + bot);
}
for (const path of ['https://neiscircle.site/','https://neiscircle.site/about','https://neiscircle.site/team','https://neiscircle.site/privacy']) {
  assert.ok(sitemap.includes('<loc>' + path + '</loc>'), 'sitemap includes ' + path);
}
assert.ok(sitemap.includes('<priority>1.0</priority>'), 'homepage has top sitemap priority');
for (const alias of aliases) assert.ok(llms.includes(alias), 'llms.txt includes ' + alias);
for (const path of ['/about','/team','/privacy']) assert.ok(llms.includes('https://neiscircle.site' + path));
console.log('NEIS_PUBLIC_PAGES_SSR_SEO=PASS');
