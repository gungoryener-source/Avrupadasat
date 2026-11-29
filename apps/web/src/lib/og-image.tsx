import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { brand } from "@avrupadasat/core/brand.config";
import { OG_SIZE } from "./seo";

export { OG_ALT, OG_SIZE } from "./seo";

/** Uzun metni kelime sınırında kısaltır */
function clip(s: string, max: number) {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 60 ? cut.lastIndexOf(" ") : cut.length).replace(/[,.;:]$/, "")}…`;
}

let fonts: Promise<[Buffer, Buffer]> | null = null;
function loadFonts() {
  // Derleme anında üretilir (statik); çalışma dizini apps/web
  const dir = join(process.cwd(), "assets", "fonts");
  fonts ??= Promise.all([
    readFile(join(dir, "Inter-Regular.otf")),
    readFile(join(dir, "Inter-Bold.otf")),
  ]);
  return fonts;
}

/** Ortak OG görseli: marka, başlık, kısa açıklama. Uzun başlıklar küçülür. */
export async function ogImage(o: { title: string; kicker?: string; subtitle?: string }) {
  const [regular, bold] = await loadFonts();
  const size = o.title.length > 70 ? 54 : o.title.length > 44 ? 64 : 76;
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 72px",
        background: "linear-gradient(135deg, #0b1f4b 0%, #13306e 100%)",
        color: "#fff",
        fontFamily: "Inter",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <div
          style={{
            display: "flex",
            background: "#c8102e",
            borderRadius: 14,
            padding: "10px 14px",
            fontSize: 30,
            fontWeight: 700,
          }}
        >
          {brand.monogram}
        </div>
        <div style={{ display: "flex", fontSize: 40, fontWeight: 700 }}>
          <span>{brand.nameParts[0]}</span>
          <span style={{ color: "#ff5a6e" }}>{brand.nameParts[1]}</span>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
        {o.kicker && (
          <div
            style={{
              display: "flex",
              fontSize: 26,
              color: "#b7c6e8",
              textTransform: "uppercase",
              letterSpacing: 2,
            }}
          >
            {o.kicker}
          </div>
        )}
        <div style={{ display: "flex", fontSize: size, fontWeight: 700, lineHeight: 1.1 }}>
          {o.title}
        </div>
        {o.subtitle && (
          <div style={{ display: "flex", fontSize: 30, color: "#d5def2", lineHeight: 1.35 }}>
            {o.subtitle.length > 140 ? `${o.subtitle.slice(0, 137)}…` : o.subtitle}
          </div>
        )}
      </div>
      <div style={{ display: "flex", fontSize: 24, color: "#b7c6e8" }}>{brand.slogan}</div>
    </div>,
    {
      ...OG_SIZE,
      fonts: [
        { name: "Inter", data: regular, weight: 400, style: "normal" },
        { name: "Inter", data: bold, weight: 700, style: "normal" },
      ],
    },
  );
}
