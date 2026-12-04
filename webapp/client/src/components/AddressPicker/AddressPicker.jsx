import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { AnimatePresence, m } from 'framer-motion'
import { useT } from '../../i18n/lang.js'
import { formatPrice } from '../../data/houses.js'
import { MAP_ID, hasMapsKey, mapsLibraries } from '../../lib/googleMaps.js'
import { GOMBE_CENTER, deliveryZoneFor } from '../../lib/deliveryZones.js'

const ease = [0.22, 1, 0.36, 1]
const KINSHASA = { lat: -4.33, lng: 15.31 }

// « …, République démocratique du Congo » : inutile dans l'adresse affichée
const tidy = (s) => String(s ?? '').replace(/,\s*(République démocratique du Congo|Democratic Republic of the Congo|RD Congo|RDC|DRC)\s*$/i, '').trim()
const coord = (p) => ({ lat: typeof p.lat === 'function' ? p.lat() : p.lat, lng: typeof p.lng === 'function' ? p.lng() : p.lng })

// Épingle kclick : goutte orange avec une maison (comme sur la maquette)
function pinElement() {
  const el = document.createElement('div')
  el.innerHTML = `<svg width="40" height="50" viewBox="0 0 40 50" aria-hidden="true" style="display:block;filter:drop-shadow(0 6px 8px rgba(0,0,0,.25))">
    <path d="M20 49C20 49 4 30.5 4 19a16 16 0 1 1 32 0c0 11.5-16 30-16 30Z" fill="#ee4a1f"/>
    <path d="M12.5 19.5 20 13l7.5 6.5M14.5 18v8h11v-8" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`
  return el
}

/**
 * Adresse de livraison : écrire l'adresse (suggestions Google), ou placer l'épingle sur la carte
 * (glisser l'épingle, toucher la carte, « Me localiser »). L'épingle est obligatoire pour livrer.
 * Dès qu'elle est posée : livrable (commune, frais, délai) ou « Livraison pas disponible à cette adresse »
 * avec les communes livrées et le retrait en boutique.
 *
 *  value    : { street, lat, lng, placeId, source: 'suggestion' | 'carte' | 'gps', accuracy }
 *  onChange : (value) => void
 *  zones    : zones de livraison actives [{ commune, fee, delay }]
 *  onPickup : passer au retrait en boutique
 *  error    : message d'erreur du formulaire (adresse manquante, épingle à placer…)
 */
