import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../scripts/i18n-formatters-v1.js', import.meta.url), 'utf8');
const context = { window: {} };
vm.runInNewContext(source, context, { filename: 'i18n-formatters-v1.js' });
const i18n = context.window.NEISI18N;
assert.ok(i18n, 'centralized i18n formatter API is installed');

const grades = [
  ['Grade 10', 'أولى ثانوي'],
  ['Grade 11', 'تانية ثانوي'],
  ['Grade 12', 'تالتة ثانوي'],
  ['Grade 1', 'أولى ابتدائي'],
  ['Grade 9', 'تالتة إعدادي'],
  ['Undergraduate', 'طالب جامعي'],
  ['Graduate', 'خريج']
];
for (const [raw, expected] of grades) {
  assert.equal(i18n.formatGrade(raw, 'ar'), expected, 'Egyptian grade label: ' + raw);
  assert.equal(i18n.formatGrade(raw, 'en'), raw, 'English grade value unchanged: ' + raw);
}

const branches = [
  ['10TH OF RAMADAN', 'العاشر من رمضان'],
  ['6th of October', 'السادس من أكتوبر'],
  ['Al-Andalus', 'الأندلس'],
  ['Al-Yasmine', 'الياسمين'],
  ['Damietta', 'دمياط'],
  ['El-Obour', 'العبور'],
  ['El-Sadat', 'السادات'],
  ['El-Shorouk', 'الشروق'],
  ['Luxor', 'الأقصر'],
  ['Minya', 'المنيا'],
  ['N/A', 'غير محدد'],
  ['New administrative capital', 'العاصمة الإدارية الجديدة'],
  ['New Assiut', 'أسيوط الجديدة'],
  ['New Aswan', 'أسوان الجديدة'],
  ['New Damietta', 'دمياط الجديدة'],
  ['New Tiba - Luxor', 'طيبة الجديدة - الأقصر'],
  ['Port Said', 'بورسعيد'],
  ['Qena', 'قنا'],
  ['Sheikh Zayed', 'الشيخ زايد']
];
for (const [raw, expected] of branches) {
  assert.equal(i18n.formatBranch(raw, 'ar'), expected, 'known branch label: ' + raw);
  assert.equal(i18n.formatBranch(raw, 'en'), raw, 'English branch value unchanged: ' + raw);
}
assert.equal(i18n.formatBranch('My custom university campus', 'ar'), 'My custom university campus',
  'custom free-text institution/campus stays unchanged');
assert.equal(i18n.formatBranch('  EL-SADAT  ', 'ar'), 'السادات',
  'branch lookup is case-insensitive and whitespace-tolerant');

assert.equal(i18n.formatPostTag('DISCUSSION', 'ar'), 'نقاش');
assert.equal(i18n.formatPostTag('question', 'ar'), 'سؤال');
assert.equal(i18n.formatPostTag('RESOURCE', 'ar'), 'مصدر');
assert.equal(i18n.formatPostTag('Meeting Planner', 'ar'), 'تخطيط اجتماع');
assert.equal(i18n.formatPostTag('My custom tag', 'ar'), 'My custom tag');
assert.equal(i18n.formatPostTag('DISCUSSION', 'en'), 'DISCUSSION');

assert.equal(
  i18n.formatIdentityMeta('NEIS · Grade 11 · El-Sadat · My University', 'ar'),
  'NEIS · تانية ثانوي · السادات · My University',
  'only known grade/branch segments are localized'
);

assert.equal(
  i18n.usernameMarkup('eyad_name'),
  '<bdi class="username-isolate" dir="ltr">@eyad_name</bdi>'
);
assert.ok(i18n.usernameMarkup('<b>student</b>').includes('&lt;b&gt;'),
  'username markup escapes unsafe text while preserving LTR isolation');

assert.equal(
  i18n.isolateMentions('Hi @eyad_student, ask @another_user!'),
  'Hi <bdi class="username-isolate" dir="ltr">@eyad_student</bdi>, ask <bdi class="username-isolate" dir="ltr">@another_user</bdi>!',
  'user-authored mentions keep their text and isolate direction'
);

const sourceRows = Object.freeze({
  type: 'circle_message',
  title: 'New messages in Robotics Circle',
  body: 'Open the Circle chat to see the latest messages.',
  metadata: Object.freeze({ circleName: 'Robotics Circle' })
});
const circle = i18n.formatNotification(sourceRows, 'ar');
assert.equal(circle.title, 'رسائل جديدة في Robotics Circle');
assert.equal(circle.body, 'افتح محادثة المجتمع لعرض أحدث الرسائل.');
assert.ok(circle.iconMarkup.includes('<svg'), 'notification icon is a neutral vector icon');
assert.equal(sourceRows.title, 'New messages in Robotics Circle',
  'notification formatter never mutates raw database objects');

assert.equal(
  i18n.formatNotification({ type: 'circle_created', title: 'New Circle', body: '' }, 'ar').title,
  'مجتمع جديد'
);
assert.equal(
  i18n.formatNotification({ type: 'article_like', title: 'New like on your article',
    body: 'Eyad liked "Fusion energy explained".' }, 'ar').body,
  'أعجب Eyad بمقالك "Fusion energy explained"'
);
assert.equal(
  i18n.formatNotification({ type: 'reply', title: 'Message reply',
    body: 'Rawan replied to your message.' }, 'ar').body,
  'ردّ Rawan على رسالتك'
);

assert.equal(
  i18n.formatNotification({ type: 'reaction', title: 'New like on your article',
    body: 'Rawan liked “Fusion energy explained”.' }, 'ar').body,
  'أعجب Rawan بمقالك "Fusion energy explained"',
  'legacy reaction notification bodies are localized'
);
assert.equal(
  i18n.formatNotification({ type: 'content_like', title: 'Someone liked your article',
    body: 'Bassant liked “Robotics for beginners”.' }, 'ar').title,
  'إعجاب جديد على مقالك',
  'newer content_like notifications use the Arabic title'
);
assert.equal(
  i18n.formatNotification({ type: 'reply', title: 'New article comment', body: '' }, 'ar').title,
  'تعليق جديد على مقالك'
);
const preview = '  Hey! سأكون موجودًا الساعة ٦.  ';
assert.equal(
  i18n.formatNotification({ type: 'message', title: 'New message',
    body: 'ignored', metadata: { messagePreview: preview } }, 'ar').body,
  preview,
  'user-authored message preview is preserved byte-for-byte'
);
assert.equal(
  i18n.formatNotification({ type: 'message', title: 'New message', body: 'Hello.' }, 'en').body,
  'Hello.',
  'English notification remains unchanged'
);

console.log('NEIS_CENTRAL_ARABIC_I18N_FORMATTERS=PASS');
