import { describe, expect, it, afterEach } from "vitest";
import {
  buildPixBrCode,
  crc16Ccitt,
  DirectPixPaymentProvider,
  sanitizePixField,
  sanitizePixTxId,
} from "@/lib/payment/providers/direct-pix";
import { getPaymentProvider } from "@/lib/payment/adapter";
import { TestPaymentProvider } from "@/lib/payment/providers/test-provider";
import { DEFAULT_STORE_SETTINGS } from "@/lib/store-settings";

describe("Pix Direto InfinitePay — Geração BR Code EMVCo & Roteamento", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("calcula CRC16-CCITT (0xFFFF / 0x1021) conforme vetor padrão EMVCo", () => {
    expect(crc16Ccitt("123456789")).toBe("29B1");
  });

  it("possui a chave Pix InfinitePay e titular GISLAYNNE FREITAS QUEIROZ cadastrados por padrão", () => {
    expect(DEFAULT_STORE_SETTINGS.pixKey).toBe("bc3369ab-df08-4bb7-9578-36178bade731");
    expect(DEFAULT_STORE_SETTINGS.pixHolderName).toBe("GISLAYNNE FREITAS QUEIROZ");
    expect(DEFAULT_STORE_SETTINGS.pixCity).toBe("CUIABA");
  });

  it("sanitiza corretamente nome, cidade e txid conforme limites do Banco Central", () => {
    expect(sanitizePixField("GISLAYNNE FREITAS QUEIROZ", 25)).toBe("GISLAYNNE FREITAS QUEIROZ");
    expect(sanitizePixField("Cuiabá", 15)).toBe("CUIABA");
    expect(sanitizePixTxId("PS-2026-ABCD")).toBe("PS2026ABCD");
    expect(sanitizePixTxId("")).toBe("***");
  });

  it("gera payload BR Code EMVCo válido com chave, titular, valor e checksum CRC16 corretos", () => {
    const code = buildPixBrCode({
      pixKey: "bc3369ab-df08-4bb7-9578-36178bade731",
      holderName: "GISLAYNNE FREITAS QUEIROZ",
      city: "CUIABA",
      amount: 160.0,
      txId: "PS-TEST-01",
    });

    expect(code.startsWith("000201")).toBe(true);
    expect(code).toContain("26580014br.gov.bcb.pix0136bc3369ab-df08-4bb7-9578-36178bade731");
    expect(code).toContain("520400005303986");
    expect(code).toContain("5406160.00");
    expect(code).toContain("5802BR");
    expect(code).toContain("5925GISLAYNNE FREITAS QUEIROZ");
    expect(code).toContain("6006CUIABA");
    expect(code).toContain("62120508PSTEST01");

    // Verifica integridade do CRC16 nos últimos 4 dígitos
    const bodyWithTag = code.slice(0, -4);
    const providedCrc = code.slice(-4);
    expect(bodyWithTag.endsWith("6304")).toBe(true);
    expect(providedCrc).toBe(crc16Ccitt(bodyWithTag));
  });

  it("DirectPixPaymentProvider retorna status aguardando_pagamento com chave e titular corretos", async () => {
    const provider = new DirectPixPaymentProvider({
      pixKey: DEFAULT_STORE_SETTINGS.pixKey,
      holderName: DEFAULT_STORE_SETTINGS.pixHolderName,
      city: DEFAULT_STORE_SETTINGS.pixCity,
    });

    const result = await provider.createPayment({
      orderId: "PS-9999-TEST",
      idempotencyKey: "idemp-pix-1",
      amount: 99.9,
      items: [],
      customer: { name: "Cliente Teste", phone: "65999990000" },
      address: {
        cep: "78000-000",
        rua: "Av Historiador Rubens de Mendonça",
        numero: "100",
        bairro: "Centro",
        cidade: "Cuiabá",
        uf: "MT",
      },
      method: "pix",
    });

    expect(result.status).toBe("aguardando_pagamento");
    expect(result.isTestMode).toBe(false);
    expect(result.pixKey).toBe("bc3369ab-df08-4bb7-9578-36178bade731");
    expect(result.pixHolderName).toBe("GISLAYNNE FREITAS QUEIROZ");
    expect(result.pixCode).toContain("bc3369ab-df08-4bb7-9578-36178bade731");
    expect(result.pixCode).toContain("540599.90");
    expect(result.pixCode).toContain("5925GISLAYNNE FREITAS QUEIROZ");
  });

  it("seleciona DirectPixPaymentProvider fora do staging e mantém TestPaymentProvider no staging", () => {
    delete process.env.VITE_APP_ENV;
    delete process.env.APP_ENV;
    delete process.env.MERCADO_PAGO_ACCESS_TOKEN;
    delete process.env.ASAAS_API_KEY;

    const prodProvider = getPaymentProvider("pix");
    expect(prodProvider).toBeInstanceOf(DirectPixPaymentProvider);

    process.env.VITE_APP_ENV = "staging";
    const stagingProvider = getPaymentProvider("pix");
    expect(stagingProvider).toBeInstanceOf(TestPaymentProvider);
  });
});
