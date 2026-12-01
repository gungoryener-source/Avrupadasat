import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@avrupadasat/ui";
import { Submit } from "@/components/Submit";
import { unsubscribe, verifyUnsubscribe } from "@/server/followups";

export const metadata: Metadata = {
  title: "Hatırlatma e-postaları",
  robots: { index: false, follow: false },
};

async function unsubscribeAction(fd: FormData) {
  "use server";
  const token = String(fd.get("token") ?? "");
  const ok = await unsubscribe(token);
  redirect(`/takip-iptal/${encodeURIComponent(token)}?${ok ? "tamam=1" : "hata=1"}`);
}

/**
 * Takip e-postalarından çıkış. Bağlantıyı açmak tek başına çıkış yapmaz (e-posta güvenlik
 * tarayıcıları bağlantıları otomatik açar); kullanıcı düğmeye basar.
 */
export default async function Unsubscribe({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ tamam?: string; hata?: string }>;
}) {
  const { token } = await params;
  const { tamam, hata } = await searchParams;
  const valid = Boolean(verifyUnsubscribe(decodeURIComponent(token)));
  return (
    <main className="wrap" style={{ maxWidth: 620, padding: "36px 20px" }}>
      <Logo />
      <div className="card" style={{ marginTop: 24 }}>
        <h1 style={{ marginTop: 0 }}>Hatırlatma e-postaları</h1>
        {tamam ? (
          <p className="alert-ok">
            Hatırlatma e-postalarından çıktınız. Size artık takip e-postası göndermeyeceğiz.
          </p>
        ) : !valid || hata ? (
          <p className="alert-err">Bağlantı geçersiz. Bize e-postayla yazarak da çıkabilirsiniz.</p>
        ) : (
          <form action={unsubscribeAction} className="form">
            <input type="hidden" name="token" value={decodeURIComponent(token)} />
            <p>Rapor ve teklif hatırlatmalarını artık almak istemiyorsanız onaylayın.</p>
            <Submit>Hatırlatmalardan çık</Submit>
          </form>
        )}
      </div>
    </main>
  );
}
