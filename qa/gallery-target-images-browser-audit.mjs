import { chromium } from 'playwright';

const images = [
  {
    id: 68,
    url: 'https://supabase.neiscircle.site/storage/v1/object/public/community-media/25b556a3-ec6f-49e7-ac6c-1b09720e3bfd/gallery/1795896406950-5uwbrtfh2u2.jpg'
  },
  {
    id: 63,
    url: 'https://supabase.neiscircle.site/storage/v1/object/public/community-media/999dd5e6-7b03-42d4-917d-d9ff23d723e5/gallery/1795872534648-9o8z8tx15t8.jpeg'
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
