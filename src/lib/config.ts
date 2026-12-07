// Public client configuration.
// The anon key is safe to ship in a browser bundle (RLS protects the data);
// it can be overridden at build time with VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
// An empty build-time variable (e.g. an unset GitHub secret) must fall back too:
// `'' ?? x` does not fall back, only null/undefined do.
function envOr(value: string | undefined, fallback: string): string {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback
}

export const SUPABASE_URL = envOr(
  import.meta.env.VITE_SUPABASE_URL,
  'https://mdcvdtusvczycyyqpmyp.supabase.co',
)

export const SUPABASE_ANON_KEY = envOr(
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1kY3ZkdHVzdmN6eWN5eXFwbXlwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2MzAyNjgsImV4cCI6MjExMjIwNjI2OH0.fp8Uk367gOSbNp0XXA1zIriP_mcFOt4oSjeidVzbucg',
)

export const CURRENCY = '₹'

/** Absolute URL of this app, honouring the GitHub Pages sub-path. */
export function appUrl(hashPath = ''): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}#${hashPath}`
}

export function storefrontUrl(slug: string): string {
  return appUrl(`/shop/${slug}`)
}

export function ownerLoginUrl(): string {
  return appUrl('/login')
}
