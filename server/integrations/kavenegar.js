export function isKavenegarConfigured() {
  return Boolean(process.env.KAVENEGAR_API_KEY);
}

export async function sendSms(phone, message) {
  const apiKey = process.env.KAVENEGAR_API_KEY;
  if (!apiKey) return { sent: false, reason: 'not_configured' };
  const body = new URLSearchParams({
    receptor: phone,
    message,
    ...(process.env.KAVENEGAR_SENDER ? { sender: process.env.KAVENEGAR_SENDER } : {})
  });
  const response = await fetch(`https://api.kavenegar.com/v1/${encodeURIComponent(apiKey)}/sms/send.json`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(10000)
  });
  const result = await response.json();
  if (!response.ok || result.return?.status !== 200) {
    throw new Error(`Kavenegar SMS rejected (${result.return?.status ?? response.status})`);
  }
  return { sent: true };
}
