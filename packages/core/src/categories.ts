/** Ürün kategorileri — zod içermez; istemci bileşenleri buradan alır (paket küçük kalsın). */
export const productCategories = [
  "tekstil",
  "mobilya",
  "gida",
  "kozmetik",
  "ev-mutfak",
  "elektronik",
  "diger",
] as const;

export type ProductCategory = (typeof productCategories)[number];

/** Kategori adları — tek kaynak (site formu, ürün kartı, raporlar) */
export const CATEGORY_LABEL: Record<ProductCategory, string> = {
  tekstil: "Tekstil ve ev tekstili",
  mobilya: "Mobilya",
  gida: "Gıda",
  kozmetik: "Kozmetik ve kişisel bakım",
  "ev-mutfak": "Ev ve mutfak",
  elektronik: "Elektronik",
  diger: "Diğer",
};
