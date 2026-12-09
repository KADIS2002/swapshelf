const ConditionBadge = ({ condition }) => {
  const colorMap = {
    New: 'bg-forest text-white',
    'Like New': 'bg-forest/80 text-white',
    Good: 'bg-sage text-charcoal/80 border border-charcoal/20',
    Fair: 'bg-orange/20 text-orange/90 border border-orange/30',
    Poor: 'bg-charcoal/10 text-charcoal border border-charcoal/20',
  }

  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium font-sans border ${colorMap[condition] || colorMap.Good}`}
    >
      {condition}
    </span>
  )
}

export default ConditionBadge
