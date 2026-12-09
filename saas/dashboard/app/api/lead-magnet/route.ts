import { NextRequest, NextResponse } from 'next/server'
import { createHmac, timingSafeEqual } from 'crypto'
import { supabase, supabaseConfigured } from '../../../lib/supabase'

// ────────────────────────────────────────────────────────────────────────
// Lead magnets en DOUBLE OPT-IN (ex. simulateur retraite Monelor).
//   POST { email, magnet }   → envoie l'email de confirmation (rien n'est
//                              enregistré tant que l'email n'est pas confirmé)
//   POST { confirm: <jeton> }→ appelé par la page de la ressource (lien de l'email
//                              = monelor.com/...?t=<jeton>, l'adresse du HUB
//                              n'apparaît jamais) : inscrit l'abonné + tag.
//   GET  ?t=<jeton>          → anciens emails : inscrit puis redirige.
// Jeton = email + magnet + date, signé HMAC (sans stockage), valable 7 jours.
// Les ressources sont en liste blanche ci-dessous (pas de redirection ouverte).
// ────────────────────────────────────────────────────────────────────────
type Magnet = {
  tag: string
  url: string            // ressource ouverte après confirmation
  captureUrl: string     // page de capture (lien de secours)
  subject: string
  title: string
  intro: string
  cta: string
}

const MAGNETS: Record<string, Magnet> = {
  'simulateur-retraite': {
    tag: 'Simulateur retraite',
    url: 'https://www.monelor.com/lp-simulateur-retraite-calcul',
    captureUrl: 'https://www.monelor.com/lp-simulateur-retraite',
    subject: 'Votre accès au simulateur retraite Monelor',
    title: 'Votre simulateur retraite est prêt',
    intro: "Merci ! Cliquez sur le bouton ci-dessous pour confirmer votre adresse et ouvrir le simulateur. Vous pourrez refaire le calcul de la vidéo avec vos propres chiffres : l'écart à combler chaque mois, le capital à viser et l'effet de la fin de votre crédit.",
    cta: 'Confirmer et ouvrir le simulateur',
  },
}

const RESEND_KEY = process.env.RESEND_API_KEY
const FROM = 'Monelor <info@monelor.com>'
// Secret de signature : variable dédiée si présente, sinon la clé serveur Supabase.
const SECRET = process.env.LEAD_MAGNET_SECRET || process.env.SUPABASE_SERVICE_ROLE || ''
const TTL_MS = 7 * 24 * 3600 * 1000

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}
export async function OPTIONS() { return new NextResponse(null, { status: 204, headers: CORS }) }

const b64u = (s: string | Buffer) => Buffer.from(s).toString('base64url')
function sign(payload: string) { return createHmac('sha256', SECRET).update(payload).digest('base64url') }
function makeToken(email: string, magnet: string) {
  const p = b64u(JSON.stringify({ e: email, m: magnet, t: Date.now() }))
  return `${p}.${sign(p)}`
}
function readToken(tok: string): { e: string; m: string; t: number } | null {
  const [p, s] = String(tok || '').split('.')
  if (!p || !s || !SECRET) return null
  const exp = Buffer.from(sign(p)), got = Buffer.from(s)
  if (exp.length !== got.length || !timingSafeEqual(exp, got)) return null
  try {
    const d = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'))
    if (!d?.e || !d?.m || !d?.t || Date.now() - d.t > TTL_MS) return null
    return d
  } catch { return null }
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))

