// Lector CSV mínimo (RFC 4180): comillas, comillas dobles escapadas, saltos de
// línea dentro de comillas y BOM. Falla en vez de adivinar.

export class CsvError extends Error {}

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let closed = false
  const endCell = () => { row.push(cell.trim()); cell = ''; closed = false }
  const endRow = () => { endCell(); if (row.length > 1 || row[0] !== '') rows.push(row); row = [] }
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (src[i + 1] === '"') { cell += '"'; i += 1 }
      else { quoted = false; closed = true }
    } else if (c === '"') {
      if (cell.trim() !== '' || closed) throw new CsvError(`Comillas inesperadas en la fila ${rows.length + 1}.`)
      cell = ''
      quoted = true
    } else if (c === ',') endCell()
    else if (c === '\n') endRow()
    else if (c === '\r') { if (src[i + 1] !== '\n') endRow() }
    else {
      if (closed && c.trim() !== '') throw new CsvError(`Texto después de comillas en la fila ${rows.length + 1}.`)
      cell += closed ? '' : c
    }
  }
  if (quoted) throw new CsvError('El CSV termina con comillas sin cerrar.')
  if (cell !== '' || row.length > 0 || closed) endRow()
  return rows
}
