export type TranscriptHit = { time: number; text: string; distance: number }

const separators = new RegExp('[^\\p{L}\\p{N}]', 'gu')
const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase().replace(separators, '')

function substringDistance(needle: string, haystack: string, limit: number): number {
  let previous = Array.from({ length: needle.length + 1 }, (_, index) => index)
  let best = limit + 1
  for (const character of haystack) {
    const current = [0]
    for (let index = 1; index <= needle.length; index++) {
      current[index] = Math.min(
        previous[index] + 1,
        current[index - 1] + 1,
        previous[index - 1] + (needle[index - 1] === character ? 0 : 1),
      )
    }
    best = Math.min(best, current[needle.length])
    if (best === 0) break
    previous = current
  }
  return best
}

export function locateTranscript(transcript: string, query: string, maxResults = 8): TranscriptHit[] {
  const needle = normalize(query).slice(0, 30)
  if (needle.length < 2) return []
  const limit = needle.length >= 8 ? 2 : 1
  const hits: TranscriptHit[] = []
  for (const line of transcript.split('\n')) {
    const match = /^\[(\d+):(\d{2}):(\d{2})\]\s*(.+)$/.exec(line.trim())
    if (!match || Number(match[2]) >= 60 || Number(match[3]) >= 60) continue
    const haystack = normalize(match[4])
    if (!haystack) continue
    const distance = haystack.includes(needle) ? 0 : substringDistance(needle, haystack, limit)
    if (distance <= limit)
      hits.push({ time: Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]), text: match[4], distance })
  }
  return hits.sort((a, b) => a.distance - b.distance || a.time - b.time).slice(0, maxResults)
}
