import { useEffect, useState } from 'react'
import { AnimatePresence, m } from 'framer-motion'
import { useT } from '../../i18n/lang.js'
import { formatPrice } from '../../data/houses.js'
import AddressPicker from '../../components/AddressPicker/AddressPicker.jsx'
import { createAddress, deleteAddress, deliveryZones, listAddresses, toPlace, updateAddress } from '../../lib/addresses.js'
import { directionsUrl } from '../../lib/googleMaps.js'
import { ease, inputClass } from './accountUi.jsx'

const EMPTY_PLACE = { street: '', lat: null, lng: null, placeId: null, source: null, accuracy: null }

/**
 * Mon compte › Adresses : les adresses enregistrées (avec leur point sur la carte).
 * Ajouter, modifier (carte), choisir par défaut, supprimer. Une adresse livrée est aussi retenue
 * automatiquement après une commande. « Hors zone » : la commune n'est pas encore livrée.
 */
export default function Addresses() {
  const t = useT()
  const [list, setList] = useState(null)
  const [zones, setZones] = useState([])
  const [editing, setEditing] = useState(null) // null | 'new' | id de l'adresse
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    Promise.all([listAddresses(), deliveryZones().catch(() => [])])
      .then(([a, z]) => alive && (setList(a), setZones(z)))
      .catch((err) => alive && setError(err.message))
    return () => {
      alive = false
    }
  }, [])

  const refresh = () => listAddresses().then(setList).catch((err) => setError(err.message))

  const makeDefault = async (a) => {
    try {
      await updateAddress(a.id, { isDefault: true })
      await refresh()
    } catch (err) {
      setError(err.message)
    }
  }
  const remove = async (a) => {
    if (!window.confirm(t('Supprimer l’adresse « {l} » ?', { l: a.label || a.street }))) return
    try {
      await deleteAddress(a.id)
      await refresh()
    } catch (err) {
      setError(err.message)
    }
  }

  if (!list) return <p className="text-[14px] text-ink/60">{error ? t(error) : t('Chargement de vos adresses…')}</p>

  return (
    <div>
      <p className="mb-5 text-[13px] text-ink/60">{t('Vos adresses de livraison, avec leur point sur la carte. Celle de votre dernière commande est retenue automatiquement.')}</p>
      {error && <p className="mb-4 text-[13px] text-celio" role="alert">{t(error)}</p>}

      {list.length === 0 && editing !== 'new' && <p className="mb-4 text-[14px] text-ink/70">{t('Aucune adresse enregistrée pour l’instant.')}</p>}

      <ul className="grid gap-4 md:grid-cols-2">
        {list.map((a) =>
          editing === a.id ? (
            <li key={a.id} className="md:col-span-2">
              <AddressForm
                initial={a}
                zones={zones}
                onCancel={() => setEditing(null)}
                onSave={async (data) => {
                  await updateAddress(a.id, data)
                  await refresh()
                  setEditing(null)
                }}
              />
            </li>
          ) : (
            <li key={a.id} className="flex flex-col gap-2 rounded-xl border border-[#e6e1d6] p-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[15px] font-medium">{a.label || t('Adresse')}</p>
                {a.isDefault && <span className="caps text-[9px] text-gold">{t('Par défaut')}</span>}
              </div>
              <p className="text-[14px] leading-[1.6] text-ink/75">
                {a.street}
                {a.landmark && (
                  <>
                    <br />
                    {t('Repère')} : {a.landmark}
                  </>
                )}
              </p>
              <p className={`text-[12px] ${a.deliverable ? 'text-[#2f6b40]' : 'text-celio'}`}>
                {a.deliverable ? t('Livraison à {c} · {p}', { c: a.commune, p: formatPrice(a.fee) }) : t('Hors zone : livraison pas disponible pour le moment')}
              </p>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
                <button type="button" onClick={() => setEditing(a.id)} className="underline underline-offset-4">{t('Modifier')}</button>
                {!a.isDefault && <button type="button" onClick={() => makeDefault(a)} className="underline underline-offset-4">{t('Choisir par défaut')}</button>}
                <button type="button" onClick={() => remove(a)} className="text-celio underline underline-offset-4">{t('Supprimer')}</button>
                {a.lat != null && <a href={directionsUrl(a.lat, a.lng)} target="_blank" rel="noreferrer" className="text-ink/60 underline underline-offset-4">{t('Voir sur la carte')}</a>}
              </div>
            </li>
          ),
        )}
      </ul>

      <AnimatePresence initial={false}>
        {editing === 'new' ? (
          <m.div key="new" className="mt-6" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease }}>
            <AddressForm
              zones={zones}
              onCancel={() => setEditing(null)}
              onSave={async (data) => {
                await createAddress(data)
                await refresh()
                setEditing(null)
              }}
            />
          </m.div>
        ) : (
          list.length < 10 && (
            <button type="button" onClick={() => setEditing('new')} className="caps mt-6 h-12 border border-ink px-6 text-[11px] transition-colors hover:bg-ink hover:text-white">
              + {t('Ajouter une adresse')}
            </button>
          )
        )}
      </AnimatePresence>
    </div>
  )
}

/** Formulaire d'une adresse : nom, carte (épingle obligatoire), repère */
function AddressForm({ initial, zones, onSave, onCancel }) {
  const t = useT()
  const [label, setLabel] = useState(initial?.label ?? '')
  const [landmark, setLandmark] = useState(initial?.landmark ?? '')
  const [place, setPlace] = useState(initial ? toPlace(initial) : EMPTY_PLACE)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng)) return setError('Placez l’épingle sur la carte : cherchez votre adresse, touchez la carte ou utilisez « Me localiser ».')
    if (!place.street.trim()) return setError('Écrivez votre adresse (avenue, numéro).')
    setSaving(true)
    try {
      await onSave({
        label: label.trim() || undefined,
        street: place.street.trim(),
        landmark: landmark.trim() || undefined,
        lat: place.lat,
        lng: place.lng,
        placeId: place.placeId || undefined,
        source: place.source || undefined,
      })
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid max-w-[640px] gap-4 rounded-xl border border-ink p-5">
      <p className="text-[15px] font-medium">{initial ? t('Modifier l’adresse') : t('Nouvelle adresse')}</p>
      <input aria-label={t('Nom de l’adresse (Maison, Bureau…)')} placeholder={t('Nom de l’adresse (Maison, Bureau…)')} value={label} onChange={(e) => setLabel(e.target.value)} className={inputClass(false)} />
      <AddressPicker
        id={initial ? `addr-${initial.id}` : 'addr-new'}
        value={place}
        onChange={(next) => {
          setPlace(next)
          setError('')
        }}
        zones={zones}
        error={error}
      />
      <input aria-label={t('Point de repère pour le livreur')} placeholder={t('Point de repère pour le livreur')} value={landmark} onChange={(e) => setLandmark(e.target.value)} className={inputClass(false)} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={saving} className="caps h-12 flex-1 bg-ink px-6 text-[11px] text-white disabled:opacity-60">
          {saving ? t('Enregistrement…') : t('Enregistrer')}
        </button>
        <button type="button" onClick={onCancel} className="caps h-12 border border-ink px-6 text-[11px]">
          {t('Annuler')}
        </button>
      </div>
    </form>
  )
}
