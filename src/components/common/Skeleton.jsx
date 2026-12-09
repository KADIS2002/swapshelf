import { motion } from 'framer-motion'

const Skeleton = ({ className = '', h, w }) => {
  return (
    <motion.div
      animate={{ opacity: [0.4, 1, 0.4] }}
      transition={{ duration: 1.2, repeat: Infinity }}
      className={`bg-sage rounded-xl animate-pulse ${className}`}
      style={{
        ...(h ? { height: h } : {}),
        ...(w ? { width: w } : {}),
      }}
    />
  )
}

Skeleton.Text = ({ className = '', h, w }) => {
  return (
    <motion.div
      animate={{ opacity: [0.4, 1, 0.4] }}
      transition={{ duration: 1.2, repeat: Infinity }}
      className={`bg-sage rounded animate-pulse ${className}`}
      style={{
        ...(h ? { height: h } : {}),
        ...(w ? { width: w } : {}),
      }}
    />
  )
}

export default Skeleton
