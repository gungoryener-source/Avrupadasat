import { SMTPServer } from "smtp-server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMailer, isUndeliverable, mailProvider } from "./mailer";
import { templates } from "./templates";

let server: SMTPServer;
let port = 0;
const received: { to: string[]; raw: string }[] = [];

beforeAll(async () => {
  server = new SMTPServer({
    authOptional: true,
    disabledCommands: ["STARTTLS"],
    onData(stream, session, cb) {
      let raw = "";
      stream.on("data", (d) => (raw += d.toString()));
      stream.on("end", () => {
        received.push({ to: session.envelope.rcptTo.map((r) => r.address), raw });
        cb();
      });
    },
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  port = (server.server.address() as { port: number }).port;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe("e-posta gönderimi", () => {
  it("SMTP ile gerçek gönderim: konu, alıcı, düz metin ve HTML", async () => {
    const send = createMailer({
      SMTP_URL: `smtp://127.0.0.1:${port}?ignoreTLS=true`,
      MAIL_FROM: "Avrupadasat <test@avrupadasat.test>",
    });
    await send("musteri@firma.com.tr", templates.invite("https://avrupadasat.com/sifre/TOKEN123"));
    expect(received).toHaveLength(1);
    expect(received[0]!.to).toEqual(["musteri@firma.com.tr"]);
    const raw = received[0]!.raw;
    expect(raw).toMatch(/Subject: =\?UTF-8\?/);
    expect(raw).toContain("multipart/alternative");
    expect(raw.replace(/=\r?\n/g, "")).toContain("TOKEN123");
  });

  it("geçersiz alıcıyı reddeder (başlık enjeksiyonu)", async () => {
    const send = createMailer({ SMTP_URL: `smtp://127.0.0.1:${port}?ignoreTLS=true` });
    await expect(
      send("a@b.co\r\nBcc: x@y.z", templates.reset("https://x/sifre/a")),
    ).rejects.toThrow();
  });

  it("üretim + canlı modda SMTP yoksa hata verir (sessiz kayıp yok); mock modda bağlantı üretimde loglanmaz", async () => {
    await expect(
      createMailer({ NODE_ENV: "production", INTEGRATIONS_MODE: "live" })(
        "a@b.co",
        templates.reset("https://x/sifre/a"),
      ),
    ).rejects.toThrow(/sağlayıcısı/);
    const logs: string[] = [];
    await createMailer({ NODE_ENV: "production" }, (s) => logs.push(s))(
      "ali@firma.com.tr",
      templates.reset("https://x/sifre/GIZLI"),
    );
    expect(logs[0]).toContain("a***@firma.com.tr");
    expect(logs[0]).not.toContain("GIZLI");
    const dev: string[] = [];
    await createMailer({ NODE_ENV: "development" }, (s) => dev.push(s))(
      "ali@firma.com.tr",
      templates.reset("https://x/sifre/GIZLI"),
    );
    expect(dev[0]).toContain("| https://x/sifre/GIZLI");
  });

  it("sağlayıcı seçimi: açık MAIL_PROVIDER, yoksa tanımlı anahtar, yoksa mock", () => {
    expect(mailProvider({})).toBe("mock");
    expect(mailProvider({ RESEND_API_KEY: "re_x" })).toBe("resend");
    expect(mailProvider({ POSTMARK_SERVER_TOKEN: "pm" })).toBe("postmark");
    expect(mailProvider({ SMTP_URL: "smtp://x", RESEND_API_KEY: "re_x" })).toBe("smtp");
    expect(mailProvider({ MAIL_PROVIDER: "Postmark", RESEND_API_KEY: "re_x" })).toBe("postmark");
  });

  it("Resend ve Postmark: doğru uç nokta, başlık ve gövde; HTTP hatası yeniden denenir", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const ok = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await createMailer(
      { RESEND_API_KEY: "re_test", MAIL_FROM: "A <a@avrupadasat.com>" },
      () => {},
      ok,
    )("ali@firma.com.tr", templates.reset("https://x/sifre/a"));
    expect(calls[0]!.url).toBe("https://api.resend.com/emails");
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer re_test");
    expect(JSON.parse(calls[0]!.init.body as string)).toMatchObject({ to: ["ali@firma.com.tr"] });
    await createMailer(
      { POSTMARK_SERVER_TOKEN: "pm_test" },
      () => {},
      ok,
    )("ali@firma.com.tr", templates.reset("https://x/sifre/a"));
    expect(calls[1]!.url).toBe("https://api.postmarkapp.com/email");
    expect((calls[1]!.init.headers as Record<string, string>)["X-Postmark-Server-Token"]).toBe(
      "pm_test",
    );
    const bad = (async () =>
      new Response("rate limited", { status: 429 })) as unknown as typeof fetch;
    await expect(
      createMailer(
        { RESEND_API_KEY: "re_test" },
        () => {},
        bad,
      )("ali@firma.com.tr", templates.reset("https://x/sifre/a")),
    ).rejects.toThrow(/Resend 429/);
  });

  it("demo/ayrılmış alan adlarına hiçbir sağlayıcıyla gönderilmez", async () => {
    expect(isUndeliverable("zeynep@yildiztekstil.demo")).toBe(true);
    expect(isUndeliverable("demo-yonetici@avrupadasat.local")).toBe(true);
    expect(isUndeliverable("ali@firma.com.tr")).toBe(false);
    let called = 0;
    const f = (async () => {
      called++;
      return new Response("{}");
    }) as unknown as typeof fetch;
    await createMailer(
      { RESEND_API_KEY: "re_test" },
      () => {},
      f,
    )("zeynep@yildiztekstil.demo", templates.reset("https://x/sifre/a"));
    expect(called).toBe(0);
  });
});
