/**
 * Demo ortamı bayrağı — tek kaynak. İki adı da kabul eder (geriye uyum):
 *   NEXT_PUBLIC_DEMO_MODE=true  (istemci bileşenlerinde de okunur)
 *   DEMO_ENVIRONMENT=1          (mevcut demo kurulumu)
 * Not: NEXT_PUBLIC_ değişkeni derleme anında gömülür; literal erişim bilinçli.
 */
export function isDemo(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_MODE === "true" || process.env.DEMO_ENVIRONMENT === "1";
}