function emailHtml(m: Magnet, link: string) {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#FAFBF5;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1F2A26">
<div style="max-width:560px;margin:0 auto;background:#fff">
  <div style="background:#234B3C;padding:20px 28px;color:#fff;font-size:20px;font-weight:800;letter-spacing:.3px">Monelor</div>
  <div style="padding:30px 28px 26px">
    <h1 style="font-size:22px;line-height:1.3;margin:0 0 12px;color:#234B3C">${esc(m.title)}</h1>
    <p style="font-size:15px;line-height:1.65;color:#53625B;margin:0 0 24px">${esc(m.intro)}</p>
    <a href="${link}" style="display:inline-block;background:#FF8A3D;color:#fff;font-weight:800;font-size:16px;text-decoration:none;padding:15px 26px;border-radius:999px">${esc(m.cta)} →</a>
    <p style="font-size:12.5px;color:#8A95A8;line-height:1.6;margin:24px 0 0">Ce lien est valable 7 jours. Si le bouton ne fonctionne pas, copiez cette adresse dans votre navigateur :<br><span style="word-break:break-all;color:#53625B">${link}</span></p>
  </div>
  <div style="padding:16px 28px;border-top:1px solid #eee;color:#8A95A8;font-size:12px;line-height:1.5">
    Vous recevez cet email car votre adresse a été saisie sur monelor.com. Si ce n'est pas vous, ignorez simplement ce message : aucune inscription ne sera faite.
  </div>
</div></body></html>`
}

// ─── POST : demande d'accès → email de confirmation ─────────────────────
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({})) as { email?: string; magnet?: string; website?: string; confirm?: string }

  // Confirmation depuis la page de la ressource (lien de l'email sur monelor.com)
  if (body.confirm) {
    const d = readToken(String(body.confirm))
    const m = d ? MAGNETS[d.m] : null
    if (!d || !m) return NextResponse.json({ ok: false, error: 'Lien expiré ou invalide' }, { status: 400, headers: CORS })
    await subscribe(d, m)
    return NextResponse.json({ ok: true, magnet: d.m }, { headers: CORS })
  }

  if (body.website) return NextResponse.json({ ok: true }, { headers: CORS })          // pot de miel anti-robots
  const email = String(body.email || '').trim().toLowerCase()
  const key = String(body.magnet || '')
  const m = MAGNETS[key]
  if (!m) return NextResponse.json({ error: 'Ressource inconnue' }, { status: 400, headers: CORS })
  if (!email || email.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return NextResponse.json({ error: 'Adresse email invalide' }, { status: 400, headers: CORS })
  }
  if (!RESEND_KEY || !SECRET) return NextResponse.json({ error: 'Envoi indisponible pour le moment' }, { status: 503, headers: CORS })

  // Lien sur le domaine du site (monelor.com) : la page valide le jeton en arrière-plan.
  const link = `${m.url}?t=${makeToken(email, key)}`
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [email], subject: m.subject, html: emailHtml(m, link) }),
    })
    if (!r.ok) return NextResponse.json({ error: "L'email n'a pas pu être envoyé, réessayez." }, { status: 502, headers: CORS })
  } catch {
    return NextResponse.json({ error: "L'email n'a pas pu être envoyé, réessayez." }, { status: 502, headers: CORS })
  }
  return NextResponse.json({ ok: true }, { headers: CORS })
}

async function subscribe(d: { e: string; m: string }, m: Magnet) {
  if (supabaseConfigured) {
    try {
      const { data: ex } = await supabase.from('subscribers').select('id,status').eq('email', d.e).maybeSingle()
      let subId = ex?.id as string | undefined
      if (!subId) {
        const { data: ins } = await supabase.from('subscribers')
          .insert({ email: d.e, name: '', status: 'active', source: d.m }).select('id').single()
        subId = ins?.id
      } else if (ex?.status === 'unsubscribed') {
        await supabase.from('subscribers').update({ status: 'active' }).eq('id', subId)
      }
      let tagId: string | undefined
      const { data: t } = await supabase.from('tags').select('id').ilike('name', m.tag).maybeSingle()
      tagId = t?.id
      if (!tagId) {
        const { data: nt } = await supabase.from('tags').insert({ name: m.tag, color: '#FF8A3D' }).select('id').single()
        tagId = nt?.id
      }
      if (tagId && subId) {
        await supabase.from('subscriber_tags')
          .upsert({ subscriber_id: subId, tag_id: tagId }, { onConflict: 'subscriber_id,tag_id', ignoreDuplicates: true })
      }
    } catch { /* l'accès au simulateur ne dépend pas de l'enregistrement */ }
  }
}

// ─── GET : anciens liens (pointant vers le HUB) → inscription + redirection ─
export async function GET(req: NextRequest) {
  const d = readToken(req.nextUrl.searchParams.get('t') || '')
  const m = d ? MAGNETS[d.m] : null
  if (!d || !m) {
    const fallback = MAGNETS['simulateur-retraite'].captureUrl
    return NextResponse.redirect(`${fallback}?lien=expire`, 302)
  }
  await subscribe(d, m)
  return NextResponse.redirect(`${m.url}?acces=ok`, 302)
}
