import request from 'supertest';
import crypto from 'crypto';
import app from '../app';
import { runSeeds } from '../database/seed';
import { Role, StockMovement, Sale, PaymentGatewayTransaction } from '../database/models';

async function runComplexTests() {
  console.log('🔥 Starting Deep Adversarial, Concurrency, Security & Stress Tests...\n');
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: any) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`, detail !== undefined ? detail : '');
      failed++;
    }
  }

  try {
    // Ensure seed roles & super admin exist
    await runSeeds();
    const superRole = await Role.findOne({ where: { slug: 'super_admin' } });
    const ownerRole = await Role.findOne({ where: { slug: 'business_owner' } });

    // =========================================================================
    // CATEGORY 1: CONCURRENCY & RACE CONDITION STRESS TEST
    // =========================================================================
    console.log('\n[1/7] 🏎️  Concurrency & TOCTOU Race Condition Stress Test...');

    const tenantAEmail = `stress_a_${Date.now()}@smartpos.uz`;
    const regA = await request(app).post('/api/auth/register').send({
      businessName: 'Stress Test A MCHJ',
      firstName: 'Alisher',
      lastName: 'Usmonov',
      email: tenantAEmail,
      phone: `+99890${Math.floor(1000000 + Math.random() * 9000000)}`,
      password: 'Password@123',
    });
    const tokenA = regA.body.data.tokens.accessToken;
    const refreshTokenA = regA.body.data.tokens.refreshToken;
    const bizAId = regA.body.data.business.id;

    const branchARes = await request(app).get('/api/branches').set('Authorization', `Bearer ${tokenA}`);
    const branchA = branchARes.body.data[0];

    const whARes = await request(app).get('/api/warehouses').set('Authorization', `Bearer ${tokenA}`);
    const whA = whARes.body.data[0];

    // Create product with strict allowNegativeStock: false
    const prodARes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Limited Stock iPhone 16',
        sku: `IPH-${Date.now()}`,
        barcode: `47899${Date.now().toString().slice(-8)}`,
        purchasePrice: 10000000,
        sellingPrice: 12000000,
        allowNegativeStock: false,
        trackInventory: true,
        unit: 'dona',
      });
    const prodA = prodARes.body.data;
    const prodABarcode = prodA.barcodes?.[0]?.barcode || prodA.sku;

    // Set initial stock to 4 units
    await request(app)
      .post('/api/inventory/adjust')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        warehouseId: whA.id,
        productId: prodA.id,
        newQuantity: 4,
        reason: 'Concurrency test stock = 4',
      });

    // Fire 10 simultaneous checkouts, each requesting 1 unit (only 4 should succeed)
    const parallelCheckouts = Array.from({ length: 10 }, (_, idx) =>
      request(app)
        .post('/api/sales/checkout')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          branchId: branchA.id,
          warehouseId: whA.id,
          items: [{ productId: prodA.id, quantity: 1 }],
          payments: [{ method: 'cash', amount: 12000000 }],
          notes: `Parallel buyer #${idx + 1}`,
        })
    );

    const raceResults = await Promise.all(parallelCheckouts);
    const raceSuccessCount = raceResults.filter((r) => r.status === 201).length;
    const raceRejectedCount = raceResults.filter((r) => r.status === 400).length;

    assert(
      raceSuccessCount === 4 && raceRejectedCount === 6,
      `1.1 Concurrent 10x checkout for 4 stock -> exact 4 succeed & 6 rejected (got ${raceSuccessCount} ok, ${raceRejectedCount} rejected)`,
      { statuses: raceResults.map((r) => r.status) }
    );

    const balAfterRace = await request(app)
      .get('/api/inventory/balances')
      .set('Authorization', `Bearer ${tokenA}`)
      .query({ warehouseId: whA.id, search: prodA.sku });
    const stockSumAfterRace = Number(
      await StockMovement.sum('quantity', {
        where: { businessId: bizAId, productId: prodA.id, warehouseId: whA.id },
      })
    ) || 0;

    assert(
      Number(balAfterRace.body.data?.[0]?.currentStock) === 0 && stockSumAfterRace === 0,
      `1.2 Final stock strictly 0 without negative oversell (API=${balAfterRace.body.data?.[0]?.currentStock}, DB=${stockSumAfterRace})`
    );

    // Replenish to 5, then attempt single checkout with duplicate lines totaling 6 (3 + 3)
    await request(app)
      .post('/api/inventory/adjust')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        warehouseId: whA.id,
        productId: prodA.id,
        newQuantity: 5,
        reason: 'Duplicate line check stock = 5',
      });

    const dupLineRes = await request(app)
      .post('/api/sales/checkout')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        branchId: branchA.id,
        warehouseId: whA.id,
        items: [
          { productId: prodA.id, quantity: 3 },
          { productId: prodA.id, quantity: 3 },
        ],
        payments: [{ method: 'cash', amount: 72000000 }],
      });

    assert(
      dupLineRes.status === 400,
      '1.3 Single checkout with duplicate lines (3 + 3 > stock 5) rejected with 400',
      { status: dupLineRes.status, body: dupLineRes.body }
    );

    // =========================================================================
    // CATEGORY 2: 7-ROLE RBAC MATRIX, COST-PRICE SECRECY & PRIVILEGE ESCALATION
    // =========================================================================
    console.log('\n[2/7] 🛡️  7-Role RBAC Matrix, Cost-Price Secrecy & Privilege Escalation...');

    const superLogin = await request(app).post('/api/auth/login').send({
      email: 'super@smartpos.uz',
      password: 'Admin@123',
    });
    const superToken = superLogin.body.data?.tokens?.accessToken;
    assert(Boolean(superToken), '2.1 Super Admin login succeeded');

    const rolesRes = await request(app)
      .get('/api/employees/roles')
      .set('Authorization', `Bearer ${tokenA}`);
    const roleBySlug: Record<string, string> = {};
    (rolesRes.body.data || []).forEach((r: any) => {
      roleBySlug[r.slug] = r.id;
    });

    // Strict START plan quota enforcement check before upgrading Tenant A to PRO
    const quotaBranchRes = await request(app)
      .post('/api/branches')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Blocked 2nd Branch' });
    const quotaWhRes = await request(app)
      .post('/api/warehouses')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Blocked 2nd Warehouse', branchId: branchA.id });

    assert(
      quotaBranchRes.status === 403 && quotaWhRes.status === 403,
      '2.1b START plan strictly blocks exceeding maxBranches (1) and maxWarehouses (1) with 403',
      { quotaBranch: quotaBranchRes.status, quotaWh: quotaWhRes.status }
    );

    // Upgrade Tenant A to PRO plan so we can create all 5 role employees
    const plansListA = await request(app).get('/api/subscriptions/plans').set('Authorization', `Bearer ${tokenA}`);
    const proPlanA = (plansListA.body.data || []).find((p: any) => p.slug === 'pro');
    if (proPlanA) {
      await request(app)
        .post('/api/subscriptions/upgrade')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ planId: proPlanA.id, billingCycle: 'monthly' });
    }

    const ts = Date.now();
    const empSpecs = [
      { slug: 'administrator', first: 'Admin', last: 'Bek', email: `adm_${ts}@smartpos.uz` },
      { slug: 'manager', first: 'Menejer', last: 'Jon', email: `mgr_${ts}@smartpos.uz` },
      { slug: 'cashier', first: 'Kassir', last: 'Olim', email: `csh_${ts}@smartpos.uz` },
      { slug: 'warehouse_manager', first: 'Ombor', last: 'Vali', email: `whm_${ts}@smartpos.uz` },
      { slug: 'accountant', first: 'Buxgalter', last: 'Zilola', email: `acc_${ts}@smartpos.uz` },
    ];

    const tokensByRole: Record<string, string> = {};
    const idsByRole: Record<string, string> = {};
    for (const spec of empSpecs) {
      const cRes = await request(app)
        .post('/api/employees')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          firstName: spec.first,
          lastName: spec.last,
          email: spec.email,
          roleId: roleBySlug[spec.slug],
          branchId: branchA.id,
          password: 'Password@123',
        });
      idsByRole[spec.slug] = cRes.body.data?.id;
      const lRes = await request(app).post('/api/auth/login').send({
        email: spec.email,
        password: 'Password@123',
      });
      tokensByRole[spec.slug] = lRes.body.data?.tokens?.accessToken;
    }

    // Create sample expense for accountant/cashier check
    await request(app)
      .post('/api/finance/expenses')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ categoryName: 'Kommunal', amount: 150000, paymentMethod: 'cash' });

    // Administrator & Manager positive RBAC checks
    const admProdRes = await request(app)
      .get('/api/products')
      .set('Authorization', `Bearer ${tokensByRole.administrator}`);
    const mgrProdRes = await request(app)
      .get('/api/products')
      .set('Authorization', `Bearer ${tokensByRole.manager}`);
    const admRepRes = await request(app)
      .get('/api/reports/sales-trend')
      .set('Authorization', `Bearer ${tokensByRole.administrator}`);
    const mgrRepRes = await request(app)
      .get('/api/reports/sales-trend')
      .set('Authorization', `Bearer ${tokensByRole.manager}`);

    assert(
      admProdRes.status === 200 && mgrProdRes.status === 200 && admRepRes.status === 200 && mgrRepRes.status === 200,
      '2.2 Administrator & Manager permitted to read products & reports (200)',
      { admProd: admProdRes.status, mgrProd: mgrProdRes.status, admRep: admRepRes.status, mgrRep: mgrRepRes.status }
    );

    // Cashier forbidden routes (9 routes)
    const cashierToken = tokensByRole.cashier;
    const cashierBlocked = await Promise.all([
      request(app).get('/api/finance/summary').set('Authorization', `Bearer ${cashierToken}`),
      request(app)
        .post('/api/finance/expenses')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({ categoryName: 'X', amount: 1000 }),
      request(app).get('/api/reports/inventory-valuation').set('Authorization', `Bearer ${cashierToken}`),
      request(app).get('/api/employees').set('Authorization', `Bearer ${cashierToken}`),
      request(app)
        .post('/api/employees')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({ firstName: 'Evil', email: `e_${ts}@test.uz`, roleId: roleBySlug.cashier }),
      request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({ name: 'X', sellingPrice: 1000 }),
      request(app)
        .post('/api/inventory/adjust')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({ productId: prodA.id, warehouseId: whA.id, newQuantity: 999 }),
      request(app)
        .post('/api/purchases')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({}),
      request(app)
        .post('/api/subscriptions/upgrade')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({}),
    ]);

    assert(
      cashierBlocked.every((r) => r.status === 403),
      '2.3 Cashier blocked (403) across finance, reports, employees, products create, inventory adjust, purchases, subscriptions',
      cashierBlocked.map((r) => r.status)
    );

    // Cost-price redaction check for Cashier vs Owner/Admin
    const cashProdList = await request(app).get('/api/products').set('Authorization', `Bearer ${cashierToken}`);
    const cashProdById = await request(app).get(`/api/products/${prodA.id}`).set('Authorization', `Bearer ${cashierToken}`);
    const cashProdByBarcode = await request(app)
      .get(`/api/products/barcode/${prodABarcode}`)
      .set('Authorization', `Bearer ${cashierToken}`);

    assert(
      cashProdList.status === 200 &&
        cashProdList.body.data?.[0]?.purchasePrice === undefined &&
        cashProdById.body.data?.purchasePrice === undefined &&
        cashProdByBarcode.body.data?.purchasePrice === undefined &&
        Number(admProdRes.body.data?.[0]?.purchasePrice) === 10000000,
      '2.4 Cost price (purchasePrice) redacted from Cashier responses while visible to Owner/Admin',
      {
        listCost: cashProdList.body.data?.[0]?.purchasePrice,
        byIdCost: cashProdById.body.data?.purchasePrice,
        barcodeCost: cashProdByBarcode.body.data?.purchasePrice,
      }
    );

    // Privilege Escalation Checks
    const escSuperRes = await request(app)
      .post('/api/employees')
      .set('Authorization', `Bearer ${tokensByRole.administrator}`)
      .send({
        firstName: 'Rogue',
        lastName: 'Super',
        email: `rogue_sa_${ts}@smartpos.uz`,
        roleId: superRole!.id,
      });
    const escOwnerRes = await request(app)
      .post('/api/employees')
      .set('Authorization', `Bearer ${tokensByRole.administrator}`)
      .send({
        firstName: 'Rogue',
        lastName: 'Owner',
        email: `rogue_bo_${ts}@smartpos.uz`,
        roleId: ownerRole!.id,
      });
    const delOwnerRes = await request(app)
      .delete(`/api/employees/${regA.body.data.user.id}`)
      .set('Authorization', `Bearer ${tokensByRole.administrator}`);

    assert(
      escSuperRes.status === 403 && escOwnerRes.status === 403 && delOwnerRes.status === 403,
      '2.5 Privilege escalation prevented (Administrator cannot assign super_admin/business_owner or delete Owner)',
      { escSuper: escSuperRes.status, escOwner: escOwnerRes.status, delOwner: delOwnerRes.status }
    );

    // Warehouse Manager & Accountant RBAC boundaries
    const whCheckoutRes = await request(app)
      .post('/api/sales/checkout')
      .set('Authorization', `Bearer ${tokensByRole.warehouse_manager}`)
      .send({ branchId: branchA.id, items: [{ productId: prodA.id, quantity: 1 }], payments: [] });
    const whFinRes = await request(app)
      .get('/api/finance/summary')
      .set('Authorization', `Bearer ${tokensByRole.warehouse_manager}`);
    const whBalRes = await request(app)
      .get('/api/inventory/balances')
      .set('Authorization', `Bearer ${tokensByRole.warehouse_manager}`);

    assert(
      whCheckoutRes.status === 403 && whFinRes.status === 403 && whBalRes.status === 200,
      '2.6 Warehouse Manager blocked on POS checkout/finance (403) & allowed on inventory balances (200)',
      { checkout: whCheckoutRes.status, fin: whFinRes.status, bal: whBalRes.status }
    );

    const accFinRes = await request(app)
      .get('/api/finance/summary')
      .set('Authorization', `Bearer ${tokensByRole.accountant}`);
    const accValRes = await request(app)
      .get('/api/reports/inventory-valuation')
      .set('Authorization', `Bearer ${tokensByRole.accountant}`);
    const accProdCreateRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${tokensByRole.accountant}`)
      .send({ name: 'AccProd', sellingPrice: 1000 });
    const accInvAdjRes = await request(app)
      .post('/api/inventory/adjust')
      .set('Authorization', `Bearer ${tokensByRole.accountant}`)
      .send({ productId: prodA.id, warehouseId: whA.id, newQuantity: 10 });

    assert(
      accFinRes.status === 200 && accValRes.status === 200 && accProdCreateRes.status === 403 && accInvAdjRes.status === 403,
      '2.7 Accountant allowed on finance/reports (200) & blocked on product/inventory mutation (403)',
      { fin: accFinRes.status, val: accValRes.status, prod: accProdCreateRes.status, inv: accInvAdjRes.status }
    );

    // =========================================================================
    // CATEGORY 3: CROSS-TENANT IDOR & FOREIGN-KEY INJECTION DEFENSE
    // =========================================================================
    console.log('\n[3/7] 🔒 Cross-Tenant IDOR & Foreign-Key Injection Defense...');

    const regB = await request(app).post('/api/auth/register').send({
      businessName: 'Stress Test B MCHJ',
      firstName: 'Sherzod',
      lastName: 'Karimov',
      email: `stress_b_${ts}@smartpos.uz`,
      phone: `+99891${Math.floor(1000000 + Math.random() * 9000000)}`,
      password: 'Password@123',
    });
    const tokenB = regB.body.data.tokens.accessToken;
    const bizBId = regB.body.data.business.id;

    const branchB = (await request(app).get('/api/branches').set('Authorization', `Bearer ${tokenB}`)).body.data[0];
    const whB = (await request(app).get('/api/warehouses').set('Authorization', `Bearer ${tokenB}`)).body.data[0];
    const custB = (
      await request(app)
        .post('/api/customers')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ firstName: 'TenantB Cust', phone: `+99899${Math.floor(1000000 + Math.random() * 9000000)}` })
    ).body.data;
    const prodB = (
      await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ name: 'TenantB Item', sellingPrice: 50000, purchasePrice: 30000, allowNegativeStock: true })
    ).body.data;
    const expB = (
      await request(app)
        .post('/api/finance/expenses')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ categoryName: 'Reklama', amount: 500000 })
    ).body.data;
    const saleB = (
      await request(app)
        .post('/api/sales/checkout')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          branchId: branchB.id,
          warehouseId: whB.id,
          items: [{ productId: prodB.id, quantity: 1 }],
          payments: [{ method: 'cash', amount: 50000 }],
        })
    ).body.data;

    // Tenant A cross-tenant FK injection attacks
    const fkBranch = await request(app)
      .post('/api/sales/checkout')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        branchId: branchB.id,
        items: [{ productId: prodA.id, quantity: 1 }],
        payments: [{ method: 'cash', amount: 12000000 }],
      });
    const fkWh = await request(app)
      .post('/api/sales/checkout')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        branchId: branchA.id,
        warehouseId: whB.id,
        items: [{ productId: prodA.id, quantity: 1 }],
        payments: [{ method: 'cash', amount: 12000000 }],
      });
    const fkCust = await request(app)
      .post('/api/sales/checkout')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        branchId: branchA.id,
        warehouseId: whA.id,
        customerId: custB.id,
        items: [{ productId: prodA.id, quantity: 1 }],
        payments: [{ method: 'cash', amount: 1000 }],
      });
    const fkTransfer = await request(app)
      .post('/api/inventory/transfer')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ productId: prodA.id, fromWarehouseId: whA.id, toWarehouseId: whB.id, quantity: 1 });
    const idorGetSale = await request(app)
      .get(`/api/sales/${saleB.id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    const idorReturnSale = await request(app)
      .post(`/api/sales/${saleB.id}/return`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ items: [{ itemId: saleB.items?.[0]?.id, quantity: 1 }] });
    const idorDelExp = await request(app)
      .delete(`/api/finance/expenses/${expB.id}`)
      .set('Authorization', `Bearer ${tokenA}`);

    assert(
      [fkBranch.status, fkWh.status, fkCust.status, fkTransfer.status, idorGetSale.status, idorReturnSale.status, idorDelExp.status].every(
        (s) => s === 400 || s === 403 || s === 404
      ),
      '3.1 All 7 cross-tenant IDOR & FK injection attempts strictly rejected',
      {
        fkBranch: fkBranch.status,
        fkWh: fkWh.status,
        fkCust: fkCust.status,
        fkTransfer: fkTransfer.status,
        idorGetSale: idorGetSale.status,
        idorReturnSale: idorReturnSale.status,
        idorDelExp: idorDelExp.status,
      }
    );

    // =========================================================================
    // CATEGORY 4: FINANCIAL MANIPULATION, DOUBLE-RETURN & CASH DRAWER MATH
    // =========================================================================
    console.log('\n[4/7] 💰 Financial Manipulation, Double-Return & Cash Drawer Math...');

    // Invalid checkout inputs
    const negPay = await request(app)
      .post('/api/sales/checkout')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        branchId: branchA.id,
        warehouseId: whA.id,
        items: [{ productId: prodA.id, quantity: 1 }],
        payments: [{ method: 'cash', amount: -50000 }],
      });
    const negDisc = await request(app)
      .post('/api/sales/checkout')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        branchId: branchA.id,
        warehouseId: whA.id,
        discountAmount: -5000,
        items: [{ productId: prodA.id, quantity: 1 }],
        payments: [{ method: 'cash', amount: 12000000 }],
      });
    const overPct = await request(app)
      .post('/api/sales/checkout')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        branchId: branchA.id,
        warehouseId: whA.id,
        discountPercent: 150,
        items: [{ productId: prodA.id, quantity: 1 }],
        payments: [{ method: 'cash', amount: 0 }],
      });
    const negQty = await request(app)
      .post('/api/sales/checkout')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        branchId: branchA.id,
        warehouseId: whA.id,
        items: [{ productId: prodA.id, quantity: -2 }],
        payments: [{ method: 'cash', amount: 0 }],
      });
    const cashierUnderprice = await request(app)
      .post('/api/sales/checkout')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        branchId: branchA.id,
        warehouseId: whA.id,
        items: [{ productId: prodA.id, quantity: 1, unitPrice: 100 }],
        payments: [{ method: 'cash', amount: 100 }],
      });
    const cashierOverDiscount = await request(app)
      .post('/api/sales/checkout')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        branchId: branchA.id,
        warehouseId: whA.id,
        discountPercent: 50,
        items: [{ productId: prodA.id, quantity: 1 }],
        payments: [{ method: 'cash', amount: 6000000 }],
      });

    assert(
      negPay.status === 400 &&
        negDisc.status === 400 &&
        overPct.status === 400 &&
        negQty.status === 400 &&
        (cashierUnderprice.status === 403 || cashierUnderprice.status === 400) &&
        (cashierOverDiscount.status === 403 || cashierOverDiscount.status === 400),
      '4.1 Financial input manipulation blocked (negative payment/discount/qty, >100% discount, cashier underprice/excess discount)',
      {
        negPay: negPay.status,
        negDisc: negDisc.status,
        overPct: overPct.status,
        negQty: negQty.status,
        cashierUnderprice: cashierUnderprice.status,
        cashierOverDiscount: cashierOverDiscount.status,
      }
    );

    // Fresh Tenant F for isolated Cash Drawer & Partial/Double Return verification
    const regF = await request(app).post('/api/auth/register').send({
      businessName: 'Exact Math Finance MCHJ',
      firstName: 'Kamol',
      lastName: 'Tursunov',
      email: `math_f_${ts}@smartpos.uz`,
      phone: `+99893${Math.floor(1000000 + Math.random() * 9000000)}`,
      password: 'Password@123',
    });
    const tokenF = regF.body.data.tokens.accessToken;
    const branchF = (await request(app).get('/api/branches').set('Authorization', `Bearer ${tokenF}`)).body.data[0];
    const whF = (await request(app).get('/api/warehouses').set('Authorization', `Bearer ${tokenF}`)).body.data[0];

    const prodF = (
      await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenF}`)
        .send({
          name: 'Qahva Arabica 250g',
          sellingPrice: 15000,
          purchasePrice: 9000,
          allowNegativeStock: false,
          unit: 'dona',
        })
    ).body.data;

    await request(app)
      .post('/api/inventory/adjust')
      .set('Authorization', `Bearer ${tokenF}`)
      .send({ warehouseId: whF.id, productId: prodF.id, newQuantity: 20, reason: 'Math test stock' });

    const shiftF = (
      await request(app)
        .post('/api/shifts/open')
        .set('Authorization', `Bearer ${tokenF}`)
        .send({ branchId: branchF.id, openingBalance: 100000 })
    ).body.data;

    // Sale 1: 2 units (30,000 UZS), customer gives 50,000 cash -> 20,000 change
    const saleF1 = (
      await request(app)
        .post('/api/sales/checkout')
        .set('Authorization', `Bearer ${tokenF}`)
        .send({
          branchId: branchF.id,
          warehouseId: whF.id,
          shiftId: shiftF.id,
          items: [{ productId: prodF.id, quantity: 2 }],
          payments: [{ method: 'cash', amount: 50000 }],
        })
    ).body.data;

    // Sale 2: Split payment 2 units (30,000 UZS): 10,000 cash + 20,000 card
    await request(app)
      .post('/api/sales/checkout')
      .set('Authorization', `Bearer ${tokenF}`)
      .send({
        branchId: branchF.id,
        warehouseId: whF.id,
        shiftId: shiftF.id,
        items: [{ productId: prodF.id, quantity: 2 }],
        payments: [
          { method: 'cash', amount: 10000 },
          { method: 'card', amount: 20000 },
        ],
      });

    // Return 1 of 2 units on Sale 1 (15,000 UZS refund)
    const ret1 = await request(app)
      .post(`/api/sales/${saleF1.id}/return`)
      .set('Authorization', `Bearer ${tokenF}`)
      .send({ items: [{ itemId: saleF1.items[0].id, quantity: 1 }], reason: 'Partial return #1' });

    // Check Exact Cash Drawer & Finance cashReceived BEFORE returning 2nd unit:
    // Drawer = 100,000 (float) + 30,000 (net cash from Sale 1) + 10,000 (cash from Sale 2) - 15,000 (return 1) = 125,000
    // Finance cashReceived = 30,000 (Sale 1 net cash) + 10,000 (Sale 2 cash) = 40,000 (NOT 60,000)
    const shiftSumRes = await request(app)
      .get(`/api/shifts/${shiftF.id}/summary`)
      .set('Authorization', `Bearer ${tokenF}`);
    const finSumRes = await request(app)
      .get('/api/finance/summary')
      .set('Authorization', `Bearer ${tokenF}`);

    assert(
      Number(shiftSumRes.body.data?.summary?.expectedCashInDrawer) === 125000 &&
        Number(finSumRes.body.data?.cashReceived) === 40000,
      `4.2 Exact cash drawer & finance net-cash math after change & partial return (drawer=${shiftSumRes.body.data?.summary?.expectedCashInDrawer}, finCash=${finSumRes.body.data?.cashReceived})`
    );

    // Return remaining 1 unit -> 200 OK; then attempt 3rd return -> 400 Rejected!
    const ret2 = await request(app)
      .post(`/api/sales/${saleF1.id}/return`)
      .set('Authorization', `Bearer ${tokenF}`)
      .send({ items: [{ itemId: saleF1.items[0].id, quantity: 1 }], reason: 'Partial return #2' });
    const ret3 = await request(app)
      .post(`/api/sales/${saleF1.id}/return`)
      .set('Authorization', `Bearer ${tokenF}`)
      .send({ items: [{ itemId: saleF1.items[0].id, quantity: 1 }], reason: 'Double return exploit' });

    const balF = await request(app)
      .get('/api/inventory/balances')
      .set('Authorization', `Bearer ${tokenF}`)
      .query({ warehouseId: whF.id, search: prodF.sku });

    assert(
      ret1.status === 200 &&
        ret2.status === 200 &&
        ret3.status === 400 &&
        Number(balF.body.data?.[0]?.currentStock) === 18,
      '4.3 Partial returns allowed up to sold qty (1+1=2) and 3rd over-return rejected with 400 (stock=18)',
      { ret1: ret1.status, ret2: ret2.status, ret3: ret3.status, stock: balF.body.data?.[0]?.currentStock }
    );

    // =========================================================================
    // CATEGORY 5: INSTANT TOKEN REVOCATION & SUSPENSION / DEACTIVATION CUTOFF
    // =========================================================================
    console.log('\n[5/7] 🔑 Instant Token Revocation on Suspension & Deactivation...');

    const refRes1 = await request(app).post('/api/auth/refresh-token').send({ refreshToken: refreshTokenA });
    const refReplayRes = await request(app).post('/api/auth/refresh-token').send({ refreshToken: refreshTokenA });
    assert(
      refRes1.status === 200 && refReplayRes.status === 401,
      '5.1 Refresh token rotation invalidates previous refresh token on replay (401)',
      { first: refRes1.status, replay: refReplayRes.status }
    );

    // Super Admin suspends Tenant B -> existing accessTokenB must fail immediately with 403
    await request(app)
      .put(`/api/admin/businesses/${bizBId}/status`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ isActive: false });
    const suspendedCall = await request(app).get('/api/products').set('Authorization', `Bearer ${tokenB}`);

    await request(app)
      .put(`/api/admin/businesses/${bizBId}/status`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ isActive: true });
    const reactivatedCall = await request(app).get('/api/products').set('Authorization', `Bearer ${tokenB}`);

    assert(
      suspendedCall.status === 403 && reactivatedCall.status === 200,
      '5.2 Suspended tenant JWT immediately blocked (403) and restored (200) on re-activation',
      { suspended: suspendedCall.status, reactivated: reactivatedCall.status }
    );

    // Deactivate cashier employee -> existing cashierToken must fail immediately with 403
    await request(app)
      .delete(`/api/employees/${idsByRole.cashier}`)
      .set('Authorization', `Bearer ${tokenA}`);
    const deactivatedEmpCall = await request(app)
      .get('/api/products')
      .set('Authorization', `Bearer ${cashierToken}`);

    assert(
      deactivatedEmpCall.status === 403,
      '5.3 Deactivated employee JWT immediately blocked with 403 Forbidden',
      { status: deactivatedEmpCall.status }
    );

    // =========================================================================
    // CATEGORY 6: SQLI, INVALID UUID FUZZING & PAYME/CLICK STATE MACHINE
    // =========================================================================
    console.log('\n[6/7] 💉 SQLi, Malformed UUID Fuzzing & Payment Gateway State Machine...');

    const sqliPayload = "' OR 1=1; DROP TABLE products; --";
    const sqliProd = await request(app)
      .get('/api/products')
      .set('Authorization', `Bearer ${tokenA}`)
      .query({ search: sqliPayload });
    const sqliCust = await request(app)
      .get('/api/customers')
      .set('Authorization', `Bearer ${tokenA}`)
      .query({ search: sqliPayload });
    const sqliSale = await request(app)
      .get('/api/sales')
      .set('Authorization', `Bearer ${tokenA}`)
      .query({ search: sqliPayload });
    const afterSqliCheck = await request(app).get('/api/products').set('Authorization', `Bearer ${tokenA}`);

    assert(
      sqliProd.status === 200 && sqliCust.status === 200 && sqliSale.status === 200 && afterSqliCheck.body.data?.length >= 1,
      '6.1 SQL Injection payloads safely parameterized; products table intact'
    );

    const badUuidProd = await request(app).get('/api/products/not-a-uuid').set('Authorization', `Bearer ${tokenA}`);
    const badUuidSale = await request(app).get('/api/sales/invalid-id-123').set('Authorization', `Bearer ${tokenA}`);
    assert(
      badUuidProd.status === 400 && badUuidSale.status === 400,
      '6.2 Malformed UUID params gracefully rejected with 400 (not 500)',
      { badUuidProd: badUuidProd.status, badUuidSale: badUuidSale.status }
    );

    // Payme non-UUID order_id should return JSON-RPC -31050 (not 500)
    const paymeBadUuid = await request(app).post('/api/webhooks/payments/payme').send({
      id: 101,
      method: 'CheckPerformTransaction',
      params: { amount: 1000000, account: { order_id: 'order_test_999' } },
    });
    assert(
      paymeBadUuid.status === 200 && paymeBadUuid.body.error?.code === -31050,
      '6.3 Payme non-UUID order_id returns standard JSON-RPC error -31050',
      { status: paymeBadUuid.status, body: paymeBadUuid.body }
    );

    // Payme idempotency + Cancel -> Perform rejection (-31008)
    const paymeTxSale = await Sale.create({
      businessId: bizAId,
      branchId: branchA.id,
      userId: regA.body.data.user.id,
      saleNumber: `PAYME-${ts}`,
      status: 'completed',
      subtotal: 50000,
      taxAmount: 0,
      discountAmount: 0,
      totalAmount: 50000,
      paidAmount: 50000,
      changeAmount: 0,
      debtAmount: 0,
    });
    const pTxId = `pm_tx_${ts}`;
    const pCreate1 = await request(app).post('/api/webhooks/payments/payme').send({
      id: 102,
      method: 'CreateTransaction',
      params: { id: pTxId, time: Date.now(), amount: 5000000, account: { order_id: paymeTxSale.id } },
    });
    const pCreate2 = await request(app).post('/api/webhooks/payments/payme').send({
      id: 103,
      method: 'CreateTransaction',
      params: { id: pTxId, time: Date.now(), amount: 5000000, account: { order_id: paymeTxSale.id } },
    });
    const pCancel = await request(app).post('/api/webhooks/payments/payme').send({
      id: 104,
      method: 'CancelTransaction',
      params: { id: pTxId, reason: 3 },
    });
    const pPerformAfterCancel = await request(app).post('/api/webhooks/payments/payme').send({
      id: 105,
      method: 'PerformTransaction',
      params: { id: pTxId },
    });

    const persistedPaymeTx = await PaymentGatewayTransaction.findOne({
      where: { provider: 'payme', providerTxId: pTxId },
    });

    assert(
      pCreate1.body.result?.state === 1 &&
        pCreate2.body.result?.create_time === pCreate1.body.result?.create_time &&
        pCancel.body.result?.state === -1 &&
        pPerformAfterCancel.body.error?.code === -31008 &&
        persistedPaymeTx !== null &&
        persistedPaymeTx.state === -1 &&
        persistedPaymeTx.reason === 3,
      '6.4 Payme DB-persisted state machine enforces Create idempotency, Cancel (-1 in DB) and rejects Perform after Cancel (-31008)',
      {
        c1: pCreate1.body,
        c2: pCreate2.body,
        cancel: pCancel.body,
        perfAfterCancel: pPerformAfterCancel.body,
        dbState: persistedPaymeTx?.state,
      }
    );

    // Click non-UUID merchant_trans_id with valid MD5 -> error: -5 (not 500)
    const clickSignTime = '2026-11-28 16:00:00';
    const clickExactSign = crypto
      .createHash('md5')
      .update(`777888555${process.env.CLICK_SECRET_KEY || 'click_test_secret'}not_a_uuid_order500000${clickSignTime}`)
      .digest('hex');

    const clickBadUuid = await request(app).post('/api/webhooks/payments/click').send({
      click_trans_id: 777888,
      service_id: 555,
      merchant_trans_id: 'not_a_uuid_order',
      amount: 50000,
      action: 0,
      sign_time: clickSignTime,
      sign_string: clickExactSign,
    });
    assert(
      clickBadUuid.status === 200 && clickBadUuid.body.error === -5,
      '6.5 Click non-UUID merchant_trans_id returns error -5 (not 500)',
      { status: clickBadUuid.status, body: clickBadUuid.body }
    );

    const fiscalBadUuid = await request(app).get('/api/webhooks/payments/fiscal/not-a-valid-uuid');
    assert(
      fiscalBadUuid.status === 404 && fiscalBadUuid.body.success === false,
      '6.6 Soliq OFD fiscal endpoint returns 404 on non-UUID saleId (not 500)',
      { status: fiscalBadUuid.status, body: fiscalBadUuid.body }
    );

    // =========================================================================
    // CATEGORY 7: HIGH-THROUGHPUT PERFORMANCE & LATENCY BENCHMARK
    // =========================================================================
    console.log('\n[7/7] ⚡ High-Throughput Performance & Latency Benchmark...');

    const latencies: number[] = [];
    const timedCall = async (fn: () => Promise<any>) => {
      const t0 = performance.now();
      const res = await fn();
      latencies.push(performance.now() - t0);
      return res;
    };

    const barcodeBurst = Array.from({ length: 25 }, () =>
      timedCall(() =>
        request(app)
          .get(`/api/products/barcode/${prodABarcode}`)
          .set('Authorization', `Bearer ${tokenA}`)
      )
    );
    const balanceBurst = Array.from({ length: 15 }, () =>
      timedCall(() =>
        request(app)
          .get('/api/inventory/balances')
          .set('Authorization', `Bearer ${tokenA}`)
      )
    );
    const plCall = timedCall(() =>
      request(app)
        .get('/api/finance/summary')
        .set('Authorization', `Bearer ${tokenA}`)
    );

    const perfResults = await Promise.all([...barcodeBurst, ...balanceBurst, plCall]);
    const perfErrors = perfResults.filter((r) => r.status !== 200);
    latencies.sort((a, b) => a - b);
    const minMs = latencies[0] || 0;
    const maxMs = latencies[latencies.length - 1] || 0;
    const avgMs = latencies.reduce((a, b) => a + b, 0) / latencies.length;
    const p95Ms = latencies[Math.floor(latencies.length * 0.95)] || maxMs;

    console.log(
      `  📊 Latency Stats (41 concurrent requests): min=${minMs.toFixed(1)}ms, avg=${avgMs.toFixed(1)}ms, p95=${p95Ms.toFixed(1)}ms, max=${maxMs.toFixed(1)}ms, errors=${perfErrors.length}`
    );

    assert(
      perfErrors.length === 0 && p95Ms < 500,
      `7.1 Concurrent burst (41 reqs) finished with 0 errors and p95=${p95Ms.toFixed(1)}ms < 500ms`,
      { errorStatuses: perfErrors.map((r) => r.status), p95Ms }
    );
  } catch (err: any) {
    console.error('❌ Fatal error during complex stress tests:', err);
    failed++;
  }

  console.log('\n================================================');
  console.log(`COMPLEX STRESS & SECURITY RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================\n');

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runComplexTests();
