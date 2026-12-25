<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import CanvasToolbox from './CanvasToolbox.svelte';

  const { Story } = defineMeta({
    title: 'Editor/Canvas/Toolbox',
    component: CanvasToolbox,
    tags: ['autodocs'],
    parameters: { layout: 'centered' }
  });

  const noop = (): void => {};
</script>

<Story
  name="Move view picked"
  asChild
  parameters={{
    docs: {
      description: {
        story: 'The default. One tab stop; the arrow keys move between the tools.'
      }
    }
  }}
>
  <div style="position: relative; width: 16rem; height: 20rem">
    <CanvasToolbox tool="move" onselect={noop} />
  </div>
</Story>

<Story
  name="Bus picked"
  asChild
  parameters={{ docs: { description: { story: 'While drawing a bus.' } } }}
>
  <div style="position: relative; width: 16rem; height: 20rem">
    <CanvasToolbox tool="bus" onselect={noop} />
  </div>
</Story>

<Story
  name="On a low canvas"
  asChild
  parameters={{
    docs: {
      description: {
        story: 'Tools that do not fit go under More, which opens a list and closes it again.'
      }
    }
  }}
>
  <div style="position: relative; width: 16rem; height: 11rem">
    <CanvasToolbox tool="move" onselect={noop} />
  </div>
</Story>
