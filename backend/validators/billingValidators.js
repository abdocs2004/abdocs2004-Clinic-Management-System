import { z } from 'zod';
import { SERVICE_CATEGORIES } from '../models/Service.js';
import { PAYMENT_METHODS, WALLET_PROVIDER_KEYS } from '../config/paymentMethods.js';
import { paymentPartSchema } from './visitValidators.js';

export const createServiceSchema = z.object({
  code: z.string({ required_error: 'الكود مطلوب' }).trim().min(1).max(30).transform((s) => s.toUpperCase()),
  nameAr: z.string({ required_error: 'الاسم بالعربية مطلوب' }).trim().min(1).max(80),
  category: z.enum(SERVICE_CATEGORIES).default('OTHER'),
  defaultPrice: z.coerce.number().min(0).default(0),
  specialty: z.string().trim().optional().nullable(),
  active: z.boolean().optional(),
  order: z.coerce.number().int().optional(),
  needsPricing: z.boolean().optional(),
  followUpWindowDays: z.coerce.number().int().min(0).max(365).optional(),
});

export const updateServiceSchema = z.object({
  nameAr: z.string().trim().min(1).max(80).optional(),
  category: z.enum(SERVICE_CATEGORIES).optional(),
  defaultPrice: z.coerce.number().min(0).optional(),
  specialty: z.string().trim().optional().nullable(),
  active: z.boolean().optional(),
  order: z.coerce.number().int().optional(),
  needsPricing: z.boolean().optional(),
  followUpWindowDays: z.coerce.number().int().min(0).max(365).optional(),
});

export const doctorPricesSchema = z.object({
  doctorPrices: z.array(
    z.object({
      doctor: z.string().min(1),
      price: z.coerce.number().min(0),
    })
  ),
});

export const createManualInvoiceSchema = z.object({
  patientId: z.string({ required_error: 'معرّف المريض مطلوب' }).min(1),
});

export const addLineSchema = z.object({
  serviceId: z.string().trim().optional().nullable(),
  serviceCode: z.string().trim().max(30).optional(),
  description: z.string().trim().max(120).optional(),
  category: z.enum(SERVICE_CATEGORIES).optional(),
  quantity: z.coerce.number().int().min(1).max(99).default(1),
  unitPrice: z.coerce.number().min(0).optional(),
  orderedBy: z.string().trim().optional(),
  performedBy: z.string().trim().optional(),
  notes: z.string().trim().max(200).optional(),
});

export const updateLineSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(99).optional(),
  unitPrice: z.coerce.number().min(0).optional(),
  notes: z.string().trim().max(200).optional(),
});

export const applyDiscountSchema = z.object({
  type: z.enum(['AMOUNT', 'PERCENT']),
  value: z.coerce.number().min(0),
  reason: z.string({ required_error: 'سبب الخصم مطلوب' }).trim().min(3, 'سبب الخصم يجب أن لا يقل عن 3 أحرف').max(200),
});

export const voidInvoiceSchema = z.object({
  reason: z.string({ required_error: 'سبب الإلغاء مطلوب' }).trim().min(3, 'سبب الإلغاء يجب أن لا يقل عن 3 أحرف').max(300),
});

export const recordPaymentSchema = z.object({
  // دفعة واحدة (amount + method) أو دفعات متعددة من مصادر مختلفة (payments)
  amount: z.coerce.number().positive('المبلغ يجب أن يكون أكبر من صفر').optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
  walletProvider: z.enum(WALLET_PROVIDER_KEYS).optional(),
  reference: z.string().trim().max(60).optional(),
  payments: z.array(paymentPartSchema).min(1).max(4).optional(),
  note: z.string().trim().max(200).optional(),
}).refine((d) => Boolean(d.payments) || (d.amount !== undefined && d.method), {
  message: 'حدد المبلغ وطريقة الدفع',
});

export const recordRefundSchema = z.object({
  amount: z.coerce.number().positive('المبلغ يجب أن يكون أكبر من صفر'),
  method: z.enum(PAYMENT_METHODS),
  walletProvider: z.enum(WALLET_PROVIDER_KEYS).optional(),
  reason: z.string({ required_error: 'سبب الاسترداد مطلوب' }).trim().min(3, 'سبب الاسترداد يجب أن لا يقل عن 3 أحرف').max(200),
  note: z.string().trim().max(200).optional(),
});

export const addMovementSchema = z.object({
  type: z.enum(['CASH_OUT', 'CASH_IN']),
  amount: z.coerce.number().positive('المبلغ يجب أن يكون أكبر من صفر'),
  reason: z.string({ required_error: 'السبب مطلوب' }).trim().min(3, 'السبب يجب أن لا يقل عن 3 أحرف').max(200),
  category: z.string().trim().max(40).optional(),
});
