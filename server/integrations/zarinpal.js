const configured = () => Boolean(process.env.ZARINPAL_MERCHANT_ID);

function apiBase() {
  return process.env.ZARINPAL_SANDBOX === 'true'
    ? 'https://sandbox.zarinpal.com/pg/v4/payment'
    : 'https://payment.zarinpal.com/pg/v4/payment';
}

function paymentBase() {
  return process.env.ZARINPAL_SANDBOX === 'true'
    ? 'https://sandbox.zarinpal.com/pg/StartPay'
    : 'https://payment.zarinpal.com/pg/StartPay';
}

function toRial(amountToman) {
  const amount = Number(amountToman);
  if (!Number.isSafeInteger(amount) || amount < 1
    || amount > Math.floor(Number.MAX_SAFE_INTEGER / 10)) throw new Error('مبلغ پرداخت معتبر نیست.');
  return amount * 10;
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(`Zarinpal HTTP ${response.status}`);
  return result;
}

export async function createZarinpalPayment({ amountToman, description, mobile, callbackUrl }) {
  if (!configured()) throw new Error('درگاه زرین‌پال پیکربندی نشده است.');
  const result = await postJson(`${apiBase()}/request.json`, {
    merchant_id: process.env.ZARINPAL_MERCHANT_ID,
    amount: toRial(amountToman),
    callback_url: callbackUrl,
    description: String(description).slice(0, 250),
    metadata: mobile ? { mobile } : {}
  });
  const authority = result.data?.authority;
  if (result.data?.code !== 100 || typeof authority !== 'string' || !authority) {
    throw new Error(`Zarinpal payment request rejected (${result.data?.code ?? 'unknown'})`);
  }
  return { authority, paymentUrl: `${paymentBase()}/${encodeURIComponent(authority)}` };
}

export async function verifyZarinpalPayment({ authority, amountToman }) {
  if (!configured()) throw new Error('درگاه زرین‌پال پیکربندی نشده است.');
  const result = await postJson(`${apiBase()}/verify.json`, {
    merchant_id: process.env.ZARINPAL_MERCHANT_ID,
    amount: toRial(amountToman),
    authority
  });
  const code = result.data?.code;
  if (![100, 101].includes(code)) {
    return { verified: false, code };
  }
  return { verified: true, referenceId: String(result.data.ref_id || '') };
}

export { configured as isZarinpalConfigured, toRial };
