import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

interface SheetProps {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  className?: string
}

export function Sheet({ open, title, onClose, children, className }: SheetProps) {
  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'w-full lg:max-w-lg max-h-[90dvh] bg-card rounded-t-[28px] lg:rounded-[28px] flex flex-col overflow-hidden border border-border/50',
          className,
        )}
      >
        <div className="flex justify-center pt-2.5 lg:hidden">
          <div className="h-1 w-10 rounded-full bg-border" />
        </div>
        <div className="px-5 py-3.5 border-b border-border/60 flex items-center justify-between gap-3">
          <h2 className="text-[18px] font-semibold text-foreground">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-9 w-9 rounded-full bg-secondary text-foreground flex items-center justify-center hover:bg-[#E0E4EF] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  )
}
