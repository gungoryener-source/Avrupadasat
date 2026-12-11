import { Logo } from "@avrupadasat/ui";

/** Geçersiz veya süresi dolmuş rapor bağlantısı (404) */
export default function ReportNotFound() {
  return (
    <main className="wrap" style={{ maxWidth: 820, padding: "36px 20px" }}>
      <Logo />
      <div className="card" style={{ marginTop: 24 }}>
        <h1 style={{ marginTop: 0 }}>Rapor bulunamadı</h1>
        <p className="muted">
          Bağlantının süresi dolmuş veya geçersiz olabilir. Yeni bir bağlantı için bize yazın.
        </p>
      </div>
    </main>
  );
}
