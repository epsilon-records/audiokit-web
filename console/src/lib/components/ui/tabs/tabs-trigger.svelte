<script lang="ts">
	import { Tabs as TabsPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: TabsPrimitive.TriggerProps = $props();
</script>

<TabsPrimitive.Trigger
	bind:ref
	data-slot="tabs-trigger"
	class={cn(
		'-mb-[2px] inline-flex min-h-11 items-center rounded-t-control border-2 border-transparent bg-transparent px-3.5 text-[15px] text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-foreground data-[state=active]:border-border data-[state=active]:bg-accent data-[state=active]:text-on-accent data-[state=active]:hover:text-on-accent data-[state=active]:focus-visible:outline-on-accent',
		className
	)}
	{...restProps}
/>
