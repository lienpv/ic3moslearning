import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';
const buttonVariants=cva('inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 disabled:pointer-events-none disabled:opacity-50',{
 variants:{variant:{default:'bg-primary text-primary-foreground hover:brightness-95',outline:'border border-border bg-white text-foreground hover:bg-muted',ghost:'text-foreground hover:bg-muted'},size:{default:'h-12 px-5 text-base',sm:'h-9 px-3 text-sm'}},defaultVariants:{variant:'default',size:'default'}
});
export function Button({className,variant,size,asChild=false,...props}:React.ComponentProps<'button'>&VariantProps<typeof buttonVariants>&{asChild?:boolean}){
 const Comp=asChild?Slot:'button';return <Comp className={cn(buttonVariants({variant,size,className}))} {...props}/>;
}
