import { chromium } from 'playwright';

const images = [
  {
    id: 27,
    url: 'https://supabase.neiscircle.site/storage/v1/object/public/community-media/25b556a3-ec6f-49e7-ac6c-1b09720e3bfd/gallery/1795869703584-l6nnzf8vs1.png'
  },
  {
    id: 22,
    url: 'https://supabase.neiscircle.site/storage/v1/object/public/community-media/25b556a3-ec6f-49e7-ac6c-1b09720e3bfd/gallery/1795869681511-28nm30w5bos.jpg'
  }
];

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
for (const item of images) {
  const result = await page.evaluate(async ({url}) => {
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
      return {
        ok: true,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        currentSrc: img.currentSrc
      };
    } catch (error) {
      return { ok: false, error: String(error?.name || error) };
    }
  }, item);
  console.log('GALLERY_TARGET_BROWSER_DECODE=' + JSON.stringify({id:item.id,...result}));
  if (!result.ok || !result.naturalWidth || !result.naturalHeight) {
    await browser.close();
    throw new Error('Gallery image ' + item.id + ' failed Chromium decode');
  }
}
await browser.close();
console.log('GALLERY_TARGET_BROWSER_DECODE=PASS');
