import { Game } from './game/Game';

const app = document.getElementById('app')!;

function showFatal(title: string, detail: string) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;background:#0b0e14;color:#e8ecf1;font-family:system-ui,Tahoma,sans-serif;text-align:center;z-index:100';
  box.innerHTML = `<div style="max-width:560px"><h2 style="margin:0 0 12px">${title}</h2><p style="line-height:1.8;opacity:.85">${detail}</p></div>`;
  document.body.appendChild(box);
}

function hasWebGL2(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}

window.addEventListener('error', (e) => {
  if (!document.getElementById('fatal-box')) {
    showFatal('خطا در اجرای بازی', 'بازی با خطا مواجه شد. کنسول مرورگر (F12) را بررسی کنید.');
  }
  console.error(e.error ?? e.message);
});

if (!hasWebGL2()) {
  showFatal('مرورگر شما WebGL2 ندارد',
    'ESMAIRO: CITYLINE برای نمایش سه‌بعدی به WebGL2 نیاز دارد. لطفاً شتاب سخت‌افزاری (Hardware acceleration) را در مرورگر فعال کنید یا از نسخه‌ی جدید Chrome، Edge یا Firefox استفاده کنید.');
} else {
  try {
    const game = new Game(app);
    const loop = () => {
      requestAnimationFrame(loop);
      game.update();
      game.render();
    };
    loop();
  } catch (err) {
    console.error(err);
    showFatal('بارگذاری بازی ناموفق بود', 'صحنه‌ی سه‌بعدی ساخته نشد. جزئیات در کنسول مرورگر ثبت شده است.');
  }
}
