import { notFound } from "next/navigation";
import { brand } from "@avrupadasat/core/brand.config";
import { SitePage } from "@/components/site/SiteChrome";
import { caseStudies } from "@/content/trust";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta("/basari-hikayeleri", {
  title: "Başarı hikâyeleri",
  description: `${brand.name} ile Almanya'da satışa geçen Türk üreticilerin gerçek ve izinli vaka çalışmaları.`,
});

/** Yalnız gerçek ve izinli vaka çalışması varken yayında; boşken 404 (ince içerik yok) */
export default function CaseStudies() {
  if (caseStudies.length === 0) notFound();
  return (
    <SitePage>
      <div className="wrap page-head">
        <div className="k">Vaka çalışmaları</div>
        <h1>Başarı hikâyeleri</h1>
      </div>
      <div className="wrap" style={{ paddingBottom: 40, display: "grid", gap: 16 }}>
        {caseStudies.map((c) => (
          <article key={c.slug} className="card">
            <div className="k">{c.company}</div>
            <h2 style={{ marginTop: 4 }}>{c.title}</h2>
            <ul>
              {c.results.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <p>{c.story}</p>
          </article>
        ))}
      </div>
    </SitePage>
  );
}
