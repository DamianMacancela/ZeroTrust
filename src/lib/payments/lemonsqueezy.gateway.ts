/**
 * LemonSqueezy Gateway — Implementación del Strategy Pattern para LemonSqueezy.
 *
 * Requiere variables de entorno:
 *  - LEMONSQUEEZY_API_KEY
 *  - LEMONSQUEEZY_STORE_ID
 *  - LEMONSQUEEZY_VARIANT_ID
 *  - LEMONSQUEEZY_WEBHOOK_SECRET
 */

import { createCheckout, lemonSqueezySetup } from '@lemonsqueezy/lemonsqueezy.js';
import { createHmac, timingSafeEqual } from 'crypto';
import type { IPaymentGateway, CheckoutOptions, CheckoutResult, WebhookResult } from './types';

export class LemonSqueezyGateway implements IPaymentGateway {
  readonly name = 'LEMONSQUEEZY';

  private get apiKey(): string {
    const key = process.env.LEMONSQUEEZY_API_KEY;
    if (!key) throw new Error('LEMONSQUEEZY_API_KEY no configurada.');
    return key;
  }

  private get storeId(): string {
    const id = process.env.LEMONSQUEEZY_STORE_ID;
    if (!id) throw new Error('LEMONSQUEEZY_STORE_ID no configurado.');
    return id;
  }

  private get variantId(): string {
    const id = process.env.LEMONSQUEEZY_VARIANT_ID;
    if (!id) throw new Error('LEMONSQUEEZY_VARIANT_ID no configurado.');
    return id;
  }

  private get webhookSecret(): string {
    const secret = process.env.LEMONSQUEEZY_WEBHOOK_SECRET;
    if (!secret) throw new Error('LEMONSQUEEZY_WEBHOOK_SECRET no configurado.');
    return secret;
  }

  async createCheckoutSession(options: CheckoutOptions): Promise<CheckoutResult> {
    lemonSqueezySetup({ apiKey: this.apiKey });

    const { data, error } = await createCheckout(this.storeId, this.variantId, {
      checkoutOptions: { embed: false, media: false, buttonColor: '#0EA5E9' },
      checkoutData: {
        email:  options.email,
        custom: options.customData ?? {},
      },
    } as Parameters<typeof createCheckout>[2]);

    if (error || !data?.data?.attributes?.url) {
      throw new Error(`LemonSqueezy checkout error: ${JSON.stringify(error)}`);
    }

    return { redirectUrl: data.data.attributes.url };
  }

  verifyWebhookSignature(rawBody: string, signature: string): boolean {
    try {
      const expected = createHmac('sha256', this.webhookSecret)
        .update(rawBody)
        .digest('hex');

      const sigBuf  = Buffer.from(signature, 'utf8');
      const expBuf  = Buffer.from(expected,   'utf8');
      return sigBuf.length === expBuf.length && timingSafeEqual(sigBuf, expBuf);
    } catch {
      return false;
    }
  }

  async handleWebhookEvent(payload: Record<string, unknown>): Promise<WebhookResult> {
    const eventName = (payload.meta as Record<string, string>)?.event_name;

    if (eventName === 'subscription_created' || eventName === 'subscription_updated') {
      // En producción: marcar usuario como Enterprise en Supabase
      console.log(JSON.stringify({ event: 'billing.subscription.activated', gateway: 'LEMONSQUEEZY', eventName }));
      return { success: true, eventType: eventName };
    }

    return { success: true, eventType: eventName ?? 'unknown' };
  }
}
