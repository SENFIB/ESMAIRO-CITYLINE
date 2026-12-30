import * as THREE from 'three';
import { Game } from './game/Game';

const app = document.getElementById('app')!;

function showFatal(title: string, detail: string) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;background:#0b0e14;color:#e8ecf1;font-family:system-ui,Tahoma,sans-serif;text-align:center;z-index:100';
  const inner = document.createElement('div');
  inner.style.maxWidth = '560px';
  const h = document.createElement('h2'); h.textContent = title;
  const p = document.createElement('p'); p.style.cssText = 'line-height:1.8;opacity:.85'; p.textContent = detail;
  inner.append(h, p); box.appendChild(inner); document.body.appendChild(box);
}

function hasWebGL2(): boolean {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

window.addEventListener('error', (e) => {
  console.error(e.error ?? e.message);
});

async function start() {
  if (!hasWebGL2()) {
    showFatal('مرورگر شما WebGL2 ندارد',
      'ESMAIRO: CITYLINE برای نمایش سه‌بعدی به WebGL2 نیاز دارد. شتاب سخت‌افزاری را در مرورگر فعال کنید یا از نسخه‌ی جدید Chrome، Edge یا Firefox استفاده کنید.');
    return;
  }
  let game: Game;
  try {
    game = new Game(app);
    // Browser test harness access. Compiled out unless built with VITE_TEST_HOOKS=1.
    if (import.meta.env.VITE_TEST_HOOKS === '1') {
      (window as unknown as { __game?: Game; __THREE__?: typeof THREE }).__game = game;
      (window as unknown as { __THREE__?: typeof THREE }).__THREE__ = THREE;
    }
  } catch (err) {
    console.error(err);
    showFatal('ساخت صحنه‌ی سه‌بعدی ناموفق بود', 'جزئیات در کنسول مرورگر ثبت شده است.');
    return;
  }
  try {
    await game.init();
  } catch (err) {
    console.error(err);
    showFatal('بارگذاری مدل شخصیت ناموفق بود',
      'فایل assets/models/Xbot.glb پیدا نشد یا خراب است. بازی بدون شخصیت اجرا نمی‌شود. جزئیات در کنسول ثبت شده است.');
    return;
  }
  const loop = () => {
    requestAnimationFrame(loop);
    game.update();
    game.render();
  };
  loop();
}

void start();
