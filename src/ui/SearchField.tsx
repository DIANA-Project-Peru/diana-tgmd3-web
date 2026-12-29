import { Icon } from './Icon.tsx'

export function SearchField({ label, placeholder, value, onChange }: { label: string; placeholder?: string; value: string; onChange: (text: string) => void }) {
  return <span className="search"><Icon name="search" /><input type="search" aria-label={label} placeholder={placeholder ?? label} value={value} onChange={(e) => onChange(e.target.value)} /></span>
}