export default function AddressPicker({ value, onChange, zones, onPickup, error, id = 'co-address' }) {
  const t = useT()
  const listId = useId()
  const mapEl = useRef(null)
  const api = useRef({}) // map, marker, geocoder, places, session
  const valueRef = useRef(value)
  const [status, setStatus] = useState(hasMapsKey ? 'loading' : 'nokey') // loading | ready | error | nokey
  const [suggestions, setSuggestions] = useState([])
  const [active, setActive] = useState(-1)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState('') // locate | place
  const [notice, setNotice] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    valueRef.current = value
  }, [value])

  const emit = useCallback((patch) => {
    const next = { ...valueRef.current, ...patch }
    valueRef.current = next
    onChange(next)
  }, [onChange])

  // Adresse écrite d'un point (épingle déplacée, carte touchée, position du téléphone)
  const reverseGeocode = useCallback(async (point) => {
    const { geocoder } = api.current
    if (!geocoder) return
    try {
      const { results } = await geocoder.geocode({ location: point })
      const best = results?.find((r) => r.types?.includes('street_address') || r.types?.includes('premise')) ?? results?.[0]
      const cur = valueRef.current
      if (best && cur.lat === point.lat && cur.lng === point.lng) emit({ street: tidy(best.formatted_address) })
    } catch {
      /* pas d'adresse écrite pour ce point : le client peut l'écrire lui-même */
    }
  }, [emit])

  // Pose (ou déplace) l'épingle et centre la carte
  const placePin = useCallback((point, source, extra = {}) => {
    const p = coord(point)
    const { map, marker } = api.current
    if (marker) {
      marker.position = p
      marker.map = map
    }
    if (map) {
      map.panTo(p)
      if ((map.getZoom?.() ?? 17) < 16) map.setZoom(17)
    }
    emit({ lat: p.lat, lng: p.lng, source, placeId: extra.placeId ?? null, accuracy: extra.accuracy ?? null, ...(extra.street ? { street: extra.street } : {}) })
    if (!extra.street) reverseGeocode(p)
  }, [emit, reverseGeocode])

  // Les écouteurs de la carte appellent toujours la dernière version de placePin (la carte n'est créée qu'une fois)
  const handlers = useRef({})
  useEffect(() => {
    handlers.current = { placePin, title: t('Votre adresse de livraison') }
  }, [placePin, t])

  // Chargement de Google Maps et création de la carte (une seule fois, ou à « Réessayer »)
  useEffect(() => {
    if (!hasMapsKey) return
    let alive = true
    mapsLibraries()
      .then(({ core, marker, places, geocoding }) => {
        if (!alive || !mapEl.current) return
        const start = valueRef.current
        const hasPin = Number.isFinite(start.lat) && Number.isFinite(start.lng)
        const map = new core.Map(mapEl.current, {
          center: hasPin ? { lat: start.lat, lng: start.lng } : GOMBE_CENTER,
          zoom: hasPin ? 17 : 15,
          mapId: MAP_ID,
          disableDefaultUI: true,
          zoomControl: true,
          fullscreenControl: true,
          clickableIcons: false,
          gestureHandling: 'greedy',
        })
        const pin = new marker.AdvancedMarkerElement({
          map: hasPin ? map : null,
          position: hasPin ? { lat: start.lat, lng: start.lng } : null,
          gmpDraggable: true,
          content: pinElement(),
          title: handlers.current.title,
        })
        pin.addListener('dragend', () => pin.position && handlers.current.placePin(pin.position, 'carte'))
        map.addListener('click', (e) => e.latLng && handlers.current.placePin(e.latLng, 'carte'))
        api.current = { map, marker: pin, geocoder: new geocoding.Geocoder(), places, session: new places.AutocompleteSessionToken() }
        setStatus('ready')
      })
      .catch(() => alive && setStatus('error'))
    return () => {
      alive = false
    }
  }, [attempt])

  // Adresse changée de l'extérieur (adresse enregistrée choisie, effacement) : l'épingle suit
  useEffect(() => {
    const { map, marker } = api.current
    if (status !== 'ready' || !marker) return
    if (Number.isFinite(value.lat) && Number.isFinite(value.lng)) {
      const cur = marker.position && coord(marker.position)
      if (!cur || cur.lat !== value.lat || cur.lng !== value.lng || !marker.map) {
        marker.position = { lat: value.lat, lng: value.lng }
        marker.map = map
        map?.panTo({ lat: value.lat, lng: value.lng })
      }
    } else if (marker.map) marker.map = null
  }, [value.lat, value.lng, status])

  // Suggestions d'adresse (Google Places), limitées à la RDC et centrées sur Kinshasa
  const query = value.street ?? ''
  useEffect(() => {
    const { places, session } = api.current
    if (status !== 'ready' || !places || query.trim().length < 3 || !open) return
    let alive = true
    const id = setTimeout(async () => {
      try {
        const { suggestions: list } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: query,
          sessionToken: session,
          includedRegionCodes: ['cd'],
          locationBias: { center: KINSHASA, radius: 15000 },
          language: 'fr',
        })
        if (alive) {
          setSuggestions((list ?? []).filter((s) => s.placePrediction).slice(0, 5))
          setActive(-1)
        }
      } catch {
        if (alive) setSuggestions([])
      }
    }, 250)
    return () => {
      alive = false
      clearTimeout(id)
    }
  }, [query, status, open])

  const choose = async (s) => {
    setOpen(false)
    setSuggestions([])
    setBusy('place')
    try {
      const place = s.placePrediction.toPlace()
      await place.fetchFields({ fields: ['location', 'formattedAddress', 'displayName'] })
      const street = tidy(place.formattedAddress || s.placePrediction.text?.text)
      if (place.location) placePin(place.location, 'suggestion', { placeId: place.id ?? s.placePrediction.placeId, street })
      else emit({ street })
      // Une recherche terminée = une session Google terminée (facturation par session)
      api.current.session = new api.current.places.AutocompleteSessionToken()
    } catch {
      setNotice(t('Cette adresse n’a pas pu être placée sur la carte. Touchez la carte pour placer l’épingle.'))
    } finally {
      setBusy('')
    }
  }

  const locate = () => {
    setNotice('')
    if (!navigator.geolocation) return setNotice(t('La localisation n’est pas disponible sur cet appareil.'))
    setBusy('locate')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBusy('')
        const accuracy = Math.round(pos.coords.accuracy)
        placePin({ lat: pos.coords.latitude, lng: pos.coords.longitude }, 'gps', { accuracy })
        if (accuracy > 80) setNotice(t('Position approximative (± {n} m) : déplacez l’épingle jusqu’à votre porte.', { n: accuracy }))
      },
      (err) => {
        setBusy('')
        setNotice(err.code === 1 ? t('Localisation refusée : autorisez-la dans votre navigateur, ou placez l’épingle sur la carte.') : t('Position introuvable pour le moment : placez l’épingle sur la carte.'))
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    )
  }

  const clear = () => {
    const { marker } = api.current
    if (marker) marker.map = null
    emit({ street: '', lat: null, lng: null, placeId: null, source: null, accuracy: null })
    setSuggestions([])
    setNotice('')
  }

  const onKey = (e) => {
    if (!open || !suggestions.length) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => (i + 1) % suggestions.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1))
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault()
      choose(suggestions[active])
    } else if (e.key === 'Escape') setOpen(false)
  }

  const hasPin = Number.isFinite(value.lat) && Number.isFinite(value.lng)
  const zone = hasPin ? deliveryZoneFor(value.lat, value.lng, zones) : null
  const served = zones.map((z) => z.commune).join(', ')
  const showList = open && suggestions.length > 0

  return (
    <div className="flex flex-col gap-3">
      {/* Adresse écrite + suggestions */}
      <div className="relative">
        <label htmlFor={id} className="mb-1.5 block text-[12px]">
          {t('Adresse de livraison')} <span className="text-celio">*</span>
        </label>
        <div className={`flex h-12 items-center gap-2 rounded-lg border bg-white px-4 transition-colors focus-within:border-ink ${error ? 'border-celio' : 'border-ink/20'}`}>
          <input
            id={id}
            type="text"
            role="combobox"
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-err` : undefined}
            autoComplete="off"
            value={query}
            placeholder={t('Avenue, numéro, quartier…')}
            onChange={(e) => {
              emit({ street: e.target.value })
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={onKey}
            className="min-w-0 flex-1 bg-transparent text-[14px] outline-none"
          />
          {busy === 'place' && <span aria-hidden className="size-4 shrink-0 animate-spin rounded-full border-2 border-ink/20 border-t-ink" />}
          {query && (
            <button type="button" onClick={clear} aria-label={t('Effacer l’adresse')} className="-mr-1 grid size-8 shrink-0 place-items-center text-ink/60 hover:text-ink">
              ✕
            </button>
          )}
        </div>
        <AnimatePresence>
          {showList && (
            <m.ul
              id={listId}
              role="listbox"
              className="absolute inset-x-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-xl border border-ink/10 bg-white shadow-[0_18px_40px_rgba(0,0,0,0.12)]"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease }}
            >
              {suggestions.map((s, i) => {
                const p = s.placePrediction
                return (
                  <li
                    key={p.placeId ?? i}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === active}
                    onMouseDown={(e) => {
                      e.preventDefault()
                      choose(s)
                    }}
                    className={`cursor-pointer border-b border-ink/5 px-4 py-3 last:border-0 ${i === active ? 'bg-beige' : 'hover:bg-beige'}`}
                  >
                    <span className="block text-[14px]">{p.mainText?.text ?? p.text?.text}</span>
                    {p.secondaryText?.text && <span className="block text-[12px] text-ink/55">{tidy(p.secondaryText.text)}</span>}
                  </li>
                )
              })}
            </m.ul>
          )}
        </AnimatePresence>
        {error && <p id={`${id}-err`} className="mt-1 text-[11px] text-celio">{t(error)}</p>}
      </div>

      {/* Me localiser */}
      <button
        type="button"
        onClick={locate}
        disabled={status !== 'ready' || busy === 'locate'}
        className="flex w-fit items-center gap-2 text-[13px] underline-offset-4 hover:underline disabled:opacity-50"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 1 1 13 0c0 4.8-6.5 11-6.5 11Z" />
          <circle cx="12" cy="10" r="2.3" />
        </svg>
        {busy === 'locate' ? t('Localisation…') : t('Me localiser')}
      </button>

      {/* Carte */}
      <div className="relative h-[clamp(260px,40vh,340px)] overflow-hidden rounded-xl border border-ink/10 bg-[#ece6dd]">
        <div ref={mapEl} className="size-full" aria-label={t('Carte : touchez la carte ou déplacez l’épingle pour indiquer votre adresse')} role="application" />
        {status !== 'ready' && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            {status === 'loading' ? (
              <p className="text-[13px] text-ink/60">{t('Chargement de la carte…')}</p>
            ) : (
              <div className="max-w-[340px]">
                <p className="text-[14px]">
                  {status === 'nokey' ? t('La carte n’est pas encore activée sur ce site.') : t('La carte ne répond pas pour le moment.')}
                </p>
                <p className="mt-1 text-[12px] text-ink/60">{t('L’épingle sur la carte est nécessaire pour la livraison.')}</p>
                <div className="mt-4 flex flex-wrap justify-center gap-3">
                  {status === 'error' && (
                    <button type="button" onClick={() => { setStatus('loading'); setAttempt((n) => n + 1) }} className="h-10 rounded-full bg-ink px-5 text-[13px] text-white">
                      {t('Réessayer')}
                    </button>
                  )}
                  {onPickup && (
                    <button type="button" onClick={onPickup} className="h-10 rounded-full border border-ink px-5 text-[13px]">
                      {t('Choisir le retrait en boutique')}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
        {status === 'ready' && !hasPin && (
          <p className="pointer-events-none absolute inset-x-3 top-3 rounded-lg bg-white/90 px-3 py-2 text-center text-[12px] shadow-sm">
            {t('Cherchez votre adresse, ou touchez la carte pour placer l’épingle.')}
          </p>
        )}
      </div>

      {notice && <p className="text-[12px] text-ink/70" role="status">{notice}</p>}

      {/* Zone : livrable ou non */}
      <AnimatePresence mode="wait" initial={false}>
        {zone && (
          <m.div
            key={zone.deliverable ? 'ok' : 'ko'}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease }}
            className={`rounded-xl px-4 py-3 text-[13px] ${zone.deliverable ? 'bg-[#e3efe5] text-[#1f4a2c]' : 'border border-celio/30 bg-[#fbf0ed] text-ink'}`}
          >
            {zone.deliverable ? (
              <p className="flex items-center gap-2">
                <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-[#2f6b40] text-[11px] text-white">✓</span>
                {t('Livraison à {c} · {p}', { c: zone.commune, p: formatPrice(zone.zone.fee) })}
                {zone.zone.delay ? ` · ${t(zone.zone.delay)}` : ''}
              </p>
            ) : (
              <>
                <p className="font-medium text-celio">{t('Livraison pas disponible à cette adresse.')}</p>
                <p className="mt-1">{t('Nous livrons actuellement à : {c}.', { c: served || '—' })}</p>
                {onPickup && (
                  <button type="button" onClick={onPickup} className="mt-3 h-10 rounded-full bg-ink px-5 text-[13px] text-white">
                    {t('Choisir le retrait en boutique')}
                  </button>
                )}
              </>
            )}
          </m.div>
        )}
      </AnimatePresence>
    </div>
  )
}
