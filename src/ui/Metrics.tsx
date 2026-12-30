type Metric = [string, number | string]

export function Metrics({ items }: { items: Metric[] }) {
  return <dl className="facts" aria-label="Resumen">
    {items.map(([label, value], index) => (
      <div key={label} className={index === 0 ? 'key' : undefined}>
        <dt>{label}</dt><dd>{value}</dd>
      </div>
    ))}
  </dl>
}
