// Shared IndexNow constants. The key is PUBLIC by design: IndexNow verifies
// ownership by fetching https://<host>/<key>.txt (see public/<key>.txt).
export const INDEXNOW_KEY = 'a21d72524e444cde8dd9e7949e7672fe'
export const INDEXNOW_HOST = 'www.finaltable.io'
export const INDEXNOW_KEY_LOCATION = `https://${INDEXNOW_HOST}/${INDEXNOW_KEY}.txt`
