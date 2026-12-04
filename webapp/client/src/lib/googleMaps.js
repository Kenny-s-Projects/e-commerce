/*
 * Google Maps (carte, suggestions d'adresse, adresse d'un point) : chargé UNIQUEMENT quand une page en a besoin
 * (étape Livraison du checkout). Le reste du site ne télécharge rien de plus.
 *
 * Clé : VITE_GOOGLE_MAPS_API_KEY (clé « navigateur », limitée aux domaines du site dans Google Cloud Console).
 * Map ID : VITE_GOOGLE_MAPS_MAP_ID (nécessaire pour l'épingle personnalisée ; DEMO_MAP_ID en développement).
 */
const KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY
export const MAP_ID = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID'

/** La carte peut-elle être chargée sur ce site ? */
export const hasMapsKey = Boolean(KEY)

let loading = null

/** Charge le script Google Maps une seule fois ; renvoie google.maps */
export function loadGoogleMaps() {
  if (typeof window === 'undefined') return Promise.reject(new Error('Pas de navigateur'))
  if (window.google?.maps?.importLibrary) return Promise.resolve(window.google.maps)
  if (!KEY) return Promise.reject(new Error('Clé Google Maps manquante'))
  loading ??= new Promise((resolve, reject) => {
    const callback = '__kclickMapsReady'
    window[callback] = () => {
      delete window[callback]
      resolve(window.google.maps)
    }
    const params = new URLSearchParams({ key: KEY, v: 'weekly', loading: 'async', language: 'fr', region: 'CD', callback })
    const script = document.createElement('script')
    script.src = `https://maps.googleapis.com/maps/api/js?${params}`
    script.async = true
    script.onerror = () => {
      loading = null // un nouvel essai reste possible
      reject(new Error('Google Maps ne répond pas'))
    }
    document.head.appendChild(script)
  })
  return loading
}

/** Bibliothèques Google Maps utilisées par la carte d'adresse */
export async function mapsLibraries() {
  const maps = await loadGoogleMaps()
  const [core, marker, places, geocoding] = await Promise.all([
    maps.importLibrary('maps'),
    maps.importLibrary('marker'),
    maps.importLibrary('places'),
    maps.importLibrary('geocoding'),
  ])
  return { core, marker, places, geocoding }
}

/** Lien « Ouvrir l'itinéraire » vers un point (ne consomme aucun quota) */
export const directionsUrl = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
