// Runner · Approval sent — collapse the per-item Telegram results into one success item for Result.
const sent = $input.all().map((i) => i.json);
const failed = sent.filter((s) => s.error || s.ok === false).length;
return [{ json: { ok: true, telegram_sent: sent.length - failed, telegram_failed: failed } }];
