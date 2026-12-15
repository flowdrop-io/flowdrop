<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import ActionLink from './ActionLink.svelte';
  import { fn } from 'storybook/test';

  const { Story } = defineMeta({
    title: 'Components/ActionLink',
    component: ActionLink,
    tags: ['autodocs'],
    parameters: { layout: 'centered' },
    argTypes: {
      disabled: { control: 'boolean' },
      external: { control: 'boolean' }
    },
    args: { href: '#', disabled: false, external: false, onclick: undefined }
  });

  // The primitive carries no colours or sizes: the caller's class does.
  const look =
    'display: inline-flex; padding: 0.375rem 0.75rem; border: 1px solid currentColor; border-radius: 6px; color: inherit; text-decoration: none; font-size: 0.875rem;';
</script>

<Story name="Link" asChild>
  <ActionLink href="/export" style={look}>Export (a link)</ActionLink>
</Story>

<Story name="Button" asChild>
  <ActionLink href="#" onclick={fn()} style={look}>Save (a button)</ActionLink>
</Story>

<Story name="Disabled" asChild>
  <div style="display: flex; gap: 0.5rem;">
    <ActionLink href="#" onclick={fn()} disabled style={look}>Save</ActionLink>
    <ActionLink href="/export" disabled style={look}>Export</ActionLink>
  </div>
</Story>

<Story name="External" asChild>
  <div style="display: flex; gap: 0.5rem;">
    <ActionLink href="https://example.com" external style={look}>Docs (link)</ActionLink>
    <ActionLink href="https://example.com" external onclick={fn()} style={look}>
      Docs (button)
    </ActionLink>
  </div>
</Story>
