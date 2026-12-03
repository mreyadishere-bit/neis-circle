import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const context={window:{}};
vm.runInNewContext(read('scripts/i18n-locale-core-v1.js'),context);
const L=context.window.NEISLocale;

for(const [grade,expected] of [
  ['Grade 10','أولى ثانوي'],['Grade 11','تانية ثانوي'],['Grade 12','تالتة ثانوي'],
  ['Grade 1','أولى ابتدائي'],['Grade 2','تانية ابتدائي'],['Grade 3','تالتة ابتدائي'],
  ['Grade 4','رابعة ابتدائي'],['Grade 5','خامسة ابتدائي'],['Grade 6','سادسة ابتدائي'],
  ['Grade 7','أولى إعدادي'],['Grade 8','تانية إعدادي'],['Grade 9','تالتة إعدادي'],
  ['Undergraduate','طالب جامعي'],['Graduate','خريج']
]){
  assert.equal(L.formatGrade(grade,'ar'),expected,grade);
  assert.equal(L.formatGrade(grade,'en'),grade,grade+' must remain English outside Arabic mode');
}
for(const [branch,expected] of [
  ['10th of Ramadan','العاشر من رمضان'],['6th of October','السادس من أكتوبر'],
  ['Al-Andalus','الأندلس'],['Al-Yasmine','الياسمين'],['Damietta','دمياط'],
  ['El-Obour','العبور'],['El-Sadat','السادات'],['El-Shorouk','الشروق'],
  ['Luxor','الأقصر'],['Minya','المنيا'],['N/A','غير محدد'],
  ['New Administrative Capital','العاصمة الإدارية الجديدة'],['New Assiut','أسيوط الجديدة'],
  ['New Aswan','أسوان الجديدة'],['New Damietta','دمياط الجديدة'],
  ['New Tiba - Luxor','طيبة الجديدة - الأقصر'],['Port Said','بورسعيد'],
  ['Qena','قنا'],['Sheikh Zayed','الشيخ زايد']
]){
  assert.equal(L.formatBranch(branch,'ar'),expected,branch);
}
assert.equal(L.formatBranch('eL-sAdAt BRANCH','ar'),'السادات');
assert.equal(L.formatBranch('My Custom Campus','ar'),'My Custom Campus');
assert.equal(L.formatBranch('El-Sadat','en'),'El-Sadat');
for(const [tag,expected] of [
  ['DISCUSSION','نقاش'],['QUESTION','سؤال'],['RESOURCE','مصدر'],
  ['EXPERIENCE','تجربة'],['ANNOUNCEMENT','إعلان'],['POLL','تصويت']
])assert.equal(L.formatPostTag(tag,'ar'),expected,tag);
assert.equal(L.formatPostTag('Custom Tag','ar'),'Custom Tag');

const handle=L.usernameMarkup('Student_One');
assert.match(handle,/dir="ltr"/);
assert.match(handle,/unicode-bidi:isolate/);
assert.match(handle,/@Student_One/);
assert.match(L.usernameMarkup('<student>'),/&lt;student&gt;/);

let notification=L.formatNotification({type:'reaction',title:'New like on your article',body:'Sara liked “Fusion basics”.'},'ar');
assert.equal(notification.title,'إعجاب جديد على مقالك');
assert.equal(notification.body,'أعجب Sara بمقالك «Fusion basics».');

notification=L.formatNotification({type:'reply',entity_type:'article_comment',title:'New article comment',body:'Ali commented on “Robotics”.'},'ar');
assert.equal(notification.title,'تعليق جديد على مقالك');
assert.equal(notification.body,'Ali علّق على مقالك «Robotics».');

notification=L.formatNotification({type:'reply',title:'Omar replied to your message.',body:'Thanks, that helps.'},'ar');
assert.equal(notification.title,'ردّ Omar على رسالتك');
assert.equal(notification.body,'Thanks, that helps.');

notification=L.formatNotification({type:'circle_message',title:'New messages in Robotics Club',body:'Open the Circle chat to see the latest messages.'},'ar');
assert.equal(notification.title,'رسائل جديدة في Robotics Club');
assert.equal(notification.body,'افتح محادثة المجتمع لعرض أحدث الرسائل.');

