import { company, companyAddress, isSoleTrader } from "@avrupadasat/core/company.config";
import { facturXml, VAT_NOTE } from "@avrupadasat/core/invoice";
import type { Invoice, Tenant } from "@avrupadasat/db";
import { invoiceAmounts, invoiceBuyer } from "./billing";
import { db } from "./db";
import { invoicePdf } from "./pdf";

/** Adres satırından posta kodu/şehir (e-fatura alanları için en iyi çaba) */
function splitAddress(a: string) {
  const parts = a
    .split(/,\s*|\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  const zc = parts.map((p) => /^(\d{4,5})\s+(.+)$/.exec(p)).find(Boolean);
  const country = /türkiye|turkey/i.test(a) ? "TR" : /österreich|austria/i.test(a) ? "AT" : "DE";
  return { street: parts[0] ?? "", zip: zc?.[1] ?? "", city: zc?.[2] ?? "", country };
}

/** Kesilmiş fatura veya iptal faturası için PDF (+ gömülü XML) ve XML */
export async function invoiceDocument(inv: Invoice & { tenant: Tenant }) {
  if (!inv.number || !inv.issuedAt) throw new Error("Kesilmemiş fatura");
  const c = company();
  const a = invoiceAmounts(inv);
  // Eski faturalarda alıcı anlık görüntüsü yok: firmanın bugünkü bilgisi
  const buyer = invoiceBuyer(inv) ?? {
    name: inv.tenant.legalName ?? inv.tenant.name,
    address: inv.tenant.businessAddress ?? "",
    vatId: inv.tenant.vatId,
  };
  const preceding = inv.correctsId
    ? (await db().invoice.findUnique({ where: { id: inv.correctsId }, select: { number: true } }))
        ?.number
    : null;
  const sellerAddr = companyAddress(c);
  const xml = facturXml({
    kind: inv.kind,
    number: inv.number,
    issuedAt: inv.issuedAt,
    dueAt: inv.dueAt,
    period: inv.period,
    seller: {
      name: c.name || "[Firmenname]",
      street: c.street,
      zip: c.zip,
      city: c.city,
      country: "DE",
      vatId: c.vatId || null,
      iban: c.iban || null,
      bic: c.bic || null,
    },
    buyer: { name: buyer.name, vatId: buyer.vatId, ...splitAddress(buyer.address) },
    vatMode: inv.vatMode,
    vatRatePct: inv.vatRatePct,
    amounts: a,
    precedingNumber: preceding ?? null,
  });
  const pdf = await invoicePdf({
    kind: inv.kind,
    number: inv.number,
    period: inv.period,
    issuedAt: inv.issuedAt,
    dueAt: inv.dueAt,
    seller: {
      name: c.name,
      address: sellerAddr,
      vatId: c.vatId,
      taxNumber: c.taxNumber,
      registerCourt: c.registerCourt,
      registerNumber: c.registerNumber,
      managingDirectors: c.managingDirectors,
      soleTrader: isSoleTrader(c),
      email: c.email,
      iban: c.iban,
      bic: c.bic,
      bank: c.bank,
    },
    buyer,
    ...a,
    vatRatePct: inv.vatRatePct,
    vatNote: VAT_NOTE[inv.vatMode],
    precedingNumber: preceding ?? null,
    facturXml: xml,
  });
  return { pdf, xml };
}
