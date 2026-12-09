# TradeFree — TradingView uslubidagi bepul grafik sayti

Ommaga bepul taqdim etish uchun tayyor jonli grafik platformasi: `index.html` (sayt) + `server.js` (hisoblar/sinxronizatsiya serveri, paketlarsiz, faqat Node.js).

## Hisoblar va profil saqlash

- Yuqori o'ngdagi **"Kirish"** tugmasi — ro'yxatdan o'tish/kirish oynasi (ism, email, parol; parol hash bilan saqlanadi).
- Har kimning profilinga **simvol, interval, grafik turi, indikatorlar, sozlamalar, sevimlilar, chizmalar, alertlar va nashr etilgan g'oyalar** avtomatik saqlanadi — qayta kirganda (hatto brauzerni yopib ochganda ham) hammasi tiklanadi. Mehmon sozlamalari ham shu qurilmada saqlanadi.
- **Server rejimi (`server.js` bilan ochilsa)** — hisoblar serverda (`data.json`) saqlanadi: istalgan qurilmadan login/parol bilan kirsangiz chizmalaringiz ham tiklanadi. Server bo'lmasa — avtomatik lokal (localStorage) demo rejim. Pastdagi "Server rejimi" bo'limini qarang.

### Admin panel

- Admin: **`admin@tradefree.uz` / `admin123`** (birinchi kirishda avtomatik yaratiladi — kodagi `ADMIN_DEFAULT_PASS` ni o'zgartirib, kuchli parol qo'ying!). Admin kirgandan keyin avatar menyusida **"🛠 Admin panel"**.
- Bildirishnoma yuborish: sarlavha + matn + tur (ma'lumot/muhim/yangilik), barchaga yoki bitta foydalanuvchiga (email). Foydalanuvchilar yuqori paneldagi **qo'ng'iroqcha** tugmasida ko'radi (badge = o'qilmaganlar soni); yangi xabar sahifa ochilganda toast bo'lib ham chiqadi.
- Foydalanuvchilar jadvali: ro'yxatdan o'tgan sana, profil simvoli, chizmalar soni; parolni tiklash va hisobni o'chirish.
- **Sayt yangilanganda ma'lumotlar saqlanadimi?** Ha — `index.html` yangilansa ham, manzil (domen) o'zgarmasa, localStorage dagi hisoblar (login/parol, profilingiz) joyida qoladi va o'sha login bilan kiriladi. Kalitlar (`tf_users` va b.) **hech qachon o'zgartirilmaydi**; buzilgan yozuv topilsa — o'chirishdan oldin `tf_corrupt_*` ga zaxiralanadi.
  Domen almashsa yoki boshqa qurilmaga ko'chirsangiz: admin paneldagi **Export (JSON)** → yangisida **Import**. Brauzer ma'lumotlarini tozalasangiz (kesh tarixi) — hisoblar shu qurilmadan ketadi (shu sabab backup muhim).

## Server rejimi (qurilmalararo sinxronizatsiya) ⭐

Hisoblar, chizmalar va bildirishnomalar **istalgan qurilmadan** login/parol bilan kirganda tiklanishi uchun saytni `server.js` orqali oching (u ham saytni, ham API ni beradi):

```bash
node server.js        # yoki: npm start
# http://localhost:3000
```

- Ma'lumotlar `data.json` da saqlanadi (avtomatik yaratiladi; har qanday sayt yangilanishida **buzilmaydi** — faylni yangilashda `data.json` ni o'chirmang).
- Pastda **"☁️ Sinxronizatsiya: ON"** yozuvi chiqsa — cloud rejim ishlayapti. Server bo'lmasa (faqat `index.html`) sayt avtomatik **lokal demo** rejimga tushadi.
- **Narxlar proksisi:** server rejimida brauzer Binance sham/tikerlarini avval o'z serveridan (`/api/market/...`) oladi — provayder Binance domenlarini bloklagan taqdirda ham narxlar yangilanaveradi.
- **Bepul joylashtirish:** repozitoriyani GitHub'ga yuklab, [render.com](https://render.com) da "New Web Service" → build: *(bo'sh)*, start: `node server.js`, env: `ADMIN_EMAIL`, `ADMIN_PASS`. ⚠️ Render free rejimda disk vaqtinchalik — qayta boshlanganda `data.json` tiklanishi mumkin; muntazam **Export** qilib turing, yoki pullik diskli xizmat/Supabase tanlang.
- Telefon boshqa tarmoqdan kirishi uchun server doimo yoqilgan (bulutda) bo'lishi kerak.

