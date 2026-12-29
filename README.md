# ESMAIRO: CITYLINE

> **فارسی:** یک بازی جهان‌باز شهری اورجینال و قابل بازی در مرورگر. مایلستون ۱ (پروتوتایپ سه‌بعدی) آماده است:
> شهر کوچک با ساختمان و خیابان، شخصیت قابل کنترل، ماشین قابل رانندگی، چرخه‌ی روز/شب، باران و جاده‌ی خیس، عابر و ترافیک، مینی‌مپ و تنظیمات گرافیک.
> صادقانه: گرافیک فوتورئال AAA نیست — این یک پروتوتایپ واقعی و تست‌شده است که قدم‌به‌قدم به بازی کامل تبدیل می‌شود.

> **English:** An original, playable browser open-world city sandbox. Milestone 1 prototype: procedural city,
> third-person character, drivable vehicle, day/night cycle, rain/wet roads, pedestrians, traffic, minimap, settings.
> Honest scope: stylized-realistic, not photoreal AAA — a real tested foundation that grows milestone by milestone.

## Run
```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests (vehicle physics + asset manager)
npm run build    # production build → dist/
```

## Controls
| Key | Action |
|---|---|
| WASD | Move / drive |
| Shift | Run |
| Space | Jump / brake |
| E | Enter / exit vehicle |
| Mouse drag | Camera |
| L | Headlights |
| Q / C | Indicators (in vehicle) |
| R | Rain toggle |
| T | Advance time of day |
| Tab | Phone (shell in M1) |

## Docs
- [Engine evaluation](docs/ENGINE_EVALUATION.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)

## CI
GitHub Actions (`.github/workflows/build.yml`): test → build → upload `dist/` as artifact on every push.
