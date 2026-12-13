import crypto from 'node:crypto'
import { Router } from 'express'
import mongoose from 'mongoose'
import { auth } from '../middleware/auth.js'
import { AuditLog } from '../models/AuditLog.js'
import { Customer } from '../models/Customer.js'
import { LedgerEntry } from '../models/LedgerEntry.js'

const router = Router()

async function applyRazorpayPayment({ customerId, merchantIdStr, amount, paymentRef }) {
  if (!customerId || amount <= 0) return false

  const customerQuery = {
    clientId: String(customerId),
    ...(merchantIdStr && mongoose.Types.ObjectId.isValid(merchantIdStr)
      ? { merchantId: new mongoose.Types.ObjectId(merchantIdStr) }
      : {}),
  }
  const customer = await Customer.findOne(customerQuery)
  if (!customer) return false

  const idempotencyKey = `rzp_${paymentRef}`
  const existing = await LedgerEntry.findOne({
    merchantId: customer.merchantId,
    idempotencyKey,
  })

  if (!existing) {
    const now = new Date()
    await LedgerEntry.create({
      merchantId: customer.merchantId,
      clientId: new mongoose.Types.ObjectId().toString(),
      idempotencyKey,
      customerId: customer.clientId,
      type: 'CASH_PAYMENT',
      amount,
      items: [],
      note: 'Razorpay Test Link Paid',
      createdAt: now,
    })

    const prevBalance = customer.balance
    customer.balance = Math.max(0, Math.round((customer.balance - amount) * 100) / 100)
    customer.version += 1
    customer.updatedAt = now
    await customer.save()

    await AuditLog.create({
      merchantId: customer.merchantId,
      clientId: new mongoose.Types.ObjectId().toString(),
      action: 'CASH_PAYMENT',
      entityType: 'customer',
      entityId: customer.clientId,
      summary: `Razorpay payment ₹${amount.toFixed(2)} received for ${customer.name}`,
      before: { balance: prevBalance },
      after: { balance: customer.balance },
      timestamp: now,
    })
  }

  return true
}

router.post('/razorpay-link', auth, async (req, res, next) => {
  try {
    const keyId = process.env.RAZORPAY_KEY_ID?.trim()
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim()
    if (!keyId || !keySecret) {
      return res.status(503).json({
        error: 'Razorpay test keys are not configured.',
        code: 'RAZORPAY_NOT_CONFIGURED',
      })
    }

    const { customerId, customerName, customerPhone, amount, note } = req.body ?? {}
    const numericAmount = Number(amount)
    if (!customerId || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({
        error: 'Valid customerId and positive amount are required.',
        code: 'VALIDATION_ERROR',
      })
    }

    const digits = String(customerPhone || '').replace(/\D/g, '').slice(-10)
    const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`

    const rzpRes = await fetch('https://api.razorpay.com/v1/payment_links', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Math.round(numericAmount * 100),
        currency: 'INR',
        description: note || `UdhaarOS payment for ${customerName || customerId}`,
        customer: {
          name: customerName || 'Customer',
          ...(digits.length === 10 ? { contact: `+91${digits}` } : {}),
        },
        reference_id: `${String(customerId).slice(0, 24)}_${Date.now()}`,
        notes: {
          customerId: String(customerId),
          merchantId: String(req.merchantId),
        },
      }),
    })

    const data = await rzpRes.json().catch(() => ({}))
    if (!rzpRes.ok || !data?.short_url) {
      return res.status(502).json({
        error: data?.error?.description || 'Failed to create Razorpay payment link.',
        code: 'RAZORPAY_ERROR',
      })
    }

    return res.json({
      shortUrl: data.short_url,
      linkId: data.id,
    })
  } catch (err) {
    return next(err)
  }
})

router.post('/razorpay-webhook', async (req, res, next) => {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim()
    if (webhookSecret) {
      const signature = String(req.header('x-razorpay-signature') || '')
      const raw = req.rawBody ? req.rawBody : Buffer.from(JSON.stringify(req.body || {}))
      const expected = crypto.createHmac('sha256', webhookSecret).update(raw).digest('hex')
      const sigBuf = Buffer.from(signature)
      const expBuf = Buffer.from(expected)
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return res.status(401).json({ error: 'Invalid webhook signature.', code: 'UNAUTHORIZED' })
      }
    }

    const event = req.body?.event
    if (event !== 'payment_link.paid' && event !== 'payment.captured') {
      return res.json({ ok: true, ignored: true })
    }

    const linkEntity = req.body?.payload?.payment_link?.entity
    const paymentEntity = req.body?.payload?.payment?.entity
    const notes = linkEntity?.notes || paymentEntity?.notes || {}
    const customerId = notes.customerId ? String(notes.customerId) : ''
    const merchantIdStr = notes.merchantId ? String(notes.merchantId) : ''
    const amountPaise = Number(linkEntity?.amount_paid ?? paymentEntity?.amount ?? 0)
    const amount = Math.round(amountPaise) / 100
    const paymentRef = String(linkEntity?.id || paymentEntity?.id || `${customerId}_${Date.now()}`)

    await applyRazorpayPayment({ customerId, merchantIdStr, amount, paymentRef })

    return res.json({ ok: true })
  } catch (err) {
    return next(err)
  }
})

router.get('/razorpay-status/:linkId', auth, async (req, res, next) => {
  try {
    const keyId = process.env.RAZORPAY_KEY_ID?.trim()
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim()
    if (!keyId || !keySecret) {
      return res.status(503).json({
        error: 'Razorpay test keys are not configured.',
        code: 'RAZORPAY_NOT_CONFIGURED',
      })
    }

    const linkId = String(req.params.linkId || '').trim()
    if (!linkId) {
      return res.status(400).json({ error: 'linkId is required.', code: 'VALIDATION_ERROR' })
    }

    const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`
    const rzpRes = await fetch(`https://api.razorpay.com/v1/payment_links/${encodeURIComponent(linkId)}`, {
      headers: { Authorization: authHeader },
    })
    const data = await rzpRes.json().catch(() => ({}))
    if (!rzpRes.ok) {
      return res.status(502).json({
        error: data?.error?.description || 'Failed to check Razorpay link status.',
        code: 'RAZORPAY_ERROR',
      })
    }

    const status = String(data.status || '')
    if (status === 'paid') {
      const amount = Math.round(Number(data.amount_paid || data.amount || 0)) / 100
      const customerId = String(data?.notes?.customerId || '')
      await applyRazorpayPayment({
        customerId,
        merchantIdStr: String(req.merchantId),
        amount,
        paymentRef: linkId,
      })
      return res.json({ paid: true, status, amount })
    }

    return res.json({ paid: false, status })
  } catch (err) {
    return next(err)
  }
})

export default router

