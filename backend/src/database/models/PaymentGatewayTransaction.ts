import { Model, DataTypes, Sequelize } from 'sequelize';

export interface PaymentGatewayTransactionAttributes {
  id: string;
  provider: 'payme' | 'click';
  providerTxId: string;
  saleId?: string;
  businessId?: string;
  amountTiyin: number;
  state: number;
  createTime: number;
  performTime: number;
  cancelTime: number;
  reason?: number | null;
  rawPayload?: Record<string, any> | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export class PaymentGatewayTransaction
  extends Model<PaymentGatewayTransactionAttributes, Partial<PaymentGatewayTransactionAttributes>>
  implements PaymentGatewayTransactionAttributes
{
  public id!: string;
  public provider!: 'payme' | 'click';
  public providerTxId!: string;
  public saleId?: string;
  public businessId?: string;
  public amountTiyin!: number;
  public state!: number;
  public createTime!: number;
  public performTime!: number;
  public cancelTime!: number;
  public reason?: number | null;
  public rawPayload?: Record<string, any> | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;

  public static initModel(sequelize: Sequelize): typeof PaymentGatewayTransaction {
    PaymentGatewayTransaction.init(
      {
        id: {
          type: DataTypes.UUID,
          defaultValue: DataTypes.UUIDV4,
          primaryKey: true,
        },
        provider: {
          type: DataTypes.ENUM('payme', 'click'),
          allowNull: false,
        },
        providerTxId: {
          type: DataTypes.STRING,
          allowNull: false,
        },
        saleId: {
          type: DataTypes.UUID,
          allowNull: true,
          references: { model: 'sales', key: 'id' },
          onDelete: 'SET NULL',
        },
        businessId: {
          type: DataTypes.UUID,
          allowNull: true,
          references: { model: 'businesses', key: 'id' },
          onDelete: 'SET NULL',
        },
        amountTiyin: {
          type: DataTypes.BIGINT,
          allowNull: false,
          defaultValue: 0,
        },
        state: {
          type: DataTypes.INTEGER,
          allowNull: false,
          defaultValue: 1,
        },
        createTime: {
          type: DataTypes.BIGINT,
          allowNull: false,
        },
        performTime: {
          type: DataTypes.BIGINT,
          allowNull: false,
          defaultValue: 0,
        },
        cancelTime: {
          type: DataTypes.BIGINT,
          allowNull: false,
          defaultValue: 0,
        },
        reason: {
          type: DataTypes.INTEGER,
          allowNull: true,
        },
        rawPayload: {
          type: DataTypes.JSONB,
          allowNull: true,
        },
      },
      {
        sequelize,
        tableName: 'payment_gateway_transactions',
        timestamps: true,
        underscored: true,
        indexes: [
          {
            unique: true,
            fields: ['provider', 'provider_tx_id'],
          },
          {
            fields: ['sale_id'],
          },
        ],
      }
    );
    return PaymentGatewayTransaction;
  }
}
