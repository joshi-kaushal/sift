// Only publish the official site to the Pages project already serving its hostname.
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import process from 'node:process'

const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim()
const token = process.env.CLOUDFLARE_API_TOKEN?.trim()
const domain = 'sift.kshl.link'

async function findProject() {
  if (!/^[a-f0-9]{32}$/i.test(account ?? ''))
    throw Error('Check CLOUDFLARE_ACCOUNT_ID. Use the 32-character account ID from Cloudflare.')
  if (!token) throw Error('Set the CLOUDFLARE_API_TOKEN repository secret.')
  const matches = []
  for (let page = 1; ; page++) {
    const response = await globalThis.fetch(
      `https://api.cloudflare.com/client/v4/accounts/${account}/pages/projects?page=${page}`,
      {
        headers: { Authorization: 'Bearer ' + token },
        redirect: 'error',
        signal: globalThis.AbortSignal.timeout(15000),
      },
    )
    const data = await response.json().catch(() => null)
    if (!response.ok || !data?.success || !Array.isArray(data.result)) {
      const code = data?.errors?.[0]?.code
      const hint = [401, 403].includes(response.status)
        ? 'Check the token has Cloudflare Pages Edit for this account.'
        : 'Check the account ID and token scope. A zone ID will not work.'
      throw Error(
        `Cloudflare Pages lookup failed (HTTP ${response.status}${Number.isInteger(code) ? ', code ' + code : ''}). ${hint}`,
      )
    }
    for (const project of data.result) {
      if (Array.isArray(project.domains) && project.domains.includes(domain)) matches.push(project)
    }
    const pages = data.result_info?.total_pages ?? 1
    if (!Number.isInteger(pages) || pages > 100) throw Error('Unexpected Pages pagination.')
    if (page >= pages) break
  }
  if (matches.length !== 1 || !/^[a-z0-9][a-z0-9-]*$/.test(matches[0]?.name ?? ''))
    throw Error(
      `Expected one Pages project for ${domain}. Check the account and Pages custom domains.`,
    )
  return matches[0]
}

try {
  const project = await findProject()
  const args = [
    '--yes',
    'wrangler@4.177.0',
    'pages',
    'deploy',
    resolve('site/dist'),
    '--project-name',
    project.name,
  ]
  if (project.production_branch) args.push('--branch', project.production_branch)
  if (process.env.GITHUB_SHA) args.push('--commit-hash', process.env.GITHUB_SHA)
  // Outside the checkout Wrangler won't infer a preview branch from Git when the branch is unset.
  const result = spawnSync('npx', args, {
    cwd: process.env.RUNNER_TEMP,
    env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token },
    stdio: 'inherit',
  })
  process.exitCode = result.status ?? 1
} catch (error) {
  process.stderr.write('::error::' + error.message + '\n')
  process.exitCode = 1
}
