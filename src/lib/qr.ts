import QRCode from 'qrcode'

export async function qrDataUrl(text: string, width = 512): Promise<string> {
  return QRCode.toDataURL(text, {
    width,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#0f172a', light: '#ffffff' },
  })
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const link = document.createElement('a')
  link.href = dataUrl
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
}

/** Opens a print-ready A5/A4 counter poster for the shop's QR code. */
export function printPoster(options: {
  shopName: string
  qrDataUrl: string
  storefrontUrl: string
  phone?: string | null
}): void {
  const win = window.open('', '_blank', 'width=794,height=1123')
  if (!win) return
  win.document.write(`<!doctype html>
<html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>QR poster — ${escapeHtml(options.shopName)}</title>
<style>
  @page { size: A5 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, 'Segoe UI', Roboto, sans-serif; color: #0f172a; }
  .poster { min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 24px; border: 6px solid #0f766e; border-radius: 18px; }
  h1 { font-size: 34px; margin: 0 0 4px; line-height: 1.15; }
  .kicker { letter-spacing: .18em; text-transform: uppercase; font-size: 12px; color: #0f766e; font-weight: 700; margin-bottom: 14px; }
  img { width: 260px; height: 260px; margin: 18px 0; }
  .scan { font-size: 20px; font-weight: 700; margin: 0 0 6px; }
  .sub { font-size: 14px; color: #57534e; margin: 0 0 18px; }
  .url { font-size: 12px; color: #0f766e; word-break: break-all; }
  .row { margin-top: 18px; font-size: 13px; color: #44403c; }
</style></head>
<body>
  <div class="poster">
    <div class="kicker">Scan · Order · Enjoy</div>
    <h1>${escapeHtml(options.shopName)}</h1>
    <div class="sub">See our menu and order on WhatsApp</div>
    <img src="${options.qrDataUrl}" alt="QR code" />
    <p class="scan">Scan this QR code</p>
    <p class="sub">Point your phone camera at the code</p>
    <div class="url">${escapeHtml(options.storefrontUrl)}</div>
    ${options.phone ? `<div class="row">Call / WhatsApp: ${escapeHtml(options.phone)}</div>` : ''}
  </div>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 300); };</script>
</body></html>`)
  win.document.close()
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
    return map[char]
  })
}