## Ishga tushirish (faqat frontend, lokal/demo)

`index.html` faylini ikki marta bosing — brauzerda ochiladi. Yoki:

```bash
npx serve .
# yoki
python -m http.server 8000
```

## GitHub'ga yuklash va internetga chiqarish

### 1-qadam — GitHub repozitoriy yaratish (eng oson yo'l, git kerak emas)

1. [github.com](https://github.com) ga kiring → **+** tugmasi → **New repository**
2. Nomi: `tradefree`, turi: **Public**, "Add a README" ni belgilang → **Create repository**
3. **Add file → Upload files** tugmasini bosing
4. Shu papkadagi fayllarni tortib tashlang: `index.html`, `server.js`, `package.json`, `README.md`, `.gitignore`, `render.yaml`, `LICENSE`
5. Pastda **Commit changes** → tayyor!

> Git buyruqlari bilan ham bo'ladi: `git init && git add . && git commit -m "TradeFree v1" && git branch -M main && git remote add origin https://github.com/SIZNING_USER/tradefree.git && git push -u origin main`

### 2-qadam — Render'ga chiqarish (hisoblar bilan ishlashi uchun)

1. [render.com](https://render.com) ga GitHub orqali kiring → **New +** → **Web Service**
2. Repoingizni tanlang — `render.yaml` blueprint avtomatik topiladi → **Apply**
3. So'ralganda **`ADMIN_PASS`** ga kuchli parol yozing (admin hisobi shu parol bilan yaratiladi)
4. **Deploy** — bir necha daqiqada `https://tradefree-xxxx.onrender.com` manzili tayyor bo'ladi 🎉

Eslatma: Render free rejimda xizmat uxlab qoladi (birinchi ochishda ~30–60 soniya kutadi) va disk vaqtinchalik — admin paneldagi **Export** ni vaqti-vaqti yuklab turing.

### Muqobil (faqat static, lokal rejim)

| Yo'l | Qanday |
|---|---|
| **Netlify Drop** | [app.netlify.com/drop](https://app.netlify.com/drop) ga `index.html` ni tashlang — darhol havola beradi (server yo'q → lokal rejim) |
| **GitHub Pages** | Repozitoriyaga fayllarni push qiling → Settings → Pages → "Deploy from branch" (lokal rejim) |

## Funksiyalar

- **17 ta simvol**: BTC, ETH, SOL, BNB, XRP, DOGE, AAPL, TSLA, NVDA, MSFT, AMZN, EUR/USD, GBP/JPY, USD/JPY, Oltin, QQQ, SPY
- **Intervallar**: 1m, 5m, 15m, 1H, 4H, 1D, 1W
- **Grafik turlari**: Shamlar, Chiziq, Maydon, Heikin Ashi
- **Indikatorlar**: MA 20/50, EMA 20, Bollinger Bands, VWAP, RSI, MACD, Hajm
- **Chizma asboblari**: Trend chizig'i, gorizontal daraja, nur, Fibonachchi, to'rtburchak, cho'tka, o'lchov — magnit, qulf, yashirish, qaytarish (Ctrl+Z), o'chirish (Delete)
- **Real jonli narxlar**: kripto, bStock aksiyalar (AAPL/TSLA/NVDA/MSFT/AMZN), QQQ/SPY ETF, PAXG oltin va EUR/USD — Binance spot API + WebSocket (kalitsiz); USD/JPY — BTCJPY/BTCUSDT cross, GBP/JPY — ECB kursi × USD/JPY
- **Qayta ijro (Replay)**: o'tmishni bosqichma-bosqich ko'rish, tezlik tanlash bilan
- **Narx alertlari**, **g'oya ulashish**, **skreener**, **kuzatuv ro'yxati** (sevimlilar, sparkline grafiklar), Qo'rquv/Ochko'zlik indeksi
- **Grafikni rasmga (PNG) yuklab olish**, pan/zoom (g'ildirak + sudrash), klaviatura boshqaruvi

## Mobil ilova (PWA) 📱

Sayt **PWA** sifatida o'rnatiladi — telefon ekranida ikonka paydo bo'lib, ilovadek to'liq ekranda ochiladi (adres-bar yo'q):
- **Android (Chrome):** saytdagi **"Ilova"** tugmasi (yoki brauzer menyusi ⋮ → "Ilovani o'rnatish")
- **iPhone (Safari):** Ulashish ⤴ → "Ekranga qo'shish"
- `manifest.webmanifest` + `service-worker.js` (offline qobiq: internet bo'lmasa ham ilova ochiladi, API narxlar tarmoqdan — keshlanmaydi) + `icons/` (TT logo, 192/512/180)
- 🔔 **Web Push:** telefonda qo'ng'iroqcha (🔔) → **"Push bildirishnomalarni yoqish"** → ruxsat bering. Shundan keyin admin xabari ilova yopiq bo'lsa ham telefon ekraniga (lock screen) keladi. Server tomonda VAPID kalitlar `data.json` da avtomatik yaratiladi; `web-push` paketi `package.json` da bor (Render `npm install` qiladi). iPhone'da push faqat o'rnatilgan PWA'da ishlaydi (iOS 16.4+).
- Play Store nashri kerak bo'lsa: shu PWA ni **Capacitor** yoki **TWA (Bubblewrap)** bilan o'rash mumkin (separate qadam).

## Mobil moslashuv

- Telefondan ochilsa: yuqori panel ixcham, chizma asboblari pastdagi gorizontal lentada, kuzatuv ro'yxati **"★ Kuzatuv"** tugmasi bilan ochiladigan yon panelda (simvol tanlansa — yopiladi).
- **Pinch-zoom**: ikki barmoq bilan masshtab, bir barmoq bilan surish/chizish. Shamlar soni ekran kengligiga avtomatik moslashadi.

## Klaviatura

| Tugma | Amal |
|---|---|
| `/` | Simvol qidirish |
| `V T H R B M` | Chizma asboblari |
| `Ctrl+Z` | Oxirgi chizmani qaytarish |
| `Delete` | Tanlangan chizmani o'chirish |
| `← →` | Grafikni surish |
| Ikki marta bosish | Boshlang'ich ko'rinish |

## Muhim eslatma

- Narxlar **Binance real bozori**dan olinadi (pastdagi yashil "REAL NARX" belgisi). Internet bo'lmasa yoki API yetmasa, avtomatik **demo rejimga** tushadi va belgi sariq bo'ladi.
- Aksiyalar Binance **bStock** tokenlari orqali — AQSh bozorining real narxini aks ettiradi (kichik farq bo'lishi mumkin). GBP/JPY sintetik cross: GBP/USD qismi ECB kunlik kursi, shuning uchun kun ichidagi harakat asosan USD/JPY dan keladi.
- Hech qachon moliyaviy maslahat deb qabul qilmang; savdo qilishdan oldin ma'lumot manbasini o'zingiz tekshiring.
- Bu loyiha TradingView bilan bog'liq emas; nom va dizayn ilhom sifatida uslubga yaqin qilingan. Tijoratda ishlatishdan oldin savdo belgisi maslahatini tekshiring.
