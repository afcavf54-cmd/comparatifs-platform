import { NextRequest, NextResponse } from 'next/server'
import { getFile, putFile } from '../../../lib/github'

// ────────────────────────────────────────────────────────────────────────
// Registre des positions VENDUES dans les classements (sponsoring à vie).
// La source de vérité reste editorial.json (classement-<cat>.sponsored_positions) ;
// ce fichier en est le résumé, réécrit site par site à chaque sauvegarde des
// classements, pour l'afficher dans « Vente de liens » sans relire tous les
// editorial.json (plusieurs Mo chacun).
//   GET → { sites: { [siteId]: Item[] }, updated_at }
//   PUT { siteId, items } → remplace la liste de ce site
// ────────────────────────────────────────────────────────────────────────
const PATH = 'sponsored-positions.json'

type Item = {
  classement: string   // clé editorial (classement-<cat>)
  categorie: string    // nom lisible du classement
  slug: string
  marque: string
  position: number
  contact: string
  prix?: number | null
  date?: string
}

async function read(): Promise<{ sites: Record<string, Item[]>; updated_at?: string }> {
  const f = await getFile(PATH)
  if (!f) return { sites: {} }
  try {
    const d = JSON.parse(f.content)
    return { sites: d.sites && typeof d.sites === 'object' ? d.sites : {}, updated_at: d.updated_at }
  } catch { return { sites: {} } }
}

export async function GET() {
  return NextResponse.json(await read())
}

export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => ({})) as { siteId?: string; items?: any[] }
  const siteId = String(body.siteId || '').trim()
  if (!siteId) return NextResponse.json({ error: 'siteId requis' }, { status: 400 })
  const items: Item[] = (Array.isArray(body.items) ? body.items : [])
    .filter(i => i && i.classement && i.slug && Number(i.position) >= 1)
    .map(i => ({
      classement: String(i.classement),
      categorie: String(i.categorie || ''),
      slug: String(i.slug),
      marque: String(i.marque || i.slug),
      position: Math.round(Number(i.position)),
      contact: String(i.contact || ''),
      prix: i.prix === '' || i.prix == null || isNaN(Number(i.prix)) ? null : Number(i.prix),
      date: String(i.date || ''),
    }))

  const cur = await read()
  const before = JSON.stringify(cur.sites[siteId] || [])
  if (items.length) cur.sites[siteId] = items
  else delete cur.sites[siteId]
  if (JSON.stringify(cur.sites[siteId] || []) === before) return NextResponse.json({ ok: true, unchanged: true })

  const ok = await putFile(PATH, JSON.stringify({ sites: cur.sites, updated_at: new Date().toISOString() }, null, 2),
    `HUB: positions vendues ${siteId}`)
  if (!ok) return NextResponse.json({ error: 'Écriture échouée (vérifie le token GitHub)' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
