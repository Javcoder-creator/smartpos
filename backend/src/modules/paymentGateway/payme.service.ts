import { Sale } from '../../database/models';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isValidUuid = (val: unknown): val is string => typeof val === 'string' && UUID_REGEX.test(val.trim());

interface PaymeTxRecord {
  id: string;
  saleId: string;
  amount: number;
  state: 1 | 2 | -1 | -2;
  create_time: number;
  perform_time: number;
  cancel_time: number;
  reason: number | null;
}

/**
 * Payme Merchant API (JSON-RPC 2.0)
 * Docs: https://developer.help.paycom.uz/metody-merchant-api
 */
export class PaymeService {
  private static transactions = new Map<string, PaymeTxRecord>();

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
    if (amount !== expectedTiyin) {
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
    if (amount !== expectedTiyin) {
      return {
        id,
        error: { code: -31001, message: { uz: 'Noto‘g‘ri summa', ru: 'Неверная сумма' } },
      };
    }

    const existing = this.transactions.get(txId);
    if (existing) {
      if (existing.state === 1) {
        return {
          id,
          result: {
            create_time: existing.create_time,
            transaction: existing.id,
            state: existing.state,
          },
        };
      }
      return {
        id,
        error: { code: -31008, message: { uz: 'Tranzaksiya holati noto‘g‘ri', ru: 'Неверное состояние транзакции' } },
      };
    }

    // Reject if another active (created/performed) Payme transaction already exists for this order
    for (const tx of this.transactions.values()) {
      if (tx.saleId === saleId && (tx.state === 1 || tx.state === 2) && tx.id !== txId) {
        return {
          id,
          error: { code: -31050, message: { uz: 'Buyurtma uchun faol tranzaksiya mavjud', ru: 'Заказ уже обрабатывается' } },
        };
      }
    }

    const now = Date.now();
    this.transactions.set(txId, {
      id: txId,
      saleId,
      amount: Number(amount),
      state: 1,
      create_time: now,
      perform_time: 0,
      cancel_time: 0,
      reason: null,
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
    const existing = this.transactions.get(txId);

    if (existing) {
      if (existing.state === -1 || existing.state === -2) {
        return {
          id,
          error: { code: -31008, message: { uz: 'Bekor qilingan tranzaksiyani tasdiqlab bo‘lmaydi', ru: 'Невозможно выполнить отмененную транзакцию' } },
        };
      }
      if (existing.state === 2) {
        return {
          id,
          result: {
            transaction: existing.id,
            perform_time: existing.perform_time,
            state: 2,
          },
        };
      }
      const performTime = Date.now();
      existing.state = 2;
      existing.perform_time = performTime;
      return {
        id,
        result: {
          transaction: existing.id,
          perform_time: performTime,
          state: 2,
        },
      };
    }

    const performTime = Date.now();
    this.transactions.set(txId, {
      id: txId,
      saleId: '',
      amount: 0,
      state: 2,
      create_time: performTime,
      perform_time: performTime,
      cancel_time: 0,
      reason: null,
    });

    return {
      id,
      result: {
        transaction: txId,
        perform_time: performTime,
        state: 2, // Performed
      },
    };
  }

  private static async cancelTransaction(id: any, params: any) {
    const txId = String(params?.id || '');
    const existing = this.transactions.get(txId);
    const cancelTime = Date.now();
    const reason = params?.reason !== undefined ? Number(params.reason) : 1;

    if (existing) {
      const nextState: -1 | -2 = existing.state === 2 || existing.state === -2 ? -2 : -1;
      existing.state = nextState;
      existing.cancel_time = cancelTime;
      existing.reason = reason;
      return {
        id,
        result: {
          transaction: existing.id,
          cancel_time: cancelTime,
          state: nextState,
        },
      };
    }

    this.transactions.set(txId, {
      id: txId,
      saleId: '',
      amount: 0,
      state: -1,
      create_time: cancelTime,
      perform_time: 0,
      cancel_time: cancelTime,
      reason,
    });

    return {
      id,
      result: {
        transaction: txId,
        cancel_time: cancelTime,
        state: -1, // Cancelled
      },
    };
  }

  private static async checkTransaction(id: any, params: any) {
    const txId = String(params?.id || '');
    const existing = this.transactions.get(txId);

    if (!existing) {
      return {
        id,
        error: { code: -31003, message: { uz: 'Tranzaksiya topilmadi', ru: 'Транзакция не найдена' } },
      };
    }

    return {
      id,
      result: {
        create_time: existing.create_time,
        perform_time: existing.perform_time,
        cancel_time: existing.cancel_time,
        transaction: existing.id,
        state: existing.state,
        reason: existing.reason,
      },
    };
  }
}
