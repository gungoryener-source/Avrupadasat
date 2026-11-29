/**
 * E-posta gönderimi. Sağlayıcı MAIL_PROVIDER ile seçilir:
 *   smtp     → SMTP_URL (nodemailer)
 *   resend   → RESEND_API_KEY (HTTP API)
 *   postmark → POSTMARK_SERVER_TOKEN (HTTP API)
 *   mock     → konsola yazar, gönderim yok
 * MAIL_PROVIDER boşsa: anahtarı tanımlı olan ilk sağlayıcı, hiçbiri yoksa mock.
 * Üretimde INTEGRATIONS_MODE=live iken sağlayıcı yoksa gönderim HATA verir (olay yeniden denenir) —
 * e-postalar sessizce kaybolmaz. Mock modda bağlantılar yalnız geliştirmede konsola yazılır.
 */
import nodemailer from "nodemailer";
import type { Mail } from "./templates";

export type SendMail = (to: string, mail: Mail) => Promise<void>;
export type MailProvider = "smtp" | "resend" | "postmark" | "mock";

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** Ayrılmış / demo alan adları: gerçek sağlayıcıyla bile gönderilmez (geri dönen e-posta, itibar kaybı) */
export function isUndeliverable(to: string): boolean {
  return /\.(local|demo|test|example|invalid|localhost)$/i.test(to.trim());
}

export function mailProvider(env: NodeJS.ProcessEnv = process.env): MailProvider {
  const p = (env.MAIL_PROVIDER ?? "").trim().toLowerCase();
  if (p === "smtp" || p === "resend" || p === "postmark" || p === "mock") return p;
  if (env.SMTP_URL) return "smtp";
  if (env.RESEND_API_KEY) return "resend";
  if (env.POSTMARK_SERVER_TOKEN) return "postmark";
  return "mock";
}

/** Sağlayıcı yanıtından kısa, sır içermeyen hata metni */
async function httpError(name: string, res: Response): Promise<Error> {
  const body = (await res.text().catch(() => "")).slice(0, 200).replace(/\s+/g, " ");
  return new Error(`${name} ${res.status}${body ? `: ${body}` : ""}`);
}

export function createMailer(
  env: NodeJS.ProcessEnv = process.env,
  log: (s: string) => void = console.info,
  fetchImpl: typeof fetch = fetch,
): SendMail {
  const send = baseMailer(env, log, fetchImpl);
  // Mock zaten göndermez (ve geliştirmede bağlantıyı loglar); filtre yalnız gerçek sağlayıcıda
  if (mailProvider(env) === "mock") return send;
  return async (to, mail) => {
    if (isUndeliverable(to)) {
      log(`[email:atlandı] ${mail.subject} → ayrılmış alan adı`);
      return;
    }
    await send(to, mail);
  };
}

function baseMailer(
  env: NodeJS.ProcessEnv,
  log: (s: string) => void,
  fetchImpl: typeof fetch,
): SendMail {
  const from = env.MAIL_FROM ?? "Avrupadasat <merhaba@avrupadasat.com>";
  const replyTo = env.MAIL_REPLY_TO || undefined;
  const provider = mailProvider(env);
  const guard = (to: string) => {
    if (!EMAIL_RE.test(to)) throw new Error("Geçersiz alıcı");
  };
  const missing =
    (what: string): SendMail =>
    async () => {
      throw new Error(`${what} tanımlı değil`);
    };

  if (provider === "smtp") {
    if (!env.SMTP_URL) return missing("SMTP_URL");
    const transport = nodemailer.createTransport(env.SMTP_URL);
    return async (to, mail) => {
      guard(to);
      await transport.sendMail({
        from,
        to,
        replyTo,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      });
    };
  }

  if (provider === "resend") {
    const key = env.RESEND_API_KEY;
    if (!key) return missing("RESEND_API_KEY");
    return async (to, mail) => {
      guard(to);
      const res = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [to],
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
          ...(replyTo ? { reply_to: replyTo } : {}),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw await httpError("Resend", res);
    };
  }

  if (provider === "postmark") {
    const token = env.POSTMARK_SERVER_TOKEN;
    if (!token) return missing("POSTMARK_SERVER_TOKEN");
    return async (to, mail) => {
      guard(to);
      const res = await fetchImpl("https://api.postmarkapp.com/email", {
        method: "POST",
        headers: {
          "X-Postmark-Server-Token": token,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          From: from,
          To: to,
          Subject: mail.subject,
          TextBody: mail.text,
          HtmlBody: mail.html,
          MessageStream: env.POSTMARK_STREAM ?? "outbound",
          ...(replyTo ? { ReplyTo: replyTo } : {}),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw await httpError("Postmark", res);
    };
  }

  const isProd = env.NODE_ENV === "production";
  if (isProd && env.INTEGRATIONS_MODE === "live" && env.MAIL_PROVIDER !== "mock")
    return missing("E-posta sağlayıcısı (SMTP_URL, RESEND_API_KEY veya POSTMARK_SERVER_TOKEN)");
  return async (to, mail) => {
    const masked = to.replace(/^(.).*(@.*)$/, "$1***$2");
    const link = mail.text.match(/https?:\/\/\S+\/(sifre|teklif)\/\S+/)?.[0];
    // Geliştirmede bağlantı görünür (yerel test için); üretimde ASLA
    log(
      `[mock:email] ${mail.subject} → ${isProd ? masked : to}${!isProd && link ? ` | ${link}` : ""}`,
    );
  };
}
