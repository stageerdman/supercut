// Attach a custom domain (under erdman.xyz) to the Cloudflare Pages project.
// Usage: node domain.mjs <pages-project> <hostname> [remove]
// Reads CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID from the environment; never prints them.
const [project, host] = process.argv.slice(2);
const token = process.env.CLOUDFLARE_API_TOKEN, acct = process.env.CLOUDFLARE_ACCOUNT_ID;
const api = async (method, path, body) => {
  const r = await fetch('https://api.cloudflare.com/client/v4' + path, {
    method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json();
  if (!j.success) console.log(method, path.replace(acct, '<acct>'), r.status, JSON.stringify(j.errors));
  return j;
};
if (process.argv[4] === 'remove') {
  const del = await api('DELETE', `/accounts/${acct}/pages/projects/${project}/domains/${host}`);
  console.log('removed from pages project:', del.success);
  process.exit(0);
}
const zoneName = host.split('.').slice(-2).join('.');
const z = await api('GET', '/zones?name=' + zoneName);
const zone = z.result?.[0];
console.log('zone found:', !!zone);
const add = await api('POST', `/accounts/${acct}/pages/projects/${project}/domains`, { name: host });
console.log('pages domain:', add.success ? add.result.status : 'see error above');
if (zone) {
  const sub = host.slice(0, -(zoneName.length + 1));
  const ex = await api('GET', `/zones/${zone.id}/dns_records?name=${host}`);
  if (ex.result?.length) console.log('dns record exists:', ex.result[0].type, ex.result[0].content);
  else {
    const d = await api('POST', `/zones/${zone.id}/dns_records`, { type: 'CNAME', name: sub, content: `${project}.pages.dev`, proxied: true });
    console.log('dns record created:', d.success);
  }
}
const st = await api('GET', `/accounts/${acct}/pages/projects/${project}/domains/${host}`);
console.log('status:', st.result?.status, st.result?.verification_data?.status ?? '');