notification=L.formatNotification({type:'new_circle',title:'New Circle: Robotics Club',body:'A custom circle description.'},'ar');
assert.equal(notification.title,'مجتمع جديد: Robotics Club');
assert.equal(notification.body,'A custom circle description.');

notification=L.formatNotification({type:'membership_request',title:'New Circle membership request',body:'Mona requested to join “Robotics Club”.'},'ar');
assert.equal(notification.title,'طلب انضمام جديد لمجتمع');
assert.equal(notification.body,'طلب Mona الانضمام إلى مجتمع «Robotics Club».');

notification=L.formatNotification({type:'new_opportunity',title:'New opportunity: NASA Challenge',body:'User-written opportunity description.'},'ar');
assert.equal(notification.title,'فرصة جديدة: NASA Challenge');
assert.equal(notification.body,'User-written opportunity description.');

notification=L.formatNotification({type:'timetable_reminder',title:'Upcoming: Physics',body:'Physics starts in about 15 minutes · Lab'},'ar');
assert.equal(notification.title,'موعد قادم: Physics');
assert.equal(notification.body,'تبدأ «Physics» خلال نحو 15 دقيقة · Lab');

const multi=read('scripts/multi-school-v1.js');
assert.ok(multi.includes("const choices=options.map(option=>'<option value=\"'+esc(option)+'\" "),'option values stay unchanged in English');
assert.match(multi,/formatGrade\(option,state\.lang\)/);
assert.match(multi,/formatBranch\(option,state\.lang\)/);
assert.match(multi,/return option;.*Free-text school/i,'custom school and university names are never translated');

const auth=read('scripts/03-auth-i18n.js');
assert.match(auth,/formatBranch\(branch,state\.lang\)/);
assert.match(auth,/formatGrade\(x,state\.lang\)/);

const content=read('scripts/02-content-admin.js');
assert.match(content,/formatPostTag\(p\.kind,state\.lang\)/);
assert.match(content,/dir="auto"/);
assert.match(content,/contentUi\('Helpful','مفيد'\)/);

const social=read('scripts/05-social.js');
assert.match(social,/formatNotification\(n,state\.lang\)/);
assert.doesNotMatch(social,/n\.type==='message'\?'M':n\.type==='reply'\?'R':'N'/);
assert.match(social,/انضم لمجتمع واتساب/);
assert.match(social,/المحتوى الظاهر لك مرتبط بمن تتابعهم والمجتمعات التي انضممت إليها/);

const article=read('scripts/articles-v27.js');
assert.match(article,/article-comment-body" dir="auto"/);

const notifications=read('scripts/social/notifications-v174.js');
assert.match(notifications,/formatNotification\(row/);

const scanner=read('scripts/language-quality-v1.js');
for(const selector of ['.notification-row','.profile-bio','.article-comment-item','.neis-username','select[id$="School"] option']){
  assert.ok(scanner.includes(selector),'AI localization protects '+selector);
}

const localeSource=read('scripts/i18n-locale-core-v1.js');
assert.match(localeSource,/document\.createTreeWalker/);
assert.match(localeSource,/parent\.closest\('\.neis-username,input,textarea,\[contenteditable="true"\],script,style,noscript,code,pre'\)/,'global @username direction isolation also wraps linked usernames');
assert.match(localeSource,/unicodeBidi='isolate'/);

const index=read('index.html');
assert.ok(index.indexOf('scripts/i18n-locale-core-v1.js')<index.indexOf('scripts/02-content-admin.js'));
assert.ok(index.indexOf('scripts/i18n-locale-core-v1.js')<index.indexOf('scripts/05-social.js'));
assert.doesNotMatch(index,/<meta\s+(?:property="og:|name="twitter:)/i);
const about=read('about.html');
assert.doesNotMatch(about,/<meta\s+(?:property="og:|name="twitter:)/i);

console.log('NEIS_ARABIC_I18N_RTL_AUDIT=PASS');
