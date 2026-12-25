<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import BusDecorator from '../stories/BusDecorator.svelte';
  // The component is imported last: see `LoopbackLanes.stories.svelte`.
  import BusLayer from './BusLayer.svelte';

  const { Story } = defineMeta({
    title: 'Editor/Canvas/Bus',
    component: BusLayer,
    tags: ['autodocs'],
    parameters: { layout: 'centered' }
  });
</script>

<Story
  asChild
  name="With lines and a plugged card"
  parameters={{
    docs: {
      description: {
        story:
          'Two lines from one card, one taken by an input and both by the plugged Merge. Tab to the name: Enter opens the bus menu, with Reshape and Wires; the menu of a wire there has Take off the bus.'
      }
    }
  }}
>
  <BusDecorator />
</Story>

<Story
  asChild
  name="Just drawn"
  parameters={{
    docs: {
      description: {
        story: 'A bus with nothing on it yet. A card that takes dynamic inputs has a plug.'
      }
    }
  }}
>
  <BusDecorator empty />
</Story>

<Story
  asChild
  name="Read only"
  parameters={{
    docs: {
      description: {
        story: 'On a canvas that cannot be edited the bus is drawn and read out, and takes nothing.'
      }
    }
  }}
>
  <BusDecorator editable={false} />
</Story>
