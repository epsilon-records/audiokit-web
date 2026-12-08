<script lang="ts">
	type Props = {
		facts: { label: string; value: string }[];
	};

	let { facts }: Props = $props();
</script>

<dl class="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-3">
	{#each facts as fact (fact.label)}
		<div
			class="min-w-0 rounded-control border-2 border-border bg-surface text-foreground px-3.5 py-2.5"
		>
			<dt class="text-[12px] tracking-[0.06em] text-faint uppercase">{fact.label}</dt>
			<dd class="font-mono text-[18px] [overflow-wrap:anywhere]">{fact.value}</dd>
		</div>
	{/each}
</dl>
