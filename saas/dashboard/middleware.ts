import { NextRequest, NextResponse } from 'next/server'

// ────────────────────────────────────────────────────────────────────────
// Protection du HUB par mot de passe (authentification HTTP « Basic »).
// Active dès que la variable d'environnement Vercel HUB_PASSWORD est définie
// (identifiant libre, sauf si HUB_USER est défini). Sans HUB_PASSWORD : aucun
// blocage (évite de se fermer la porte avant d'avoir configuré la variable).
//
// Restent PUBLIQUES uniquement les adresses appelées par les sites, les emails
// et les tâches planifiées (chacune ne fait qu'une action limitée) :
// ────────────────────────────────────────────────────────────────────────
const PUBLIC = [
  /^\/api\/newsletter\/subscribe\/?$/,           // formulaires newsletter des sites
  /^\/api\/newsletter\/unsubscribe\/?$/,         // désinscription (pages /desinscription/ des sites)
  /^\/api\/newsletter\/process-drip\/?$/,        // tâche planifiée GitHub (protégée par CRON_SECRET)
  /^\/api\/lead-magnet\/?$/,                     // simulateur retraite (double opt-in)
  /^\/api\/wishlist\/?$/,                        // cadeauclic /mes-cadeaux (clé privée)
  /^\/api\/push\//,                              // notifications push des sites
  /^\/api\/sites\/[^/]+\/recap\/?$/,             // email récap du simulateur mon-credit-facile
  /^\/api\/sites\/[^/]+\/parrainages\/unsubscribe\/?$/, // désinscription captain-parrainage
]

export function middleware(req: NextRequest) {
  const pass = process.env.HUB_PASSWORD
  if (!pass) return NextResponse.next()
  const path = req.nextUrl.pathname
  if (PUBLIC.some(r => r.test(path))) return NextResponse.next()

  const h = req.headers.get('authorization') || ''
  if (h.startsWith('Basic ')) {
    try {
      const [user, ...rest] = atob(h.slice(6)).split(':')
      const pw = rest.join(':')
      const wantUser = process.env.HUB_USER
      if (pw === pass && (!wantUser || user === wantUser)) return NextResponse.next()
    } catch { /* en-tête mal formé → refus */ }
  }
  return new NextResponse('Accès réservé.', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="Viseoweb HUB", charset="UTF-8"', 'Cache-Control': 'no-store' },
  })
}

export const config = {
  // Tout sauf les fichiers internes de Next.js (chargés après authentification de la page).
  matcher: ['/((?!_next/static|_next/image).*)'],
}
