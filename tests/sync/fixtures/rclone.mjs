#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { constants, writeSync } from 'node:fs'

const [cmd, ...args] = process.argv.slice(2)
const dest = args.at(-1), src = args.at(-2)
const hash = (path, algorithm) => createHash(algorithm).update(readFileSync(path)).digest('hex')
const flag = name => join(process.env.FAKE_ROOT, name)
if (cmd === 'lsjson') {
  if (!existsSync(dest)) {
    writeSync(2, 'directory not found')
    process.exit(3)
  }
  const type = args[args.indexOf('--hash-type') + 1]
  writeSync(1, JSON.stringify(readdirSync(dest).map(Name => {
    const path = join(dest, Name)
    const { size: Size, ino } = statSync(path)
    const Hashes = type === 'sha256' && existsSync(flag('md5')) ? {} : { [type]: hash(path, type) }
    if (existsSync(flag('corrupt'))) Hashes.sha256 = '0'.repeat(64)
    return { Name, Size, ID: 'id-' + ino, Hashes }
  })))
} else if (cmd === 'copyto' || cmd === 'moveto') {
  if (!args.includes('--immutable') || existsSync(dest)) process.exit(9)
  mkdirSync(dirname(dest), { recursive: true })
  if (cmd === 'moveto') renameSync(src, dest)
  else {
    if (dest.endsWith('.csv') && existsSync(flag('fail'))) {
      unlinkSync(flag('fail'))
      writeSync(2, 'secret-token')
      process.exit(1)
    }
    copyFileSync(src, dest, constants.COPYFILE_EXCL)
  }
} else process.exit(10)
