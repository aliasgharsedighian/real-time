# قالب پیامک ورود BatGram

همین قالب برای **Chrome در Android** و **AutoFill در Safari روی iPhone** استفاده می‌شود. در نمونهٔ زیر صفحهٔ ورود روی `https://chat.example.com/login` است.

```text
کد ورود BatGram: 012345

@chat.example.com #012345
```

- به‌جای `chat.example.com` نام میزبان دقیق صفحهٔ ورود را بگذارید. اگر کاربر `www` یا زیردامنه‌ای را در مرورگر می‌بیند، همان را بنویسید. در خط آخر `https://`، پورت و مسیر قرار ندهید.
- کد هر دو خط یکسان و شامل شش رقم انگلیسی است. صفر ابتدای کد را حفظ کنید. بین `@host` و `#code` دقیقاً یک فاصلهٔ ASCII قرار دهید و بعد از آن خط یا متن دیگری اضافه نکنید. اگر پنل پیامک امضا یا متن ثابت اضافه می‌کند، آن را پیش از خط آخر قرار دهید.
- وب‌سایت را با HTTPS روی گوشی باز کنید و پس از نمایش خانه‌های کد، پیامک را به همان گوشی بفرستید. در Chrome روی Android درخواست WebOTP را تأیید کنید. در Safari روی iPhone روی پیشنهاد کد بالای صفحه‌کلید بزنید. سپس دکمهٔ **Verify and open chats** را بزنید. با کدی که با صفر شروع می‌شود و با ورود دستی هم آزمایش کنید.
- کد سه دقیقه فرصت دارد و درخواست کد جدید بعد از پایان همین مهلت فعال می‌شود. ارسال فعلاً دستی است و پشتیبانی کد را از صف ادمین برمی‌دارد.

[مستند WebOTP گوگل](https://developer.chrome.com/docs/identity/web-apis/web-otp#format-the-sms-message) · [مستند AutoFill اپل](https://developer.apple.com/documentation/security/enabling-autofill-for-domain-bound-sms-codes)
