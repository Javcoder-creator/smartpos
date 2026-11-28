import { Sequelize } from 'sequelize';
import { env } from './env';

const isCloudDb =
  env.NODE_ENV === 'production' ||
  env.DATABASE_URL.includes('neon.tech') ||
  env.DATABASE_URL.includes('supabase') ||
  env.DATABASE_URL.includes('sslmode=require');

const sequelize = new Sequelize(env.DATABASE_URL, {
  dialect: 'postgres',
  dialectOptions: isCloudDb
    ? {
        ssl: {
          require: true,
          rejectUnauthorized: false,
        },
      }
    : {},
  logging: process.env.DB_LOGGING === 'true' ? console.log : false,
  pool: {
    max: 25,
    min: 0,
    acquire: 30000,
    idle: 10000,
  },
});

export default sequelize;
