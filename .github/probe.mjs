const P = 'https://mdcvdtusvczycyyqpmyp.supabase.co/functions/v1'

for (const slug of ['probe-a', 'probe-b', 'probe-c', 'owner-login']) {
  const response = await fetch(`${P}/${slug}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'no-such-user', pin: '123456' }),
  })
  console.log(slug, '→', response.status, (await response.text()).slice(0, 200))
}
