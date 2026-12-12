# استقرار بک‌اند BatGram روی لینوکس

## انتشار مسیر بررسی اتصال

در انتشار دستی و CI/CD، در `backend/` فرمان `npm run build` را اجرا کنید و بک‌اند را با روند معمول PM2 پیش از فرانت منتشر کنید. مسیر عمومی جدید از پراکسی موجود `/api/v1/` استفاده می‌کند و مهاجرت، وابستگی یا تنظیم تازه‌ای ندارد. با `curl -i https://chat.example.com/api/v1/health` پاسخ HTTP 200، بدنهٔ `{"status":"ok"}` و هدر `Cache-Control: private, no-store` را بررسی کنید. برای بازگشت به بک‌اند قبلی، ابتدا فرانت قبلی را بازیابی کنید تا صفحهٔ اتصال به مسیر جدید وابسته نباشد. [استقرار فرانت](deploy-frontend.md)

## انتشار تکمیل پروفایل

در انتشار دستی و CI/CD، ابتدا از دیتابیس نسخهٔ پشتیبان بگیرید. اگر دو حساب نام کاربری یکسان با بزرگی حروف متفاوت دارند، تخصیص را پیش از اجرای مهاجرت با مالک حساب‌ها تعیین کنید. در `backend/`، `npx --no-install prisma generate`، `npm run build` و `npx --no-install prisma migrate deploy` را اجرا کنید. مهاجرت `20261210130000_profile_completion` تاریخ تولد و بیو را اضافه می‌کند و نام‌های کاربری موجود را به حروف کوچک تبدیل می‌کند. پس از restart، ذخیرهٔ حساب ناقص، پاسخ 409 برای نام تکراری، جست‌وجو و تگ را بررسی کنید. موقع بازگشت، نسخهٔ هماهنگ فرانت و بک‌اند را بازیابی کنید و ستون‌ها و اطلاعات جدید را حفظ کنید.

## انتشار تغییر رمز از تنظیمات

در انتشار دستی و CI/CD از `npm run build` و restart معمول بک‌اند استفاده کنید. مهاجرت یا تنظیم تازه‌ای لازم نیست. با دو نشست آزمایشی، ثبت رمز صحیح، اعتبار نشست فعلی و بسته‌شدن نشست دوم را بررسی کنید. برای بازگشت، نسخه‌های هماهنگ فرانت و بک‌اند را طبق روند بازیابی منتشر کنید.

## انتشار ورود با شماره و OTP

1. پیش از انتشار دستی یا CI/CD، از پایگاه مقصد بکاپ بگیرید. تخصیص شماره‌های موجود را بررسی کنید. مهاجرت `20261209150000_phone_login_otp` شماره‌های ایرانی با قالب `09…` و شماره‌های دارای پیشوند `00` را به قالب بین‌المللی تبدیل می‌کند. تعارض شمارهٔ یکتا یا شمارهٔ نامعتبر باعث شکست تراکنش می‌شود. موارد را با مالک حساب حل کنید و شمارهٔ ثبت‌شده را بدون تطبیق هویت به حساب دیگری نسبت ندهید. شمارهٔ خالی برای حساب‌های قدیمی مجاز است. برای حفظ چت‌های این حساب‌ها، پشتیبانی ابتدا هویت حساب قدیمی و اختیار شماره را بررسی کند و Super Admin شماره را در همان حساب ثبت کند.
2. یک کلید مستقل با `openssl rand -hex 32` تولید و به‌عنوان `PHONE_OTP_KEY` در فایل محیط خصوصی بک‌اند یا secrets زمان اجرای CI/CD نگه دارید. تمام نمونه‌های بک‌اند باید کلید یکسان داشته باشند. کلید را به متغیرهای عمومی فرانت اضافه نکنید.
3. در `backend/` پس از نصب وابستگی‌های موجود، `npx --no-install prisma generate` و `npm run build` را اجرا کنید. قبل از restart بک‌اند، `npx --no-install prisma migrate deploy` و سپس `npx --no-install prisma migrate status` را با اتصال مقصد اجرا کنید. مهاجرت `20261209160000_limit_phone_otp_lifetime` مهلت کدهای قبلی را به ۳ دقیقه محدود می‌کند و رکوردهای منقضی را پاک می‌کند. بک‌اند، پنل و فرانت را در یک بازهٔ انتشار هماهنگ کنید.
4. با یک حساب آزمایشی شماره را با قالب `09036070804` در فرانت وارد کنید. در پنل از **OTP queue** کد را باز کنید، آن را مستقیماً به همان شماره تحویل دهید و ورود، رفرش نشست، مشاهدهٔ چت و رد شدن استفادهٔ دوباره از کد را بررسی کنید. مجوز `otp.read` را فقط از بخش **Staff and roles** به کارکنان مسئول تحویل کد بدهید و ثبت `otp.revealed` را در audit بررسی کنید. یک کد دیگر را مصرف نکنید و پس از ۳ دقیقه رد شدن کد و حذف رکورد از `PhoneLoginOtp` را بررسی کنید. تحویل از طریق پنل پیامکی هنوز خودکار نیست.
5. برای بازگشت، آخرین نسخهٔ سالمِ سازگار با OTP را طبق بخش بازیابی منتشر کنید و طرح دیتابیس و حساب‌های OTP را حفظ کنید. اگر مهاجرت به‌دلیل دادهٔ قدیمی شکست خورد، پس از اصلاح داده و تأیید rollback، با `npx --no-install prisma migrate resolve --rolled-back 20261209150000_phone_login_otp` وضعیت تلاش ناموفق را ثبت و deploy را تکرار کنید. برای تعویض کلید OTP پس از توقف صدور و انقضای کدهای فعال، همهٔ نمونه‌ها را با کلید جدید بالا بیاورید تا کاربران کد تازه بگیرند.

برای انتشار ثبت‌نام و بازیابی رمز تلفنی، در استقرار دستی و CI/CD پس از بکاپ، `prisma generate`، build و `prisma migrate deploy` را طبق دستورهای بالا اجرا کنید. مهاجرت `20261210120000_phone_password_grants` قبل از restart لازم است. انتشار فرانت و بک‌اند را هماهنگ کنید چون پاسخ تأیید OTP اکنون مجوز تعیین رمز است. با شمارهٔ تازه، حساب تلفنی قدیمی و حساب دارای رمز، جریان‌ها را بررسی کنید. قبل از تکمیل بازیابی، رمز فعلی باید همچنان کار کند و پس از ثبت رمز جدید، نشست قدیمی و رمز قبلی باید رد شوند. برای بازگشت، نسخه‌های هماهنگ را بازیابی کنید و جدول و داده‌های جدید را حفظ کنید.

در انتشار شمارش معکوس سه‌دقیقه‌ای، build و restart معمول بک‌اند کافی است و مهاجرت یا تنظیم تازه‌ای ندارد. قبل از انقضا، درخواست مجدد باید HTTP 200 با همان شناسه و زمان انقضا برگرداند و بعد از انقضا باید کد تازه صادر کند. برای بازگشت، نسخه‌های هماهنگ بک‌اند و فرانت را با روند بازیابی منتشر کنید.

