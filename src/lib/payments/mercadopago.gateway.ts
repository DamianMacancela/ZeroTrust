/**
 * MercadoPago Gateway — Implementación del Strategy Pattern para MercadoPago.
 *
 * Requiere variables de entorno:
 *  - MERCADOPAGO_ACCESS_TOKEN
 *  - MERCADOPAGO_WEBHOOK_SECRET
 *  - NEXT_PUBLIC_APP_URL
 */

import { createHmac, timingSafeEqual } from 'crypto';
import type { IPaymentGateway, CheckoutOptions, CheckoutResult, WebhookResult } from './types';

export class MercadoPagoGateway implements IPaymentGateway {
  readonly name = 'MERCADOPAGO';

  private get accessToken(): string {
    const token = process.env.MERCADOPAGO_ACCESS_TOKEN;
    if (!token) throw new Error('MERCADOPAGO_ACCESS_TOKEN no configurado.');
    return token;
  }

  private get webhookSecret(): string {
    const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
    if (!secret) throw new Error('MERCADOPAGO_WEBHOOK_SECRET no configurado.');
    return secret;
  }

  async createCheckoutSession(options: CheckoutOptions): Promise<CheckoutResult> {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://zerotrust-redact.vercel.app';

    const body = {
      items: [
        {
          title:       'ZeroTrust Tech — Licencia Enterprise',
          description: 'Procesamiento ilimitado On-Device con DPA corporativo.',
          quantity:    1,
          currency_id: 'USD',
          unit_price:  299.0,
        },
      ],
      back_urls: {
        success: options.successUrl ?? `${appUrl}/?payment=success`,
        failure: options.cancelUrl  ?? `${appUrl}/?payment=cancelled`,
        pending: `${appUrl}/?payment=pending`,
      },
      auto_return:     'approved',
      external_reference: options.customData?.source ?? 'landing',
      payment_methods: { excluded_payment_types: [{ id: 'ticket' }] },
    };

    const res = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`MercadoPago preference error (${res.status}): ${errText}`);
    }

    const data = await res.json() as { init_point: string };
    return { redirectUrl: data.init_point };
  }

  verifyWebhookSignature(rawBody: string, signature: string): boolean {
    try {
      const expected = createHmac('sha256', this.webhookSecret)
        .update(rawBody)
        .digest('hex');

      const sigBuf = Buffer.from(signature, 'utf8');
      const expBuf = Buffer.from(expected,   'utf8');
      return sigBuf.length === expBuf.length && timingSafeEqual(sigBuf, expBuf);
    } catch {
      return false;
    }
  }

  async handleWebhookEvent(payload: Record<string, unknown>): Promise<WebhookResult> {
    const action = payload.action as string;

    if (action === 'payment.created' || action === 'payment.updated') {
      const data = payload.data as Record<string, string>;
      console.log(JSON.stringify({
        event:   'billing.payment.completed',
        gateway: 'MERCADOPAGO',
        id:      data?.id,
      }));
      return { success: true, eventType: action };
    }

    return { success: true, eventType: action ?? 'unknown' };
  }
}
