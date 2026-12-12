import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-[15px] font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45 cursor-pointer',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-[#3D4B73]',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-[#E0E4EF]',
        outline: 'border border-border bg-card text-foreground hover:bg-secondary/60',
        tinted: 'bg-accent text-accent-foreground hover:bg-[#E0E4EF]',
        destructive: 'bg-destructive text-destructive-foreground hover:bg-[#8B3631]',
        ghost: 'text-foreground hover:bg-secondary/70',
      },
      size: {
        default: 'min-h-11 px-5 py-2',
        lg: 'min-h-12 px-6 text-[16px]',
        sm: 'min-h-9 px-4 text-[13px]',
        icon: 'min-h-11 min-w-11 rounded-full',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  ),
)
Button.displayName = 'Button'

export { Button, buttonVariants }
