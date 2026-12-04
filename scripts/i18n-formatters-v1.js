/* NEIS Circle — centralized display-only localization formatters.
 * Raw database values, enum identifiers, filters and user-authored text are never mutated.
 */
(function (root) {
  'use strict';

  const gradeLabels = Object.freeze({
    1: 'أولى ابتدائي',
    2: 'تانية ابتدائي',
    3: 'تالتة ابتدائي',
    4: 'رابعة ابتدائي',
    5: 'خامسة ابتدائي',
    6: 'سادسة ابتدائي',
    7: 'أولى إعدادي',
    8: 'تانية إعدادي',
    9: 'تالتة إعدادي',
    10: 'أولى ثانوي',
    11: 'تانية ثانوي',
    12: 'تالتة ثانوي'
  });

  const branchLabels = Object.freeze({
    '10th of ramadan': 'العاشر من رمضان',
    '10th ramadan': 'العاشر من رمضان',
    '10th of ramadan branch': 'العاشر من رمضان',
    '6th of october': 'السادس من أكتوبر',
    '6th october': 'السادس من أكتوبر',
    '6 october': 'السادس من أكتوبر',
    'al-andalus': 'الأندلس',
    'al-yasmine': 'الياسمين',
    'damietta': 'دمياط',
    'el-obour': 'العبور',
    'el obour': 'العبور',
    'obour': 'العبور',
    'el-shorouk': 'الشروق',
    'el shorouk': 'الشروق',
    'el-sadat': 'السادات',
    'el sadat': 'السادات',
    'sadat': 'السادات',
    'sadat branch': 'السادات',
    'el-sadat branch': 'السادات',
    'luxor': 'الأقصر',
    'minya': 'المنيا',
    'n/a': 'غير محدد',
    'new administrative capital': 'العاصمة الإدارية الجديدة',
    'new administrative capital branch': 'العاصمة الإدارية الجديدة',
    'new assiut': 'أسيوط الجديدة',
    'new aswan': 'أسوان الجديدة',
    'new damietta': 'دمياط الجديدة',
    'new tiba-luxor': 'طيبة الجديدة - الأقصر',
    'port said': 'بورسعيد',
    'qena': 'قنا',
    'sheikh zayed': 'الشيخ زايد',
    'suez': 'السويس',
    'sharm el-sheikh': 'شرم الشيخ',
    'sharm el sheikh': 'شرم الشيخ'
  });

  const postTags = Object.freeze({
    DISCUSSION: 'نقاش',
    QUESTION: 'سؤال',
    RESOURCE: 'مصدر',
    EXPERIENCE: 'تجربة',
    ANNOUNCEMENT: 'إعلان',
    POLL: 'استطلاع',
    ARTICLE: 'مقال',
    DRAFT: 'مسودة',
    POST: 'منشور',
    EVENT: 'فعالية',
    UPDATE: 'تحديث',
    REQUEST: 'طلب',
    ACHIEVEMENT: 'إنجاز',
    OPPORTUNITY: 'فرصة',
    COMPETITION: 'مسابقة',
    WORKSHOP: 'ورشة عمل',
    VOLUNTEERING: 'تطوع',
    'MEETING PLANNER': 'تخطيط اجتماع',
    MEETING_PLANNER: 'تخطيط اجتماع'
  });

  const normalizeBranchKey = value => String(value == null ? '' : value)
    .trim()
    .toLocaleLowerCase('en')
    .replace(/[–—−]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ');

  function formatGrade(grade, lang) {
    const raw = String(grade == null ? '' : grade).trim();
    if ((lang || 'en') !== 'ar' || !raw) return raw;

    if (/^undergraduate$/i.test(raw) || /^undergrad(uate)?$/i.test(raw)) {
      return 'طالب جامعي';
    }
    if (/^graduate$/i.test(raw)) return 'خريج';

    const match = /^grade\s*0*(\d+)$/i.exec(raw);
    if (!match) return raw;
    const number = Number(match[1]);
    return gradeLabels[number] || raw;
  }

  function formatBranch(branch, lang) {
    const raw = String(branch == null ? '' : branch);
    if ((lang || 'en') !== 'ar' || !raw.trim()) return raw;
    return branchLabels[normalizeBranchKey(raw)] || raw;
  }

  function formatPostTag(tag, lang) {
    const raw = String(tag == null ? '' : tag);
    if ((lang || 'en') !== 'ar') return raw;
    return postTags[raw.trim().toUpperCase()] || raw;
  }

  function formatIdentityMeta(meta, lang) {
    const raw = String(meta == null ? '' : meta);
    if ((lang || 'en') !== 'ar' || !raw) return raw;
    return raw.split(/\s*·\s*/).map(part => {
      const grade = formatGrade(part, 'ar');
      return grade !== part ? grade : formatBranch(part, 'ar');
    }).join(' · ');
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
  }

  function usernameMarkup(username) {
    const raw = String(username == null ? '' : username).trim();
    if (!raw) return '';
    return '<bdi class="username-isolate" dir="ltr">@' + escapeHtml(raw.replace(/^@/, '')) + '</bdi>';
  }

  function isolateMentions(value) {
    const escaped = escapeHtml(value);
    return escaped.replace(/(^|[\\s([{])@([A-Za-z0-9_]{3,30})\\b/g, function (_, prefix, username) {
      return prefix + usernameMarkup(username);
    });
  }

  function notificationIcon(row) {
    const type = String(row && (row.type || row.entity_type) || '').toLowerCase();
    const title = String(row && row.title || '').toLowerCase();
    if (/like|reaction|heart/.test(type + ' ' + title)) return 'heart';
    if (/reply|comment/.test(type + ' ' + title)) return 'reply';
    if (/message/.test(type + ' ' + title)) return 'message';
    if (/follow|connection/.test(type + ' ' + title)) return 'users';
    if (/circle/.test(type + ' ' + title)) return 'users';
    return 'bell';
  }

  const notificationIcons = Object.freeze({
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/>',
    reply: '<path d="m9 17-5-5 5-5"/><path d="M4 12h9a7 7 0 0 1 7 7"/>',
    message: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 8.4 8.4 0 0 1-4-.99L3 21l1.99-5.5A8.4 8.4 0 0 1 4 11.5a8.5 8.5 0 1 1 17 0Z"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>'
  });

  function notificationIconMarkup(name) {
    const body = notificationIcons[name] || notificationIcons.bell;
    return '<svg class="notification-symbol" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  }

  function formatNotification(row, lang) {
    const source = row && typeof row === 'object' ? row : {};
    const rawTitle = String(source.title || 'NEIS Circle');
    const rawBody = String(source.body || '');
    const icon = notificationIcon(source);
    if ((lang || 'en') !== 'ar') return { title: rawTitle, body: rawBody, icon };

    const type = String(source.type || source.entity_type || '').toLowerCase();
    const metadata = source.metadata && typeof source.metadata === 'object'
      ? source.metadata : {};
    const actor = String(metadata.actorName || metadata.actor_name || '').trim();
    const articleTitle = String(metadata.articleTitle || metadata.article_title || '').trim();
    const circleName = String(metadata.circleName || metadata.circle_name || '').trim();
    const messagePreview = metadata.messagePreview == null
      ? null : String(metadata.messagePreview);

    let title = rawTitle;
    let body = rawBody;

    const circleTitle = /^New messages in\s+(.+)$/i.exec(rawTitle);
    if (/^New Circle$/i.test(rawTitle) || /^(new_circle|circle_created)$/.test(type)) {
      title = 'مجتمع جديد';
    } else if (/^New like on your article$/i.test(rawTitle) ||
               /article[_ -]?like|like[_ -]?article|content_like/.test(type) ||
               type === 'reaction' && /article/i.test(rawTitle + ' ' + rawBody)) {
      title = 'إعجاب جديد على مقالك';
    } else if (circleTitle || type === 'circle_message') {
      const name = circleName || (circleTitle && circleTitle[1]) || 'المجتمع';
      title = 'رسائل جديدة في ' + name;
    } else if (/^New article comment$/i.test(rawTitle) ||
               type === 'article_comment' && /^New article comment$/i.test(rawTitle)) {
      title = 'تعليق جديد على مقالك';
    }

    if (/^Open the Circle chat to see the latest messages\.?$/i.test(rawBody)) {
      body = 'افتح محادثة المجتمع لعرض أحدث الرسائل.';
    } else if (messagePreview !== null) {
      // A message preview is authored by a student and must remain byte-for-byte intact.
      body = messagePreview;
    } else if (articleTitle && actor &&
               (/article[_ -]?like|like[_ -]?article|content_like/.test(type) ||
                type === 'reaction' && /article/i.test(rawTitle + ' ' + rawBody) ||
                /^New like on your article$/i.test(rawTitle))) {
      body = 'أعجب ' + actor + ' بمقالك "' + articleTitle + '"';
    } else if (actor && articleTitle && /article_comment/.test(type)) {
      body = 'علّق ' + actor + ' على مقالك "' + articleTitle + '"';
    } else if (actor && /reply|message_reply/.test(type)) {
      body = 'ردّ ' + actor + ' على رسالتك';
    } else {
      const liked = /^(.+?)\s+liked\s+["“](.+?)["”]\.?$/i.exec(rawBody);
      const replied = /^(.+?)\s+replied to your message\.?$/i.exec(rawBody);
      const commented = /^(.+?)\s+commented on\s+["“](.+?)["”]\.?$/i.exec(rawBody);
      if (liked && (/article[_ -]?like|like[_ -]?article/.test(type) ||
                    /New like on your article/i.test(rawTitle))) {
        body = 'أعجب ' + liked[1] + ' بمقالك "' + liked[2] + '"';
      } else if (replied) {
        body = 'ردّ ' + replied[1] + ' على رسالتك';
      } else if (commented && /article/.test(type)) {
        body = 'علّق ' + commented[1] + ' على مقالك "' + commented[2] + '"';
      }
    }

    return { title, body, icon, iconMarkup: notificationIconMarkup(icon) };
  }

  root.NEISI18N = Object.freeze({
    formatGrade,
    formatBranch,
    formatPostTag,
    formatIdentityMeta,
    usernameMarkup,
    isolateMentions,
    formatNotification,
    notificationIconMarkup
  });
})(typeof window !== 'undefined' ? window : globalThis);
