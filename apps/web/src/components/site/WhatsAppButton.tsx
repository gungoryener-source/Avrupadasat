"use client";

type W = { dataLayer?: unknown[]; fbq?: (...a: unknown[]) => void };

/** WhatsApp tıklaması dönüşüm olarak ölçülür — yalnız etiketler onayla yüklendiyse (dataLayer/fbq varsa) */
function track(place: string) {
  const w = window as unknown as W;
  w.dataLayer?.push({ event: "whatsapp_click", place });
  w.fbq?.("track", "Contact", { method: "whatsapp" });
}

export function WhatsAppLink({
  href,
  place,
  className,
  children,
}: {
  href: string;
  place: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <a
      className={className}
      href={href}
      target="_blank"
      rel="noopener"
      onClick={() => track(place)}
    >
      {children}
    </a>
  );
}

/** Sağ altta sabit WhatsApp butonu (yalnız tanıtım sitesinde, numara tanımlıysa) */
export function WhatsAppFloat({ href }: { href: string }) {
  return (
    <WhatsAppLink href={href} place="float" className="wa-float">
      <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden fill="currentColor">
        <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.2Z" />
      </svg>
      <span className="sr-only">WhatsApp&apos;tan yazın</span>
    </WhatsAppLink>
  );
}
