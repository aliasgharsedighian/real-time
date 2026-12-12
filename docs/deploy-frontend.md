# استقرار فرانت‌اند BatGram روی لینوکس

این راهنما برای فرانت فعال `frontend/` است. نمونه‌ها برای Ubuntu 24.04، PM2، Nginx، شاخهٔ `main` و دامنهٔ `chat.example.com` نوشته شده‌اند. نام دامنه و URL مخزن را با مقادیر واقعی جایگزین کنید. در این چیدمان، PM2 فرانت را روی پورت ۳۰۰۳ و بک‌اند را روی پورت ۳۳۳۳ اجرا می‌کند. Nginx دسترسی HTTPS به هر دو را از یک دامنه فراهم می‌کند. تنظیم مسیرهای بک‌اند در [راهنمای استقرار بک‌اند](deploy-backend.md#nginx-و-ارتباط-با-فرانت) آمده است.

برای حریم خصوصی وضعیت حضور در انتشار دستی و CI/CD، ابتدا بک‌اند جدید و سپس خروجی `npm run build` در `frontend/` را با روند معمول منتشر کنید. با دو حساب بررسی کنید که پس از خاموش‌کردن سوییچ یکی و ذخیره، خط وضعیت چت دونفره در هر دو سمت خالی شود و `is typing` هنگام تایپ همچنان ظاهر شود. پس از روشن‌بودن سوییچ هر دو حساب، نمایش آنلاین و آخرین بازدید را هم بررسی کنید. در صورت بازگشت فرانت، build قبلی را طبق بخش بازیابی منتشر کنید. نسخهٔ قبلی تا تازه‌سازی دوره‌ای حضور، تغییر تنظیم را در چت‌های باز روی دستگاه‌های دیگر همان حساب نشان نمی‌دهد. [راهنمای بک‌اند](deploy-backend.md)

برای منشن گروهی، در انتشار دستی و CI/CD ابتدا [بک‌اند و مهاجرت منشن‌ها](deploy-backend.md#انتشار-منشن-گروهی) و سپس خروجی `npm run build` فرانت را با روند معمول منتشر کنید. با دو حساب، پیشنهاد اعضا پس از تایپ `@`، فیلتر با نام، باز شدن پروفایل از متن و پرش به پیام از فهرست چت و دکمهٔ داخل گروه بی‌صدا را بررسی کنید. در صورت خطا، build قبلی فرانت را طبق بخش بازگشت بازیابی کنید.

برای مسدودسازی کاربران، در انتشار دستی و CI/CD ابتدا [بک‌اند و مهاجرت آن](deploy-backend.md#مسدودسازی-کاربران) و سپس خروجی `npm run build` فرانت را با روند معمول منتشر کنید. تنظیم محیط یا Nginx تازه‌ای لازم نیست. در پروفایل مخاطب، گزینه‌های More و در Settings فهرست Blocked users و رفع مسدودی را بررسی کنید. در صورت خطا، build قبلی فرانت را طبق روند بازگشت بازیابی کنید.

برای تغییر آخرین بازدید، بک‌اند سازگار با وضعیت `long_ago` را پیش از فرانت منتشر کنید. در پروفایل مخاطب، باز شدن پنجرهٔ تأیید، لغو مسدودی پیش از ثبت، پیام ارسال برای حساب مسدودشده و نمایش آخرین بازدید در هر دو سمت پس از تأیید را آزمایش کنید.

برای اصلاح واکنش و وضعیت تایپ، در انتشار دستی و CI/CD ابتدا بک‌اند و سپس خروجی `npm run build` فرانت را با روند معمول منتشر کنید. تنظیم یا وابستگی تازه‌ای لازم نیست. در دو نشست هم‌زمان بررسی کنید که مسدودی کنترل‌های ثبت واکنش را از هر دو سمت بردارد و نشانگر تایپ از سربرگ و فهرست حذف شود. پس از رفع مسدودی، وضعیت تایپ و واکنش را دوباره بررسی کنید. برای بازگشت، build قبلی فرانت را طبق بخش بازگشت بازیابی کنید.

برای تیکت‌ها، در انتشار دستی و CI/CD ابتدا [بک‌اند و مهاجرت تیکت](deploy-backend.md#انتشار-گفتگوهای-تیکت) و سپس خروجی `npm run build` فرانت و build و راه‌اندازی معمول پنل ادمین را منتشر کنید. fallback فعلی SPA برای `/dashboard/tickets/:ticketId` لازم است. تصویر در پنل از پراکسی نشست کارکنان در `/api/admin/` خوانده می‌شود و تنظیم تازه‌ای ندارد. لینک مستقیم تیکت، پیوست، پاسخ از پنل و تازه‌سازی یک‌دقیقه‌ای را بررسی کنید. برای بازگشت، نسخه‌های قبلی فرانت و پنل را با روند معمول بازیابی کنید.

برای جست‌وجوی عنوان و خواننده، در انتشار دستی و CI/CD ابتدا بک‌اند و سپس build جدید فرانت را با روند معمول منتشر کنید. در گفتگوی دارای آهنگ، نتیجهٔ جست‌وجو با عنوان و خواننده، نمایش You و نشانگر بارگذاری را بررسی کنید. در صورت خطا، build قبلی فرانت را طبق بخش بازگشت بازیابی کنید.

برای نشانگر پاسخ گروه و واکنش در چت دونفره و گروه، در انتشار دستی و CI/CD ابتدا نسخهٔ بک‌اند را با مهاجرت مربوط منتشر کنید و سپس build فرانت را با روند معمول منتشر کنید. متغیر محیطی یا تنظیم Nginx تازه‌ای لازم نیست. بعد از انتشار، نشانگرهای فهرست و اتاق و پرش به پیام را در چت دونفره و گروه بررسی کنید. در صورت خطا، build قبلی فرانت را طبق بخش بازگشت بازیابی کنید. [آزمون چت دونفره و گروه](chat-actions.md#unread-replies-and-reactions)

برای منوی گالری عکس، در انتشار دستی و CI/CD ابتدا بک‌اند را با مهاجرت پاسخ تک‌عکس منتشر کنید و سپس خروجی `npm run build` فرانت را با روند معمول منتشر کنید. نیازی به تنظیم تازهٔ Nginx یا متغیر محیطی نیست. در گالری گفتگو و Shared content، عکس دوم یک آلبوم را باز کنید و پیش‌نمایش پاسخ به همان عکس، فوروارد تک‌عکس و پرش به پیام آلبوم را بررسی کنید. در صورت خطا، build قبلی فرانت را طبق بخش بازگشت بازیابی کنید.

برای قطع سوکت پس از بی‌فعالیتی، در انتشار دستی و CI/CD خروجی معمول `npm run build` فرانت را منتشر کنید. این مرحله به نسخهٔ تازهٔ بک‌اند، migration یا تغییر تنظیمات سرور نیاز ندارد. بسته‌شدن سوکت، اتصال دوباره و نمایش پیام‌های زمان قطعی را طبق آزمون مرورگر بررسی کنید. در صورت خطا، build قبلی را از بخش کنترل نسخه و بازگشت بازیابی کنید. [مراحل و آزمون بهینه‌سازی](optimization.md)

برای انتشار بهینه‌سازی کش چت، در انتشار دستی و CI/CD ابتدا نسخهٔ بک‌اند با `messageId` اختیاری در `chat:updated` و سپس خروجی `npm run build` فرانت را منتشر کنید. تأیید کنید رفت‌وبرگشت بدون تغییر به گفتگو در بازهٔ تازگی، درخواست تاریخچه و sync ندارد. برای بازگشت، build قبلی را از بخش کنترل نسخه و بازگشت فعال کنید. [آزمون و سنجش مرحلهٔ دوم](optimization.md#مرحلهٔ-۲--کش-تاریخچه-و-کاهش-خواندن-postgresql)

## انتشار تکمیل پروفایل

در انتشار دستی و CI/CD، ابتدا بک‌اند و مهاجرت تکمیل پروفایل را منتشر کنید، سپس build فرانت را با `npm run build` منتشر کنید. مسیر `/dashboard/profile/complete-profile` از fallback فعلی SPA و محافظ نشست استفاده می‌کند. با حساب ناقص از لینک مستقیم یک چت وارد شوید، صفحهٔ تکمیل و بازگشت به همان مقصد را بررسی کنید. با حساب کامل ورود مستقیم، جست‌وجوی نام کاربری و تگ گروه را هم بررسی کنید. برای بازگشت، فرانت و بک‌اند سازگار را با هم بازیابی کنید.

## انتشار تغییر رمز از تنظیمات

در انتشار دستی و CI/CD ابتدا بک‌اند و سپس خروجی `npm run build` فرانت را منتشر کنید. fallback فعلی SPA برای `/dashboard/settings/change-password` و آدرس کوتاه `/settings/change-password` لازم است. لینک تنظیمات، باز شدن لینک مستقیم پس از ورود و ثبت رمز با خطای قابل‌مشاهده برای رمز فعلی اشتباه را بررسی کنید. برای بازگشت، خروجی قبلی فرانت را بازیابی کنید.

## انتشار ورود با OTP

برای جریان ورود با رمز تلفنی، نسخهٔ هماهنگ بک‌اند را با مهاجرت مجوز تعیین رمز منتشر کنید. در انتشار دستی و CI/CD از `npm ci` و `npm run build` معمول استفاده کنید. fallback فعلی SPA برای مسیرهای `/login/password`، `/login/forgot-password`، `/login/verify` و `/login/new-password` لازم است. تأیید کد و صفحهٔ تعیین رمز را با reload آزمایش کنید. برای بازگشت، نسخه‌های سازگار فرانت و بک‌اند را با هم بازیابی کنید.

در انتشار دستی و CI/CD، ابتدا [بک‌اند و مهاجرت ورود تلفنی](deploy-backend.md#انتشار-ورود-با-شماره-و-otp) را آماده کنید. خروجی `npm run build` در `frontend/` و build و restart معمول `panel-admin-frontend/` را در همان بازه منتشر کنید. مسیر `/login` با fallback موجود SPA به فرم OTP می‌رسد و صف در `/dashboard/otp` پنل ادمین از پراکسی موجود کارکنان استفاده می‌کند. تنظیم Nginx تازه‌ای لازم نیست.

از یک لینک مستقیم به چت محافظت‌شده، شمارهٔ ۱۱ رقمی با پیشوند `09` را وارد و ورود با کد شش‌رقمی را کامل کنید. پیش از انقضا، شماره را دوباره در `/login` ثبت کنید و بررسی کنید که `/login/verify` زمان باقی‌ماندهٔ همان کد را نشان دهد. پیغام انقضا و فعال‌شدن درخواست مجدد پس از پایان مهلت را هم بررسی کنید. برای انتشار ورودی شش‌خانه‌ای، ابتدا بک‌اند هماهنگ را منتشر و در `frontend/` با `npm ci` وابستگی `input-otp` را نصب کنید و build بگیرید. روی Chrome در Android و Safari در iPhone با HTTPS طبق راهنمای پیامک آزمایش کنید. برای بازگشت، نسخه‌های هماهنگ فرانت و بک‌اند را بازیابی کنید. [قالب پیامک OTP](otp-sms.md) تأیید کنید پس از ورود همان چت باز می‌شود و بعد از رفرش نشست معتبر می‌ماند. دیدن و باز کردن کد را با نقش مجاز پنل و با نقش فاقد مجوز بررسی کنید. دکمه‌های هدر و صفحهٔ اصلی را هم آزمایش کنید. هر دو باید فرم ورود شماره را باز کنند.

## آماده‌سازی سرور

1. رکورد DNS دامنه را به سرور وصل کنید. برای SSH، HTTP و HTTPS دسترسی فایروال را فراهم کنید. اگر فایروال را از راه دور فعال می‌کنید، ابتدا دسترسی SSH را در نشست دوم بررسی کنید.
2. بسته‌ها و Node.js را نصب کنید. هر دو راهنما از نصب سراسری Node.js 22.12 یا جدیدتر از شاخهٔ 22 در `/opt/batgram-node` استفاده می‌کنند.

```bash
sudo apt update
sudo apt install git nginx certbot python3-certbot-nginx rsync curl ca-certificates xz-utils
```

از [آرشیو رسمی Node.js 22](https://nodejs.org/en/download/archive/v22) نسخهٔ اصلاحی موردنظر و فایل checksum امضاشده را بگیرید. با دستورالعمل همان صفحه امضا و SHA-256 فایل معماری سرور (`x64` برای `x86_64` یا `arm64` برای `aarch64`) را بررسی کنید. سپس در پوشه‌ای که آرشیو بررسی‌شده قرار دارد اجرا کنید:

```bash
archive=node-v22.X.Y-linux-x64.tar.xz  # با نام فایل بررسی‌شده جایگزین شود
sudo install -d -m 0755 /opt/batgram-node
sudo tar -xJf "$archive" --strip-components=1 -C /opt/batgram-node
/opt/batgram-node/bin/node --version
PATH=/opt/batgram-node/bin:$PATH npm --version
```

PM2 را یک بار روی سرور، کنار همان نصب Node.js، نصب کنید:

```bash
sudo env PATH=/opt/batgram-node/bin:/usr/bin:/bin \
  npm install --global --prefix /opt/batgram-node pm2
```

3. کاربر انتشار و مسیرهای ثابت را بسازید. برای مخزن خصوصی، در حساب `bat-web` یک کلید Ed25519 برای دریافت کد بسازید، کلید عمومی را در بخش Deploy keys مخزن بدون دسترسی نوشتن ثبت کنید، host key رسمی GitHub را تأیید کنید و در دستور clone از `git@github.com:OWNER/REPO.git` استفاده کنید. کلید ورود CI به سرور کار دیگری انجام می‌دهد و جداگانه ساخته می‌شود.

```bash
sudo adduser --disabled-password --gecos '' bat-web
sudo install -d -o bat-web -g bat-web -m 0755 /srv/batgram-web
sudo -u bat-web -H mkdir -p /srv/batgram-web/{releases,assets}
sudo -u bat-web -H git clone --bare https://github.com/OWNER/REPO.git /srv/batgram-web/repo.git
```

4. ابتدا دایرکتوری تنظیمات را بسازید و سپس با `sudoedit /etc/batgram-web/build.env` تنظیمات build را ثبت کنید. مقادیر با shell syntax خوانده می‌شوند، پس فقط مدیر سرور باید بتواند فایل را ویرایش کند.

```bash
sudo install -d -o root -g root -m 0755 /etc/batgram-web
```

```dotenv
VITE_API_URL=https://chat.example.com
VITE_SOCKET_URL=https://chat.example.com/chat
```

با `sudo chown root:root /etc/batgram-web/build.env` و `sudo chmod 0644 /etc/batgram-web/build.env` مالکیت و مجوز فایل را تثبیت کنید.

`VITE_API_URL` مبنای API است و کلاینت `/api/v1/` را اضافه می‌کند. `/chat` namespace سوکت است و مسیر انتقال شبکه `/socket.io/` است. برای اعلان مرورگر، مقادیر عمومی `VITE_FIREBASE_*` را از [نمونهٔ محیط](../frontend/.env.example) و [راهنمای اعلان‌ها](notifications.md) تکمیل کنید و همان پروژهٔ Firebase را سمت بک‌اند تنظیم کنید. Vite این مقادیر را داخل فایل‌های عمومی bundle می‌گذارد. با هر تغییر در آن‌ها دوباره build بگیرید.

برای انتشار اعلان و افکت‌های چت، build عادی دستی یا CI را با کل `dist/` منتشر کنید. با `curl -fsSI` روی مسیرهای `/sounds/incoming-call.wav`، `/sounds/outgoing-call.wav`، `/sounds/message-received.wav` و `/sounds/message-sent.mp3` بررسی کنید که پاسخ از نوع صوتی و بدون `Content-Disposition: attachment` باشد. سپس با دو پنجرهٔ قابل مشاهده و دو حساب، رسیدن Toast به گفتگوی دیگر، بستن با × یا کشیدن به بالا و انقضای خودکار را بررسی کنید. زنگ تماس و افکت ارسال و دریافت را هم در مرورگر دسکتاپ آزمایش کنید. اگر فایل‌ها در دسترس نیستند، انتشار کامل `dist/` را تکرار کنید یا به بستهٔ قبلی برگردید.

## تنظیم فرایند فرانت در PM2

با `sudoedit /etc/batgram-web/ecosystem.config.js` فایل زیر را بسازید. سرور استاتیک داخلی PM2 روی loopback از خروجی build سرو می‌کند و حالت SPA برای لینک مستقیم به مسیرهای React فعال است. [مستندات PM2 برای فایل‌های استاتیک](https://pm2.keymetrics.io/docs/usage/expose/)

```javascript
module.exports = {
  apps: [{
    name: 'batgram-web',
    script: 'serve',
    interpreter: '/opt/batgram-node/bin/node',
    cwd: '/srv/batgram-web',
    env: {
      PM2_SERVE_PATH: '/srv/batgram-web/current',
      PM2_SERVE_HOST: '127.0.0.1',
      PM2_SERVE_PORT: '3003',
      PM2_SERVE_SPA: 'true',
    },
  }],
};
```

اگر از قبل فرانت را با PM2 اجرا کرده‌اید، پیش از اولین انتشار نام فرایند، کاربر PM2، مسیر فایل‌ها و پورت فعلی را با `pm2 list` و `pm2 describe APP_NAME` بررسی کنید. می‌توانید مقادیر نمونه را با تنظیم فعلی خود هماهنگ کنید. هنگام جابه‌جایی، فرایند قدیمیِ روی پورت ۳۰۰۳ را متوقف کنید تا پورت برای فرایند جدید آزاد شود.

## انتشار دستی

اسکریپت زیر را با مالک `root` و mode `0755` در `/usr/local/bin/batgram-deploy-frontend` ذخیره کنید. خروجی هر build در مسیر جدا آماده می‌شود و symlink فقط پس از موفقیت build تغییر می‌کند. فایل‌های هش‌دار buildهای قبلی در `assets/` مشترک می‌مانند تا تب‌های باز بتوانند chunkهای lazy نسخهٔ قبلی را بگیرند.

```bash
#!/usr/bin/env bash
set -euo pipefail
umask 022
export PATH=/opt/batgram-node/bin:/usr/bin:/bin

base=/srv/batgram-web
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
git --git-dir="$base/repo.git" archive "$sha" frontend | tar -x -C "$release"
cd "$release/frontend"
(
  set -a
  source /etc/batgram-web/build.env
  set +a
  : "${VITE_API_URL:?set VITE_API_URL}" "${VITE_SOCKET_URL:?set VITE_SOCKET_URL}"
  npm ci --include=dev
  npm run test:pwa
)

rsync -a --ignore-existing dist/assets/ "$base/assets/"
ln -s "$PWD/dist" "$release/current-link"
mv -Tf "$release/current-link" "$base/current"
pm2 startOrRestart /etc/batgram-web/ecosystem.config.js --only batgram-web
curl --retry 12 --retry-connrefused --retry-delay 1 --max-time 5 \
  -fsS -o /dev/null http://127.0.0.1:3003/dashboard/profile
pm2 save
printf 'Published %s from %s\n' "$sha" "$release"
```

بار اول و بعد از هر تغییر، SHA دقیق نسخهٔ تأییدشده روی `main` را از GitHub یا checkout محلی بگیرید. پیش از اجرا در انتشارهای بعدی، خروجی `readlink /srv/batgram-web/current` را برای rollback ثبت کنید.

```bash
sudo -u bat-web -H /usr/local/bin/batgram-deploy-frontend 'FULL_COMMIT_SHA'
```

## اجرای خودکار PM2 بعد از reboot

پس از موفقیت اولین انتشار، دستور زیر را اجرا کنید و سپس فرمانی را که PM2 برای ثبت startup چاپ می‌کند، یک بار با حساب مدیر اجرا کنید. اسکریپت انتشار پس از بررسی HTTP با `pm2 save` فهرست فرایندها را ذخیره می‌کند. همهٔ فرمان‌های PM2 فرانت را با همان کاربر `bat-web` اجرا کنید. [مستندات startup در PM2](https://pm2.keymetrics.io/docs/usage/startup/)

```bash
sudo -u bat-web -H env PATH=/opt/batgram-node/bin:/usr/bin:/bin pm2 startup systemd
sudo -u bat-web -H env PATH=/opt/batgram-node/bin:/usr/bin:/bin pm2 status
sudo -u bat-web -H env PATH=/opt/batgram-node/bin:/usr/bin:/bin pm2 logs batgram-web --lines 50 --nostream
```

## Nginx و HTTPS

فایل `/etc/nginx/sites-available/batgram` را بسازید. این نمونه برای سایتی در ریشهٔ دامنه است. اگر بک‌اند نیز روی همین دامنه است، snippet راهنمای بک‌اند را بسازید و خط `include` را فعال کنید. تنظیم CDN نیز باید همین قواعد cache را رعایت کند.

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name chat.example.com;

    root /srv/batgram-web/current;

    # include /etc/nginx/snippets/batgram-backend.conf;

    location ^~ /assets/ {
        alias /srv/batgram-web/assets/;
        add_header Cache-Control "public, max-age=31536000, immutable";
    }

    location = /sw.js {
        add_header Cache-Control "no-cache" always;
        try_files $uri =404;
    }

    location / {
        add_header Cache-Control "no-cache" always;
        add_header X-Content-Type-Options "nosniff" always;
        add_header Referrer-Policy "strict-origin-when-cross-origin" always;
        add_header X-Frame-Options "DENY" always;
        add_header Content-Security-Policy "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://cdn.jsdelivr.net https://tile.openstreetmap.org; media-src 'self' blob:; worker-src 'self'; connect-src 'self' wss://chat.example.com https://firebaseinstallations.googleapis.com https://fcmregistrations.googleapis.com" always;
        proxy_pass http://127.0.0.1:3003;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/batgram /etc/nginx/sites-enabled/batgram
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d chat.example.com
sudo certbot renew --dry-run
```

سیاست CSP نمونه برای فرانت و API روی یک origin نوشته شده است. دامنهٔ `wss://chat.example.com` را با دامنهٔ واقعی عوض کنید. اگر API روی زیردامنهٔ دیگری از همان site است، originهای HTTPS و WSS آن را به `connect-src` اضافه کنید و origin فرانت را در `BROWSER_ORIGINS` بک‌اند قرار دهید. API و Socket.IO نباید توسط CDN یا سرویس‌ورکر cache شوند. پس از تغییر CSP، در مرورگر ورود، refresh پس از reload، بارگیری رسانه، تماس و ثبت اعلان را کنترل کنید و خطاهای policy را بررسی کنید.

فرانت و بک‌اند نشست جدید را در یک بازه منتشر کنید. در بازگشت اضطراری هر دو نسخه را با هم بازگردانید. اگر تب هنوز کد قبلی را اجرا می‌کند، همهٔ تب‌های BatGram را ببندید و دوباره باز کنید تا سرویس‌ورکر و build جدید فعال شوند. [مرجع امنیت](security.md)

بعد از صدور گواهی بررسی کنید HTTP به HTTPS هدایت می‌شود. سرویس‌ورکر، push، نصب PWA و دسترسی مرورگر به میکروفن و دوربین روی دامنه به HTTPS نیاز دارند. تنظیم تمدید را با `systemctl list-timers --all | grep certbot` بررسی کنید.

## کنترل نسخهٔ منتشرشده و بازگشت

```bash
curl -fsSI https://chat.example.com/
curl -fsSI https://chat.example.com/dashboard/profile
curl -fsSI https://chat.example.com/dashboard/profile/devices
curl -fsSI https://chat.example.com/sw.js
curl -fsS 'https://chat.example.com/socket.io/?EIO=4&transport=polling'
```

برای مسیر مستقیم داشبورد باید HTML برگردد و در مرورگر، مهمان به ورود هدایت شود. با حساب آزمایشی، ورود، اعتبارسنجی نشست با API، reload مسیر خصوصی، ارسال پیام و reconnect را بررسی کنید. در DevTools مطمئن شوید درخواست API یا سوکت به `localhost` یا HTTP نمی‌رود. اگر سرویس‌ورکر جدید در حالت waiting است، همهٔ پنجره‌های سایت و PWA را ببندید و دوباره باز کنید.

تصاویر WebP تم دارک از `dist/dark-artwork/` همراه خروجی معمول منتشر می‌شوند. `npm run test:pwa` بررسی می‌کند که این پوشه در پیش‌کش نصب سرویس‌ورکر نباشد. پس از انتشار، در DevTools با کش خالی، بازشدن تصویر متناسب با عرض صفحه در تم دارک و نبود درخواست `/dark-artwork/` در تم روشن را بررسی کنید. در صورت اختلال، فایل‌ها و `sw.js` را از همان build با هم دوباره منتشر کنید یا به انتشار سالم قبلی برگردید.

در انتشار دستی و CI/CD، ابتدا بک‌اند دارای مسیر عمومی `/api/v1/health` را آماده کنید، سپس خروجی `npm run build` فرانت را با روند معمول منتشر کنید. در پنجرهٔ خصوصی مرورگر، در `/` و `/login` پاسخ JSON با HTTP 200 برای `health` و نبود درخواست `user-info` را در تب Network بررسی کنید. برای بازگشت، خروجی قبلی فرانت را طبق بخش بازیابی منتشر کنید. [بررسی بک‌اند](deploy-backend.md#انتشار-مسیر-بررسی-اتصال)

برای رفتار آفلاین، در انتشار دستی و CI/CD خروجی کامل `dist/` را با `npm run test:pwa` بسازید و منتشر کنید. پس از فعال‌شدن worker، یک آهنگ را کامل بارگیری و پخش کنید. قطع اینترنت و قطع جداگانهٔ API و Socket.IO را بررسی کنید. صفحه و پخش باید برقرار بمانند و نشانگر اتصال پایین سایدبار یا گفتگوی موبایل ظاهر شود. گفتگوی بارگیری‌نشده باید در حالت انتظار بماند و پس از بازگشت اتصال بارگیری شود. در یک تب دیگر پس از reload آفلاین، پوستهٔ برنامه از worker و اعتبارسنجی نشست پس از اتصال انجام می‌شود. فایل‌های `offline.html` و `offline-recovery.js` نیز همراه `dist/` منتشر می‌شوند. برای بازیابی، خروجی کامل قبلی فرانت را طبق بخش بازگشت منتشر کنید.

برای انتشار صفحهٔ Devices، ابتدا بک‌اند و migration مدیریت دستگاه‌ها را آماده کنید. با دو پروفایل مرورگر، لینک پروفایل و خروج از دستگاه دیگر را روی وب دسکتاپ و با نگه‌داشتن لمس در رابط موبایل بررسی کنید. [راهنمای بک‌اند](deploy-backend.md#انتشار-مدیریت-دستگاهها)

برای بازگشت، در حساب `bat-web` همان قفل انتشار را بگیرید و مسیر ثبت‌شدهٔ قبلی را به `current` برگردانید. سازگاری آن build با API جاری را بررسی کنید.

```bash
(
  set -e
  export PATH=/opt/batgram-node/bin:/usr/bin:/bin
  base=/srv/batgram-web
  exec 9>"$base/deploy.lock"
  flock 9
  previous='/srv/batgram-web/releases/REPLACE/frontend/dist'
  test -f "$previous/index.html"
  linkdir=$(mktemp -d "$base/.rollback.XXXXXX")
  ln -s "$previous" "$linkdir/current"
  mv -Tf "$linkdir/current" "$base/current"
  rmdir "$linkdir"
  pm2 startOrRestart /etc/batgram-web/ecosystem.config.js --only batgram-web
  curl --retry 12 --retry-connrefused --retry-delay 1 --max-time 5 \
    -fsS -o /dev/null http://127.0.0.1:3003/dashboard/profile
  pm2 save
)
```

برای نگهداری، چند نسخهٔ سالم و فایل‌های هش‌دار موردنیاز آن‌ها را نگه دارید. پیش از حذف نسخه‌های قدیمی، به کاربران فرصت خروج از تب‌ها و به‌روزرسانی PWA بدهید و مصرف دیسک `releases/` و `assets/` را بررسی کنید.

## CI/CD با GitHub Actions

- از دستگاه مدیر یک کلید اختصاصی با `ssh-keygen -t ed25519 -f ./batgram-ci-frontend` بسازید. برای اجرای غیرتعاملی این نمونه، passphrase را خالی بگذارید و کلید خصوصی را در محل امن نگه دارید. fingerprint کلید میزبان SSH را از کنسول سرور با `sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` بخوانید و با خطی که برای `known_hosts` ذخیره می‌کنید تطبیق دهید.
- پس از موفقیت اولین استقرار دستی، محیط `production-frontend` را در GitHub بسازید و انتشار را به `main` محدود کنید. در صورت پشتیبانی پلن، تأیید انتشار را فعال کنید. [راهنمای محیط‌های انتشار GitHub](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/control-deployments)
- متغیر `DEPLOY_HOST` را برابر hostname سرور SSH روی پورت ۲۲ بگذارید. کلید خصوصی مخصوص CI را در secret به نام `DEPLOY_SSH_KEY` و کلید عمومی متناظر را در `authorized_keys` کاربر `bat-web` قرار دهید. `DEPLOY_KNOWN_HOSTS` باید خط `known_hosts` همان سرور باشد که fingerprint آن را از کنسول سرور تأیید کرده‌اید. برای کلید CI از گزینهٔ `restrict` در `authorized_keys` استفاده کنید و به این کاربر sudo ندهید.
- runner باید بتواند به SSH سرور برسد. اگر SSH در شبکهٔ خصوصی است، job انتشار را روی runner مورداعتماد دارای دسترسی به آن شبکه اجرا کنید. فایل `/etc/batgram-web/build.env` روی سرور می‌ماند و build نهایی همان‌جا با مقادیر تولید ساخته می‌شود.
- قفل سرور اجرای دستی و CI را سری می‌کند و بررسی SHA جلوی انتشار نسخهٔ قدیمی پس از نسخهٔ جدیدتر را می‌گیرد. نمونه را در `.github/workflows/frontend-deploy.yml` بگذارید. Pull request فقط lint، تست و PWA را بررسی می‌کند. push به `main` یا اجرای دستی از همان شاخه، پس از بررسی، همان SHA را منتشر می‌کند و فرایند `batgram-web` را با PM2 راه‌اندازی یا restart می‌کند. برای تغییرات مشترک قرارداد، ترتیب انتشار را در محیط‌های GitHub کنترل کنید و ابتدا بک‌اند سازگار با هر دو نسخه را منتشر کنید.

```yaml
name: frontend production
on:
  pull_request:
    branches: [main]
    paths: ['frontend/**', '.github/workflows/frontend-deploy.yml']
  push:
    branches: [main]
    paths: ['frontend/**', '.github/workflows/frontend-deploy.yml']
  workflow_dispatch:
permissions:
  contents: read
jobs:
  verify:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: frontend
    steps:
      - uses: actions/checkout@v6
        with:
          persist-credentials: false
      - uses: actions/setup-node@v6
        with:
          node-version: '22'
          cache: npm
          cache-dependency-path: frontend/package-lock.json
      - run: npm ci
      - run: npm run lint
      - run: npm test
      - run: npm run test:pwa
  deploy:
    if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main'
    needs: verify
    runs-on: ubuntu-latest
    environment: production-frontend
    concurrency:
      group: production-frontend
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
            "bat-web@$DEPLOY_HOST" "/usr/local/bin/batgram-deploy-frontend $GITHUB_SHA"
```

## به‌روزرسانی این راهنما

هر PR که build، متغیرهای `VITE_*`، دامنه یا مسیر عمومی، cache، PWA یا ترتیب انتشار را عوض می‌کند باید فرمان و بررسی مربوط را همین‌جا به‌روز کند. برای بررسی معماری و اجرای محلی، [README فرانت](../frontend/README.md) و [مرجع فرانت](frontend-context.md) را ببینید.

### انتشار گالری عکس پروفایل و بندانگشتی‌های چت

در انتشار دستی و CI/CD ابتدا بک‌اند و مهاجرت گالری عکس پروفایل را منتشر کنید. در `frontend/` با `npm ci --include=dev` و `npm run build` خروجی را بسازید و `dist/` را با مسیر معمول انتشار فعال کنید. متغیر محیطی یا وابستگی جدیدی لازم نیست. [مراحل بک‌اند](deploy-backend.md#انتشار-گالری-عکس-پروفایل)

پس از انتشار با دو حساب، باز شدن گالری از جزئیات پروفایل، پیمایش با لمس و بندانگشتی، انصراف از حذف، حذف عکس انتخاب‌شده از پروفایل خود و پیمایش آلبوم چت را روی اندازهٔ موبایل و دسکتاپ بررسی کنید. در صورت مشکل رابط، خروجی قبلی فرانت را طبق بخش بازگشت فعال کنید و بک‌اند سازگار با گالری را برای حفظ عکس‌های ذخیره‌شده فعال نگه دارید.

### نمایش تاریخچهٔ عکس گروه

در انتشار دستی و CI/CD ابتدا نسخهٔ بک‌اند و migration تاریخچهٔ عکس گروه را طبق راهنمای بک‌اند منتشر کنید. سپس فرانت را با build و انتشار معمول فعال کنید. با دو حساب، نمایش عکس زیر رویداد، واکنش و باقی ماندن عکس پس از تعویض آواتار را بررسی کنید. برای بازگشت فرانت از مسیر rollback همین راهنما استفاده کنید و در صورت نیاز به بازگشت بک‌اند، سازگاری enum پیام‌ها را طبق راهنمای بک‌اند بررسی کنید.

## انتشار استیکر و GIF چت

برای پیش‌نمایش ثابت و سایدبار کشویی پنل، بعد از راه‌اندازی بک‌اند دارای API پیش‌نمایش، در انتشار دستی و CI/CD پنل را با `npm ci` و `npm run build` به‌روز کنید. وابستگی Lottie از lockfile نصب می‌شود. در صفحهٔ **Stickers & GIFs** ثابت‌بودن پیش‌نمایش فایل‌های قبلی و باز و بسته‌شدن سایدبار در عرض کوچک را بررسی کنید. اگر CSP جداگانه برای پنل فعال است، `blob:` را در `img-src` پنل مجاز کنید. در صورت نیاز به بازگشت، خروجی قبلی پنل را بازیابی کنید.

برای گزینهٔ پنهان‌کردن فایل‌های عمومی، پس از اعمال مهاجرت `20261212140000_hidden_chat_animations` و راه‌اندازی بک‌اند، در انتشار دستی و CI/CD خروجی `frontend/` را با فرایند build و انتشار همین بخش به‌روز کنید. با یک حساب دکمهٔ × را روی یک GIF و یک استیکر منتشرشده بزنید و نتیجه را پس از رفرش بررسی کنید. حساب دوم باید همچنان هر دو فایل را ببیند و فایل‌های پیش‌فرض فرانت باید بدون دکمهٔ × باشند. برای بازیابی، خروجی قبلی فرانت را منتشر کنید و تنظیمات کاربران را در دیتابیس حفظ کنید.

در انتشار دستی و CI/CD، ابتدا [نسخهٔ بک‌اند و مهاجرت کتابخانهٔ شخصی](deploy-backend.md#انتشار-استیکر-و-gif-چت) را منتشر کنید. در `frontend/` با `npm ci --include=dev` و `npm run build` خروجی را بسازید و `dist/` را کامل منتشر کنید. پنج فایل TGS پیش‌فرض در `/animated-stickers/` و GIF پیش‌فرض در `/chat-animations/` قرار دارند. TGS را با بایت‌های اصلی و GIF پیش‌فرض را با MIME `video/mp4` ارائه کنید. Nginx برای ویدئوی پیش‌فرض باید درخواست `Range` را با `206 Partial Content` پاسخ دهد. فایل‌های شخصی از مسیر API احراز هویت‌شده بارگیری می‌شوند.

برای افزودن استیکر پیش‌فرض، فایل را در `frontend/public/animated-stickers/` قرار دهید و شناسهٔ ثابت آن را هم در فهرست فرانت در `chat-animations.ts` و هم در فهرست مجاز بک‌اند در `animation-access.ts` ثبت کنید. پیام‌های قدیمی فایل پیش‌فرض را با همان شناسه پیدا می‌کنند.

برای فهرست عمومی پنل، پس از اعمال مهاجرت `20261212130000_public_chat_animations` و راه‌اندازی بک‌اند، فرانت و پنل ادمین را منتشر کنید. در انتشار دستی و CI/CD پنل را در `panel-admin-frontend/` با `npm ci` و `npm run build` بسازید و سرویس Next.js را با تنظیم فعلی `ADMIN_BACKEND_URL` راه‌اندازی کنید. در Nginx دامنهٔ پنل برای مسیر `/api/admin/animations/upload/`، `client_max_body_size 9m` و `proxy_read_timeout 100s` یا بیشتر را با تنظیمات پراکسی پنل اعمال کنید. سپس `nginx -t` و reload را اجرا کنید. در پنل یک استیکر و یک GIF منتشر کنید و با دو حساب، پیش‌نمایش، ارسال و برداشتن از فهرست عمومی را بررسی کنید. اگر انتشار نیاز به بازگشت داشت، خروجی قبلی فرانت و پنل را بازیابی کنید و داده‌های مهاجرت را حفظ کنید.

در صورت فعال بودن CSP، `https://cdn.jsdelivr.net` را طبق نمونهٔ این راهنما به `img-src` اضافه کنید. برای پیش‌نمایش فایل‌های شخصی مجوز `blob:` در `media-src` و `img-src` لازم است. پس از `nginx -t` تنظیمات Nginx را reload کنید. در Chrome و Safari با دو حساب وارد یک چت شوید. پیش‌فرض‌ها، آپلود هر نوع، افزودن به تب شخصی از منوی کلیک راست و لمس طولانی، ارسال دوباره، و نمایش بعد از reload را بررسی کنید. اگر به بازگشت نیاز بود، خروجی قبلی فرانت را بازیابی کنید و داده‌های مهاجرت را برای انتشار اصلاحی نگه دارید.

## انتشار Saved Messages

در انتشار دستی و CI/CD، ابتدا بک‌اند و migration Saved Messages را طبق [راهنمای بک‌اند](deploy-backend.md#انتشار-saved-messages) فعال کنید. سپس با `npm ci --include=dev` و `npm run build` خروجی فرانت را به روش معمول منتشر کنید. متغیر محیطی تازه‌ای لازم نیست. [آزمون دو حساب](saved-messages.md#بررسی-پس-از-انتشار) را روی نسخهٔ منتشرشده اجرا کنید. اگر مشکل از فرانت بود، نسخهٔ قبلی فرانت را از مسیر rollback بازیابی کنید و بک‌اند مهاجرت‌یافته را نگه دارید.


## انتشار منوی پیوست چت

در انتشار دستی و CI/CD ابتدا بک‌اند دارای مسیر `POST /api/v1/files/chats/:chatId/document` را منتشر کنید و سپس build معمول فرانت را قرار دهید. در چت، سه گزینهٔ گیره، ارسال و دانلود فایل از حساب دوم و ضبط ویس از میکروفن را بررسی کنید. برای بازگشت فرانت از روش rollback همین راهنما استفاده کنید.

## انتشار حذف حساب

در انتشار دستی و CI/CD ابتدا بک‌اند و migration حذف حساب را طبق [راهنمای بک‌اند](deploy-backend.md#انتشار-حذف-حساب) فعال کنید. سپس با `npm ci --include=dev` و `npm run build` خروجی فرانت را به روش معمول منتشر کنید. تنظیم محیطی جدیدی لازم نیست. در دسکتاپ و موبایل با حساب‌های آزمایشی باز و بسته‌شدن پنجرهٔ تأیید، خروج پس از حذف، آیکون روح در فهرست و سربرگ، باقی‌ماندن پیام‌های هر دو طرف و نمایش وضعیت فقط‌خواندنی را بررسی کنید. اگر مشکل به فرانت محدود است، خروجی قبلی فرانت را طبق بخش بازگشت فعال کنید و بک‌اند مهاجرت‌یافته را برای حفظ محدودیت دسترسی نگه دارید.

## انتشار حذف شخصی و حذف برای همه

در انتشار دستی و CI/CD، بک‌اند و مهاجرت حذف را طبق راهنمای بک‌اند فعال کنید و در همان نوبت build معمول فرانت را منتشر کنید. پس از انتشار، فهرست گفتگو و تأیید حذف یک پیام و چند پیام را در موبایل و دسکتاپ بررسی کنید. با دو حساب از باقی‌ماندن پیام‌ها برای طرف مقابل در حذف شخصی و حذف از هر دو حساب در حالت حذف برای همه مطمئن شوید. برای بازگشت، تطابق نسخهٔ کلاینت و بک‌اند را طبق راهنمای بک‌اند بررسی کنید. [راهنمای بک‌اند](deploy-backend.md#انتشار-حذف-شخصی-و-حذف-برای-همه)

## استقرار پنل ادمین

پنل `panel-admin-frontend/` یک سرویس Next.js مستقل است. ابتدا [نسخهٔ بک‌اند و migration پنل](deploy-backend.md#انتشار-فاز-اول-پنل-ادمین) را منتشر کنید. روی Linux از Node.js 22 و npm استفاده کنید. در checkout همان commit، وابستگی‌ها را با `npm ci` نصب کنید و مقصد داخلی بک‌اند را هنگام شروع سرویس تنظیم کنید.

```bash
cd panel-admin-frontend
npm ci
npm run build
ADMIN_BACKEND_URL=http://127.0.0.1:3333 npm start -- --hostname 127.0.0.1
```

برای اجرای دائم، سرویس `batgram-admin` را در PM2 یا systemd با مسیر کاری همان نسخه، همان متغیر محیط و فرمان start بالا ثبت کنید. پورت پیش‌فرض `3011` است. در Nginx، دامنهٔ جداگانهٔ دارای HTTPS را به این پورت متصل کنید. مسیرهای پنل و `/api/admin/` هر دو باید به Next.js برسند تا proxy داخلی به NestJS کار کند.

```nginx
location / {
    proxy_pass http://127.0.0.1:3011;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

پس از `nginx -t` و reload، `/login` را با HTTPS باز کنید. درخواست بدون کوکی به `/api/admin/me` باید `401` بگیرد. با Super Admin یکی از صفحات `/dashboard/users/:id` را باز و رفرش کنید. پس از خروج، همان لینک باید به صفحهٔ ورود برگردد. با یک حساب Support بررسی کنید که فقط تیکت‌ها ظاهر شوند.

در CI/CD، job جداگانهٔ پنل را روی تغییرات `panel-admin-frontend/**` اجرا کنید. پس از `npm ci`، `npm run lint` و `npm run typecheck`، `npm run build` را اجرا کنید. پس از موفقیت انتشار بک‌اند، همان commit را در دایرکتوری نسخهٔ جدید آماده و پس از موفقیت build، مسیر سرویس پنل را به آن نسخه منتقل و با `ADMIN_BACKEND_URL` مناسب restart کنید. برای بازیابی، مسیر سرویس را به آخرین build سازگار برگردانید و بررسی‌های HTTP بالا را تکرار کنید. تغییر origin داخلی در این نسخه با تنظیم محیط و restart سرویس اعمال می‌شود.

## انتشار صفحه مصرف و تنظیم سهمیه

برای انتشار Storage & Usage Management، در انتشار دستی و CI/CD ابتدا [migration و تنظیم proxy بک‌اند](deploy-backend.md#انتشار-سهمیه-یکپارچه-آپلود) را منتشر کنید. بعد فرانت کاربران و پنل را با روند build معمول منتشر کنید و لینک Settings، نمایش مصرف و باز شدن Subscriptions را بررسی کنید. برای بازیابی، build قبلی را با نسخهٔ سازگار بک‌اند هماهنگ کنید.

در انتشار دستی و CI/CD تغییر تاریخچهٔ تماس، ابتدا بک‌اند را با build و restart معمول منتشر کنید تا `GET /api/v1/calls` آماده شود. سپس build فرانت کاربران را منتشر کنید. migration یا تنظیم proxy جدید لازم نیست. با نشست آزمایشی، سابقهٔ تماس و قطع سوکت هنگام رفتن از چت به Settings را بررسی کنید. در صورت خطا، build قبلی فرانت را با بک‌اند سازگار بازیابی کنید.

## انتشار نمایش فایل‌های حذف‌شده

در انتشار دستی و CI/CD ابتدا بک‌اند و [migration نگهداری آپلودها](deploy-backend.md#انتشار-نگهداری-۳۰روزهٔ-آپلودها) را منتشر کنید. سپس build معمول فرانت را با `npm run build` منتشر کنید. در `/dashboard/settings/storage` توضیح حذف پس از ۳۰ روز و در چت کارت غیرقابل‌کلیک عکس یا فایل حذف‌شده را بررسی کنید. در آلبوم آزمایشی، عکس‌های موجود باید همچنان باز شوند. در صورت مشکل در رابط، آخرین build فرانت را طبق روش rollback همین راهنما بازیابی کنید.

## انتشار جست‌وجوی سایدبار

در انتشار دستی و CI/CD ابتدا بک‌اند و migration جست‌وجو را منتشر کنید، سپس با `npm run build` و فرایند معمول فرانت را فعال کنید. در دسکتاپ و موبایل جست‌وجوی `karish nemishe kard`، ترتیب سه بخش و باز شدن پیام قدیمی از نتیجه را بررسی کنید. اگر رابط دچار مشکل شد، build قبلی فرانت را با فرایند rollback همین راهنما بازیابی کنید. [راهنمای انتشار بک‌اند](deploy-backend.md#انتشار-جستوجوی-سایدبار).

## انتشار رابط کانال‌ها

در استقرار دستی و CI/CD ابتدا بک‌اند و migration کانال‌ها را منتشر کنید. سپس `npm ci --include=dev` و `npm run build` را در `frontend/` اجرا و `dist/` را به روش معمول منتشر کنید. متغیر محیطی تازه‌ای لازم نیست. مسیر مستقیم `/dashboard/channels/join/:code` باید از fallback موجود SPA به `index.html` برسد و پس از ورود همان دعوت را باز کند.

در دسکتاپ و موبایل، افزودن مشترک، دسترسی فقط‌خواندنی، کلیک راست و لمس طولانی، انتشار فایل به‌عنوان ادمین و ابطال لینک پس از خصوصی‌کردن را بررسی کنید. هنگام بازیابی فرانت، بک‌اند سازگار با کانال‌ها را فعال نگه دارید. [راهنمای بک‌اند](deploy-backend.md#انتشار-کانالها) · [آزمون سه حساب](channels.md#بررسی-پس-از-انتشار)

بعد از انتشار اصلاح دسترسی و واکنش در بک‌اند، build معمول فرانت را منتشر کنید. با حساب مشترک در یک کانال موجود، نمایش متن `channel photo` برای رویداد قدیمی، ثبت واکنش و نمایش تعداد مشترک‌ها بدون کنترل‌های فهرست مشترک‌ها و ادمین‌ها را بررسی کنید. در صورت مشکل در رابط، از روش rollback این راهنما استفاده کنید.

برای انتشار شمارندهٔ بازدید در استقرار دستی و CI/CD، ابتدا مهاجرت و بک‌اند مربوطه را فعال کنید. در `frontend/` با `npm ci --include=dev` و `npm run build` خروجی را آماده و `dist/` را با روند معمول منتشر کنید. تنظیم محیط تازه‌ای لازم نیست. شمارندهٔ کنار ساعت پست را در کانال و برای گیرندهٔ فوروارد خارج از کانال بررسی کنید. در صورت مشکل در نمایش، فرانت قبلی را طبق روش rollback همین راهنما فعال کنید و بک‌اند سازگار را نگه دارید. [آزمون بازدید](channels.md#بازدید-پستها)

نسخهٔ polling را در انتشار دستی و CI/CD همراه بک‌اند دارای API شمارنده منتشر کنید. در Network مرورگر بررسی کنید که نمای فعال، برای پست‌های قابل‌مشاهده هر ۲۰ ثانیه یک درخواست دسته‌ای می‌فرستد. پس از مخفی‌کردن تب، درخواست دوره‌ای باید متوقف شود و در صورت وجود بازدید تازه، یک ارسال نهایی انجام شود. برای بازیابی فرانت، از نسخه‌ای استفاده کنید که با قرارداد فعال بک‌اند سازگار است.

## انتشار پین گفتگو

پس از انتشار بک‌اند دارای مهاجرت `20261209140000_chat_pins`، فرانت را با `npm ci` و `npm run build` و روند معمول انتشار دستی یا CI/CD منتشر کنید. تنظیم محیطی یا وابستگی تازه‌ای لازم نیست. از منوی ردیف چت دونفره و کانال گزینهٔ **Pin chat** را بزنید و ترتیب و نشان پین را در دو نشست همان حساب بررسی کنید. پس از **Unpin chat**، ردیف باید به ترتیب معمول فهرست برگردد. برای بازگشت، خروجی فرانت قبلی را طبق بخش کنترل نسخه و بازگشت منتشر کنید.

## حذف Seen از کانال‌ها

بعد از انتشار بک‌اند، build معمول فرانت را در استقرار دستی و CI/CD منتشر کنید. در کانال، منوی پست و کنار ساعت آن را با حساب منتشرکننده بررسی کنید. شمارندهٔ بازدید باید نمایش داده شود. برای بازیابی فرانت از فرایند rollback همین راهنما استفاده کنید.

## نقشه چت

در انتشار دستی و CI/CD، وابستگی‌های lockfile را با `npm ci` در frontend نصب و با `npm run build` خروجی dist را منتشر کنید. در CSP سرور یا CDN، دامنهٔ `https://tile.openstreetmap.org` باید مطابق نمونهٔ Nginx در img-src مجاز باشد. تنظیم strict-origin-when-cross-origin برای Referrer-Policy مناسب است. سایت را با HTTPS ارائه کنید و اگر Permissions-Policy تعریف شده، دسترسی geolocation برای self را مجاز کنید.

پس از تغییر تنظیمات Nginx، `sudo nginx -t && sudo systemctl reload nginx` را اجرا کنید. در یک گفت‌وگو، نقشه را با مجوز روشن و سپس مسدود باز کنید. بارگذاری تصویرها، انتخاب نقطه و کارت دریافتی را پس از reload بررسی کنید. اگر کاشی‌ها خالی بودند، خطای CSP یا پاسخ دامنهٔ کاشی را در Network مرورگر بررسی کنید. برای بازیابی انتشار، dist و تنظیمات وب‌سرور نسخهٔ قبلی را بازگردانید و پس از آزمون Nginx آن را reload کنید. پیام‌های موقعیت همچنان به شکل لینک خوانا در تاریخچه باقی می‌مانند. [راهنمای راه‌اندازی و تعویض سرویس](chat-location.md)
