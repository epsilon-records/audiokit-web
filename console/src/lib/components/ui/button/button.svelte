<script lang="ts" module>
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';
	import { tv, type VariantProps } from 'tailwind-variants';

	/** The button of the neobrutalism look (shared 0114): 44 px touch target, 5 px corners, a 2 px border and a hard shadow the button moves into on hover. */
	export const buttonVariants = tv({
		base: 'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-control border-2 font-sans font-semibold whitespace-nowrap no-underline transition-[translate,box-shadow,background-color,color] duration-100 outline-hidden motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-3 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:cursor-not-allowed aria-disabled:opacity-55',
		variants: {
			variant: {
				/** The secondary button (the old `.btn-ghost`): a --line-control border at 3:1. */
				default:
					'border-border-strong bg-surface text-foreground hover:text-foreground shadow-hard hover:translate-x-[var(--shadow-x)] hover:translate-y-[var(--shadow-y)] hover:shadow-none disabled:translate-x-0 disabled:translate-y-0 disabled:shadow-hard aria-disabled:translate-x-0 aria-disabled:translate-y-0 aria-disabled:shadow-hard',
				primary:
					'border-border bg-accent text-on-accent hover:text-on-accent shadow-hard hover:translate-x-[var(--shadow-x)] hover:translate-y-[var(--shadow-y)] hover:shadow-none disabled:translate-x-0 disabled:translate-y-0 disabled:shadow-hard aria-disabled:translate-x-0 aria-disabled:translate-y-0 aria-disabled:shadow-hard',
				danger:
					'border-warn bg-surface text-warn hover:text-warn shadow-hard hover:translate-x-[var(--shadow-x)] hover:translate-y-[var(--shadow-y)] hover:shadow-none disabled:translate-x-0 disabled:translate-y-0 disabled:shadow-hard aria-disabled:translate-x-0 aria-disabled:translate-y-0 aria-disabled:shadow-hard',
				ghost: 'border-transparent bg-transparent font-medium text-muted hover:text-foreground',
				/** Inline text action: no box, no touch-target padding. */
				link: 'border-0 bg-transparent font-medium text-foreground underline decoration-2 underline-offset-3 hover:text-foreground'
			},
			size: {
				default: 'min-h-11 px-[18px] text-[15px]',
				small: 'min-h-11 px-3.5 text-[14px]'
			}
		},
		compoundVariants: [{ variant: 'link', class: 'min-h-0 px-0 text-[length:inherit]' }],
		defaultVariants: { variant: 'default', size: 'default' }
	});

	export type ButtonVariant = VariantProps<typeof buttonVariants>['variant'];
	export type ButtonSize = VariantProps<typeof buttonVariants>['size'];

	export type ButtonProps = (HTMLButtonAttributes & HTMLAnchorAttributes) & {
		variant?: ButtonVariant;
		size?: ButtonSize;
		ref?: HTMLElement | null;
	};
</script>

<script lang="ts">
	import { cn } from '#lib/utils.js';

	let {
		class: className,
		variant = 'default',
		size = 'default',
		ref = $bindable(null),
		href = undefined,
		type = 'button',
		disabled,
		children,
		onclick,
		...rest
	}: ButtonProps = $props();
</script>

{#if href}
	<a
		bind:this={ref}
		data-slot="button"
		class={cn(buttonVariants({ variant, size }), className)}
		href={disabled ? undefined : href}
		aria-disabled={disabled}
		role={disabled ? 'link' : undefined}
		tabindex={disabled ? -1 : undefined}
		onclick={disabled ? undefined : onclick}
		{...rest}
	>
		{@render children?.()}
	</a>
{:else}
	<button
		bind:this={ref}
		data-slot="button"
		class={cn(buttonVariants({ variant, size }), className)}
		{type}
		{disabled}
		{onclick}
		{...rest}
	>
		{@render children?.()}
	</button>
{/if}
