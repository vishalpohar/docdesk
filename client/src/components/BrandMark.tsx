import { FileText } from 'lucide-react'

interface BrandMarkProps {
  label?: string
  size?: 'sm' | 'md'
}

export function BrandMark({ label = 'DocDesk', size = 'md' }: BrandMarkProps) {
  const iconBox = size === 'sm' ? 'h-7 w-7 rounded-lg' : 'h-8 w-8 rounded-xl'
  const iconSize = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'
  const textSize = size === 'sm' ? 'text-sm' : 'text-[15px]'

  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={`flex ${iconBox} items-center justify-center bg-indigo-600 text-white shadow-sm shadow-indigo-600/25 dark:bg-indigo-500 dark:shadow-indigo-500/20`}
      >
        <FileText className={iconSize} strokeWidth={2.2} />
      </div>
      <span
        className={`${textSize} font-semibold tracking-tight text-zinc-900 dark:text-zinc-100`}
      >
        {label}
      </span>
    </div>
  )
}
