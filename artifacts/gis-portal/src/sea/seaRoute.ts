// 一片海管的網址：今天（空的 hash）、#sea/<地方>/<哪一件>、#time/<層級>/<期別>/<站>、#isles、#isle/<業務>/<步驟>、#case/<案件>/<第幾段>。
export function isSeaHash(hash: string): boolean {
  const h = hash.replace(/^#/, '')
  return h === '' || h === 'isles' || /^(sea|isle|case|time)\/./.test(h)
}
