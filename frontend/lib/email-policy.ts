// Exact domains only. Do not accept suffix matches or wildcard subdomains.
export const standardDomains=['gmail.com','outlook.com','hotmail.com','live.com','yahoo.com','icloud.com','proton.me','protonmail.com']
const domains=new Set([...standardDomains,...(process.env.CF_TRUSTED_DOMAINS||'').split(',')
  .map(s=>s.trim().toLowerCase()).filter(Boolean)])

export function trusted(email:string){
  const parts=email.toLowerCase().split('@')
  if(parts.length!==2||email.length>254)return false
  const [user,domain]=parts
  return domains.has(domain)&&user.length<=64&&/^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*$/.test(user)
}