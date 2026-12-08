/**
 * PaymentGatewayFactory — Selecciona la pasarela de pago activa.
 *
 * El gateway se configura vía la variable de entorno ACTIVE_PAYMENT_GATEWAY.
 * Valores soportados: 'LEMONSQUEEZY' | 'MERCADOPAGO'
 *
 * Si no se configura o el valor no es reconocido, lanza un error claro.
 */

import type { IPaymentGateway, GatewayType } from './types';
import { LemonSqueezyGateway } from './lemonsqueezy.gateway';
import { MercadoPagoGateway }  from './mercadopago.gateway';

export class PaymentGatewayFactory {
  static getActiveType(): GatewayType {
    const gateway = (process.env.ACTIVE_PAYMENT_GATEWAY ?? '').toUpperCase() as GatewayType;

    if (!gateway || gateway === 'DIRECT') return 'DIRECT';

    const supported: GatewayType[] = ['LEMONSQUEEZY', 'MERCADOPAGO'];
    if (!supported.includes(gateway)) {
      throw new Error(
        `Gateway '${gateway}' no soportado. Use: ${supported.join(' | ')} | DIRECT`
      );
    }

    return gateway;
  }

  static create(): IPaymentGateway {
    const type = this.getActiveType();

    switch (type) {
      case 'LEMONSQUEEZY':
        return new LemonSqueezyGateway();
      case 'MERCADOPAGO':
        return new MercadoPagoGateway();
      default:
        throw new Error(
          'No hay gateway configurado (ACTIVE_PAYMENT_GATEWAY no definido o es DIRECT). ' +
          'Configure DIRECT_CHECKOUT_URL para redirección directa.'
        );
    }
  }
}
