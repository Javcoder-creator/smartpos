import { Request, Response, NextFunction } from 'express';
import { ProductService } from './product.service';
import { sendSuccess } from '../../utils/response';
import { AppError } from '../../utils/AppError';

function sanitizeProductForRole(product: any, role?: string) {
  if (!product || role !== 'cashier') return product;
  const plain = typeof product.toJSON === 'function' ? product.toJSON() : { ...product };
  delete plain.purchasePrice;
  if (Array.isArray(plain.variants)) {
    plain.variants = plain.variants.map((v: any) => {
      const vc = { ...v };
      delete vc.purchasePrice;
      return vc;
    });
  }
  return plain;
}

export class ProductController {
  static async list(req: Request, res: Response, next: NextFunction) {
    try {
      const businessId = req.businessId!;
      const result = await ProductService.list(businessId, req.query);
      const products = result.products.map((p) => sanitizeProductForRole(p, req.user?.role));
      return sendSuccess(res, products, 'Mahsulotlar ro‘yxati', 200, result.meta as any);
    } catch (error) {
      next(error);
    }
  }

  static async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const businessId = req.businessId!;
      const product = await ProductService.getById(String(req.params.id), businessId);
      return sendSuccess(res, sanitizeProductForRole(product, req.user?.role), 'Mahsulot ma’lumotlari');
    } catch (error) {
      next(error);
    }
  }

  static async getByBarcode(req: Request, res: Response, next: NextFunction) {
    try {
      const businessId = req.businessId!;
      const barcode = String(req.params.barcode);
      if (!barcode) {
        throw new AppError('Shtrix-kod talab qilinadi', 400);
      }
      const product = await ProductService.getByBarcode(barcode, businessId);
      return sendSuccess(res, sanitizeProductForRole(product, req.user?.role), 'Shtrix-kod bo‘yicha mahsulot');
    } catch (error) {
      next(error);
    }
  }

  static async create(req: Request, res: Response, next: NextFunction) {
    try {
      const businessId = req.businessId!;
      if (!req.body.name) {
        throw new AppError('Mahsulot nomi kiritilishi shart', 400);
      }
      const product = await ProductService.create(businessId, req.body, req.user?.id);
      return sendSuccess(res, product, 'Mahsulot muvaffaqiyatli yaratildi', 201);
    } catch (error) {
      next(error);
    }
  }

  static async update(req: Request, res: Response, next: NextFunction) {
    try {
      const businessId = req.businessId!;
      const product = await ProductService.update(String(req.params.id), businessId, req.body);
      return sendSuccess(res, product, 'Mahsulot muvaffaqiyatli yangilandi');
    } catch (error) {
      next(error);
    }
  }

  static async delete(req: Request, res: Response, next: NextFunction) {
    try {
      const businessId = req.businessId!;
      const result = await ProductService.delete(String(req.params.id), businessId);
      return sendSuccess(res, result, result.message);
    } catch (error) {
      next(error);
    }
  }

  static async exportExcel(req: Request, res: Response, next: NextFunction) {
    try {
      const businessId = req.businessId!;
      const buffer = await ProductService.exportToExcel(businessId);

      const filename = `dokonpro-products-${new Date().toISOString().slice(0, 10)}.xlsx`;
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(buffer);
    } catch (error) {
      next(error);
    }
  }

  static async previewImportExcel(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.file || !req.file.buffer) {
        throw new AppError('Excel fayl yuklanmadi', 400);
      }
      const preview = ProductService.previewExcelImport(req.file.buffer);
      return sendSuccess(res, preview, 'Excel ustunlari o‘qildi');
    } catch (error) {
      next(error);
    }
  }

  static async importExcel(req: Request, res: Response, next: NextFunction) {
    try {
      const businessId = req.businessId!;
      if (!req.file || !req.file.buffer) {
        throw new AppError('Excel fayl yuklanmadi', 400);
      }

      let mapping: Record<string, string> | undefined;
      if (req.body?.mapping) {
        try {
          mapping =
            typeof req.body.mapping === 'string'
              ? JSON.parse(req.body.mapping)
              : req.body.mapping;
        } catch {
          mapping = undefined;
        }
      }

      const result = await ProductService.importFromExcel(
        businessId,
        req.file.buffer,
        req.user?.id,
        mapping
      );
      return sendSuccess(res, result, `${result.importedCount} ta mahsulot muvaffaqiyatli yuklandi`);
    } catch (error) {
      next(error);
    }
  }
}
