import { describe, expect, it } from "vitest";
import { DOC_KIND_GROUPS, DOC_KIND_LABEL, DOCUMENT_KINDS } from "@avrupadasat/core/documents";
import { DocumentKind } from "@avrupadasat/db";

describe("belge türleri tek kaynak", () => {
  it("core listesi Prisma enum'u ile aynı; her türün etiketi ve grubu var", () => {
    expect([...DOCUMENT_KINDS].sort()).toEqual(Object.values(DocumentKind).sort());
    for (const k of DOCUMENT_KINDS) expect(DOC_KIND_LABEL[k]).toBeTruthy();
    expect(DOC_KIND_GROUPS.flatMap((g) => g.kinds).sort()).toEqual([...DOCUMENT_KINDS].sort());
  });
});
