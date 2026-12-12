import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import express from 'express'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { Merchant } from '../models/Merchant.js'

const router = express.Router()

const registerSchema = z.object({
  shopName: z.string().trim().min(1, 'Enter your shop name.'),
  email: z.string().trim().email('Enter a valid shop email address.'),
  password: z.string().min(6, 'Choose a password with at least 6 characters.'),
  upiId: z.string().trim().optional().default(''),
})

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid shop email address.'),
  password: z.string().min(1, 'Enter your password.'),
})

function signToken(merchantId) {
  const secret = process.env.JWT_SECRET
  if (!secret) {
    throw new Error('JWT_SECRET is missing.')
  }
  return jwt.sign({ merchantId }, secret, { expiresIn: '7d' })
}

function serializeMerchant(merchant) {
  return {
    id: merchant._id.toString(),
    shopName: merchant.shopName,
    email: merchant.email,
    upiId: merchant.upiId,
  }
}

function isGoogleConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
}

function getGoogleRedirectUri(req) {
  if (process.env.GOOGLE_CALLBACK_URL) return process.env.GOOGLE_CALLBACK_URL
  return `${req.protocol}://${req.get('host')}/api/auth/google/callback`
}

router.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid registration details.',
      code: 'VALIDATION_ERROR',
    })
  }

  try {
    const email = parsed.data.email.toLowerCase()
    const existing = await Merchant.findOne({ email })
    if (existing) {
      return res.status(409).json({
        error: 'An account with this email already exists.',
        code: 'VALIDATION_ERROR',
      })
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10)
    const merchant = await Merchant.create({
      shopName: parsed.data.shopName,
      email,
      passwordHash,
      upiId: parsed.data.upiId,
    })

    return res.status(201).json({
      token: signToken(merchant._id.toString()),
      merchant: serializeMerchant(merchant),
    })
  } catch (err) {
    console.error('Register error:', err)
    return res.status(500).json({
      error: 'Unable to register shop right now.',
      code: 'INTERNAL_ERROR',
    })
  }
})

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid login details.',
      code: 'VALIDATION_ERROR',
    })
  }

  try {
    const email = parsed.data.email.toLowerCase()
    const merchant = await Merchant.findOne({ email })
    if (!merchant) {
      return res.status(401).json({
        error: 'Invalid email or password.',
        code: 'UNAUTHORIZED',
      })
    }

    const valid = await bcrypt.compare(parsed.data.password, merchant.passwordHash)
    if (!valid) {
      return res.status(401).json({
        error: 'Invalid email or password.',
        code: 'UNAUTHORIZED',
      })
    }

    return res.status(200).json({
      token: signToken(merchant._id.toString()),
      merchant: serializeMerchant(merchant),
    })
  } catch (err) {
    console.error('Login error:', err)
    return res.status(500).json({
      error: 'Unable to open counter right now.',
      code: 'INTERNAL_ERROR',
    })
  }
})

router.get('/google/status', (req, res) => {
  res.json({
    configured: isGoogleConfigured(),
    authUrl: isGoogleConfigured() ? '/api/auth/google' : null,
  })
})

router.get('/google', (req, res) => {
  if (!isGoogleConfigured()) {
    return res.status(503).json({
      error: 'Google Sign-In is not configured yet.',
      code: 'VALIDATION_ERROR',
    })
  }

  const appRedirect = typeof req.query.redirect === 'string' ? req.query.redirect : ''
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: getGoogleRedirectUri(req),
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'online',
    prompt: 'select_account',
    ...(appRedirect ? { state: appRedirect } : {}),
  })

  return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`)
})

router.get('/google/callback', async (req, res) => {
  const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173'
  const code = typeof req.query.code === 'string' ? req.query.code : ''

  if (!isGoogleConfigured() || !code) {
    return res.redirect(`${clientOrigin}/login?googleError=Google+Sign-In+could+not+be+completed.`)
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: getGoogleRedirectUri(req),
        grant_type: 'authorization_code',
      }),
    })

    const tokenData = await tokenRes.json()
    if (!tokenRes.ok || !tokenData.access_token) {
      return res.redirect(`${clientOrigin}/login?googleError=Google+token+exchange+failed.`)
    }

    const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    })
    const profile = await userRes.json()
    if (!userRes.ok || !profile.email) {
      return res.redirect(`${clientOrigin}/login?googleError=Unable+to+read+Google+account+email.`)
    }

    const email = profile.email.toLowerCase()
    let merchant = await Merchant.findOne({ email })

    if (!merchant) {
      const randomPassword = crypto.randomBytes(24).toString('hex')
      const passwordHash = await bcrypt.hash(randomPassword, 10)
      const fallbackName = profile.name?.trim() || `${email.split('@')[0]} Counter`
      const fallbackUpi = `${email.split('@')[0]}@upi`
      merchant = await Merchant.create({
        shopName: fallbackName,
        email,
        passwordHash,
        upiId: fallbackUpi,
        googleId: profile.id,
      })
    } else if (!merchant.googleId && profile.id) {
      merchant.googleId = profile.id
      await merchant.save()
    }

    const jwtToken = signToken(merchant._id.toString())
    const redirectParams = new URLSearchParams({
      token: jwtToken,
      id: merchant._id.toString(),
      shopName: merchant.shopName,
      email: merchant.email,
      upiId: merchant.upiId,
    })

    const stateRedirect = typeof req.query.state === 'string' ? req.query.state : ''
    const targetUrl = stateRedirect || `${clientOrigin}/login`
    const separator = targetUrl.includes('?') ? '&' : '?'

    return res.redirect(`${targetUrl}${separator}${redirectParams.toString()}`)
  } catch (err) {
    console.error('Google callback error:', err)
    return res.redirect(`${clientOrigin}/login?googleError=Google+Sign-In+failed.`)
  }
})

export default router
