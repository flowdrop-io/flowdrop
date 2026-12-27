<!--
  @component
  ThemeToggle: a button that cycles the theme: light, dark, auto (and host, when the host app
  sets a colour scheme). The icon shows the current choice and the tooltip says what a click does.

  Exported for host apps; the editor sets the theme in its settings panel instead. It is built on the primitive
  Button, so height and focus ring match other controls. The choice is stored in the settings store.

  **Use it for** a theme switch in your own toolbar.
  **Not for** the editor's own settings; those have their own theme picker.
-->

<script lang="ts">
  import Icon from '../icons/Icon.svelte';
  import Button from './Button.svelte';
  import {
    getTheme,
    getResolvedTheme,
    getHostColorScheme,
    cycleTheme
  } from '../stores/settingsStore.svelte.js';
  import type { ThemePreference } from '../types/settings.js';

  /**
   * Props interface for ThemeToggle component
   */
  interface Props {
    /** Size variant of the toggle button */
    size?: 'sm' | 'md' | 'lg';
    /** Whether to show the theme label text */
    showLabel?: boolean;
    /** Custom class name for styling */
    class?: string;
  }

  const { size = 'md', showLabel = false, class: className = '' }: Props = $props();

  /**
   * Get the icon for the current theme
   * - light: sun icon
   * - dark: moon icon
   * - auto: computer/system icon
   */
  const themeIcon = $derived(getThemeIcon(getTheme()));

  /**
   * Get icon name based on theme preference
   */
  function getThemeIcon(currentTheme: ThemePreference): string {
    switch (currentTheme) {
      case 'light':
        return 'mdi:white-balance-sunny';
      case 'dark':
        return 'mdi:moon-waning-crescent';
      case 'auto':
        return 'mdi:desktop-mac';
      case 'host':
        return 'mdi:link-variant';
    }
  }

  /**
   * Get the label text for the current theme
   */
  const themeLabel = $derived(getThemeLabel(getTheme()));

  /**
   * Get label text based on theme preference
   */
  function getThemeLabel(currentTheme: ThemePreference): string {
    switch (currentTheme) {
      case 'light':
        return 'Light';
      case 'dark':
        return 'Dark';
      case 'auto':
        return 'Auto';
      case 'host':
        return getHostColorScheme()?.label ?? 'Auto';
    }
  }

  /**
   * Get tooltip text describing current state and next action
   */
  const tooltipText = $derived(getTooltipText(getTheme(), getResolvedTheme()));

  /**
   * Get tooltip text based on theme preference
   */
  function getTooltipText(currentTheme: ThemePreference, resolved: 'light' | 'dark'): string {
    if (currentTheme === 'auto' || currentTheme === 'host') {
      return `Theme: ${getThemeLabel(currentTheme)} (${resolved}). Click to switch to Light`;
    }
    const next =
      currentTheme === 'light' ? 'Dark' : getThemeLabel(getHostColorScheme() ? 'host' : 'auto');
    return `Theme: ${currentTheme === 'light' ? 'Light' : 'Dark'}. Click to switch to ${next}`;
  }
</script>

<Button
  variant="outline"
  {size}
  class={className}
  title={tooltipText}
  ariaLabel={tooltipText}
  onclick={cycleTheme}
>
  <Icon icon={themeIcon} />
  {#if showLabel}
    <span class="flowdrop-theme-toggle__label">{themeLabel}</span>
  {/if}
</Button>

<style>
  .flowdrop-theme-toggle__label {
    font-weight: 500;
  }
</style>
