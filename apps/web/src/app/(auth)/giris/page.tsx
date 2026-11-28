import Link from "next/link";
import { demoLogins } from "@/server/demo-accounts";
import { DemoLogins } from "../DemoLogins";
import { LoginForm } from "../forms";

export const metadata = { title: "Giriş" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; sifre?: string; hata?: string; hesap?: string }>;
}) {
  const sp = await searchParams;
  const demo = demoLogins();
  return (
    <>
      <h1 style={{ marginTop: 0, fontSize: 22 }}>Giriş</h1>
      {demo && <DemoLogins {...demo} />}
      {sp.sifre === "ok" && <p className="alert-ok">Şifreniz kaydedildi. Giriş yapabilirsiniz.</p>}
      {sp.hesap === "silindi" && (
        <p className="alert-ok" role="status">
          Hesabınız silindi ve tüm oturumlarınız kapatıldı.
        </p>
      )}
      {sp.hata === "yetki" && (
        <p className="alert-err">Hesabınıza bağlı bir firma veya rol bulunamadı.</p>
      )}
      <LoginForm next={sp.next} />
      <p style={{ fontSize: 14, marginBottom: 0 }}>
        <Link href="/sifremi-unuttum">Şifremi unuttum</Link>
      </p>
    </>
  );
}