[قرارداد API ورود تلفنی](backend-api-documentation.md#phone-sign-in) [استقرار فرانت و پنل](deploy-frontend.md#انتشار-ورود-با-otp)

نمونه‌ها برای Ubuntu 24.04، Node.js 22، PostgreSQL محلی، PM2، Nginx و شاخهٔ `main` نوشته شده‌اند. فرانت و بک‌اند در این چیدمان از دامنهٔ `chat.example.com` استفاده می‌کنند. [راهنمای فرانت](deploy-frontend.md) نصب Node.js و PM2، فایل سایت Nginx و TLS را پوشش می‌دهد.

برای حریم خصوصی وضعیت حضور در انتشار دستی و CI/CD، در `backend/` فرمان `npm run build` را اجرا کنید و بک‌اند را با روند معمول PM2 پیش از فرانت منتشر کنید. این تغییر از ستون `Profile.showLastSeen` موجود استفاده می‌کند و به مهاجرت یا تنظیم تازه‌ای نیاز ندارد. با دو حساب، سوییچ یکی را خاموش و ذخیره کنید و بررسی کنید که `chat:presence` وضعیت هر حساب را برای دیگری با سه مقدار `null` برمی‌گرداند، به‌روزرسانی حضور در هر دو جهت پنهان می‌ماند و تایپ به مخاطب می‌رسد. پس از ذخیره، دستگاه‌های حساب تغییر‌دهنده باید `chat:presence:refresh` را دریافت کنند. در صورت بازگشت، نسخهٔ قبلی بک‌اند را طبق بخش بازیابی منتشر کنید و رفتار حریم خصوصی همان نسخه را بررسی کنید. [قرارداد حضور](chat-presence.md)

جست‌وجوی عنوان و خواننده با build و انتشار معمول بک‌اند در استقرار دستی یا CI/CD فعال می‌شود. از ستون‌ها و ایندکس‌های موجود استفاده می‌کند و migration یا تنظیم تازه‌ای ندارد. پس از انتشار با یک حساب عضو گفتگو، عنوان و خوانندهٔ یک آهنگ بدون کپشن را جداگانه جست‌وجو کنید و پاسخ `music` و شناسهٔ پیام را بررسی کنید. در صورت خطا، نسخهٔ قبلی بک‌اند را طبق بخش بازگشت بازیابی کنید.

برای نشانگر پاسخ گروه و واکنش در چت دونفره و گروه، قبل از راه‌اندازی PM2 در انتشار دستی و CI/CD با schema همین نسخه `npx --no-install prisma generate` و `npm run build` را اجرا کنید و با `npx --no-install prisma migrate deploy` مهاجرت `20261129120000_unread_reactions` را اعمال کنید. وضعیت را با `npx --no-install prisma migrate status` بررسی کنید. این تغییر به وابستگی یا متغیر محیطی تازه‌ای نیاز ندارد. برای فعال‌کردن واکنش خوانده‌نشده در چت دونفره، همین مهاجرت کافی است. پس از انتشار، آزمون چت دونفره و گروه را اجرا کنید. در صورت خطا به نسخهٔ قبلی بک‌اند برگردید و ستون افزوده‌شده را برای حفظ وضعیت خواندن واکنش‌ها نگه دارید. [آزمون چت دونفره و گروه](chat-actions.md#unread-replies-and-reactions)

برای عملیات تک‌عکس گالری، در استقرار دستی و CI/CD با schema این نسخه `npx --no-install prisma generate` و `npm run build` را اجرا کنید. پیش از راه‌اندازی PM2، مهاجرت `20261129130000_photo_replies` را با `npx --no-install prisma migrate deploy` اعمال و با `npx --no-install prisma migrate status` بررسی کنید. بک‌اند را پیش از فرانت منتشر کنید. فضای ذخیره‌سازی فعلی فایل‌ها برای کپی فوروارد استفاده می‌شود. پس از انتشار، با دو حساب روی عکس دوم یک آلبوم پاسخ و فوروارد را بررسی کنید. در صورت نیاز به بازگشت، ابتدا فرانت و سپس بک‌اند قبلی را منتشر کنید و ستون افزوده‌شده را برای حفظ ارجاع پاسخ‌ها نگه دارید.

برای بهینه‌سازی کش تاریخچه، در انتشار دستی و CI/CD با روش معمول بک‌اند و `npm run build` شروع کنید و سپس فرانت را منتشر کنید. این مرحله با PostgreSQL و تنظیمات فعلی اجرا می‌شود و migration، متغیر محیطی یا سرویس تازه‌ای ندارد. با یک حساب آزمایشی هدر `Cache-Control: private, no-store` روی پاسخ تاریخچه و sync، و ارسال `messageId` اختیاری همراه اعلان پیام جدید را بررسی کنید. در صورت خطا نسخهٔ قبلی بک‌اند را طبق بخش بازگشت بازیابی کنید. فرانت با اعلان نسخهٔ قبلی هم تاریخچه را بازبینی می‌کند. [آزمون و سنجش مرحلهٔ دوم](optimization.md#مرحلهٔ-۲--کش-تاریخچه-و-کاهش-خواندن-postgresql)

## انتشار منشن گروهی

در انتشار دستی و CI/CD، با schema همین نسخه در `backend/` فرمان‌های `npx --no-install prisma generate` و `npm run build` را اجرا کنید. پس از تهیهٔ پشتیبان PostgreSQL و پیش از راه‌اندازی PM2، با `npx --no-install prisma migrate deploy` مهاجرت `20261205120000_group_mentions` را اعمال و با `npx --no-install prisma migrate status` تأیید کنید. نقش مهاجرت باید مجوزهای ساخت جدول و ایندکس و تعریف کلید خارجی روی جدول‌های `Message` و `User` را داشته باشد. تنظیمات فعلی اعلان و FCM استفاده می‌شوند.

پس از راه‌اندازی بک‌اند و انتشار فرانت، در یک گروه آزمایشی با دو حساب، گروه را برای گیرنده بی‌صدا کنید. یک پیام عادی و سپس یک پیام حاوی منشن بفرستید و عبور اعلان منشن از بی‌صدا، نمایش نشانگر `@`، رفتن به پیام و حذف نشانگر را بررسی کنید. در صورت شکست مهاجرت از روند بازیابی بخش ۶ استفاده کنید. برای بازگشت برنامه، ابتدا فرانت و سپس بک‌اند قبلی را فعال و جدول و داده‌های منشن را برای انتشار مجدد حفظ کنید. [قرارداد API](backend-api-documentation.md#group-mentions)

## ۱. پیش‌نیازها و کاربران

```bash
sudo apt update
sudo apt install git curl ca-certificates postgresql postgresql-contrib ffmpeg
sudo systemctl enable --now postgresql
/opt/batgram-node/bin/node --version
PATH=/opt/batgram-node/bin:/usr/bin:/bin pm2 --version
psql --version
/usr/bin/ffmpeg -version
/usr/bin/ffprobe -version

sudo adduser --disabled-password --gecos '' bat-deploy
sudo install -d -o bat-deploy -g bat-deploy -m 0755 /srv/batgram-api
sudo -u bat-deploy -H mkdir -p /srv/batgram-api/releases
sudo install -d -o bat-deploy -g bat-deploy -m 0700 /srv/batgram-api/backups
sudo install -d -o bat-deploy -g bat-deploy -m 0750 /var/lib/batgram/uploads
sudo install -d -o root -g bat-deploy -m 0750 /etc/batgram
sudo -u bat-deploy -H git clone --bare https://github.com/OWNER/REPO.git /srv/batgram-api/repo.git
```

برای مخزن خصوصی، URL را با آدرس SSH مخزن و یک GitHub deploy key فقط‌خواندنی تنظیم کنید. کاربر `bat-deploy` کد را می‌گیرد، migration را اجرا می‌کند و مالک فرایند PM2 و مسیر آپلود است. فایروال ورودی `3333/tcp` و `5432/tcp` را عمومی نکند. کد فعلی Nest آدرس bind را با env محدود نمی‌کند. پس از راه‌اندازی با `ss -ltnp` و از یک میزبان بیرونی بررسی کنید که دسترسی مستقیم به این پورت‌ها بسته باشد.

## ۲. ساخت PostgreSQL

برای دیتابیس خالی، ابتدا نقش و دیتابیس را بسازید. برای انتقال دادهٔ موجود، در دیتابیس مقصد از backup تأییدشده بازیابی کنید و جدول `_prisma_migrations` را هم حفظ کنید.

```bash
sudo -u postgres psql -v ON_ERROR_STOP=1
```

```sql
CREATE ROLE batgram LOGIN;
\password batgram
CREATE DATABASE batgram OWNER batgram;
\connect batgram
CREATE EXTENSION IF NOT EXISTS pg_trgm;
\quit
```

`pg_trgm` برای migration جست‌وجوی پیام لازم است. نقش برنامه مالک دیتابیس اختصاصی است تا Prisma بتواند اشیای schema را بسازد و تغییر دهد. به این نقش دسترسی superuser یا مالکیت دیتابیس‌های دیگر ندهید. اتصال TCP و extension را با کاربر برنامه بررسی کنید:

```bash
psql -h 127.0.0.1 -U batgram -d batgram -W -v ON_ERROR_STOP=1 \
  -c "SELECT current_database(), current_user;" \
  -c "SELECT extname FROM pg_extension WHERE extname = 'pg_trgm';"
```

## ۳. تنظیم محیط تولید

فایل زیر را با `sudoedit /etc/batgram/backend.env` ایجاد کنید. برای `JWT_SECRET` از خروجی مستقل `openssl rand -hex 32` استفاده کنید. برای رمز PostgreSQL هم می‌توانید مقدار hex مستقل بسازید تا نیازی به encode کردن نباشد.

```dotenv
NODE_ENV=production
PORT=3333
DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=batgram
DB_USERNAME=batgram
DB_PASSWORD=REPLACE_DB_PASSWORD
POSTGRES_DATABASE_URL=postgresql://batgram:REPLACE_DB_PASSWORD@127.0.0.1:5432/batgram?schema=public
JWT_SECRET=REPLACE_ACCESS_SECRET
BROWSER_ORIGINS=https://chat.example.com
TRUST_LOOPBACK_PROXY=true
UPLOAD_DIR=/var/lib/batgram/uploads
FFMPEG_PATH=/usr/bin/ffmpeg
FFPROBE_PATH=/usr/bin/ffprobe
FIREBASE_NOTIFICATIONS_ENABLED=false
```

```bash
sudo chown root:bat-deploy /etc/batgram/backend.env
sudo chmod 0640 /etc/batgram/backend.env
```

کد هم اعتبارسنجی `DB_*` را انجام می‌دهد و هم برای اتصال Prisma در زمان اجرا و migration از `POSTGRES_DATABASE_URL` استفاده می‌کند. مقادیر را هماهنگ نگه دارید. اگر رمز کاراکتر رزروشده مانند `@` یا `#` دارد، مقدار خام را در `DB_PASSWORD` داخل کوتیشن و نسخهٔ percent-encoded را در URL بگذارید. فایل را در Git، دایرکتوری وب یا خروجی CI قرار ندهید. تغییر JWT کاربران را وادار به ورود مجدد می‌کند. پس از تغییر env، با همان کاربر `bat-deploy` دستور `pm2 restart batgram-api` را اجرا کنید تا Node فایل محیط را دوباره بخواند.

- **رسانه** مسیر `UPLOAD_DIR` باید پس از انتشار، restart و بازیابی باقی بماند. عکس، ویدئو و صدا با API احراز هویت‌شده سرو می‌شوند. این مسیر را در Nginx به صورت فایل عمومی ارائه نکنید. جزئیات محدودیت و پردازش در [راهنمای رسانه](media-uploads.md) آمده است.
- **اعلان مرورگر** برای فعال‌سازی، `FIREBASE_NOTIFICATIONS_ENABLED=true`، شناسهٔ پروژه و `FIREBASE_SERVICE_ACCOUNT_PATH` را طبق [نمونهٔ بک‌اند](../backend/.env.notifications.example) تنظیم کنید. برای JSON یک مسیر مانند `/etc/batgram-firebase/service-account.json` بسازید. دایرکتوری والد را با مالکیت `root:bat-deploy` و mode `0750` تنظیم کنید. JSON را با مالکیت `root:bat-deploy` و mode `0640` نگه دارید. روی لینوکس `FIREBASE_TRANSPORT=direct` و دسترسی خروجی HTTPS به سرویس‌های Google لازم است. تنظیمات عمومی Firebase فرانت باید به همان پروژه اشاره کنند. [راهنمای اعلان‌ها](notifications.md)
- **تماس** برای کارکرد روی شبکه‌های محدود، coturn را روی میزبان دارای IP عمومی و DNS مثل `turn.example.com` تنظیم کنید. در coturn از `use-auth-secret`، `static-auth-secret`، `realm=turn.example.com` و گواهی TLS معتبر استفاده کنید. در بک‌اند `WEBRTC_TURN_SECRET` را با همان رمز و `WEBRTC_TURN_URLS` را با `turn:turn.example.com:3478?transport=udp,turns:turn.example.com:5349?transport=tcp` تنظیم کنید. پورت‌های ورودی listener و بازهٔ UDP رله را با تنظیم coturn در فایروال و NAT هماهنگ کنید. برای میزبان پشت NAT، نگاشت `external-ip` را هم تنظیم کنید و آزمون تماس را بین دو شبکه اجرا کنید. [راهنمای تماس](calls.md)

تغییر مسیریابی اعلان با build و راه‌اندازی مجدد معمول در انتشار دستی یا CI/CD اعمال می‌شود. پس از انتشار با دو حساب، کارت گفتگوی دیگر، سکوت گفتگوی mute و Push پس‌زمینه را بررسی کنید. اگر پس از انتشار تحویل اعلان دچار مشکل شد، نسخهٔ قبلی بک‌اند را طبق مسیر rollback بازیابی کنید.

## ۴. تنظیم فرایند بک‌اند در PM2

با `sudoedit /etc/batgram/ecosystem.config.js` فایل زیر را بسازید. Node در زمان شروع، secretها را از فایل محیط می‌خواند. مسیر کاری `current` به نسخهٔ منتشرشده اشاره می‌کند. یک instance در حالت fork اجرا می‌شود تا state درون‌حافظه‌ای تماس و حضور بین فرایندها جدا نشود. [مستندات پیکربندی PM2](https://pm2.keymetrics.io/docs/usage/application-declaration/)

```javascript
module.exports = {
  apps: [{
    name: 'batgram-api',
    cwd: '/srv/batgram-api/current',
    script: 'dist/main.js',
    interpreter: '/opt/batgram-node/bin/node',
    node_args: '--env-file=/etc/batgram/backend.env',
    instances: 1,
    exec_mode: 'fork',
    restart_delay: 3000,
    kill_timeout: 10000,
  }],
};
```

اگر بک‌اند از قبل روی PM2 است، نام، کاربر اجرا، پورت و مسیر آپلود فعلی را با `pm2 list` و `pm2 describe APP_NAME` بررسی کنید. در صورت استفاده از کاربر یا پورت دیگر، اسکریپت، SSH در CI، مالکیت فایل‌های محیط و آپلود، و Nginx را هماهنگ کنید. اگر فرایند قبلی با نام یا کاربر دیگری روی همان پورت اجرا می‌شود، در پنجرهٔ نگهداری آن را متوقف کنید و پس از جابه‌جایی، فهرست PM2 کاربر قبلی را هم به‌روز کنید تا نمونهٔ قبلی با reboot برنگردد.

## ۵. انتشار دستی و migration

در توسعه، برای تغییر schema از دیتابیس توسعه و `npx prisma migrate dev --name describe_change` استفاده کنید. `schema.prisma` و فایل‌های جدید `prisma/migrations/` را با هم commit کنید. روی staging هم نصب خالی و هم ارتقا از نسخهٔ فعلی با دادهٔ نماینده را بررسی کنید. migration اجراشده را در Git بازنویسی نکنید. روی production از `migrate deploy` استفاده کنید. `migrate dev`، `migrate reset` و `db push` بخشی از انتشار تولید نیستند. نصب خالی با migrationهای commit‌شده انجام می‌شود و seed تولید برای شروع لازم نیست.

اسکریپت را با مالک `root` و mode `0755` در `/usr/local/bin/batgram-deploy-backend` ذخیره کنید. build قبل از توقف سرویس انجام می‌شود. حذف موقت فرایند از PM2، گرفتن dump و اعمال migration باعث یک پنجرهٔ کوتاه قطع API و سوکت می‌شوند. اگر dump یا migration شکست بخورد، نسخهٔ جدید فعال نمی‌شود و فرایند برای بررسی خاموش می‌ماند. حذف آن از فهرست ذخیره‌شدهٔ PM2 هم مانع بالا آمدن بک‌اند در صورت reboot وسط migration می‌شود.

```bash
#!/usr/bin/env bash
set -euo pipefail
umask 022
export PATH=/opt/batgram-node/bin:/usr/bin:/bin

base=/srv/batgram-api
envfile=/etc/batgram/backend.env
sha=${1:?pass the full commit SHA}
[[ $sha =~ ^[0-9a-f]{40}$ ]]

exec 9>"$base/deploy.lock"
flock 9
git --git-dir="$base/repo.git" fetch origin refs/heads/main:refs/heads/main
git --git-dir="$base/repo.git" merge-base --is-ancestor "$sha" refs/heads/main

if [[ -L "$base/current" ]]; then
  current=$(readlink "$base/current")
  current=${current#"$base/releases/"}
  current=${current%%.*}
  if ! git --git-dir="$base/repo.git" merge-base --is-ancestor "$current" "$sha"; then
    printf 'Refusing an older release. Use the documented rollback procedure.\n' >&2
    exit 1
  fi
fi

release=$(mktemp -d "$base/releases/$sha.XXXXXX")
chmod 0755 "$release"
git --git-dir="$base/repo.git" archive "$sha" backend | tar -x -C "$release"
cd "$release/backend"

npm ci --include=dev
node --env-file="$envfile" node_modules/prisma/build/index.js generate
npm run build
test -f dist/main.js
test -f dist/documentation/socket-io.md

if pm2 describe batgram-api >/dev/null 2>&1; then
  pm2 delete batgram-api
fi
pm2 save --force

# pg_dump از متغیرهای libpq استفاده می‌کند تا رمز در آرگومان پردازه نباشد.
dump=$(mktemp "$base/backups/$(date -u +%Y%m%dT%H%M%SZ)-$sha.XXXXXX")
node --env-file="$envfile" - "$dump" <<'NODE'
const { spawnSync } = require('node:child_process');
const url = new URL(process.env.POSTGRES_DATABASE_URL);
const result = spawnSync('/usr/bin/pg_dump', [
  '-Fc', '--no-password', '--file', process.argv[2],
], {
  stdio: 'inherit',
  env: {
    ...process.env,
    PGHOST: url.hostname,
    PGPORT: url.port || '5432',
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
  },
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
NODE
pg_restore --list "$dump" >/dev/null
mv -- "$dump" "$dump.dump"
printf 'Database backup: %s.dump\n' "$dump"

node --env-file="$envfile" node_modules/prisma/build/index.js migrate deploy
node --env-file="$envfile" node_modules/prisma/build/index.js migrate status

ln -s "$PWD" "$release/current-link"
mv -Tf "$release/current-link" "$base/current"
pm2 start /etc/batgram/ecosystem.config.js --only batgram-api

curl --retry 12 --retry-connrefused --retry-delay 1 --max-time 5 \
  -fsS -o /dev/null http://127.0.0.1:3333/v1/documentations/openapi.json
pm2 save
printf 'Published %s from %s\n' "$sha" "$release"
```

این اسکریپت Prisma CLI قفل‌شده در lockfile را از همان release اجرا می‌کند و وابستگی‌های آن را برای بررسی migration نگه می‌دارد. dump برای PostgreSQL محلیِ همین نمونه تنظیم شده است. اگر از دیتابیس مدیریت‌شده استفاده می‌کنید، تنظیم TLS، اتصال مستقیم migration و تنظیمات backup آن سرویس را جداگانه با DBA تطبیق دهید.

برای اولین انتشار یا انتشارهای بعدی، SHA کامل نسخهٔ تأییدشدهٔ `main` را جایگزین کنید. پیش از تغییر، خروجی `readlink /srv/batgram-api/current` را ثبت کنید.

```bash
sudo -u bat-deploy -H /usr/local/bin/batgram-deploy-backend 'FULL_COMMIT_SHA'
sudo -u bat-deploy -H env PATH=/opt/batgram-node/bin:/usr/bin:/bin pm2 status
sudo -u bat-deploy -H env PATH=/opt/batgram-node/bin:/usr/bin:/bin pm2 logs batgram-api --lines 100 --nostream
```

### اجرای خودکار بک‌اند بعد از reboot

پس از اولین انتشار موفق، دستور زیر را اجرا کنید و فرمانی را که PM2 چاپ می‌کند یک بار با حساب مدیر اجرا کنید. فهرست فرایندها پس از موفقیت هر انتشار ذخیره می‌شود. اگر از قبل startup را برای همین کاربر و نصب Node تنظیم کرده‌اید، وضعیت آن را بررسی کنید. [مستندات startup در PM2](https://pm2.keymetrics.io/docs/usage/startup/)

```bash
sudo -u bat-deploy -H env PATH=/opt/batgram-node/bin:/usr/bin:/bin pm2 startup systemd
```

## Nginx و ارتباط با فرانت

برای سایت مشترک، این فایل را در `/etc/nginx/snippets/batgram-backend.conf` بسازید و آن را داخل بلوک `server` سایت فرانت include کنید. پیشوندها باید بدون بازنویسی به Nest برسند. برای یک دامنهٔ جدا همین snippet را در virtual host دامنهٔ API قرار دهید، TLS آن دامنه را فعال کنید و آدرس‌های build فرانت را به آن تغییر دهید.

```nginx
location ^~ /api/v1/files/ {
    client_max_body_size 0;
    proxy_request_buffering off;
    proxy_read_timeout 240s;
    proxy_pass http://127.0.0.1:3333;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}

location ^~ /api/v1/ {
    client_max_body_size 110m;
    proxy_read_timeout 120s;
    proxy_pass http://127.0.0.1:3333;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}

location ^~ /socket.io/ {
    proxy_pass http://127.0.0.1:3333;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 75s;
    proxy_buffering off;
}
```

محدودیت عمومی `110m` برای درخواست‌های خارج از مسیر فایل باقی می‌ماند. مسیر فایل بدنه را به NestJS جریان می‌دهد و کنترل سهمیه در همان‌جا انجام می‌شود. Swagger از loopback برای بررسی سرویس استفاده می‌شود. اگر دسترسی تیم لازم است، مسیر `/v1/documentations` را با کنترل دسترسی مناسب جداگانه منتشر کنید.

```bash
sudo nginx -t && sudo systemctl reload nginx
curl -fsS 'https://chat.example.com/socket.io/?EIO=4&transport=polling'
curl -sS -o /dev/null -w '%{http_code}\n' https://chat.example.com/api/v1/auth/user-info
```

handshake اولیه باید packet آغازین Engine.IO برگرداند و `user-info` بدون توکن باید `401` بدهد. بعد با حساب آزمایشی ورود، `user-info` با Bearer، refresh، اتصال namespace `/chat`، ارسال بین دو کاربر و بارگذاری/دریافت فایل را بررسی کنید. موفقیت Swagger فقط آماده‌شدن HTTP را بررسی می‌کند. برای `502` وضعیت فرایند و لاگ PM2 را ببینید. برای `413` محدودیت Nginx و برای قطع سوکت مسیر `/socket.io/`، هدر Upgrade و timeout را بررسی کنید.

`BROWSER_ORIGINS` در production اجباری است. originهای HTTPS فرانت را با کاما، بدون مسیر و بدون اسلش پایانی وارد کنید. REST و Socket.IO از همین فهرست استفاده می‌کنند. برای فرانت جدا از API، از originهای HTTPS در یک site استفاده کنید تا مرورگر کوکی `SameSite=Strict` را برای refresh بفرستد. در توسعه بدون تنظیم این متغیر، originهای پیش‌فرض `http://localhost:3003` و `http://localhost:3010` هستند.

`TRUST_LOOPBACK_PROXY=true` برای توپولوژی همین نمونه است. فرایند Node به‌طور پیش‌فرض در production روی `127.0.0.1` گوش می‌دهد و فقط پراکسی loopback مورد اعتماد است. Nginx هدر IP را از `$remote_addr` بازنویسی می‌کند. اگر CDN در مسیر است، پس از تنظیم real IP با فهرست معتبر شبکه‌های CDN، با چند IP جداگانه رفتار `429` را بررسی کنید. برای چند instance باید rate limit مشترک، ابطال سوکت‌ها، state تماس و حضور و ذخیرهٔ رسانه بررسی شوند.

### انتشار مدیریت دستگاه‌ها

قبل از شروع نسخهٔ بک‌اند در انتشار دستی یا CI/CD، `npx prisma migrate deploy` را در فرایند فعلی انتشار اجرا کنید. migration `20261202210000_session_devices` ستون‌های قابل‌تهی دستگاه و آخرین فعالیت را اضافه می‌کند و ثبت Push را به نشست متصل می‌کند. پس از پایان Prisma Client جدید را همراه build منتشر کنید. نشست‌های فعلی با اولین refresh اطلاعات دستگاه می‌گیرند. هر دستگاهی که از قبل Push را فعال کرده با بازکردن مجدد داشبورد یا ثبت دوره‌ای دوباره به نشستش متصل می‌شود.

بعد از انتشار با دو پروفایل مرورگر وارد یک حساب شوید. **My profile → Devices** را از هر دو باز کنید و از یکی نشست دیگری را خارج کنید. در پروفایل هدف API و سوکت باید دسترسی را رد کنند. در پروفایل درخواست‌کننده نشست و پیام‌رسانی باید فعال بماند. اگر جدول یا ستون جدید در دسترس نبود، `npx prisma migrate status` و لاگ انتشار را بررسی کنید. در بازگشت اضطراری، فرانت و بک‌اند سازگار با هم را منتشر کنید و ستون‌ها و FK افزوده‌شده می‌توانند در دیتابیس بمانند.

### انتشار نشست جدید

ابتدا `BROWSER_ORIGINS` و تنظیمات Nginx را بررسی کنید. در انتشار دستی و CI/CD از فرایند فعلی انتشار استفاده کنید تا `npm ci`، تولید Prisma Client و `prisma migrate deploy` پیش از بالا آمدن نسخه انجام شود. migration `20261202120000_auth_sessions` جدول نشست را اضافه می‌کند. سپس فرانت و بک‌اند را در یک بازه منتشر کنید و از کاربر بخواهید یک بار دوباره وارد شود. `JWT_REFRESH_SECRET` برای نسخهٔ جدید لازم نیست. مقدار قبلی فقط تا پایان بازهٔ بازگشت در محیط سرور نگه داشته شود.

اگر این migration با خطای PostgreSQL `42P07` و پیام وجود جدول `AuthSession` متوقف شد، ساختار ستون‌ها، نوع `id`، کلیدهای خارجی و ایندکس‌ها را بررسی کنید. در دیتابیس محلی قبلی، `id` از نوع `TEXT` بود و جدول `RefreshCredential` به آن ارجاع داشت. در آن حالت، هر دو جدول قدیمی را پس از تهیهٔ پشتیبان و در یک تراکنش به schema آرشیو منتقل کنید، دستورهای فایل migration را اجرا کنید و ساختار جدید را بررسی کنید. سپس migration را با `npx prisma migrate resolve --applied 20261202120000_auth_sessions` ثبت کنید و `npx prisma migrate status` را اجرا کنید. رکوردهای آرشیوی برای نسخهٔ نشست جدید اعتبار ورود ندارند. [راهنمای بازیابی Prisma](https://www.prisma.io/docs/orm/v6/prisma-migrate/workflows/patching-and-hotfixing)

با حساب آزمایشی و روی HTTPS، وجود `HttpOnly`، `Secure` و `SameSite=Strict` را روی کوکی بررسی کنید. reload داشبورد باید نشست را بازیابی کند و خروج باید دسترسی REST و سوکت همان نشست را قطع کند. درخواست مرورگر از origin خارج از فهرست باید رد شود. با `npm run test:auth:integration` قرارداد را روی دیتابیس آزمایشی کنترل کنید.

اگر انتشار به مشکل خورد، ابتدا env، HTTPS، دامنه‌های هم‌سایت و migration را بررسی کنید. برای بازگشت اضطراری، فرانت و بک‌اند را با هم به نسخهٔ قبلی بازگردانید. جدول جدید می‌تواند در دیتابیس بماند. تغییر کلیدهای JWT پیش از راه‌اندازی دوبارهٔ نسخهٔ قدیمی مانع پذیرش JWTهای پیش از ارتقا می‌شود. در بازگشت، کنترل نقش ثبت‌نام، تنظیمات origin و مدیریت نشست نسخهٔ قدیمی نیز برمی‌گردند. [مرجع امنیت](security.md)

## انتشار جست‌وجوی سایدبار

جست‌وجوی نام در انتخاب کاربر نیز از همان تابع و ایندکس‌های PostgreSQL استفاده می‌کند. در انتشار دستی و CI/CD، پس از build و اجرای `npx --no-install prisma migrate deploy` بک‌اند را پیش از فرانت منتشر کنید. با حساب واردشده، یک نام با غلط تایپی و یک بخش دقیق از نام کاربری را در فرم پیام مستقیم بررسی کنید. برای بازگشت، نسخهٔ قبلی فرانت و سپس بک‌اند را بازیابی کنید.

در انتشار دستی و CI/CD، با PostgreSQL فعلی و افزونهٔ موجود `pg_trgm`، build معمول را اجرا کنید. پس از تهیهٔ پشتیبان و پیش از شروع بک‌اند، با `npx --no-install prisma migrate deploy` مهاجرت `20261204140000_sidebar_search` را اعمال کنید. migration تابع نرمال‌سازی و سه ایندکس GIN می‌سازد. روی دیتابیس بزرگ، ساخت ایندکس پیام را ابتدا در staging زمان‌سنجی کنید و زمان انتشار را با توجه به توقف موقت نوشتن روی جدول‌های درگیر انتخاب کنید. تنظیم محیطی تازه‌ای لازم نیست.

با `npx --no-install prisma migrate status` اعمال migration را بررسی کنید. در Swagger با توکن کاربر مسیر `GET /api/v1/realtime/search` را برای نام کاربری دارای زیرخط و متن مشابه آزمایش کنید. با دو حساب بررسی کنید پیام پنهان، پیام گفت‌وگوی حذف‌شده برای کاربر و پیام اتاقی که عضو آن نیست در نتایج ظاهر نشود. بک‌اند را پیش از فرانت منتشر کنید.

در صورت خطای migration، انتشار را متوقف کنید و از بخش بازیابی این راهنما استفاده کنید. در بازگشت برنامه، فرانت و سپس بک‌اند را برگردانید. ایندکس‌ها و تابع اضافه‌شده با نسخهٔ قبلی سازگارند و می‌توانند باقی بمانند.

### انتشار نگهداری ۳۰روزهٔ آپلودها

در انتشار دستی و CI/CD، در `backend/` با schema این نسخه `npx --no-install prisma generate` و `npm run build` را اجرا کنید. قبل از راه‌اندازی PM2 با `npx --no-install prisma migrate deploy` مهاجرت `20261206120000_upload_retention` را اعمال و با `npx --no-install prisma migrate status` تأیید کنید. تنظیم یا وابستگی تازه‌ای لازم نیست. فرایند بک‌اند باید همچنان مجوز حذف فایل‌ها در `UPLOAD_DIR` را داشته باشد.

قبل از اولین راه‌اندازی، از PostgreSQL و `UPLOAD_DIR` نسخهٔ پشتیبان هماهنگ بگیرید. job از اولین راه‌اندازی روی فایل‌های موجود اعمال می‌شود و هر ساعت حداکثر ۵۰۰ آپلود واجد شرایط را پردازش می‌کند. در staging با دو حساب دارای اشتراک و بدون اشتراک و فایل‌های آزمایشی قدیمی‌تر از ۳۰ روز، حذف بایت‌ها از دیسک، پاسخ ۴۱۰ برای پیوست قابل‌مشاهدهٔ حذف‌شده، باقی ماندن فایل حساب دارای اشتراک و کاهش مصرف ذخیره‌سازی را بررسی کنید. خطاهای `media.retention_failed` و `media.unlink_failed` را در لاگ عملیاتی بررسی کنید. پاک‌سازی ساعتی حذف فایل‌های باقی‌مانده روی دیسک را دوباره امتحان می‌کند.

برای توقف حذف‌های بعدی، نسخهٔ قبلی بک‌اند را طبق بخش ۶ فعال کنید و ستون migration را نگه دارید. برای بازیابی فایل حذف‌شده به پشتیبان فایل‌ها و وضعیت متناظر پایگاه داده نیاز است.

## ۶. backup، rollback و رفع خطای migration

- dump پیش از انتشار، جای backup زمان‌بندی‌شده را نمی‌گیرد. برای PostgreSQL و `UPLOAD_DIR` یک backup دوره‌ای رمزنگاری‌شده خارج از سرور و سیاست نگهداری بر اساس زمان بازیابی موردنیاز داشته باشید. برای backup جفت‌شده، نوشتن برنامه را متوقف کنید یا از snapshot هماهنگ استفاده کنید. env، اطلاعات دسترسی و پیکربندی PM2 و Nginx را در مخزن امن جدا نگه دارید.
- برای تمرین بازیابی، روی staging یک دیتابیس خالی با مالک برنامه و `pg_trgm` بسازید. با دسترسی staging و client سازگار اجرا کنید. رسانه را در مسیر staging همراه با مالکیت مناسب بازیابی و دانلود یک فایل را با حساب آزمایشی بررسی کنید.

```bash
pg_restore --exit-on-error --no-owner --no-privileges \
  -h STAGING_DB_HOST -U STAGING_APP_ROLE -W -d STAGING_EMPTY_DB /path/to/backup.dump
```

- اگر schema حاصل با نسخهٔ قبلی سازگار است، با کاربر `bat-deploy` و قفل زیر کد را برگردانید. این فرمان‌ها schema را تغییر نمی‌دهند. پیش از بازگشت، نسخهٔ قبلی و مسیر داده را تأیید کنید.

```bash
(
  set -e
  export PATH=/opt/batgram-node/bin:/usr/bin:/bin
  base=/srv/batgram-api
  exec 9>"$base/deploy.lock"
  flock 9
  previous='/srv/batgram-api/releases/REPLACE/backend'
  test -f "$previous/dist/main.js"
  if pm2 describe batgram-api >/dev/null 2>&1; then
    pm2 delete batgram-api
  fi
  pm2 save --force
  linkdir=$(mktemp -d "$base/.rollback.XXXXXX")
  ln -s "$previous" "$linkdir/current"
  mv -Tf "$linkdir/current" "$base/current"
  rmdir "$linkdir"
  pm2 start /etc/batgram/ecosystem.config.js --only batgram-api
  curl --retry 12 --retry-connrefused --retry-delay 1 --max-time 5 \
    -fsS -o /dev/null http://127.0.0.1:3333/v1/documentations/openapi.json
  pm2 save
)
```

- اگر migration شکست خورد، قبل از تلاش مجدد خروجی Prisma، `migrate status` و لاگ PostgreSQL را بررسی کنید. پس از بررسی تغییرات نیمه‌اعمال‌شده، در صورت امکان یک اصلاح رو‌به‌جلو انجام دهید. از `migrate resolve --rolled-back` فقط پس از پاک‌سازی یا معکوس‌کردن تغییرات همان migration، یا از `--applied` پس از تأیید اجرای کامل دستی استفاده کنید. [مرجع Prisma برای بازیابی migration](https://docs.prisma.io/docs/cli/migrate/resolve)
- اگر بازگرداندن schema نیاز به restore دارد، ابتدا dump را در دیتابیس جدا بازیابی و بررسی کنید. سپس در پنجرهٔ نگهداری، نسخهٔ سرویس، DB، env و رسانه را هماهنگ جابه‌جا کنید. دادهٔ نوشته‌شده پس از زمان backup در آن snapshot وجود ندارد. پیش از جابه‌جایی، وضعیت فعلی را هم جداگانه ذخیره کنید. dumpها و releaseهای ناموفق را پس از بررسی و طبق سیاست نگهداری پاک کنید.

## ۷. CI/CD با GitHub Actions

- از دستگاه مدیر یک کلید اختصاصی با `ssh-keygen -t ed25519 -f ./batgram-ci-backend` بسازید. برای اجرای غیرتعاملی این نمونه، passphrase را خالی بگذارید و کلید خصوصی را در محل امن نگه دارید. fingerprint کلید میزبان SSH را از کنسول سرور با `sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` بخوانید و با خطی که برای `known_hosts` ذخیره می‌کنید تطبیق دهید.
- پس از اولین استقرار دستی، محیط `production-backend` را بسازید، آن را به شاخهٔ `main` محدود کنید و در صورت پشتیبانی پلن برای migrationهای تولید تأیید انتشار بگذارید. [راهنمای GitHub](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/control-deployments)
- `DEPLOY_HOST` متغیر hostname سرور SSH روی پورت ۲۲ است. برای `DEPLOY_SSH_KEY` کلید مستقل CI بسازید، کلید عمومی را با گزینهٔ `restrict` در `authorized_keys` کاربر `bat-deploy` بگذارید و `DEPLOY_KNOWN_HOSTS` را از host key تأییدشده روی کنسول سرور پر کنید. runner انتشار باید به SSH دسترسی داشته باشد. اطلاعات دیتابیس تولید و JWT در `/etc/batgram/backend.env` روی سرور می‌مانند.
- قفل سرور اجرای دستی و CI را سری می‌کند و بررسی SHA جلوی انتشار نسخهٔ قدیمی پس از نسخهٔ جدیدتر را می‌گیرد. نمونه را در `.github/workflows/backend-deploy.yml` بگذارید. job بررسی روی PostgreSQL موقت migrationهای یک دیتابیس خالی، تست واحد و build را اجرا می‌کند. بررسی ارتقا روی دادهٔ موجود در staging انجام می‌شود. CD همان اسکریپت دستی را با SHA بررسی‌شده اجرا می‌کند تا پس از backup و migration، نسخهٔ جدید در PM2 بالا بیاید. برای تغییرات مشترک، بک‌اندی منتشر کنید که با فرانت قبلی و جدید سازگار باشد و تغییر حذفی schema یا قرارداد را به انتشار بعد موکول کنید.

```yaml
name: backend production
on:
  pull_request:
    branches: [main]
    paths: ['backend/**', '.github/workflows/backend-deploy.yml']
  push:
    branches: [main]
    paths: ['backend/**', '.github/workflows/backend-deploy.yml']
  workflow_dispatch:
permissions:
  contents: read
jobs:
  verify:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_USER: ci
          POSTGRES_PASSWORD: ci
          POSTGRES_DB: batgram_ci
        ports: ['5432:5432']
        options: >-
          --health-cmd 'pg_isready -U ci -d batgram_ci'
          --health-interval 5s --health-timeout 5s --health-retries 10
    env:
      POSTGRES_DATABASE_URL: postgresql://ci:ci@127.0.0.1:5432/batgram_ci?schema=public
    defaults:
      run:
        working-directory: backend
    steps:
      - uses: actions/checkout@v6
        with:
          persist-credentials: false
      - uses: actions/setup-node@v6
        with:
          node-version: '22'
          cache: npm
          cache-dependency-path: backend/package-lock.json
      - run: npm ci
      - run: npx --no-install prisma generate
      - run: npx --no-install prisma migrate deploy
      - run: npm test -- --runInBand
      - run: npm run build
  deploy:
    if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main'
    needs: verify
    runs-on: ubuntu-latest
    environment: production-backend
    concurrency:
      group: production-backend
      cancel-in-progress: false
    steps:
      - name: Deploy verified commit
        env:
          DEPLOY_HOST: ${{ vars.DEPLOY_HOST }}
          DEPLOY_SSH_KEY: ${{ secrets.DEPLOY_SSH_KEY }}
          DEPLOY_KNOWN_HOSTS: ${{ secrets.DEPLOY_KNOWN_HOSTS }}
        run: |
          umask 077
          ssh_dir=$(mktemp -d)
          trap 'rm -rf -- "$ssh_dir"' EXIT
          printf '%s\n' "$DEPLOY_SSH_KEY" > "$ssh_dir/key"
          printf '%s\n' "$DEPLOY_KNOWN_HOSTS" > "$ssh_dir/known_hosts"
          ssh -i "$ssh_dir/key" -o BatchMode=yes -o IdentitiesOnly=yes \
            -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$ssh_dir/known_hosts" \
            "bat-deploy@$DEPLOY_HOST" "/usr/local/bin/batgram-deploy-backend $GITHUB_SHA"
```

## ۸. به‌روزرسانی این راهنما

هر PR که migration، extension، secret/env، بستهٔ سیستم، پورت، فضای ذخیره، job، backup یا ترتیب انتشار را عوض می‌کند باید پیش‌نیاز، فرمان اعمال، بررسی سلامت و مسیر بازیابی را در همین فایل به‌روز کند. برای تغییر عمومی HTTP یا Socket.IO، [راهنمای مستندسازی API](backend-api-documentation.md) هم در همان تغییر اعمال می‌شود.

### انتشار گالری عکس پروفایل

در انتشار دستی و CI/CD، ابتدا پشتیبان هماهنگ PostgreSQL و `UPLOAD_DIR` بگیرید. در `backend/` با schema این نسخه `npx --no-install prisma generate` و `npm run build` را اجرا کنید. قبل از راه‌اندازی PM2 و انتشار فرانت، `npx --no-install prisma migrate deploy` را برای اعمال `20261212120000_profile_photos` اجرا کنید و با `npx --no-install prisma migrate status` تأیید کنید. مهاجرت، عکس‌های فعلی را در همان محل فایل به گالری پروفایل وصل می‌کند. مسیر ذخیره‌سازی، مجوز حذف در `UPLOAD_DIR` و وابستگی‌های رسانه همان تنظیمات قبلی هستند.

پس از انتشار با دو حساب آزمایشی بررسی کنید که عکس قدیمی بعد از آپلود جدید در گالری و مسیر دانلود باقی می‌ماند، حساب دوم نمی‌تواند آن را حذف کند و حذف عکس فعلی آواتار را به جدیدترین عکس باقی‌مانده تغییر می‌دهد. خطای مهاجرت را با راهنمای بخش ۶ و لاگ انتشار بررسی کنید. برای بازیابی کارکرد، بک‌اند سازگار با گالری را همراه با همین schema اجرا کنید. نسخهٔ پیش از این قابلیت ممکن است عکس‌های قدیمی گالری را در پاک‌سازی فایل بدون استفاده حذف کند. برای بازگشت کامل طبق بخش ۶، پشتیبان هماهنگ دیتابیس و رسانه را بازیابی کنید.

### انتشار تاریخچهٔ عکس گروه

برای انتشار دستی و CI/CD، build بک‌اند باید Prisma Client را از schema همین نسخه بسازد و مرحلهٔ `prisma migrate deploy` باید پیش از راه‌اندازی PM2، migration `20261113100000_group_photo_activity` را اعمال کند. همان فضای آپلود و سطح دسترسی فعلی لازم است. نسخهٔ بک‌اند را پیش از فرانت جدید منتشر کنید.

بعد از انتشار، با دو حساب عضو گروه عکس را عوض کنید، به عکس در تاریخچه واکنش بدهید و سپس عکس گروه را پاک کنید. پس از بازخوانی چت، عکس قبلی و واکنش باید باقی بمانند. backup دیتابیس و فضای آپلود را با هم نگه دارید، چون عکس‌های تاریخچه در همان مسیر رسانه ذخیره می‌شوند.

پس از ثبت پیام با یکی از مقادیر enum جدید، نسخهٔ قبلی Prisma ممکن است نتواند آن پیام‌ها را بخواند. برای رفع مشکل نسخه‌ای با schema سازگار منتشر کنید. اگر بازگشت کامل لازم است، طبق بخش بازیابی، snapshot هماهنگ دیتابیس و رسانه را همراه با نسخهٔ قبلی برگردانید.

## انتشار استیکر و GIF چت

برای پیش‌نمایش ثابت در پنل، در انتشار دستی و CI/CD بک‌اند را با `npm run build` و restart معمول پیش از پنل منتشر کنید. مسیر جدید پیش‌نمایش از Sharp، FFmpeg با encoder نوع PNG و پوشهٔ موقت فعلی استفاده می‌کند و مهاجرت یا تنظیم محیطی تازه‌ای لازم ندارد. با حساب دارای `animations.manage` پیش‌نمایش یک GIF و استیکر WebP و TGS موجود را بررسی کنید. اگر استخراج فریم خطا داد، دسترسی پوشهٔ موقت و FFmpeg سرویس را بررسی کنید. در صورت بازگشت، اول نسخهٔ قبلی پنل و سپس بک‌اند را منتشر کنید.

برای پنهان‌کردن فایل‌های عمومی از انتخاب‌گر هر کاربر، در انتشار دستی و CI/CD پس از بکاپ PostgreSQL با schema این نسخه `npx --no-install prisma generate` و `npm run build` را اجرا کنید. پیش از restart، مهاجرت `20261212140000_hidden_chat_animations` را با `npx --no-install prisma migrate deploy` اعمال و با `npx --no-install prisma migrate status` تأیید کنید. اگر نقش‌های دیتابیس جدا هستند، نقش اجرایی به مجوزهای `SELECT`، `INSERT` و `DELETE` روی `HiddenChatAnimation` نیاز دارد. تنظیم محیطی یا وابستگی تازه لازم نیست. بک‌اند را پیش از فرانت منتشر کنید. با دو حساب تأیید کنید که پنهان‌کردن یک فایل فقط فهرست حساب اول را تغییر می‌دهد و پس از ورود دوباره هم برقرار است. در صورت شکست مهاجرت از روند بازیابی بخش ۶ استفاده کنید. در بازگشت برنامه، فرانت و بک‌اند سازگار را بازیابی کنید و جدول و داده‌های آن را نگه دارید.

برای فهرست عمومی پنل در انتشار دستی و CI/CD، پس از بکاپ PostgreSQL و پیش از restart، `prisma generate`، `npm run build`، `prisma migrate deploy` و `prisma migrate status` را طبق بخش ۵ اجرا کنید. مهاجرت `20261212130000_public_chat_animations` ستون‌های انتشار و نام فایل را به `ChatAnimation` اضافه می‌کند و فایل‌های موجود را شخصی نگه می‌دارد. پردازش موجود FFmpeg، FFprobe و Sharp و تنظیمات محیطی فعلی کافی‌اند. پنل و فرانت را بعد از بک‌اند منتشر کنید. با حساب Super Admin و دو حساب عادی، انتشار، مشاهده، ارسال و حفظ پیام بعد از برداشتن از فهرست را بررسی کنید. حساب کارکنان بدون `animations.manage` باید ۴۰۳ بگیرد. در صورت شکست مهاجرت، از روند بازیابی بخش ۶ استفاده کنید. برای بازگشت برنامه، نسخه‌های هماهنگ را بازیابی کنید و ستون‌ها و داده‌های افزوده‌شده را حفظ کنید.

در انتشار دستی و CI/CD از PostgreSQL پشتیبان بگیرید. در `backend/` با schema همین نسخه `npx --no-install prisma generate` و `npm run build` را اجرا کنید. پیش از راه‌اندازی PM2 و انتشار فرانت، `npx --no-install prisma migrate deploy` را برای اعمال `20261211120000_chat_animations` و `20261211130000_custom_chat_animations` اجرا کنید و با `npx --no-install prisma migrate status` نتیجه را بررسی کنید. اگر نقش‌های دیتابیس جدا هستند، برای نقش اجرایی دسترسی خواندن و نوشتن جدول‌های `ChatAnimation` و `SavedChatAnimation` را طبق دسترسی بقیهٔ جدول‌های برنامه فراهم کنید. فایل‌های شخصی در PostgreSQL نگه‌داری می‌شوند. پردازش GIF و WebM از FFmpeg و FFprobe فعلی پروژه استفاده می‌کند. در صورت استفاده از باینری سفارشی، پشتیبانی `libx264`، `libvpx`، `libvpx-vp9` و `libwebp_anim` را بررسی کنید. مسیر موقت سیستم باید برای کاربر سرویس قابل‌نوشتن باشد و محدودیت Nginx برای آپلود حداقل ۸ مگابایت به‌علاوهٔ سربار multipart باشد.

پس از راه‌اندازی، با دو حساب عضو چت ارسال پیش‌فرض و فایل شخصی را بررسی کنید. ذخیره را برای یک حساب انجام دهید و از حساب دیگر فهرست را بگیرید. پیام اصلی را حذف و فایل ذخیره‌شده را دوباره ارسال کنید. دریافت مستقیم فایل با حسابی بدون دسترسی باید ۴۰۴ برگرداند. در صورت شکست مهاجرت از روند بازیابی همین راهنما استفاده کنید. برای بازگشت برنامه، نسخه‌های هماهنگ فرانت و بک‌اند را بازیابی کنید و جدول‌ها و ستون‌های جدید را برای حفظ داده‌ها نگه دارید.

## انتشار Saved Messages

در انتشار دستی و CI/CD، پس از نصب وابستگی‌ها، `npx --no-install prisma generate` و `npm run build` را با schema همین نسخه اجرا کنید. با `npx --no-install prisma migrate deploy` پیش از راه‌اندازی PM2 migration `20261113110000_saved_messages` را اعمال کنید و وضعیت را با `npx --no-install prisma migrate status` بررسی کنید. ابتدا بک‌اند و سپس فرانت را منتشر کنید. فوروارد به فضای آپلود فعلی و فضای آزاد کافی برای کپی مستقل فایل نیاز دارد. [آزمون دو حساب](saved-messages.md#بررسی-پس-از-انتشار) را پس از انتشار اجرا کنید.

در صورت خطای migration، انتشار را متوقف کنید و رویهٔ رفع خطای migration در بخش ۶ را دنبال کنید. برای بازگشت برنامه، ابتدا فرانت و سپس بک‌اند را طبق راهنمای rollback برگردانید. ستون‌های اضافه‌شده و فایل‌های ذخیره‌شده را برای انتشار مجدد نگه دارید. نسخهٔ قبلی بک‌اند اتاق شخصی را از گفتگوی عادی تشخیص نمی‌دهد، بنابراین پس از ایجاد اتاق‌های شخصی بازگشت طولانی به آن نسخه امکان حذف اتاق از رابط قدیمی را ایجاد می‌کند.


## انتشار پیوست فایل چت

در انتشار دستی و CI/CD از build و restart معمول بک‌اند استفاده کنید. این قابلیت با جدول و فضای ذخیره‌سازی فعلی کار می‌کند. سقف فایل از سهمیهٔ حساب می‌آید. تنظیم مسیر فایل را در بخش Nginx اعمال کنید. از دو حساب عضو گفتگو یک ZIP ارسال و دانلود کنید و نام و محتوای فایل را مقایسه کنید. سپس با یک حساب غیرعضو بررسی کنید که دانلود رد می‌شود. اگر پس از ثبت پیام فایل نیاز به بازگشت نسخه بود، فرانت و بک‌اند را هماهنگ برگردانید و برای دسترسی دوباره به فایل‌های ثبت‌شده نسخهٔ سازگار را منتشر کنید.

## انتشار حذف حساب

در انتشار دستی و CI/CD، با schema همین نسخه `npx --no-install prisma generate` و `npm run build` را اجرا کنید. پیش از راه‌اندازی بک‌اند، `npx --no-install prisma migrate deploy` را اجرا کنید و با `npx --no-install prisma migrate status` اعمال مهاجرت `20261130130000_account_deletion` را بررسی کنید. مهاجرت ستون `User.deletedAt` را اضافه می‌کند. متغیر محیطی، وابستگی و مسیر ذخیره‌سازی جدیدی لازم نیست. بک‌اند را پیش از فرانت منتشر کنید.

پس از انتشار، با دو حساب آزمایشی در هر جهت پیام بفرستید و یک فایل ضمیمه کنید. از Profile یکی از حساب‌ها را حذف کنید. روی حساب دیگر، نام Deleted Account، آیکون روح، تاریخچه و دانلود فایل باید در دسترس باشند و ارسال و تماس باید رد شوند. خروج دستگاه دوم حساب حذف‌شده و پاسخ ۴۰۱ به توکن‌های قبلی را بررسی کنید.

در صورت خطای migration، از رویهٔ بخش ۶ استفاده کنید. پس از اولین حذف، برای رفع ایراد نسخه‌ای را منتشر کنید که `deletedAt` را در اعتبارسنجی ورود و مجوز چت رعایت کند. نسخه‌های قدیمی‌تر توکن‌های قبلی را از روی این ستون رد نمی‌کنند. فرانت را در صورت نیاز جداگانه برگردانید و بک‌اند و migration را حفظ کنید. بازیابی اعتبارنامهٔ پاک‌شده مستلزم بازیابی نسخهٔ پشتیبان پیش از حذف است و تغییرات بعد از آن پشتیبان را نیز تحت تأثیر قرار می‌دهد.

## انتشار حذف شخصی و حذف برای همه

در انتشار دستی و CI/CD با schema همین نسخه `npx --no-install prisma generate` و `npm run build` را اجرا کنید. پیش از راه‌اندازی بک‌اند، مهاجرت `20261130120000_chat_deletion_scope` را با `npx --no-install prisma migrate deploy` اعمال و با `npx --no-install prisma migrate status` بررسی کنید. مهاجرت جدول ثبت حذف شخصی و trigger بازگرداندن گفتگو با پیام تازه را می‌سازد. کاربر دیتابیس مرحلهٔ migration باید مجوز معمول ساخت جدول و تابع در schema را داشته باشد. متغیر محیطی یا وابستگی تازه‌ای لازم نیست.

ابتدا بک‌اند و سپس فرانت را در همان نوبت منتشر کنید. کلاینت باید در درخواست حذف `scope` بفرستد. با دو حساب، حذف شخصی، بازگشت چت با پیام تازه، حذف برای هر دو و محدودیت عضو معمولی گروه را آزمایش کنید. در صورت خطای migration، رویهٔ بخش ۶ را دنبال کنید. اگر نیاز به بازگشت باشد، کلاینت و بک‌اند را با هم برگردانید و داده‌های migration را نگه دارید. بک‌اند قبلی حذف‌های شخصی را در خواندن تاریخچه اعمال نمی‌کند، پس اگر این حذف‌ها برقرار شده‌اند، رفع اشکال روی نسخهٔ مهاجرت‌یافته دید کاربران را حفظ می‌کند. [قرارداد و آزمون حذف](chat-actions.md)

## لاگ‌های عملیاتی بک‌اند

رویدادها بلافاصله به صورت JSON در خروجی فرایند PM2 ثبت می‌شوند. هر پنج دقیقه، بک‌اند رویدادهای موجود در صف را در یک دسته در جدول `OperationalLog` در PostgreSQL می‌نویسد. در توقف عادی فرایند نیز برای ذخیرهٔ صف باقی‌مانده تلاش می‌کند. هر سطر شناسهٔ رویداد، زمان UTC، شناسهٔ اجرای بک‌اند، سطح، نوع و منبع دارد. بعضی عملیات حساب و گروه، شناسهٔ عددی کاربر یا گفتگو را هم ثبت می‌کنند. در لاگ HTTP، الگوی مسیر و زمان اجرا ثبت می‌شود. بدنه، query string، هدر، کوکی، توکن، رمز، ایمیل، محتوای پیام و متن یا stack خطای خام در این رویدادها ذخیره نمی‌شوند. دسترسی مستقیم به جدول و خروجی PM2 را به اپراتورهای مجاز محدود کنید.

- **سرور و دیتابیس** شروع و توقف، گزارش uptime و حافظهٔ فرایند هر پنج دقیقه، و تغییر وضعیت اتصال PostgreSQL با بررسی دوره‌ای پنج‌دقیقه‌ای. خطای شروع برنامه در خروجی فرایند ثبت می‌شود.
- **HTTP و Socket.IO** خطاهای ۵xx، پاسخ‌های ۴۰۳ و ۴۲۹، درخواست‌های قطع‌شده و پاسخ‌های موفق API با زمان اجرای حداقل دو ثانیه. خطاهای داخلی شناسایی‌شدهٔ Socket.IO و عبور از محدودیت پیام سوکت هم ثبت می‌شوند.
- **سرویس‌ها و عملیات مهم** خطاهای رسانه، حضور، اعلان و تماس، نتیجهٔ راه‌اندازی Firebase در صورت فعال بودن، ورود موفق و ناموفق، ثبت‌نام، خروج، لغو نشست، حذف حساب و تغییرات مهم گروه یا حذف گفتگو برای همه.

برای انتشار دستی و CI/CD از فرایند بخش ۵ استفاده کنید. در همان build، Prisma Client را با schema این نسخه بسازید و پیش از راه‌اندازی PM2 با `prisma migrate deploy` مهاجرت `20261202220000_operational_logs` را اعمال کنید. در محیط‌هایی با نقش‌های جداگانه، نقش اجرایی بک‌اند باید روی جدول جدید مجوز `SELECT`، `INSERT` و `DELETE` داشته باشد. متغیر محیطی یا وابستگی تازه‌ای برای جمع‌آوری لاگ لازم نیست.

پس از انتشار، یک ورود آزمایشی انجام دهید و وجود `server.started`، `database.reachable` و `auth.signed_in` را پس از اولین نوبت ذخیرهٔ پنج‌دقیقه‌ای در جدول بررسی کنید. برای مشاهدهٔ خروجی PM2 از فرمان زیر استفاده کنید.

```bash
sudo -u bat-deploy -H env PATH=/opt/batgram-node/bin:/usr/bin:/bin pm2 logs batgram-api --lines 100 --nostream
```

این پرس‌وجو در یک نشست مجاز PostgreSQL، آخرین رویدادهای ذخیره‌شده را نشان می‌دهد.

```sql
SELECT "occurredAt", level, event, source, "actorId", details
FROM "OperationalLog"
ORDER BY "occurredAt" DESC, id DESC
LIMIT 50;
```

بک‌اند رکوردهای قدیمی‌تر از ۳۰ روز را دوره‌ای و دسته‌ای پاک می‌کند. نگهداری و چرخش فایل‌های PM2 و مقصد جمع‌آوری بیرونی را مستقل از جدول تنظیم کنید. هنگام خرابی ذخیره‌سازی، رویدادها همچنان در خروجی فرایند نوشته می‌شوند و صف حافظه تا ۳۰۰۰ رکورد را برای تلاش مجدد در نوبت پنج‌دقیقه‌ای بعد نگه می‌دارد. `log_store.write_failed` و `log_store.queue_full` در PM2 دیده می‌شوند. هشدارها و خطاهای همسان در هر فرایند در پنجره‌های ده‌ثانیه‌ای محدود می‌شوند. خروجی PM2 را برای شکاف ناشی از قطعی یا توقف ناگهانی بررسی کنید.

اگر `log_store.write_failed` دیدید، وضعیت PostgreSQL، `prisma migrate status`، دسترسی نقش اجرایی و فضای آزاد را بررسی کنید. پس از رفع مشکل، `log_store.write_recovered` را در خروجی PM2 و رویدادهای جدید را پس از نوبت ذخیره در جدول بررسی کنید. اگر migration شکست خورد، فرایند بازیابی بخش ۶ را دنبال کنید. برای بازگشت برنامه، نسخهٔ قبلی بک‌اند را طبق همان بخش فعال کنید و جدول و داده‌های ثبت‌شده را حفظ کنید.

## انتشار فاز اول پنل ادمین

پنل از همان PostgreSQL و مسیر آپلود بک‌اند استفاده می‌کند و سرویس Next.js جداگانه‌ای دارد. جدول‌ها و ستون‌های جدید در migration `20261203120000_admin_panel` ایجاد می‌شوند. پیکربندی تازه‌ای برای NestJS لازم نیست. `UPLOAD_DIR` فعلی باید برای کاربر اجرا روی فایل‌سیستم قابل نوشتن باشد. درخواست‌های پنل از reverse proxy خود Next.js به API می‌رسند.

- در انتشار دستی و CI/CD، ابتدا build، بک‌آپ PostgreSQL و migration را با فرایند همین راهنما اجرا کنید. `prisma generate` باید با schema همین نسخه اجرا شود. بعد از شروع بک‌اند سازگار با migration، [پنل مستقل را منتشر کنید](deploy-frontend.md#استقرار-پنل-ادمین).
- پس از migration، Super Admin را یک‌بار به‌صورت دستی بسازید. از release بک‌اند، با همان کاربر اجرا و فایل محیط deployment جاری، مراحل Bash زیر را اجرا کنید. ایمیل نمونه و مسیر فایل محیط را با مقادیر واقعی جایگزین کنید. ایجاد حساب بخشی از اجرای خودکار CI نیست.

```bash
read -rsp 'Super Admin password: ' admin_password
printf '\n'
printf '%s\n' "$admin_password" | node --env-file=/etc/batgram/backend.env scripts/bootstrap-super-admin.cjs admin@example.com
unset admin_password
```

- برای بازیابی رمز Super Admin، همین فرمان را با همان ایمیل و آرگومان پایانی `--reset` اجرا کنید. بازیابی، نشست‌های قبلی همان حساب را باطل می‌کند.
- برای تأیید انتشار، وضعیت migration را با `npx prisma migrate status` بررسی کنید. Swagger باید مسیرهای Admin Panel و Support و bearer security جداگانهٔ کارکنان را نشان دهد. درخواست بدون توکن به `/api/v1/admin/me` باید `401` بگیرد. ورود و دسترسی را با مراحل [راهنمای پنل](admin-panel.md) بررسی کنید.
- در صورت شکست migration یا انتشار، از مراحل بازیابی همین راهنما استفاده کنید. برای بازگرداندن برنامه، پنل را همراه نسخهٔ سازگار بک‌اند برگردانید یا موقتاً سرویس پنل را متوقف کنید. بازگردانی snapshot پایگاه داده فقط در فرایند بازیابی هماهنگ‌شده انجام شود. داده‌های اشتراک و حسابی که بعد از snapshot ثبت شده‌اند باید در تصمیم بازیابی لحاظ شوند.

## مسدودسازی کاربران

در انتشار دستی و CI/CD، با schema همین نسخه `npx --no-install prisma generate` و `npm run build` را اجرا کنید. قبل از راه‌اندازی بک‌اند، `npx --no-install prisma migrate deploy` مهاجرت `20261204120000_user_blocks` را اعمال می‌کند. وضعیت را با `npx --no-install prisma migrate status` بررسی کنید. PostgreSQL و تنظیمات محیطی فعلی کافی‌اند. بک‌اند را پیش از فرانت منتشر کنید.

با حساب‌های آزمایشی، مسدود کردن و رفع مسدودی، رد ارسال مستقیم و فوروارد، و پنهان ماندن پیام گروه از تاریخچه و اعلان‌های کاربر مسدودکننده را بررسی کنید. در صورت بازگشت، ابتدا فرانت قبلی و سپس بک‌اند قبلی را منتشر کنید و جدول و رکوردهای دیدپذیری پیام را نگه دارید. نسخهٔ قبلی بک‌اند برای ارسال‌های جدید محدودیت مسدودسازی را اعمال نمی‌کند.

برای انتشار تغییر آخرین بازدید، همین جدول مسدودسازی کافی است. در انتشار دستی و CI/CD پس از بررسی وضعیت مهاجرت، بک‌اند و سپس فرانت سازگار را با روند معمول منتشر کنید. با دو نشست هم‌زمان بررسی کنید پس از مسدودی، آخرین بازدید در هر دو سمت بلافاصله به `last seen a long time ago` تغییر کند و پس از رفع آخرین مسدودی، تنظیمات حریم خصوصی قبلی دوباره اعمال شوند.

برای اعمال مسدودی روی واکنش و وضعیت تایپ در گفت‌وگوی دونفره، در انتشار دستی و CI/CD با جدول موجود `UserBlock` از `npm run build` و روند عادی راه‌اندازی مجدد PM2 استفاده کنید. مهاجرت، متغیر محیطی یا وابستگی تازه لازم نیست. با دو نشست آزمایشی، ابتدا در هر دو سمت متن وارد کنید و سپس یکی از حساب‌ها دیگری را مسدود کند. حذف فوری نشانگر تایپ از عنوان و فهرست چت، خالی‌بودن وضعیت تایپ بعد از اتصال مجدد و پاسخ ۴۰۳ به تغییر واکنش را بررسی کنید. پس از رفع آخرین مسدودی، تایپ و واکنش را دوباره آزمایش کنید. برای بازگشت، نسخهٔ قبلی را با روند عادی بازیابی کنید و جدول و رکوردهای مسدودی را نگه دارید.
## انتشار گفتگوهای تیکت

در انتشار دستی و CI/CD، با schema همین نسخه `npx --no-install prisma generate` و `npm run build` را اجرا کنید. قبل از راه‌اندازی بک‌اند، `npx --no-install prisma migrate deploy` مهاجرت `20261204130000_support_threads` را اعمال می‌کند. با `npx --no-install prisma migrate status` وضعیت را بررسی کنید. سپس فرانت و پنل ادمین را منتشر کنید.

تصویر حداکثر ۵ MiB است و پس از تبدیل به WebP داخل PostgreSQL ذخیره می‌شود. از Sharp و تنظیمات فعلی استفاده می‌شود. تنظیم `client_max_body_size 110m` مسیر API کافی است. فضای دیتابیس و پشتیبان‌گیری PostgreSQL شامل تصاویر هم می‌شود. با حساب کاربر، تیکت با تصویر ثبت کنید و عدم دسترسی یک حساب دیگر را بررسی کنید. در پنل Support تصویر را باز کنید، پاسخ بدهید، وضعیت را تغییر دهید و به‌روزرسانی صفحهٔ کاربر را در یک دقیقه بررسی کنید.

اگر انتشار باید برگردد، ابتدا فرانت و پنل قبلی و سپس بک‌اند قبلی را منتشر کنید. جدول‌ها و ستون‌های افزوده‌شده را برای حفظ پیام‌ها و تصاویر نگه دارید. نسخهٔ قبلی همچنان خلاصهٔ تیکت‌ها را می‌خواند. با انتشار دوبارهٔ نسخهٔ سازگار، گفتگو و تصاویر در دسترس خواهند بود.

## انتشار سهمیه یکپارچه آپلود

در انتشار دستی و CI/CD، ابتدا از PostgreSQL پشتیبان بگیرید و بک‌اند را با migration `20261204120000_expand_upload_size` و `prisma generate` مطابق روند همین راهنما منتشر کنید. تغییر نوع ستون `UploadFile.size` جدول را بازنویسی می‌کند و باید در پنجرهٔ انتشار اجرا شود. بعد از شروع بک‌اند، snippet بخش Nginx را با `nginx -t` اعتبارسنجی و reload کنید و سپس فرانت کاربران و پنل را منتشر کنید.

با حساب آزمایشی، یک فایل بزرگ‌تر از سقف قدیمی و کوچک‌تر از سهمیه را ارسال کنید. سپس فایلی بزرگ‌تر از فضای باقی‌مانده را امتحان کنید و پاسخ 413 و اعداد صفحهٔ Storage & Usage Management را بررسی کنید. اگر انتشار شکست خورد، نسخه‌های فرانت و بک‌اند و snippet قبلی را با هم بازیابی کنید. برگرداندن نوع ستون به عدد صحیح ۳۲ بیتی، پس از ثبت فایل بالاتر از ۲ GiB، نیاز به تصمیم بازیابی داده دارد. از [روند بازیابی این راهنما](deploy-backend.md) استفاده کنید.

برای تاریخچهٔ تماس از طریق HTTP، در انتشار دستی و CI/CD بک‌اند را با build و restart معمول پیش از فرانت منتشر کنید. درخواست `GET /api/v1/calls` بدون نشست باید 401 و با JWT معتبر باید 200 برگرداند. در صورت شکست انتشار، نسخهٔ قبلی بک‌اند و فرانت سازگار را با هم بازیابی کنید.

## انتشار کانال‌ها

در استقرار دستی و CI/CD، ابتدا از PostgreSQL پشتیبان بگیرید. در `backend/` با schema همین انتشار `npx --no-install prisma generate` و `npm run build` را اجرا کنید. قبل از راه‌اندازی PM2 با `npx --no-install prisma migrate deploy` مهاجرت `20261209120000_channels` را اعمال و با `npx --no-install prisma migrate status` تأیید کنید. PostgreSQL، تنظیمات محیط و فضای آپلود فعلی کافی‌اند. پیش از انتشار فرانت، وجود مسیرهای کانال در OpenAPI را بررسی کنید.

پس از ایجاد کانال، برای رفع خطای بک‌اند نسخه‌ای سازگار با schema کانال‌ها منتشر کنید. نسخهٔ پیش از کانال محدودیت انتشار مشترک‌ها را اعمال نمی‌کند. اگر بازگشت کامل لازم است، با رویهٔ بخش ۶ snapshot هماهنگ دیتابیس و رسانهٔ پیش از انتشار را بازیابی کنید. [آزمون سه حساب](channels.md#بررسی-پس-از-انتشار)

اصلاح واکنش، دسترسی به فهرست اعضا و متن رویداد عکس، migration یا تنظیم تازه‌ای ندارد. در انتشار دستی و CI/CD بک‌اند را با build و restart معمول پیش از فرانت منتشر کنید. با حساب مشترک، ثبت و برداشتن واکنش، تعداد درست مشترک‌ها و خالی بودن فهرست اعضا در HTTP و Socket.IO را بررسی کنید. برای بازیابی فرانت، بک‌اند سازگار با دسترسی‌های جدید را فعال نگه دارید.

برای انتشار شمارندهٔ بازدید در استقرار دستی و CI/CD از PostgreSQL پشتیبان بگیرید. در `backend/` با schema همین انتشار `npx --no-install prisma generate` و `npm run build` را اجرا کنید. قبل از راه‌اندازی PM2 با `npx --no-install prisma migrate deploy` مهاجرت `20261209130000_channel_post_views` را اعمال و با `npx --no-install prisma migrate status` تأیید کنید. مهاجرت پیام‌های کانال‌های موجود را به‌روزرسانی می‌کند و به تنظیم یا وابستگی تازه نیاز ندارد. بک‌اند را پیش از فرانت منتشر کنید. در صورت شکست مهاجرت، از روند بازیابی بخش ۶ استفاده کنید. بعد از شروع ثبت بازدید، نسخهٔ سازگار با شمارنده را برای رفع مشکل منتشر کنید تا پست‌ها و فورواردهای جدید هم ارتباط شمارنده را ثبت کنند. [آزمون بازدید](channels.md#بازدید-پستها)

انتقال شمارنده به HTTP مهاجرت یا تنظیم تازه ندارد. در استقرار دستی و CI/CD بک‌اند و فرانت سازگار با HTTP را پشت سر هم منتشر کنید. با دو حساب، ثبت بازدید در `POST /api/v1/realtime/chats/:id/channel-views` و به‌روز شدن شمارنده حداکثر طی یک نوبت ۲۰ثانیه‌ای پس از ثبت را در نمای فعال بررسی کنید. در صورت برگشت به نسخهٔ سوکتی، فرانت و بک‌اند همان نسخه را با هم بازیابی کنید.

## انتشار پین گفتگو

در انتشار دستی و CI/CD از فرایند بخش ۵ استفاده کنید. در `backend/` با schema همین نسخه `npx --no-install prisma generate` و `npm run build` را اجرا کنید. پس از تهیهٔ پشتیبان PostgreSQL و پیش از راه‌اندازی PM2، مهاجرت `20261209140000_chat_pins` را با `npx --no-install prisma migrate deploy` اعمال و با `npx --no-install prisma migrate status` تأیید کنید. مهاجرت جدول `ChatPin` و کلید خارجی آن به `ChatParticipant` را می‌سازد. اگر نقش‌های دیتابیس جدا هستند، نقش اجرایی به مجوزهای `SELECT`، `INSERT` و `DELETE` روی `ChatPin` نیاز دارد. تنظیم محیطی یا وابستگی تازه‌ای لازم نیست.

بک‌اند را پیش از فرانت منتشر کنید. در OpenAPI وجود مسیر پین و فیلد `ChatListEntry.pinnedAt` را بررسی کنید. با دو نشست از یک حساب، پین و برداشتن پین یک چت دونفره و یک کانال را بررسی کنید و تأیید کنید که فهرست حساب دیگر تغییری نمی‌کند. اگر مهاجرت شکست خورد، فرایند بازیابی بخش ۶ را اجرا کنید. برای بازگشت برنامه، ابتدا فرانت قبلی و سپس بک‌اند قبلی را منتشر کنید و جدول جدید را برای حفظ پین‌ها نگه دارید.

## حذف Seen از کانال‌ها

در استقرار دستی و CI/CD بک‌اند را با build و restart معمول پیش از فرانت منتشر کنید. migration تازه‌ای لازم نیست. با دو حساب تأیید کنید که مسیر فهرست بیننده‌های پست کانال `404` برمی‌گرداند و خواندن پست فقط وضعیت حساب خواننده را به‌روز می‌کند. در صورت مشکل، نسخهٔ منتشرشدهٔ بک‌اند را طبق رویهٔ بخش ۶ بازیابی کنید.
