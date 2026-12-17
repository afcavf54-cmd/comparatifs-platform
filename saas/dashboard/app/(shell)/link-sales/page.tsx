'use client'
import { useEffect, useState, useMemo, useRef } from 'react'

type Site = { id: string; name: string; domain?: string }
type Sale = { id: string; site: string; platform: string; price_ht: number; date: string; note?: string }
type SoldPos = { classement: string; categorie: string; slug: string; marque: string; position: number; contact: string; prix?: number | null; date?: string; url?: string }

const C = {
  bg: '#0A0E1A', card: '#0D1117', border: '#1E2D3D', accent: '#00D4AA',
  text: '#fff', dim: '#8B9CB0', faint: '#4A5568', input: '#0A0E1A',
}
const euro = (n: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' €'
const frDate = (d?: string) => { const m = (d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : (d || '—') }
const uid = () => Date.now() + '-' + Math.random().toString(36).slice(2, 8)

export default function LinkSalesPage() {
  const [sites, setSites] = useState<Site[]>([])
  const [platforms, setPlatforms] = useState<string[]>([])
  const [removedSites, setRemovedSites] = useState<string[]>([])
  const [registrations, setRegistrations] = useState<Record<string, Record<string, boolean>>>({})
  const [sales, setSales] = useState<Sale[]>([])
  // Positions vendues dans les classements (registre tenu par l'éditeur de classements)
  const [soldPos, setSoldPos] = useState<Record<string, SoldPos[]>>({})
  const [soldFilter, setSoldFilter] = useState('')
  // Sites masqués sur le graphique « Évolution du CA par site » (clic sur la légende)
  const [hiddenSites, setHiddenSites] = useState<string[]>([])
  // Période du classement horizontal « CA par site »
  const [barPeriod, setBarPeriod] = useState<'cur' | 'prev' | 'year' | 'all'>('cur')
  const [loading, setLoading] = useState(true)
  const [dirty, setDirty] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')
  const [saving, setSaving] = useState(false)

  // Nouvelle plateforme
  const [newPlatform, setNewPlatform] = useState('')
  // Nouvelle vente
  const [saleSite, setSaleSite] = useState('')
  const [salePlatform, setSalePlatform] = useState('')
  const [salePrice, setSalePrice] = useState('')
  const [saleDate, setSaleDate] = useState(new Date().toISOString().slice(0, 10))
  const [saleNote, setSaleNote] = useState('')

  useEffect(() => {
    Promise.all([
      fetch('/api/sites').then(r => r.json()).catch(() => ({ sites: [] })),
      fetch('/api/link-sales').then(r => r.json()).catch(() => ({})),
      fetch('/api/sponsored-positions').then(r => r.json()).catch(() => ({ sites: {} })),
    ]).then(([sitesData, ls, sp]) => {
      setSoldPos((sp && sp.sites) || {})
      setSites((sitesData.sites || []).map((s: any) => ({ id: s.id, name: s.name, domain: s.domain })))
      setPlatforms(ls.platforms || [])
      setRemovedSites(ls.removed_sites || [])
      setRegistrations(ls.registrations || {})
      setSales(ls.sales || [])
      setLoading(false)
    })
  }, [])

  const activeSites = useMemo(() => sites.filter(s => !removedSites.includes(s.id)), [sites, removedSites])
  const removed = useMemo(() => sites.filter(s => removedSites.includes(s.id)), [sites, removedSites])
  const siteName = (id: string) => sites.find(s => s.id === id)?.name || id

  // ── Auto-save (débounce) : persiste automatiquement après chaque modif ──────
  const firstLoad = useRef(true)
  useEffect(() => {
    if (loading) return
    if (firstLoad.current) { firstLoad.current = false; return } // ne pas sauver au chargement initial
    const t = setTimeout(() => { save() }, 800)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platforms, removedSites, registrations, sales])

  // ── Totaux CA ─────────────────────────────────────────────────────────────
  // CA = ventes de liens saisies + positions vendues dans les classements (prix HT renseigné)
  const SOLD_PLATFORM = 'Positions classements'
  const soldRevenue: Sale[] = Object.entries(soldPos).flatMap(([site, items]) => (items || [])
    .filter(i => Number(i.prix) > 0)
    .map(i => ({ id: `pos-${site}-${i.slug}`, site, platform: SOLD_PLATFORM, price_ht: Number(i.prix), date: (i.date || '').slice(0, 10) })))
  const revenue: Sale[] = [...sales, ...soldRevenue]
  const caSold = soldRevenue.reduce((t, r) => t + r.price_ht, 0)
  const caBySite: Record<string, number> = {}
  const caByPlatform: Record<string, number> = {}
  const caMatrix: Record<string, Record<string, number>> = {}
  let caTotal = 0
  for (const s of revenue) {
    caBySite[s.site] = (caBySite[s.site] || 0) + s.price_ht
    caByPlatform[s.platform] = (caByPlatform[s.platform] || 0) + s.price_ht
    caMatrix[s.site] = caMatrix[s.site] || {}
    caMatrix[s.site][s.platform] = (caMatrix[s.site][s.platform] || 0) + s.price_ht
    caTotal += s.price_ht
  }

  // ── Évolution mensuelle du CA par site (pour le graphique) ─────────────────
  const monthsSet = new Set<string>()
  const perSiteMonth: Record<string, Record<string, number>> = {}
  for (const s of revenue) {
    const m = (s.date || '').slice(0, 7) // YYYY-MM
    if (!/^\d{4}-\d{2}$/.test(m)) continue
    monthsSet.add(m)
    perSiteMonth[s.site] = perSiteMonth[s.site] || {}
    perSiteMonth[s.site][m] = (perSiteMonth[s.site][m] || 0) + s.price_ht
  }
  const chartMonths = Array.from(monthsSet).sort()
  const chartSites = Object.keys(perSiteMonth).sort((a, b) => (caBySite[b] || 0) - (caBySite[a] || 0))
  const visibleSites = chartSites.filter(si => !hiddenSites.includes(si))
  const maxMonthly = Math.max(1, ...visibleSites.flatMap(si => chartMonths.map(m => perSiteMonth[si][m] || 0)))
  const SITE_COLORS = ['#00D4AA', '#4C9AFF', '#F5820A', '#E8410A', '#B78AF7', '#F76D82', '#54C7EC', '#F2C744', '#57D9A3', '#FF8AB4']
  const MONTHS_FR = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc']
  const fmtMonth = (m: string) => { const [y, mo] = m.split('-'); return `${MONTHS_FR[parseInt(mo, 10) - 1]} ${y.slice(2)}` }
  // Géométrie du graphique
  const CW = 820, CH = 360, ML = 58, MR = 30, MT = 38, MB = 46
  const plotW = CW - ML - MR, plotH = CH - MT - MB
  const xAt = (i: number) => chartMonths.length <= 1 ? ML + plotW / 2 : ML + (i / (chartMonths.length - 1)) * plotW
  const yAt = (v: number) => MT + plotH * (1 - v / maxMonthly)
  // CA total mensuel (pour le graphique en colonnes)
  const caByMonth: Record<string, number> = {}
  for (const m of chartMonths) caByMonth[m] = chartSites.reduce((sum, si) => sum + (perSiteMonth[si][m] || 0), 0)
  const maxBar = Math.max(1, ...chartMonths.map(m => caByMonth[m]))

  // ── Mutations ─────────────────────────────────────────────────────────────
  const mark = () => setDirty(true)
  const addPlatform = () => {
    const p = newPlatform.trim()
    if (!p || platforms.includes(p)) { setNewPlatform(''); return }
    setPlatforms([...platforms, p]); setNewPlatform(''); mark()
  }
  const removePlatform = (p: string) => {
    if (!confirm(`Retirer la colonne « ${p} » ? (les ventes déjà enregistrées restent comptées dans le CA)`)) return
    setPlatforms(platforms.filter(x => x !== p)); mark()
  }
  const toggleReg = (siteId: string, p: string) => {
    setRegistrations(prev => ({ ...prev, [siteId]: { ...(prev[siteId] || {}), [p]: !(prev[siteId]?.[p]) } })); mark()
  }
  const removeSite = (id: string) => { setRemovedSites([...removedSites, id]); mark() }
  const restoreSite = (id: string) => { setRemovedSites(removedSites.filter(x => x !== id)); mark() }

  const addSale = () => {
    if (!saleSite || !salePlatform || !salePrice) { alert('Site, plateforme et prix HT sont requis.'); return }
    const price = parseFloat(salePrice.replace(',', '.'))
    if (isNaN(price)) { alert('Prix HT invalide.'); return }
    setSales([{ id: uid(), site: saleSite, platform: salePlatform, price_ht: price, date: saleDate, note: saleNote.trim() }, ...sales])
    setSalePrice(''); setSaleNote(''); mark()
  }
  const deleteSale = (id: string) => {
    const s = sales.find(x => x.id === id)
    if (!s) return
    if (!confirm(`Supprimer cette vente ?\n\n${frDate(s.date)} · ${siteName(s.site)} · ${s.platform} · ${euro(s.price_ht)} HT${s.note ? `\n${s.note}` : ''}`)) return
    setSales(sales.filter(x => x.id !== id)); mark()
  }

  // édition d'une vente
  const [editSaleId, setEditSaleId] = useState<string | null>(null)
  const [es, setEs] = useState({ site: '', platform: '', price_ht: '', date: '', note: '' })
  const startEditSale = (s: Sale) => { setEditSaleId(s.id); setEs({ site: s.site, platform: s.platform, price_ht: String(s.price_ht), date: s.date, note: s.note || '' }) }
  const saveEditSale = () => {
    const price = parseFloat(es.price_ht.replace(',', '.'))
    if (isNaN(price)) { alert('Prix HT invalide.'); return }
    setSales(sales.map(s => s.id === editSaleId ? { ...s, site: es.site, platform: es.platform, price_ht: price, date: es.date, note: es.note.trim() } : s))
    setEditSaleId(null); mark()
  }

  async function save() {
    setSaving(true); setSaveMsg('')
    const r = await fetch('/api/link-sales', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platforms, removed_sites: removedSites, registrations, sales }),
    })
    const d = await r.json()
    setSaving(false)
    if (d.ok) { setDirty(false); setSaveMsg('✓ Enregistré') } else { setSaveMsg('✗ ' + (d.error || 'Erreur')) }
    setTimeout(() => setSaveMsg(''), 3500)
  }

  if (loading) return <div style={{ color: C.dim }}>Chargement…</div>

  const th: React.CSSProperties = { padding: '10px 12px', textAlign: 'left', fontSize: 11, color: C.dim, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap' }
  const td: React.CSSProperties = { padding: '10px 12px', fontSize: 13, color: C.text, borderBottom: `1px solid ${C.border}` }
  const inputStyle: React.CSSProperties = { padding: '9px 12px', borderRadius: 8, background: C.input, border: `1px solid ${C.border}`, color: C.text, fontSize: 13, outline: 'none', boxSizing: 'border-box' }

  return (
    <div style={{ maxWidth: 1200 }}>
      {/* En-tête */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <h1 style={{ fontSize: 22, color: C.text, margin: 0 }}>🔗 Vente de liens</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {saving && <span style={{ fontSize: 12, color: C.dim }}>💾 Enregistrement…</span>}
          {!saving && saveMsg && <span style={{ fontSize: 12, color: saveMsg.startsWith('✓') ? C.accent : '#FC8181' }}>{saveMsg}</span>}
          {!saving && !saveMsg && dirty && <span style={{ fontSize: 12, color: '#F6AD55' }}>Modifications en attente…</span>}
          {!saving && !saveMsg && !dirty && <span style={{ fontSize: 12, color: C.faint }}>✓ Tout est enregistré</span>}
          <button onClick={save} disabled={saving}
            style={{ padding: '9px 20px', borderRadius: 8, border: 'none', fontWeight: 600, fontSize: 13,
              background: saving ? C.border : 'linear-gradient(135deg, #00D4AA, #0090FF)',
              color: saving ? C.faint : '#fff', cursor: saving ? 'not-allowed' : 'pointer' }}>
            {saving ? '⏳…' : '💾 Enregistrer'}
          </button>
        </div>
      </div>
      <p style={{ fontSize: 13, color: C.faint, marginTop: 0, marginBottom: 24, lineHeight: 1.5 }}>
        Suivi de tes inscriptions sur les plateformes de vente de liens et du chiffre d'affaires par site et par plateforme.
      </p>

      {/* ── Matrice inscriptions ─────────────────────────────────────────── */}
      <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20, marginBottom: 24 }}>
        <div style={{ fontSize: 15, color: C.text, fontWeight: 600, marginBottom: 4 }}>Inscriptions par plateforme</div>
        <div style={{ fontSize: 12, color: C.faint, marginBottom: 16 }}>Coche une case quand le site est inscrit sur la plateforme. Ajoute tes plateformes manuellement.</div>

        {/* Ajout plateforme */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          <input value={newPlatform} onChange={e => setNewPlatform(e.target.value)} onKeyDown={e => e.key === 'Enter' && addPlatform()}
            placeholder="Nom d'une plateforme (ex: Linkavista, Rocketlink…)" style={{ ...inputStyle, flex: 1, maxWidth: 340 }} />
          <button onClick={addPlatform} style={{ padding: '9px 16px', borderRadius: 8, border: `1px solid ${C.accent}`, background: 'transparent', color: C.accent, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>+ Ajouter une colonne</button>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ ...th, position: 'sticky', left: 0, background: C.card }}>Site</th>
                {platforms.map(p => (
                  <th key={p} style={{ ...th, textAlign: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                      {p}
                      <span onClick={() => removePlatform(p)} title="Retirer la colonne" style={{ cursor: 'pointer', color: C.faint, fontSize: 13 }}>✕</span>
                    </div>
                  </th>
                ))}
                {platforms.length === 0 && <th style={{ ...th, color: C.faint, fontStyle: 'italic' }}>Ajoute une plateforme →</th>}
                <th style={{ ...th, textAlign: 'center' }}>CA site</th>
                <th style={th}></th>
              </tr>
            </thead>
            <tbody>
              {activeSites.map(s => (
                <tr key={s.id}>
                  <td style={{ ...td, position: 'sticky', left: 0, background: C.card, fontWeight: 500 }}>{s.name}</td>
                  {platforms.map(p => (
                    <td key={p} style={{ ...td, textAlign: 'center' }}>
                      <span onClick={() => toggleReg(s.id, p)}
                        title={registrations[s.id]?.[p] ? 'Inscrit — clique pour passer en « non inscrit »' : 'Non inscrit — clique pour passer en « inscrit »'}
                        style={{
                          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                          width: 26, height: 26, borderRadius: '50%', cursor: 'pointer', fontSize: 14, fontWeight: 700,
                          userSelect: 'none',
                          background: registrations[s.id]?.[p] ? 'rgba(0,212,170,0.15)' : 'rgba(252,129,129,0.12)',
                          color: registrations[s.id]?.[p] ? C.accent : '#FC8181',
                          border: `1px solid ${registrations[s.id]?.[p] ? C.accent : '#FC8181'}`,
                        }}>
                        {registrations[s.id]?.[p] ? '✓' : '✗'}
                      </span>
                    </td>
                  ))}
                  {platforms.length === 0 && <td style={td}></td>}
                  <td style={{ ...td, textAlign: 'center', color: caBySite[s.id] ? C.accent : C.faint, fontWeight: 600 }}>{euro(caBySite[s.id] || 0)}</td>
                  <td style={{ ...td, textAlign: 'center' }}>
                    <span onClick={() => removeSite(s.id)} title="Retirer ce site du tableau" style={{ cursor: 'pointer', color: C.faint, fontSize: 14 }}>🗑</span>
                  </td>
                </tr>
              ))}
              {activeSites.length === 0 && (
                <tr><td colSpan={platforms.length + 3} style={{ ...td, color: C.faint, textAlign: 'center', padding: 20 }}>Aucun site dans le tableau.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Sites retirés */}
        {removed.length > 0 && (
          <div style={{ marginTop: 16, paddingTop: 14, borderTop: `1px solid ${C.border}` }}>
            <div style={{ fontSize: 11, color: C.faint, marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Sites retirés (sans vente de liens)</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {removed.map(s => (
                <span key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '5px 10px', borderRadius: 20, background: C.input, border: `1px solid ${C.border}`, fontSize: 12, color: C.dim }}>
                  {s.name}
                  <span onClick={() => restoreSite(s.id)} title="Remettre dans le tableau" style={{ cursor: 'pointer', color: C.accent }}>↩ remettre</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ── Suivi CA ─────────────────────────────────────────────────────── */}
      <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20, marginBottom: 24 }}>
        <div style={{ fontSize: 15, color: C.text, fontWeight: 600, marginBottom: 4 }}>Enregistrer une vente</div>
        <div style={{ fontSize: 12, color: C.faint, marginBottom: 16 }}>Indique chaque vente de lien avec son prix HT.</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select value={saleSite} onChange={e => setSaleSite(e.target.value)} style={{ ...inputStyle, minWidth: 180 }}>
            <option value="">Site…</option>
            {activeSites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select value={salePlatform} onChange={e => setSalePlatform(e.target.value)} style={{ ...inputStyle, minWidth: 150 }}>
            <option value="">Plateforme…</option>
            {platforms.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
          <input value={salePrice} onChange={e => setSalePrice(e.target.value)} placeholder="Prix HT" inputMode="decimal" style={{ ...inputStyle, width: 110 }} />
          <input type="date" value={saleDate} onChange={e => setSaleDate(e.target.value)} style={{ ...inputStyle, width: 150 }} />
          <input value={saleNote} onChange={e => setSaleNote(e.target.value)} placeholder="Note (optionnel)" style={{ ...inputStyle, flex: 1, minWidth: 140 }} />
          <button onClick={addSale} style={{ padding: '9px 18px', borderRadius: 8, border: 'none', background: 'linear-gradient(135deg, #00D4AA, #0090FF)', color: '#fff', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>+ Ajouter</button>
        </div>
      </div>

      {/* Récap CA */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 24 }}>
        <div style={{ background: 'linear-gradient(135deg, rgba(0,212,170,0.12), rgba(0,144,255,0.08))', border: `1px solid ${C.accent}`, borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: 11, color: C.dim, textTransform: 'uppercase', letterSpacing: '0.04em' }}>CA total (HT)</div>
          <div style={{ fontSize: 24, color: C.text, fontWeight: 700, marginTop: 4 }}>{euro(caTotal)}</div>
        </div>
        {soldRevenue.length > 0 && (
          <div style={{ background: C.card, border: '1px solid #D4A43C', borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 11, color: C.dim, textTransform: 'uppercase', letterSpacing: '0.04em' }}>🔒 {SOLD_PLATFORM}</div>
            <div style={{ fontSize: 20, color: C.text, fontWeight: 700, marginTop: 4 }}>{euro(caSold)}</div>
          </div>
        )}
        {platforms.map(p => (
          <div key={p} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 11, color: C.dim, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{p}</div>
            <div style={{ fontSize: 20, color: C.text, fontWeight: 700, marginTop: 4 }}>{euro(caByPlatform[p] || 0)}</div>
          </div>
        ))}
      </div>

      {/* Historique des ventes */}
      <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20 }}>
        <div style={{ fontSize: 15, color: C.text, fontWeight: 600, marginBottom: 16 }}>Ventes enregistrées ({sales.length})</div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={th}>Date</th><th style={th}>Site</th><th style={th}>Plateforme</th>
                <th style={{ ...th, textAlign: 'right' }}>Prix HT</th><th style={th}>Note</th><th style={th}></th>
              </tr>
            </thead>
            <tbody>
              {sales.length === 0 && <tr><td colSpan={6} style={{ ...td, color: C.faint, textAlign: 'center', padding: 20 }}>Aucune vente enregistrée.</td></tr>}
              {[...sales].sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(s => {
                if (editSaleId === s.id) {
                  const ei: React.CSSProperties = { ...td, padding: '6px 8px' }
                  const eInp: React.CSSProperties = { width: '100%', padding: '6px 8px', background: C.bg, border: `1px solid ${C.border}`, borderRadius: 6, color: C.text, fontSize: 12.5, outline: 'none', boxSizing: 'border-box' }
                  return (
                    <tr key={s.id} style={{ background: 'rgba(0,212,170,.05)' }}>
                      <td style={ei}><input type="date" value={es.date} onChange={e => setEs({ ...es, date: e.target.value })} style={eInp} /></td>
                      <td style={ei}>
                        <select value={es.site} onChange={e => setEs({ ...es, site: e.target.value })} style={eInp}>
                          {activeSites.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                        </select>
                      </td>
                      <td style={ei}>
                        <select value={es.platform} onChange={e => setEs({ ...es, platform: e.target.value })} style={eInp}>
                          {platforms.map(p => <option key={p} value={p}>{p}</option>)}
                        </select>
                      </td>
                      <td style={ei}><input type="number" step="0.01" value={es.price_ht} onChange={e => setEs({ ...es, price_ht: e.target.value })} style={{ ...eInp, textAlign: 'right' }} /></td>
                      <td style={ei}><input value={es.note} onChange={e => setEs({ ...es, note: e.target.value })} style={eInp} /></td>
                      <td style={{ ...ei, textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <span onClick={saveEditSale} title="Enregistrer" style={{ cursor: 'pointer', color: C.accent, marginRight: 10 }}>✓</span>
                        <span onClick={() => setEditSaleId(null)} title="Annuler" style={{ cursor: 'pointer', color: C.faint }}>✕</span>
                      </td>
                    </tr>
                  )
                }
                return (
                  <tr key={s.id}>
                    <td style={{ ...td, color: C.dim, whiteSpace: 'nowrap' }}>{frDate(s.date)}</td>
                    <td style={td}>{siteName(s.site)}</td>
                    <td style={td}>{s.platform}</td>
                    <td style={{ ...td, textAlign: 'right', color: C.accent, fontWeight: 600, whiteSpace: 'nowrap' }}>{euro(s.price_ht)}</td>
                    <td style={{ ...td, color: C.dim }}>{s.note}</td>
                    <td style={{ ...td, textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <span onClick={() => startEditSale(s)} title="Modifier" style={{ cursor: 'pointer', color: C.faint, marginRight: 10 }}>✏️</span>
                      <span onClick={() => deleteSale(s.id)} title="Supprimer" style={{ cursor: 'pointer', color: C.faint }}>🗑</span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── CA total mois par mois (colonnes) ─────────────────────────────── */}
      <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20, marginTop: 24 }}>
        <div style={{ fontSize: 15, color: C.text, fontWeight: 600, marginBottom: 4 }}>Évolution du CA (mois par mois)</div>
        <div style={{ fontSize: 12, color: C.faint, marginBottom: 16 }}>Chiffre d'affaires HT total par mois, tous sites confondus (ventes de liens + positions vendues dans les classements).</div>
        {chartMonths.length === 0 ? (
          <div style={{ fontSize: 13, color: C.faint, padding: 20, textAlign: 'center' }}>Aucune vente enregistrée pour le moment.</div>
        ) : (
          <svg viewBox="0 0 820 320" style={{ width: '100%', height: 'auto', display: 'block' }}>
            {(() => {
              const cw = 820, ch = 320, ml = 20, mr = 20, mt = 34, mb = 40
              const pw = cw - ml - mr, ph = ch - mt - mb
              const slot = pw / chartMonths.length
              const bw = Math.min(64, slot * 0.6)
              return chartMonths.map((m, i) => {
                const v = caByMonth[m]
                const h = ph * (v / maxBar)
                const x = ml + i * slot + (slot - bw) / 2
                const y = mt + ph - h
                return (
                  <g key={m}>
                    <rect x={x} y={y} width={bw} height={h} rx={4} fill={SITE_COLORS[i % SITE_COLORS.length]} />
                    <text x={x + bw / 2} y={y - 7} textAnchor="middle" fontSize={12.5} fontWeight={700} fill={C.text}>{euro(v)}</text>
                    <text x={x + bw / 2} y={ch - mb + 20} textAnchor="middle" fontSize={11} fill={C.dim}>{fmtMonth(m)}</text>
                  </g>
                )
              })
            })()}
          </svg>
        )}
      </div>

      {/* ── Évolution du CA par site (mois par mois) ──────────────────────── */}
      <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20, marginTop: 24 }}>
        <div style={{ fontSize: 15, color: C.text, fontWeight: 600, marginBottom: 4 }}>Évolution du CA par site</div>
        <div style={{ fontSize: 12, color: C.faint, marginBottom: 16 }}>Chiffre d'affaires HT mois par mois, une courbe par site (ventes de liens + positions vendues dans les classements).</div>
        {chartMonths.length === 0 ? (
          <div style={{ fontSize: 13, color: C.faint, padding: 20, textAlign: 'center' }}>Aucune vente enregistrée pour le moment.</div>
        ) : (
          <>
            <svg viewBox={`0 0 ${CW} ${CH}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
              {/* grille + labels Y */}
              {[0, 0.25, 0.5, 0.75, 1].map((f, i) => {
                const v = maxMonthly * (1 - f)
                const y = MT + plotH * f
                return (
                  <g key={i}>
                    <line x1={ML} y1={y} x2={CW - MR} y2={y} stroke={C.border} strokeWidth={1} />
                    <text x={ML - 8} y={y + 4} textAnchor="end" fontSize={11} fill={C.faint}>{Math.round(v)}€</text>
                  </g>
                )
              })}
              {/* labels X (mois) */}
              {chartMonths.map((m, i) => (
                <text key={m} x={xAt(i)} y={CH - MB + 20} textAnchor="middle" fontSize={11} fill={C.dim}>{fmtMonth(m)}</text>
              ))}
              {/* une courbe par site */}
              {chartSites.map((si, idx) => {
                if (hiddenSites.includes(si)) return null
                const col = SITE_COLORS[idx % SITE_COLORS.length]
                const pts = chartMonths.map((m, i) => `${xAt(i)},${yAt(perSiteMonth[si][m] || 0)}`).join(' ')
                return (
                  <g key={si}>
                    <polyline points={pts} fill="none" stroke={col} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
                    {chartMonths.map((m, i) => (
                      <circle key={m} cx={xAt(i)} cy={yAt(perSiteMonth[si][m] || 0)} r={3.5} fill={col} />
                    ))}
                  </g>
                )
              })}
              {/* montant de CA sur chaque point (étiquettes espacées pour ne pas se chevaucher) */}
              {chartMonths.map((m, i) => {
                const pts = chartSites
                  .map((si, idx) => ({ si, col: SITE_COLORS[idx % SITE_COLORS.length], v: perSiteMonth[si][m] || 0 }))
                  .filter(p => p.v > 0 && !hiddenSites.includes(p.si))
                  .map(p => ({ ...p, py: yAt(p.v) }))
                  .sort((a, b) => a.py - b.py)
                let prev = -Infinity
                return pts.map(p => {
                  const ly = Math.max(p.py - 9, prev + 14)
                  prev = ly
                  const anchor = chartMonths.length > 1 && i === 0 ? 'start' : chartMonths.length > 1 && i === chartMonths.length - 1 ? 'end' : 'middle'
                  const lx = anchor === 'start' ? xAt(i) - 4 : anchor === 'end' ? xAt(i) + 4 : xAt(i)
                  return (
                    <text key={m + p.si} x={lx} y={ly} textAnchor={anchor} fontSize={11.5} fontWeight={700} fill={p.col}
                      stroke={C.card} strokeWidth={3.5} paintOrder="stroke" strokeLinejoin="round">{euro(p.v)}</text>
                  )
                })
              })}
            </svg>
            {/* légende */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 18px', marginTop: 14 }}>
              {chartSites.map((si, idx) => {
                const off = hiddenSites.includes(si)
                return (
                  <div key={si} onClick={() => setHiddenSites(off ? hiddenSites.filter(x => x !== si) : [...hiddenSites, si])}
                    title={off ? 'Afficher ce site' : 'Masquer ce site'}
                    style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: C.dim, cursor: 'pointer', userSelect: 'none', opacity: off ? 0.4 : 1, textDecoration: off ? 'line-through' : 'none' }}>
                    <span style={{ width: 12, height: 12, borderRadius: 3, background: off ? 'transparent' : SITE_COLORS[idx % SITE_COLORS.length], border: `2px solid ${SITE_COLORS[idx % SITE_COLORS.length]}`, boxSizing: 'border-box', display: 'inline-block' }} />
                    {siteName(si)}
                    <span style={{ color: C.faint }}>· {euro(caBySite[si] || 0)}</span>
                  </div>
                )
              })}
              {chartSites.length > 1 && (
                <div style={{ display: 'flex', gap: 10, fontSize: 12, marginLeft: 'auto' }}>
                  <span onClick={() => setHiddenSites([])} style={{ cursor: 'pointer', color: C.accent }}>Tout afficher</span>
                  <span onClick={() => setHiddenSites([...chartSites])} style={{ cursor: 'pointer', color: C.faint }}>Tout masquer</span>
                </div>
              )}
            </div>
            <div style={{ fontSize: 11.5, color: C.faint, marginTop: 8 }}>Cliquez sur un site de la légende pour l'afficher ou le masquer.</div>
          </>
        )}
      </div>

      {/* ── CA par site (barres horizontales, par période) ────────────────── */}
      {(() => {
        const now = new Date()
        const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
        const curM = ym(now)
        const prevM = ym(new Date(now.getFullYear(), now.getMonth() - 1, 1))
        const yearStart = ym(new Date(now.getFullYear(), now.getMonth() - 11, 1))
        const inPeriod = (date: string) => {
          const m = (date || '').slice(0, 7)
          if (barPeriod === 'all') return true
          if (!/^\d{4}-\d{2}$/.test(m)) return false
          if (barPeriod === 'cur') return m === curM
          if (barPeriod === 'prev') return m === prevM
          return m >= yearStart && m <= curM
        }
        const bySite: Record<string, number> = {}
        for (const r of revenue) if (inPeriod(r.date)) bySite[r.site] = (bySite[r.site] || 0) + r.price_ht
        const rows = Object.entries(bySite).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
        const max = Math.max(1, ...rows.map(r => r[1]))
        const tot = rows.reduce((t, r) => t + r[1], 0)
        const colorOf = (si: string) => { const i = chartSites.indexOf(si); return SITE_COLORS[(i < 0 ? 0 : i) % SITE_COLORS.length] }
        const periods: [typeof barPeriod, string][] = [['cur', 'Mois en cours'], ['prev', 'Mois dernier'], ['year', '12 derniers mois'], ['all', 'Depuis le début']]
        return (
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20, marginTop: 24 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 15, color: C.text, fontWeight: 600 }}>CA par site</div>
                <div style={{ fontSize: 12, color: C.faint, marginTop: 4 }}>Chiffre d'affaires HT par site sur la période choisie (ventes de liens + positions vendues). Total : <b style={{ color: C.text }}>{euro(tot)}</b></div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {periods.map(([k, label]) => (
                  <button key={k} onClick={() => setBarPeriod(k)}
                    style={{ padding: '6px 12px', borderRadius: 8, fontSize: 12.5, fontWeight: 600, cursor: 'pointer',
                      background: barPeriod === k ? C.accent : 'transparent', color: barPeriod === k ? '#0A0E1A' : C.dim,
                      border: `1px solid ${barPeriod === k ? C.accent : C.border}` }}>{label}</button>
                ))}
              </div>
            </div>
            {rows.length === 0 ? (
              <div style={{ fontSize: 13, color: C.faint, padding: 20, textAlign: 'center' }}>Aucune vente sur cette période.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {rows.map(([si, v]) => (
                  <div key={si} style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 200px) 1fr', alignItems: 'center', gap: 12 }}>
                    <div style={{ fontSize: 13, color: C.text, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={siteName(si)}>{siteName(si)}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ height: 22, width: `${Math.max(2, (v / max) * 82)}%`, background: colorOf(si), borderRadius: '0 4px 4px 0' }} />
                      <span style={{ fontSize: 13, fontWeight: 700, color: C.text, whiteSpace: 'nowrap' }}>{euro(v)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })()}

      {/* ── Positions vendues dans les classements ─────────────────────────── */}
      {(() => {
        const rows = Object.entries(soldPos).flatMap(([site, items]) => (items || []).map(i => ({ ...i, site })))
          .filter(r => {
            if (!soldFilter.trim()) return true
            const q = soldFilter.toLowerCase()
            return [siteName(r.site), r.categorie, r.marque, r.contact].some(x => (x || '').toLowerCase().includes(q))
          })
          .sort((a, b) => siteName(a.site).localeCompare(siteName(b.site)) || (a.categorie || '').localeCompare(b.categorie || '') || a.position - b.position)
        const total = rows.reduce((t, r) => t + (Number(r.prix) || 0), 0)
        const count = Object.values(soldPos).reduce((n, l) => n + (l || []).length, 0)
        return (
          <div style={{ marginTop: 28, background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 4 }}>
              <h2 style={{ fontSize: 17, color: C.text, margin: 0 }}>🔒 Positions vendues dans les classements</h2>
              <span style={{ fontSize: 13, color: C.dim }}>{count} position(s) vendue(s){total ? ` · ${euro(total)} HT` : ''}</span>
            </div>
            <div style={{ fontSize: 12, color: C.faint, marginBottom: 14 }}>
              Positions bloquées à vie via « € Position vendue » dans l'éditeur de classements de chaque site. À vérifier avant de revendre une place.
            </div>
            {count > 0 && (
              <input value={soldFilter} onChange={e => setSoldFilter(e.target.value)} placeholder="Filtrer : site, classement, marque, contact…"
                style={{ ...inputStyle, width: '100%', marginBottom: 12 }} />
            )}
            {count === 0 ? (
              <div style={{ color: C.faint, fontSize: 13, padding: '10px 0' }}>Aucune position vendue pour l'instant.</div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead><tr>
                    {['Site', 'Classement', 'Position', 'Marque', 'Contact acheteur', 'Prix HT', 'Vendu le'].map(h => <th key={h} style={th}>{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {rows.map(r => (
                      <tr key={`${r.site}-${r.classement}-${r.slug}`}>
                        <td style={td}>{siteName(r.site)}</td>
                        <td style={td}>
                          <a href={`/sites/${r.site}/classements`} style={{ color: C.text, textDecoration: 'none' }}>{r.categorie}</a>
                          {r.url && (
                            <a href={r.url} target="_blank" rel="noopener noreferrer"
                               style={{ display: 'block', marginTop: 3, fontSize: 11, color: C.faint, textDecoration: 'none', wordBreak: 'break-all' }}>
                              {r.url.replace(/^https?:\/\//, '')}</a>
                          )}
                        </td>
                        <td style={td}><span style={{ fontWeight: 800, color: '#D4A43C' }}>#{r.position}</span></td>
                        <td style={{ ...td, fontWeight: 600 }}>{r.marque}</td>
                        <td style={{ ...td, color: C.dim }}>{r.contact || '—'}</td>
                        <td style={td}>{r.prix != null && r.prix !== ('' as any) ? euro(Number(r.prix)) : '—'}</td>
                        <td style={{ ...td, color: C.dim }}>{frDate(r.date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )
      })()}
    </div>
  )
}
