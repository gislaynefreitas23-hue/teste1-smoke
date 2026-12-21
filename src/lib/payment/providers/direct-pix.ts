import type {
  PaymentCreationRequest,
  PaymentCreationResult,
  PaymentProvider,
} from "../types";

export interface DirectPixConfig {
  pixKey: string;
  holderName: string;
  city: string;
}

function formatTlv(id: string, value: string): string {
  const len = value.length.toString().padStart(2, "0");
  return `${id}${len}${value}`;
}

export function sanitizePixField(value: string, maxLength: number): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase()
    .slice(0, maxLength);
}

export function sanitizePixTxId(orderId?: string): string {
  if (!orderId) return "***";
  const cleaned = orderId.replace(/[^A-Za-z0-9]/g, "").slice(0, 25);
  return cleaned.length > 0 ? cleaned : "***";
}

/**
 * Calcula CRC16-CCITT (polinômio 0x1021, valor inicial 0xFFFF) conforme padrão EMVCo / Banco Central do Brasil.
 */
export function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Gera o código oficial Pix Copia e Cola (BR Code estático EMVCo) com o valor exato do pedido.
 */
export function buildPixBrCode(params: {
  pixKey: string;
  holderName: string;
  city: string;
  amount?: number;
  txId?: string;
}): string {
  const cleanKey = params.pixKey.trim();
  const cleanName = sanitizePixField(params.holderName || "PANTANAL SMOKE", 25) || "PANTANAL SMOKE";
  const cleanCity = sanitizePixField(params.city || "CUIABA", 15) || "CUIABA";
  const cleanTxId = sanitizePixTxId(params.txId);

  const merchantAccountInfo =
    formatTlv("00", "br.gov.bcb.pix") + formatTlv("01", cleanKey);

  const parts: string[] = [
    formatTlv("00", "01"),
    formatTlv("26", merchantAccountInfo),
    formatTlv("52", "0000"),
    formatTlv("53", "986"),
  ];

  if (typeof params.amount === "number" && Number.isFinite(params.amount) && params.amount > 0) {
    parts.push(formatTlv("54", params.amount.toFixed(2)));
  }

  parts.push(
    formatTlv("58", "BR"),
    formatTlv("59", cleanName),
    formatTlv("60", cleanCity),
    formatTlv("62", formatTlv("05", cleanTxId))
  );

  const payloadWithoutCrc = `${parts.join("")}6304`;
  const crc = crc16Ccitt(payloadWithoutCrc);
  return `${payloadWithoutCrc}${crc}`;
}

export class DirectPixPaymentProvider implements PaymentProvider {
  readonly name = "Pix Direto (InfinitePay)";
  private config: DirectPixConfig;

  constructor(config: DirectPixConfig) {
    this.config = config;
  }

  async createPayment(req: PaymentCreationRequest): Promise<PaymentCreationResult> {
    const timestamp = Date.now();
    const cleanId = req.orderId.replace(/[^A-Za-z0-9]/g, "").slice(0, 12) || "PIX";
    const pixCode = buildPixBrCode({
      pixKey: this.config.pixKey,
      holderName: this.config.holderName,
      city: this.config.city,
      amount: req.amount,
      txId: req.orderId,
    });

    return {
      paymentId: `pix_direct_${cleanId}_${timestamp}`,
      status: "aguardando_pagamento",
      method: "pix",
      amount: req.amount,
      pixCode,
      pixKey: this.config.pixKey.trim(),
      pixHolderName: this.config.holderName.trim(),
      instructions:
        "Copie o código Pix Copia e Cola (ou a chave Pix abaixo) e conclua o pagamento no aplicativo do seu banco. Depois, envie o comprovante pelo WhatsApp para agilizar a confirmação do pedido.",
      isTestMode: false,
      gatewayName: this.name,
      createdAt: new Date().toISOString(),
    };
  }
}
