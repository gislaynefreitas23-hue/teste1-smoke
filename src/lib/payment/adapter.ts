import type { PaymentMethod, PaymentProvider } from "./types";
import { DeliveryPaymentProvider } from "./providers/delivery-provider";
import { DirectPixPaymentProvider } from "./providers/direct-pix";
import { MercadoPagoProvider } from "./providers/mercadopago";
import { AsaasProvider } from "./providers/asaas";
import { TestPaymentProvider } from "./providers/test-provider";
import { getStoreSettings } from "@/lib/store-settings";

export function getPaymentProvider(method: PaymentMethod): PaymentProvider {
  // Pagamento na entrega possui tratamento próprio dedicado
  if (method === "delivery") {
    return new DeliveryPaymentProvider();
  }

  // No ambiente de homologação (staging), força estritamente o modo de testes sem cobranças reais
  const isStaging =
    (typeof process !== "undefined" &&
      (process.env.VITE_APP_ENV === "staging" || process.env.APP_ENV === "staging")) ||
    (typeof import.meta !== "undefined" &&
      ((import.meta as any).env?.VITE_APP_ENV === "staging" ||
        (import.meta as any).env?.MODE === "staging"));

  if (isStaging) {
    return new TestPaymentProvider();
  }

  // Verifica se Mercado Pago está configurado no ambiente
  const mpToken =
    typeof process !== "undefined" ? process.env.MERCADO_PAGO_ACCESS_TOKEN : undefined;
  if (mpToken && mpToken.trim().length > 0) {
    return new MercadoPagoProvider(mpToken);
  }

  // Verifica se Asaas está configurado no ambiente
  const asaasToken =
    typeof process !== "undefined" ? process.env.ASAAS_API_KEY : undefined;
  if (asaasToken && asaasToken.trim().length > 0) {
    return new AsaasProvider(asaasToken);
  }

  // Pagamento via Pix Direto utilizando a chave cadastrada da loja
  if (method === "pix") {
    const settings = getStoreSettings();
    if (settings.pixKey && settings.pixKey.trim().length > 0) {
      return new DirectPixPaymentProvider({
        pixKey: settings.pixKey,
        holderName: settings.pixHolderName,
        city: settings.pixCity,
      });
    }
  }

  // Fallback seguro: modo de testes / simulador sem cobranças reais
  return new TestPaymentProvider();
}
