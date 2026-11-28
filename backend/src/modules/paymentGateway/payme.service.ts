import { Op } from 'sequelize';
import { v4 as uuidv4 } from 'uuid';
import { Sale, PaymentGatewayTransaction } from '../../database/models';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isValidUuid = (val: unknown): val is string => typeof val === 'string' && UUID_REGEX.test(val.trim());

/**
 * Payme Merchant API (JSON-RPC 2.0) — PostgreSQL-persisted state machine
 * Docs: https://developer.help.paycom.uz/metody-merchant-api
 */
export class PaymeService {
  /**
   * Main JSON-RPC 2.0 Dispatcher
   */
  static async handleRpc(body: any, _authHeader?: string) {
    const { id, method, params } = body || {};

    switch (method) {
      case 'CheckPerformTransaction':
        return this.checkPerformTransaction(id, params);
      case 'CreateTransaction':
        return this.createTransaction(id, params);
      case 'PerformTransaction':
        return this.performTransaction(id, params);
      case 'CancelTransaction':
        return this.cancelTransaction(id, params);
      case 'CheckTransaction':
        return this.checkTransaction(id, params);
      default:
        return {
          id,
          error: { code: -32601, message: { uz: 'Metod topilmadi', ru: 'Метод не найден' } },
        };
    }
  }

  private static async checkPerformTransaction(id: any, params: any) {
    const { amount, account } = params || {};
    const saleId = account?.order_id || account?.sale_id;

    if (!isValidUuid(saleId)) {
      return {
        id,
        error: { code: -31050, message: { uz: 'Buyurtma ID topilmadi', ru: 'Заказ не найден' } },
      };
    }

    const sale = await Sale.findByPk(saleId);
    if (!sale) {
      return {
        id,
        error: { code: -31050, message: { uz: 'Chek topilmadi', ru: 'Заказ не найден' } },
      };
    }

    // Payme sends amount in tiyin (1 UZS = 100 tiyin)
    const expectedTiyin = Math.round(Number(sale.totalAmount) * 100);
    if (Number(amount) !== expectedTiyin) {
      return {
        id,
        error: { code: -31001, message: { uz: 'Noto‘g‘ri summa', ru: 'Неверная сумма' } },
      };
    }

    return {
      id,
      result: { allow: true },
    };
  }

  private static async createTransaction(id: any, params: any) {
    const { amount, account } = params || {};
    const txId = String(params?.id || '');
    const saleId = account?.order_id || account?.sale_id;

    if (!isValidUuid(saleId)) {
      return {
        id,
        error: { code: -31050, message: { uz: 'Buyurtma ID topilmadi', ru: 'Заказ не найден' } },
      };
    }

    const sale = await Sale.findByPk(saleId);
    if (!sale) {
      return {
        id,
        error: { code: -31050, message: { uz: 'Chek topilmadi', ru: 'Заказ не найден' } },
      };
    }

    const expectedTiyin = Math.round(Number(sale.totalAmount) * 100);
    if (Number(amount) !== expectedTiyin) {
      return {
        id,
        error: { code: -31001, message: { uz: 'Noto‘g‘ri summa', ru: 'Неверная сумма' } },
      };
    }

    // Idempotency check in PostgreSQL
    const existing = await PaymentGatewayTransaction.findOne({
      where: { provider: 'payme', providerTxId: txId },
    });

    if (existing) {
      if (existing.state === 1) {
        return {
          id,
          result: {
            create_time: Number(existing.createTime),
            transaction: existing.providerTxId,
            state: existing.state,
          },
        };
      }
      return {
        id,
        error: { code: -31008, message: { uz: 'Tranzaksiya holati noto‘g‘ri', ru: 'Неверное состояние транзакции' } },
      };
    }

    // Reject if another active (created or performed) Payme transaction already exists for this order
    const conflictingTx = await PaymentGatewayTransaction.findOne({
      where: {
        provider: 'payme',
        saleId,
        state: { [Op.in]: [1, 2] },
        providerTxId: { [Op.ne]: txId },
      },
    });

    if (conflictingTx) {
      return {
        id,
        error: { code: -31050, message: { uz: 'Buyurtma uchun faol tranzaksiya mavjud', ru: 'Заказ уже обрабатывается' } },
      };
    }

    const now = Date.now();
    await PaymentGatewayTransaction.create({
      id: uuidv4(),
      provider: 'payme',
      providerTxId: txId,
      saleId: sale.id,
      businessId: sale.businessId,
      amountTiyin: Number(amount),
      state: 1,
      createTime: now,
      performTime: 0,
      cancelTime: 0,
      reason: null,
      rawPayload: params,
    });

    return {
      id,
      result: {
        create_time: now,
        transaction: txId,
        state: 1, // Created
      },
    };
  }

  private static async performTransaction(id: any, params: any) {
    const txId = String(params?.id || '');
    const existing = await PaymentGatewayTransaction.findOne({
      where: { provider: 'payme', providerTxId: txId },
    });

    if (!existing) {
      return {
        id,
        error: { code: -31003, message: { uz: 'Tranzaksiya topilmadi', ru: 'Транзакция не найдена' } },
      };
    }

    if (existing.state === -1 || existing.state === -2) {
      return {
        id,
        error: {
          code: -31008,
          message: { uz: 'Bekor qilingan tranzaksiyani tasdiqlab bo‘lmaydi', ru: 'Невозможно выполнить отмененную транзакцию' },
        },
      };
    }

    if (existing.state === 2) {
      return {
        id,
        result: {
          transaction: existing.providerTxId,
          perform_time: Number(existing.performTime),
          state: 2,
        },
      };
    }

    const performTime = Date.now();
    await existing.update({ state: 2, performTime });

    return {
      id,
      result: {
        transaction: existing.providerTxId,
        perform_time: performTime,
        state: 2, // Performed
      },
    };
  }

  private static async cancelTransaction(id: any, params: any) {
    const txId = String(params?.id || '');
    const existing = await PaymentGatewayTransaction.findOne({
      where: { provider: 'payme', providerTxId: txId },
    });

    if (!existing) {
      return {
        id,
        error: { code: -31003, message: { uz: 'Tranzaksiya topilmadi', ru: 'Транзакция не найдена' } },
      };
    }

    const cancelTime = Number(existing.cancelTime) || Date.now();
    const reason = params?.reason !== undefined ? Number(params.reason) : existing.reason ?? 1;
    const nextState: -1 | -2 = existing.state === 2 || existing.state === -2 ? -2 : -1;

    await existing.update({
      state: nextState,
      cancelTime,
      reason,
    });

    return {
      id,
      result: {
        transaction: existing.providerTxId,
        cancel_time: cancelTime,
        state: nextState,
      },
    };
  }

  private static async checkTransaction(id: any, params: any) {
    const txId = String(params?.id || '');
    const existing = await PaymentGatewayTransaction.findOne({
      where: { provider: 'payme', providerTxId: txId },
    });

    if (!existing) {
      return {
        id,
        error: { code: -31003, message: { uz: 'Tranzaksiya topilmadi', ru: 'Транзакция не найдена' } },
      };
    }

    return {
      id,
      result: {
        create_time: Number(existing.createTime),
        perform_time: Number(existing.performTime),
        cancel_time: Number(existing.cancelTime),
        transaction: existing.providerTxId,
        state: existing.state,
        reason: existing.reason ?? null,
      },
    };
  }
}
