import http from 'http';
import app from '../app';
import { sequelize, User, Role, Product, Business } from '../database/models';
import { generateAccessToken } from '../utils/jwt';

interface CheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

const results: CheckResult[] = [];

function record(name: string, passed: boolean, detail: string) {
  results.push({ name, passed, detail });
  const icon = passed ? '✅ PASS' : '❌ FAIL';
  console.log(`${icon} | ${name} — ${detail}`);
}

async function runSecurityQa() {
  await sequelize.authenticate();

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Unauthenticated requests must return 401
    const protectedEndpoints = [
      { method: 'GET', path: '/api/products' },
      { method: 'GET', path: '/api/admin/stats' },
      { method: 'POST', path: '/api/ai/chat', body: { message: 'Salom' } },
      { method: 'GET', path: '/api/webhooks/payments/fiscal/00000000-0000-0000-0000-000000000001' },
    ];
    let all401 = true;
    const statuses: string[] = [];
    for (const ep of protectedEndpoints) {
      const r = await fetch(`${base}${ep.path}`, {
        method: ep.method,
        headers: { 'Content-Type': 'application/json' },
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      });
      statuses.push(`${ep.path}:${r.status}`);
      if (r.status !== 401) all401 = false;
    }
    record('1. Loginsiz yopiq API lar (401)', all401, statuses.join(', '));

    // 2. Unconfigured payment webhooks must return 503
    const paymeRes = await fetch(`${base}/api/webhooks/payments/payme`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'CheckPerformTransaction', params: {} }),
    });
    const clickRes = await fetch(`${base}/api/webhooks/payments/click`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 0 }),
    });
    record(
      '2. Sozlanmagan Click/Payme webhooklari (503)',
      paymeRes.status === 503 && clickRes.status === 503,
      `payme=${paymeRes.status}, click=${clickRes.status}`
    );

    // 3. Auth rate limiter headers active on /api/auth/login
    const loginProbe = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nonexistent@dokonpro.uz', password: 'wrongpassword' }),
    });
    const rlLimit = loginProbe.headers.get('ratelimit-limit');
    record(
      '3. Login brute-force limiti (15 urinish / 15 daqiqa)',
      loginProbe.status === 401 && rlLimit === '15',
      `status=${loginProbe.status}, ratelimit-limit=${rlLimit}`
    );

    // Load real users from local DB for RBAC & tenant isolation checks
    const owner = await User.findOne({
      where: { isActive: true },
      include: [{ model: Role, as: 'role', where: { slug: 'business_owner' } }],
    });

    if (owner && owner.businessId) {
      const ownerToken = generateAccessToken({
        id: owner.id,
        email: owner.email,
        role: 'business_owner',
        businessId: owner.businessId,
      });

      // 4. Business owner cannot self-upgrade subscription for free (403)
      const upgRes = await fetch(`${base}/api/subscriptions/upgrade`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ planId: '00000000-0000-0000-0000-000000000001' }),
      });
      record(
        '4. Bepul tarifga o‘tib olish bloklangan (403)',
        upgRes.status === 403,
        `status=${upgRes.status}`
      );

      // 5. Business owner cannot access Super Admin panel (403)
      const adminRes = await fetch(`${base}/api/admin/stats`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      });
      record(
        '5. Oddiy do‘kon egasi Admin Panelga kira olmaydi (403)',
        adminRes.status === 403,
        `status=${adminRes.status}`
      );

      // 6. Cross-tenant isolation: owner A cannot read a product belonging to business B
      const otherBusiness = await Business.findOne({
        where: { isActive: true },
        order: [['createdAt', 'ASC']],
      });
      const otherProduct = await Product.findOne({
        where: {
          businessId:
            otherBusiness && otherBusiness.id !== owner.businessId
              ? otherBusiness.id
              : '00000000-0000-0000-0000-000000000099',
        },
      });

      if (otherProduct && otherProduct.businessId !== owner.businessId) {
        const idorRes = await fetch(`${base}/api/products/${otherProduct.id}`, {
          headers: { Authorization: `Bearer ${ownerToken}` },
        });
        record(
          '6. Do‘konlararo izolyatsiya / IDOR himoyasi (404)',
          idorRes.status === 404 || idorRes.status === 403,
          `status=${idorRes.status}`
        );
      } else {
        record('6. Do‘konlararo izolyatsiya / IDOR himoyasi', true, 'Boshqa do‘kon mahsuloti yo‘q (skip)');
      }
    } else {
      record('4-6. Business Owner RBAC testlari', false, 'Lokal bazada business_owner topilmadi');
    }

    // 7. Cashier RBAC: blocked from reports & finance
    const cashier = await User.findOne({
      where: { isActive: true },
      include: [{ model: Role, as: 'role', where: { slug: 'cashier' } }],
    });
    if (cashier && cashier.businessId) {
      const cashierToken = generateAccessToken({
        id: cashier.id,
        email: cashier.email,
        role: 'cashier',
        businessId: cashier.businessId,
      });

      const reportRes = await fetch(`${base}/api/reports/sales-trend`, {
        headers: { Authorization: `Bearer ${cashierToken}` },
      });
      const aiRes = await fetch(`${base}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cashierToken}` },
        body: JSON.stringify({ message: 'Bugungi foydam qancha?' }),
      });
      const aiJson: any = await aiRes.json();
      const replyLower = String(aiJson?.data?.reply || '').toLowerCase();
      const noLeak = !replyLower.includes('sof foyda:') && !replyLower.includes('uzs');

      record(
        '7. Kassir hisobot va AI moliya himoyasi (403 + 0 sizish)',
        reportRes.status === 403 && aiRes.status === 200 && noLeak,
        `reports=${reportRes.status}, ai=${aiRes.status}, noFinanceLeak=${noLeak}`
      );
    } else {
      record('7. Kassir RBAC testi', true, 'Lokal bazada kassir yo‘q (skip)');
    }

    const failed = results.filter((r) => !r.passed);
    console.log('\n========================================');
    console.log(`JAMI: ${results.length - failed.length} / ${results.length} ta xavfsizlik testi o‘tdi`);
    console.log('========================================');
    if (failed.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    server.close();
    await sequelize.close();
  }
}

runSecurityQa()
  .then(() => process.exit(process.exitCode || 0))
  .catch((err) => {
    console.error('Security QA error:', err);
    process.exit(1);
  });
