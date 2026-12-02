// MD5 (hex) — implémentation compacte, synchrone, pour le navigateur.
// Utilisé pour reproduire dans le HUB le départage « aléatoire stable » du
// générateur (generate.py : md5("<site>:<catégorie>:<slug>")), afin que
// l'aperçu de l'ordre d'un classement soit identique au site.
export function md5(input: string): string {
  const str = unescape(encodeURIComponent(input))
  const k: number[] = []
  for (let i = 0; i < 64; i++) k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0
  const r = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21]
  const n = str.length
  const words: number[] = []
  for (let i = 0; i < n; i++) words[i >> 2] |= str.charCodeAt(i) << ((i % 4) * 8)
  words[n >> 2] |= 0x80 << ((n % 4) * 8)
  const total = (((n + 8) >> 6) + 1) * 16
  for (let i = 0; i < total; i++) if (words[i] === undefined) words[i] = 0
  words[total - 2] = n * 8
  let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476
  for (let i = 0; i < total; i += 16) {
    let a = a0, b = b0, c = c0, d = d0
    for (let j = 0; j < 64; j++) {
      let f: number, g: number
      if (j < 16) { f = (b & c) | (~b & d); g = j }
      else if (j < 32) { f = (d & b) | (~d & c); g = (5 * j + 1) % 16 }
      else if (j < 48) { f = b ^ c ^ d; g = (3 * j + 5) % 16 }
      else { f = c ^ (b | ~d); g = (7 * j) % 16 }
      const tmp = d
      d = c
      c = b
      const x = (a + f + k[j] + words[i + g]) | 0
      b = (b + ((x << r[j]) | (x >>> (32 - r[j])))) | 0
      a = tmp
    }
    a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0
  }
  const hex = (v: number) => {
    let s = ''
    for (let i = 0; i < 4; i++) s += ((v >>> (i * 8)) & 0xff).toString(16).padStart(2, '0')
    return s
  }
  return hex(a0) + hex(b0) + hex(c0) + hex(d0)
}
